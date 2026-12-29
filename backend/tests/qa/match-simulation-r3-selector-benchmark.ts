import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpus } from "node:os";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { recommendLineup } from "../../src/modules/tactics/domain/coach-selection.js";
import { formations, positions } from "../../src/modules/tactics/domain/lineup.js";
import type { AssessmentPlayer } from "../../src/modules/tactics/domain/player-assessment.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";

type Selector = typeof recommendLineup;
type Squad = Parameters<Selector>[0];
const count = 3326;
const sha = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";

function synthetic(): Squad[] {
  let state = 32;
  const rand = (max: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state % max;
  };
  return Array.from({ length: count }, (_, j) => {
    const formation = formations[j % formations.length];
    const clubId = "qa-club-" + j;
    const players = Array.from({ length: 16 + rand(17) }, (_, i): AssessmentPlayer => ({
      occurrenceId: clubId + "-player-" + i, clubId, overall: 25 + rand(70),
      primaryPosition: i < 11 ? formation.slots[i].position : positions[rand(positions.length)],
      secondaryPositions: [positions[rand(positions.length)]],
      attributes: Object.fromEntries(["gk_reflexos", "passe_curto", "drible", "finalizacao", "desarme",
        "posicionamento_ataque", "cabeceio"].map(k => [k, rand(100)])),
      overallByPosition: {}, initialState: { condicao_fisica: rand(101) }, contractData: null,
      contract: { yearsRemaining: 2, assignmentKind: "contract" }
    }));
    return { players, rosterOrder: players.map(player => player.occurrenceId),
      preferredStyle: "equilibrado", preferredFormation: formation.id };
  });
}

async function official(port: string, cluster: string): Promise<Squad[]> {
  const {runtimeUrl,migratorUrl}=readTestDatabaseSettings();
  for(const url of [runtimeUrl,migratorUrl]) {
    assert.notEqual(port,"5432");
    assert.equal(new URL(url).host,"127.0.0.1:"+port);
  }
  const admin=createPostgresPool(migratorUrl,1), pool=createPostgresPool(runtimeUrl,1);
  try {
    await verifyDatabaseIdentity(admin,"test","futebas_migrator");
    await verifyDatabaseIdentity(pool,"test","futebas_app");
    const {rows:[identity]}=await admin.query("SELECT system_identifier::text AS id FROM pg_control_system()");
    assert.equal(identity?.id,cluster);
    const db=await pool.connect();
    try {
      await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const {rows:[base]}=await db.query("SELECT club_count,player_count FROM catalog_world_base_versions WHERE source_sha256=$1 AND projection_version=1",[sha]);
      assert.deepEqual(base,{club_count:3326,player_count:78405});
      const {rows}=await db.query<AssessmentPlayer & { preferredStyle: string | null; preferredFormation: string | null }>(
        "SELECT b.occurrence_id AS \"occurrenceId\",b.original_club_id AS \"clubId\",p.overall,p.attributes,p.overall_by_position AS \"overallByPosition\", " +
        "p.primary_position AS \"primaryPosition\",p.secondary_positions AS \"secondaryPositions\",p.initial_state AS \"initialState\",p.contract_data AS \"contractData\", " +
        "NULL::jsonb AS contract, c.preferred_formation AS \"preferredFormation\",c.preferred_style AS \"preferredStyle\" FROM catalog_world_player_base b " +
        "JOIN catalog_players p ON p.source_sha256=b.source_sha256 AND p.id=b.occurrence_id " +
        "LEFT JOIN catalog_coaches c ON c.source_sha256=b.source_sha256 AND c.club_id=b.original_club_id " +
        "WHERE b.source_sha256=$1 AND b.projection_version=1 AND b.original_club_id IS NOT NULL ORDER BY b.original_club_id,p.source_index,b.occurrence_id",[sha]);
      const grouped=new Map<string,Squad>();
      for(const { preferredFormation,preferredStyle,...player } of rows) {
        assert(player.clubId);
        let squad=grouped.get(player.clubId);
        if(!squad) {
          squad={players:[],rosterOrder:[],preferredFormation,preferredStyle};
          grouped.set(player.clubId,squad);
        }
        squad.players.push({...player, contract:{yearsRemaining:1,assignmentKind:"catalog-benchmark"}});
        squad.rosterOrder.push(player.occurrenceId);
      }
      assert.equal(rows.length,78348);
      assert.equal(grouped.size,count);
      await db.query("COMMIT");
      return [...grouped.values()];
    }finally{db.release()}
  }finally{await Promise.all([admin.end(),pool.end()])}
}

function measure(selector: Selector, input: Squad[]) {
  const rssBefore=process.memoryUsage().rss;
  const heapBefore=process.memoryUsage().heapUsed;
  const cpu=process.cpuUsage();
  const start=performance.now();
  const output=input.map(squad => selector(squad));
  const wallMs=performance.now()-start;
  const {user,system}=process.cpuUsage(cpu);
  const {rss,heapUsed}=process.memoryUsage();
  return { output, sample:{wallMs,cpuMs:(user+system)/1000,rssBefore,rssAfter:rss,heapBefore,heapAfter:heapUsed} };
}

async function main(){
  const [baselinePath, source, port, cluster, variant = "paired"] = process.argv.slice(2);
  assert(baselinePath);
  assert(source==="synthetic"||source==="official");
  assert(source!=="official"||port&&cluster);
  assert(variant === "paired" || variant === "reference" || variant === "candidate");
  const {recommendLineup:original} = await import(pathToFileURL(resolve(baselinePath,"backend/src/modules/tactics/domain/coach-selection.ts")).href) as {recommendLineup:Selector};
  const prepStart=performance.now();
  const input=source==="official"?await official(port!,cluster!):synthetic();
  const inputWallMs=performance.now()-prepStart;
  const rosterCount=input.reduce((sum,squad)=>sum+squad.players.length,0);
  const environment = { source, catalog: source === "official" ? sha : null, clubs: input.length, players: rosterCount,
    cpu: cpus()[0]?.model.trim(), node: process.version, inputWallMs };
  const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
  if (variant !== "paired") {
    const selector = variant === "reference" ? original : recommendLineup;
    const first = measure(selector, input);
    const resultHash = digest(first.output);
    const samples = Array.from({ length: 4 }, () => {
      const warm = measure(selector, input);
      assert.deepEqual(warm.output, first.output);
      return warm.sample;
    });
    console.log(JSON.stringify({ ...environment, variant, cold: first.sample, resultHash, samples }, null, 2));
    return;
  }
  const coldReference=measure(original,input),coldCandidate=measure(recommendLineup,input);
  assert.deepEqual(coldCandidate.output,coldReference.output);
  const resultHash = digest(coldReference.output);
  const samples=[];
  for(let repeat=0;repeat<4;repeat++) {
    const a=repeat%2===0?original:recommendLineup, b=repeat%2===0?recommendLineup:original;
    const first=measure(a,input),second=measure(b,input);
    assert.deepEqual(first.output,second.output);
    samples.push({first:a===original?"baseline":"candidate",baseline:(a===original?first:second).sample,
      candidate:(a===original?second:first).sample});
  }
  console.log(JSON.stringify({...environment,cold:{baseline:coldReference.sample,candidate:coldCandidate.sample},
    equal:true,resultHash,samples},null,2));
}
void main().catch((error:unknown)=>{console.error(error);process.exitCode=1});

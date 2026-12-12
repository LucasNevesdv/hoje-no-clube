import { createHash, randomUUID } from "node:crypto";
import { spawn, execFile, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";
import { beforeAll, afterAll, it, expect } from "vitest";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { createSaveLifecycleApplication } from "../../src/modules/save-context/application/use-cases/manage-saves.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { nodeIdGenerator, nodeIdempotentSaveIdGenerator, nodeInitializationSeedGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { alignmentDefinition } from "../fixtures/catalog/alignment-definition.js";
import { PostgresSaveRecovery } from "../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import { verifyAlignment } from "../../src/modules/world-initialization/infrastructure/postgres/pre-entry-alignment-store.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";

let pool: Pool; let admin: Pool; let hash: string;
const accountId=randomUUID();
let saves: ReturnType<typeof createSaveLifecycleApplication>;
const children: ChildProcess[]=[];
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
function worker(saveId:string,args:string[]): ChildProcess {
 const child=spawn(process.execPath,["--env-file-if-exists=.env","--import","tsx","backend/src/workers/main.ts","--target=test",`--save-id=${saveId}`,...args],{windowsHide:true,stdio:"inherit"});children.push(child);return child;
}
async function run(saveId:string,args:string[]):Promise<void>{const child=worker(saveId,args);await new Promise<void>((resolve,reject)=>{child.on("error",reject);child.on("exit",code=>code===0?resolve():reject(new Error(`Worker: ${code}`)));});}
async function state(saveId:string){return (await pool.query<{stage:string;status:string;cursor_id:string|null}>("SELECT stage,status,cursor_id FROM save_world_initializations WHERE account_id=$1 AND save_id=$2",[accountId,saveId])).rows[0]!;}
async function create(club:string):Promise<string>{const result=await saves.create(accountId,randomUUID(),{name:"Alignment fixture",catalogVersion:hash,clubId:club});const id=result.save.id;await pool.query("UPDATE saves SET world_model=1 WHERE id=$1",[id]);await run(id,["--max-steps=1"]);await admin.query("UPDATE save_world_initializations SET random_seed=decode(repeat('ab',32),'hex') WHERE account_id=$1 AND save_id=$2",[accountId,id]);await admin.query("UPDATE save_worlds SET random_seed=decode(repeat('ab',32),'hex') WHERE account_id=$1 AND save_id=$2",[accountId,id]);await admin.query("UPDATE saves SET random_seed=decode(repeat('ab',32),'hex') WHERE account_id=$1 AND id=$2",[accountId,id]);return id;}
async function snapshot(saveId:string){return {
 matches:(await pool.query("SELECT match_id,edition_id,phase_id,group_id,round_number,match_date::text,home_club_id,away_club_id,state,home_goals,away_goals,result_origin FROM save_world_matches WHERE account_id=$1 AND save_id=$2 ORDER BY match_date,match_id",[accountId,saveId])).rows,
 tables:(await pool.query("SELECT edition_id,phase_id,group_id,table_rows FROM save_world_standings WHERE account_id=$1 AND save_id=$2 ORDER BY edition_id,phase_id,group_id",[accountId,saveId])).rows
};}
beforeAll(async()=>{
 const settings=readTestDatabaseSettings();pool=createPostgresPool(settings.runtimeUrl,5);admin=createPostgresPool(settings.migratorUrl,2);
 await verifyDatabaseIdentity(pool,"test","futebas_app");await verifyDatabaseIdentity(admin,"test","futebas_migrator");await runMigrations(admin,"test",resolve("backend/migrations"));
 const bytes=await readFile("backend/tests/fixtures/catalog/catalog-alignment-v1.json");hash=createHash("sha256").update(bytes).digest("hex");const validated=validateCatalog(JSON.parse(bytes.toString("utf8")));
 await new ImportCatalog(new PostgresCatalogStore(admin,pool,false)).execute({sourceSha256:hash,sourceFile:"integration-test/alignment-v1",sourceBytes:bytes.length,format:validated.document.formato},validated.document,false);
 await new PostgresIdentityReconciliationStore(admin).initializeAssignments(hash);
 for(const [kind,year] of [["annual",2027],["crossed",2026],["crossed",2027]] as const){const definition=alignmentDefinition(kind,year);await admin.query("INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",[hash,`fixture-division-${kind}`,definition.edition.seasonLabel,JSON.stringify(definition)]);}
 await new PostgresWorldBasePreparation(admin).prepare(hash);
 await admin.query("INSERT INTO accounts(id) VALUES($1)",[accountId]);saves=createSaveLifecycleApplication(new PostgresUnitOfWork(pool),{ids:nodeIdGenerator,saveIds:nodeIdempotentSaveIdGenerator,payloadHasher:nodePayloadHasher,initializationSeeds:nodeInitializationSeedGenerator});
},30000);
afterAll(async()=>{for(const child of children)if(child.exitCode===null&&!child.killed)child.kill();if(admin){await admin.query("DELETE FROM save_recovery_copies WHERE source_account_id=$1",[accountId]);await admin.query("DELETE FROM accounts WHERE id=$1",[accountId]);await admin.end();}await pool?.end();});

it("alinha os dois calendários, conserva corte estrito e retoma após perda real do processo e do lease",async()=>{
 const annual=await create("alignment-0-0");const resumed=await create("alignment-0-0");const crossed=await create("alignment-1-0");
 await run(annual,["--once","--batch-size=500"]);await run(crossed,["--once"]);
 const dates=await pool.query("SELECT id,world_date::text,lifecycle_state FROM saves WHERE account_id=$1 ORDER BY id",[accountId]);
 expect(dates.rows.find(r=>r.id===annual)?.world_date).toBe("2027-01-01");expect(dates.rows.find(r=>r.id===crossed)?.world_date).toBe("2027-07-01");
 const seasons=await pool.query("SELECT save_id,active_season_label,start_month_origin FROM save_world_division_states WHERE account_id=$1 AND division_id='fixture-division-crossed'",[accountId]);
 expect(seasons.rows.find(r=>r.save_id===annual)).toMatchObject({active_season_label:"2026/27",start_month_origin:"game_convention"});expect(seasons.rows.find(r=>r.save_id===crossed)).toMatchObject({active_season_label:"2027/28",start_month_origin:"game_convention"});
 const annualState=await snapshot(annual);const crossedState=await snapshot(crossed);
 for(const [snapshotValue,edition,cutoff] of [[annualState,"crossed-2026","2027-01-01"],[crossedState,"annual-2027","2027-07-01"]] as const){
  const matches=snapshotValue.matches.filter(m=>m.edition_id===edition);
  expect(matches.filter(m=>m.state==='confirmed')).toHaveLength(4);
  expect(matches.filter(m=>m.match_date===cutoff)).toHaveLength(2);
  expect(matches.filter(m=>m.match_date>=cutoff).every(m=>m.state==='scheduled'&&m.home_goals===null&&m.away_goals===null)).toBe(true);
  const table=snapshotValue.tables.find(t=>t.edition_id===edition)!.table_rows as Array<{played:number}>;
  expect(table.reduce((total,row)=>total+row.played,0)).toBe(8);
  console.info("ALIGNMENT_EVIDENCE "+JSON.stringify({cutoff,edition,past:matches.find(m=>m.state==='confirmed'),standing:table.find(row=>(row as {clubId?:string}).clubId===matches.find(m=>m.state==='confirmed')?.home_club_id),future:matches.find(m=>m.match_date>cutoff)}));
 }
 for(let i=0;i<100;i++){await run(resumed,["--max-steps=1","--batch-size=1"]);const job=await state(resumed);if(job.stage==='simulate_past'&&job.cursor_id!==null)break;}
 expect((await snapshot(resumed)).matches.filter(m=>m.state==='confirmed')).toHaveLength(1);
 const blocker=await admin.connect();await blocker.query("BEGIN");await blocker.query("SELECT 1 FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND state='scheduled' FOR UPDATE",[accountId,resumed]);
 const doomed=worker(resumed,["--once","--batch-size=1"]);
 try {
  for (let i = 0; i < 100 && (await state(resumed)).status !== "running"; i++) await delay(50);
  expect((await state(resumed)).status).toBe("running");
  // The test holds the row lock until the process exits. Simulate a crash, bypassing graceful shutdown.
  const exited = new Promise<void>((resolve) => doomed.once("exit", () => resolve()));
  expect(doomed.kill("SIGKILL")).toBe(true);
  await exited;
 } finally {
  await blocker.query("ROLLBACK");
  blocker.release();
 }
 expect((await state(resumed)).status).toBe('running');
 console.info("Worker interrompido após lote confirmado; aguardando lease normal de 60 segundos.");
 const replacement=worker(resumed,["--batch-size=3"]);
 for(let i=0;i<320&&(await state(resumed)).status!=='completed';i++)await delay(250);
 expect((await state(resumed)).status).toBe('completed');replacement.kill();
 expect(await snapshot(resumed)).toEqual(annualState);expect(await snapshot(crossed)).toEqual(crossedState);
 console.info("ALIGNMENT_RESUME same seed, matches, scores and points; batch sizes 1, 3 and 500.");
 const recovery=new PostgresSaveRecovery(admin);
 const destination=`recovery-${accountId}`;
 const original=(await admin.query("SELECT name,revision::text,(SELECT count(*) FROM account_save_slots WHERE account_id=$1) slots FROM saves WHERE id=$2",[accountId,annual])).rows[0];
 const cli=await promisify(execFile)(process.execPath,["--env-file-if-exists=.env","--import","tsx","backend/scripts/save-recovery-cli.ts","copy","--target=test",`--save-id=${annual}`,`--destination=${destination}`],{windowsHide:true});
 expect(JSON.parse(cli.stdout).usable).toBe(true);
 const copy=await recovery.loadCopy(destination);expect(copy.save.revision).toBe(original.revision);expect(copy.tables.save_world_matches).toHaveLength(annualState.matches.length);expect(Object.keys(copy.tables).some(name=>/auth|credential|session/.test(name))).toBe(false);
 await admin.query("UPDATE saves SET save_schema_version=999 WHERE id=$1",[annual]);
 try{const failed=await recovery.copy(annual,`${destination}-incompatible`);expect(failed.usable).toBe(false);expect(failed.diagnostics[0]).toContain("UNSUPPORTED_SAVE_FORMAT");await expect(recovery.loadCopy(`${destination}-incompatible`)).rejects.toThrow("diagnóstico");expect((await admin.query("SELECT save_schema_version FROM saves WHERE id=$1",[annual])).rows[0]?.save_schema_version).toBe(999);}
 finally{await admin.query("UPDATE saves SET save_schema_version=2 WHERE id=$1",[annual]);}
 await admin.query("UPDATE saves SET save_schema_version=1 WHERE id=$1",[annual]);
 try{expect((await recovery.copy(annual,`${destination}-legacy`)).transformations).toHaveLength(1);expect((await recovery.loadCopy(`${destination}-legacy`)).formatVersion).toBe(2);expect((await admin.query("SELECT save_schema_version FROM saves WHERE id=$1",[annual])).rows[0]?.save_schema_version).toBe(1);}
 finally{await admin.query("UPDATE saves SET save_schema_version=2 WHERE id=$1",[annual]);}
 const corruption=await admin.connect();
 try{
  await corruption.query("BEGIN");await corruption.query("UPDATE save_world_standings SET table_rows='[]'::jsonb WHERE account_id=$1 AND save_id=$2",[accountId,annual]);
  await expect(verifyAlignment(corruption,{accountId,saveId:annual})).rejects.toThrow("classificação");await corruption.query("ROLLBACK");
  await corruption.query("BEGIN");await corruption.query("UPDATE save_world_matches SET state='confirmed',home_goals=0,away_goals=0,result_origin='pre_entry_simulation_v1' WHERE account_id=$1 AND save_id=$2 AND state='scheduled'",[accountId,annual]);
  await expect(verifyAlignment(corruption,{accountId,saveId:annual})).rejects.toThrow("data de entrada");await corruption.query("ROLLBACK");
 }finally{await corruption.query("ROLLBACK");corruption.release();}
 expect((await admin.query("SELECT name,revision::text,(SELECT count(*) FROM account_save_slots WHERE account_id=$1) slots FROM saves WHERE id=$2",[accountId,annual])).rows[0]).toEqual(original);
 expect(await snapshot(annual)).toEqual(annualState);
 console.info("TASK013_RECOVERY: CLI copy usable, shared loader passed, legacy transformed only in copy, unknown format diagnostic, original revision/world/slots preserved.");
},120000);

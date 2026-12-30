import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { SaveContext } from "../../src/modules/save-context/domain/model.js";
import type { PostgresQueryExecutor } from "../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";

/** Stored JSONB bytes, not a second implementation of health or discipline rules. */
export async function readC20StateDigests(pool:PostgresQueryExecutor,scope:SaveContext){
  return (await pool.query(`SELECT
    (SELECT jsonb_build_object('count',count(*),'sha256',encode(sha256(convert_to(COALESCE(string_agg(person_id::text||':'||state::text,E'\\n' ORDER BY person_id),''),'UTF8')),'hex')) FROM save_player_health WHERE account_id=$1 AND save_id=$2) AS health,
    (SELECT jsonb_build_object('count',count(*),'sha256',encode(sha256(convert_to(COALESCE(string_agg(competition_id||':'||edition_id||':'||occurrence_id||':'||state::text,E'\\n' ORDER BY competition_id,edition_id,occurrence_id),''),'UTF8')),'hex')) FROM save_player_discipline WHERE account_id=$1 AND save_id=$2) AS discipline,
    (SELECT jsonb_build_object('count',count(*),'sha256',encode(sha256(convert_to(COALESCE(string_agg(competition_id||':'||edition_id||':'||match_id||':'||attempt_id||':'||payload_hash,E'\\n' ORDER BY competition_id,edition_id,match_id),''),'UTF8')),'hex')) FROM save_player_effect_batches WHERE account_id=$1 AND save_id=$2) AS batches`,[scope.accountId,scope.saveId])).rows[0]!;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [profilePath,label,output]=process.argv.slice(2);assert(profilePath&&label&&output&&!existsSync(output)&&!existsSync('.env'));
  assert(profilePath.endsWith('.private.json')&&resolve(profilePath).replaceAll('\\','/').toLowerCase().startsWith('c:/w/t030-runs/'));
  const profile=JSON.parse(readFileSync(profilePath,'utf8')) as {port:string;systemId:string;cases:{sample:number;seedSample?:number;target:SaveContext}[]};
  assert.equal(profile.port,'55478');assert.equal(profile.systemId,'7725132425213907052');const item=profile.cases.find(row=>row.sample===Number(label));assert(item);
  const url=new URL(process.env.TEST_MIGRATOR_DATABASE_URL!);assert.equal(url.host,'127.0.0.1:55478');url.searchParams.set('options','-c default_transaction_read_only=on');
  const pool=createPostgresPool(url.toString(),1);
  try{const digests=await readC20StateDigests(pool,item.target);writeFileSync(output,JSON.stringify({kind:'read-only canonical stored state reference',caseLabel:item.sample,seedSample:item.seedSample??item.sample,scope:item.target,digests},null,2)+'\n',{flag:'wx'});console.info(JSON.stringify(digests));}
  finally{await pool.end();}
}

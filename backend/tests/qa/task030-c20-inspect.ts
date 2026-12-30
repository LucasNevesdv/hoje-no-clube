import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readC20Profile } from "./task030-c20-adapter.js";
const [profilePath,output]=process.argv.slice(2);assert(profilePath&&output&&!existsSync(output)&&!existsSync(".env"));
const profile=readC20Profile(profilePath);
const url=new URL(process.env.TEST_MIGRATOR_DATABASE_URL!);assert.equal(url.host,"127.0.0.1:55478");
const pool=createPostgresPool(url.toString(),1);
try {
  const scopes=new Map([...profile.cases.flatMap(item=>[item.source,item.finance,item.target]),...(profile.archivedScopes??[])].map(scope=>[scope.saveId,scope]));
  const rows=[];
  for(const scope of scopes.values()) rows.push({scope,...(await pool.query(`SELECT world_date::text,revision::text,
    (SELECT count(*)::int FROM save_player_health WHERE account_id=$1 AND save_id=$2) AS health,
    (SELECT min(state->>'assessedOn') FROM save_player_health WHERE account_id=$1 AND save_id=$2) AS assessed_min,
    (SELECT max(state->>'assessedOn') FROM save_player_health WHERE account_id=$1 AND save_id=$2) AS assessed_max,
    (SELECT count(*)::int FROM save_player_discipline WHERE account_id=$1 AND save_id=$2) AS discipline,
    (SELECT count(*)::int FROM save_player_effect_batches WHERE account_id=$1 AND save_id=$2) AS batches,
    (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type='player-consequences.apply') AS commands
    FROM saves WHERE account_id=$1 AND id=$2`,[scope.accountId,scope.saveId])).rows[0]});
  const projection=(await pool.query("SELECT (SELECT count(*)::int FROM qa_task029_day_v2.scope) AS scopes,(SELECT count(*)::int FROM qa_task029_day_v2.published) AS published")).rows[0];
  writeFileSync(output,JSON.stringify({kind:"read-only inventory after failed C20 diagnostic",rows,projection},null,2)+"\n",{flag:"wx"});
  console.info(JSON.stringify({scopes:rows.length,projection}));
}finally{await pool.end();}

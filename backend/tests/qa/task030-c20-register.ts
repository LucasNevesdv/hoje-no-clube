import assert from "node:assert/strict";
import { existsSync,readFileSync,writeFileSync } from "node:fs";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { PostgresPlayerConsequenceStore } from "../../src/modules/player-health/infrastructure/postgres-player-consequences.js";
import { assertC20PrivatePath,assertCompatibleC20Snapshots,readC20Profile } from "./task030-c20-adapter.js";
import { c20SnapshotClubDigests } from "./task030-c20-profile-digest.js";
const [input,output]=process.argv.slice(2);assert(input&&output&&!existsSync(output)&&!existsSync('.env'));assertC20PrivatePath(output);
const profile=readC20Profile(input),raw=JSON.parse(readFileSync(input,'utf8'));
const url=new URL(process.env.TEST_MIGRATOR_DATABASE_URL!);assert.equal(url.host,'127.0.0.1:55478');url.searchParams.set('options','-c default_transaction_read_only=on');
const pool=createPostgresPool(url.toString(),1);
try{
 const clubs=(await pool.query<{id:string}>('SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id',[profile.catalog])).rows.map(row=>row.id);assert.equal(clubs.length,3326);
 const store=new PostgresPlayerConsequenceStore(pool);
 for(const item of profile.cases){
  assert(item.preflight);
  const headers=await pool.query<{id:string;revision:string;world_date:string}>('SELECT id::text,revision::text,world_date::text FROM saves WHERE id=ANY($1::uuid[])',[[item.source.saveId,item.target.saveId]]);
  assert.equal(headers.rows.find(row=>row.id===item.source.saveId)?.revision,item.preflight.sourceRevision);assert.equal(headers.rows.find(row=>row.id===item.target.saveId)?.revision,item.preflight.targetRevision);
  for(const header of headers.rows)assert.equal(header.world_date,item.preflight.worldDate);
  const source=await store.readMany(item.source,{personIds:[],clubIds:clubs}),target=await store.readMany(item.target,{personIds:[],clubIds:clubs});
  assertCompatibleC20Snapshots(source,target);assert.deepEqual(source.origin,item.preflight.sourceOrigin);assert.deepEqual(target.origin,item.preflight.targetOrigin);
  const digests=c20SnapshotClubDigests(source);assert.deepEqual(c20SnapshotClubDigests(target),digests);
  if(item.preflight.clubDigests)assert.deepEqual(digests,item.preflight.clubDigests,'Registered structural preflight changed after incremental migration');
  raw.cases.find((row:{sample:number})=>row.sample===item.sample).preflight.clubDigests=digests;
 }
 writeFileSync(output,JSON.stringify(raw,null,2)+'\n',{flag:'wx',mode:0o600});console.info(JSON.stringify({cases:profile.cases.length,registeredClubs:clubs.length,readOnly:true}));
}finally{await pool.end();}

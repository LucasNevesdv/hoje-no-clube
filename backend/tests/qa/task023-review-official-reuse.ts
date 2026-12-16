import{strict as assert}from'node:assert';import{readFile,writeFile}from'node:fs/promises';import{performance}from'node:perf_hooks';import pg from'pg';import{PostgresWorldBasePreparation}from'../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js';
assert.equal(process.version,'v26.14.0');assert.equal(process.env.QA_TASK023_WRITE_AUTH,'isolated-5435');for(const k of['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[k]!);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5435');assert.equal(u.pathname,'/gestor_futebol_test');}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16',prepared=JSON.parse(await readFile(`${path}/qa-official-preparation.json`,'utf8'));assert(!prepared.failure);const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL});
try{
 const counts=async()=>(await pool.query(`SELECT
  (SELECT count(*)::int FROM catalog_world_base_versions WHERE source_sha256=$1) AS versions,
  (SELECT count(*)::int FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=$2) AS players,
  (SELECT count(*)::int FROM catalog_world_club_base WHERE source_sha256=$1 AND projection_version=$2) AS clubs,
  (SELECT count(*)::int FROM catalog_world_calendar_templates WHERE source_sha256=$1 AND projection_version=$2) AS calendars,
  (SELECT count(*)::int FROM catalog_world_edition_templates WHERE source_sha256=$1 AND projection_version=$2) AS editions,
  (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1 AND projection_version=$2) AS matches`,[prepared.sourceSha256,prepared.prepared.projectionVersion])).rows[0];
 const before=await counts(),start=performance.now(),result=await new PostgresWorldBasePreparation(pool).prepare(prepared.sourceSha256),elapsedMs=performance.now()-start,after=await counts();assert.equal(result.reused,true);assert.equal(result.projectionVersion,prepared.prepared.projectionVersion);assert.deepEqual(after,before);
 let records:unknown[]=[];try{records=JSON.parse(await readFile(`${path}/qa-official-reuse.json`,'utf8'));}catch(error){if(!(error instanceof Error&&'code'in error&&error.code==='ENOENT'))throw error;}
 const sample={phase:process.env.QA_REUSE_PHASE??'unspecified',nodeVersion:process.version,elapsedMs,concurrentRootGates:true,result,countsBefore:before,countsAfter:after};records.push(sample);await writeFile(`${path}/qa-official-reuse.json`,JSON.stringify(records,null,2));console.log(JSON.stringify(sample));
}finally{await pool.end();}

import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {URL} from 'node:url';
const {Pool}=createRequire(resolve('package.json'))('pg');
const [output]=process.argv.slice(2);assert(output&&!existsSync(output)&&!existsSync('.env'));
for(const key of ['DATABASE_ADMIN_URL','TEST_MIGRATOR_DATABASE_URL'])assert.equal(new URL(process.env[key]).host,'127.0.0.1:55478');
const hash=s=>createHash('sha256').update(s).digest('hex');
const admin=new Pool({connectionString:process.env.DATABASE_ADMIN_URL,max:1});
try{const r=(await admin.query("SELECT (SELECT system_identifier::text FROM pg_control_system()) AS id,current_setting('data_directory') AS path")).rows[0];assert.deepEqual(r,{id:'7725132425213907052',path:'C:/w/t030-runs/pg55478/data'});}finally{await admin.end();}
const pool=new Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1}),client=await pool.connect();
const migration=readFileSync('backend/migrations/0090_strict_player_consequences.sql','utf8');
const original= migration.slice(migration.indexOf('CREATE FUNCTION valid_player_health_state'),migration.indexOf('CREATE FUNCTION valid_player_discipline_state')).trim();
assert(original.endsWith('END $$;'));
const reference=original.replace('CREATE FUNCTION valid_player_health_state','CREATE FUNCTION pg_temp.qa_t030_reference90');
const fn=async()=>(await client.query("SELECT p.proname,pg_get_userbyid(p.proowner) AS owner,p.proacl::text AS acl,p.proconfig,encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') AS definition_sha256 FROM pg_proc p WHERE p.oid='public.valid_player_health_state(jsonb)'::regprocedure")).rows[0];
const data=async()=>(await client.query("SELECT count(*)::int AS count,encode(sha256(convert_to(COALESCE(string_agg(account_id::text||':'||save_id::text||':'||person_id::text||':'||state::text,E'\\n' ORDER BY account_id,save_id,person_id),''),'UTF8')),'hex') AS sha256 FROM public.save_player_health")).rows[0];
const report={kind:'independent small counterexamples: PUBLIC93 vs literal TEMP90; no timing claim',cases:[],referenceSqlSha256:hash(original)};
let active=false;
try{
 const db=(await client.query("SELECT current_database() AS db,current_user,pg_get_userbyid(datdba) AS owner,shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()")).rows[0];
 assert.deepEqual(db,{db:'gestor_futebol_test',current_user:'futebas_migrator',owner:'futebas_migrator',marker:'futebas:task-004:test'});
 const registry=(await client.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;assert.equal(registry.length,93);assert.equal(registry.at(-1).checksum,'b37d1f2a5d72423e784db7200b8d4c21b31dddf66edae25d5c232a51a4d045bb');
 report.beforeFunction=await fn();report.beforeData=await data();
 await client.query('BEGIN');active=true;
 await client.query('CREATE TEMP TABLE pg_temp.qa_t030_reference_guard(n integer) ON COMMIT DROP');await client.query(reference);
 const scope=(await client.query("SELECT pronamespace=pg_my_temp_schema() AS temp,pg_get_userbyid(proowner)=session_user AS owner FROM pg_proc WHERE oid='pg_temp.qa_t030_reference90(jsonb)'::regprocedure")).rows[0];assert.deepEqual(scope,{temp:true,owner:true});
 const base={schemaVersion:1,personId:'qa-independent-93',conditionBps:10000,assessedOn:'2028-02-29',loadBuckets:[],injury:null,revision:1};
 const corpus=[{id:'SQL NULL',raw:null},{id:'JSON null',raw:'null'},
 {id:'valid empty buckets',raw:JSON.stringify(base)},
 {id:'valid leap bucket',raw:JSON.stringify({...base,loadBuckets:[{date:'2028-02-29',load:100000}]})},
 {id:'invalid century leap',raw:JSON.stringify({...base,assessedOn:'1900-02-29'})},
 {id:'duplicate buckets',raw:JSON.stringify({...base,loadBuckets:[{date:base.assessedOn,load:0},{date:base.assessedOn,load:1}]})}];
 for(const [id,token]of [['extensive integral scale','1.'+'0'.repeat(4096)],['fraction beyond JS precision','1.'+'0'.repeat(4095)+'1'],['huge numeric range','1e1000'],['parse numeric overflow','1e1000000'],['numeric exponent integral','1e4']])corpus.push({id,raw:JSON.stringify({...base,conditionBps:'QA_NUMBER'}).replace('"QA_NUMBER"',token)});
 async function classify(name,raw){await client.query('SAVEPOINT qa_t030_case');let r;try{const v=(await client.query(`SELECT ${name}($1::jsonb) AS result`,[raw])).rows[0].result;r={kind:v===null?'null':String(v)};}catch(e){await client.query('ROLLBACK TO SAVEPOINT qa_t030_case');r={kind:'exception',code:e.code};}await client.query('RELEASE SAVEPOINT qa_t030_case');return r;}
 for(const c of corpus){const a=await classify('pg_temp.qa_t030_reference90',c.raw),b=await classify('public.valid_player_health_state',c.raw);report.cases.push({id:c.id,raw:c.raw,reference:a,public93:b,equal:JSON.stringify(a)===JSON.stringify(b)});}
 report.mismatches=report.cases.filter(c=>!c.equal).length;assert.equal(report.mismatches,0);report.status='passed';
}catch(e){report.status='failed';report.error={name:e.name,code:e.code,message:e.message};process.exitCode=1;}
finally{
 if(active){await client.query('ROLLBACK');report.rollback=true;}
 report.afterFunction=await fn();report.afterData=await data();assert.deepEqual(report.afterFunction,report.beforeFunction);assert.deepEqual(report.afterData,report.beforeData);
 report.tempAbsent=(await client.query("SELECT to_regprocedure('pg_temp.qa_t030_reference90(jsonb)') IS NULL AS absent")).rows[0].absent;assert(report.tempAbsent);
 client.release();await pool.end();writeFileSync(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,cases:report.cases.length,mismatches:report.mismatches,rollback:report.rollback,tempAbsent:report.tempAbsent,error:report.error}));
}

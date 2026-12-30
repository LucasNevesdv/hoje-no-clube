import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { URL } from 'node:url';
const { Pool } = createRequire(resolve('package.json'))('pg');
const [profilePath, output] = process.argv.slice(2);
assert(profilePath?.endsWith('.private.json') && output && !existsSync(output) && !existsSync('.env'));
assert(resolve(profilePath).replaceAll('\\','/').toLowerCase().startsWith('c:/w/t030-runs/'));
const profile=JSON.parse(readFileSync(profilePath,'utf8')),source=profile.cases.find(item=>item.sample===2)?.target;
assert(source);
for(const key of ['DATABASE_ADMIN_URL','TEST_MIGRATOR_DATABASE_URL'])assert.equal(new URL(process.env[key]).host,'127.0.0.1:55478');
const admin=new Pool({connectionString:process.env.DATABASE_ADMIN_URL,max:1});
let identity;
try{identity=(await admin.query("SELECT current_setting('data_directory') AS directory,inet_server_port() AS port,(SELECT system_identifier::text FROM pg_control_system()) AS id")).rows[0];
 assert.deepEqual(identity,{directory:'C:/w/t030-runs/pg55478/data',port:55478,id:'7725132425213907052'});
}finally{await admin.end();}
const pool=new Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const client=await pool.connect();
const fingerprint=async()=> (await client.query(`SELECT count(*)::int AS count,encode(sha256(convert_to(COALESCE(string_agg(person_id::text||':'||state::text,E'\\n' ORDER BY person_id),''),'UTF8')),'hex') AS sha256
 FROM public.save_player_health WHERE account_id=$1 AND save_id=$2`,[source.accountId,source.saveId])).rows[0];
const report={kind:'temporary-only health CHECK/FK microprofile; no simulation or new career',identity,source,order:['A-full','B-without-strict-check','C-without-temp-FK','A-repeat'],plans:[],status:'running',
 fkLocality:'TEMP parent containing exactly the real public source save key, not the locality/WAL of the permanent parent',previousAttempt:'attempt1.json: PostgreSQL42P16 for TEMP to permanent FK; no measurement'};
let active=false,step='preflight';
async function assertTemp(name='qa_t030_health_micro'){
 assert(['qa_t030_health_micro','qa_t030_save_parent'].includes(name));
 const row=(await client.query("SELECT c.relpersistence,c.relnamespace=pg_my_temp_schema() AS own_namespace,pg_get_userbyid(c.relowner)=session_user AS own_owner,c.relname FROM pg_class c WHERE c.oid=$1::regclass",['pg_temp.'+name])).rows[0];
 assert.deepEqual(row,{relpersistence:'t',own_namespace:true,own_owner:true,relname:name});return row;
}
const strict='player_health_state_complete';
async function measure(label){
 await assertTemp();
 await assertTemp('qa_t030_save_parent');
 await client.query('TRUNCATE TABLE pg_temp.qa_t030_health_micro');
 const plan=(await client.query(`EXPLAIN (ANALYZE,BUFFERS,WAL,FORMAT JSON) INSERT INTO pg_temp.qa_t030_health_micro(account_id,save_id,person_id,revision,state)
  SELECT account_id,save_id,person_id,revision,state FROM public.save_player_health WHERE account_id=$1 AND save_id=$2`,[source.accountId,source.saveId])).rows[0]['QUERY PLAN'][0];
 const count=(await client.query('SELECT count(*)::int AS n FROM pg_temp.qa_t030_health_micro')).rows[0].n;assert.equal(count,11000);
 report.plans.push({label,rows:count,plan});
}
try{
 report.database=(await client.query("SELECT current_database() AS database,current_user,session_user,pg_get_userbyid(datdba) AS owner,shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()")).rows[0];
 assert.deepEqual(report.database,{database:'gestor_futebol_test',current_user:'futebas_migrator',session_user:'futebas_migrator',owner:'futebas_migrator',marker:'futebas:task-004:test'});
 report.migrations=(await client.query('SELECT version,checksum FROM public.schema_migrations ORDER BY version')).rows;assert.equal(report.migrations.length,92);
 const sqlRoot='C:/w/t30sql26/backend/migrations';
 const hashes=new Map(readdirSync(sqlRoot).filter(name=>name.endsWith('.sql')).map(name=>[name.slice(0,-4),createHash('sha256').update(readFileSync(sqlRoot+'/'+name)).digest('hex')]));
 for(const migration of report.migrations)assert.equal(migration.checksum,hashes.get(migration.version));
 report.before=await fingerprint();assert.equal(report.before.count,11000);
 await client.query('BEGIN');active=true;
 step='create-temp';
 await client.query('CREATE TEMP TABLE pg_temp.qa_t030_health_micro (LIKE public.save_player_health INCLUDING ALL) ON COMMIT DROP');
 report.tempIdentity=await assertTemp();
 report.copiedConstraints=(await client.query("SELECT conname,contype,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='pg_temp.qa_t030_health_micro'::regclass ORDER BY conname")).rows;
 assert(report.copiedConstraints.some(c=>c.conname===strict));
 assert(!report.copiedConstraints.some(c=>c.contype==='f'));
 step='create-temp-parent-from-real-save';
 await client.query('CREATE TEMP TABLE pg_temp.qa_t030_save_parent(account_id uuid NOT NULL,id uuid NOT NULL,PRIMARY KEY(account_id,id)) ON COMMIT DROP');
 report.parentIdentity=await assertTemp('qa_t030_save_parent');
 await client.query('INSERT INTO pg_temp.qa_t030_save_parent(account_id,id) SELECT account_id,id FROM public.saves WHERE account_id=$1 AND id=$2',[source.accountId,source.saveId]);
 const parent=(await client.query('SELECT account_id::text,id::text FROM pg_temp.qa_t030_save_parent')).rows;
 assert.deepEqual(parent,[{account_id:source.accountId,id:source.saveId}]);report.parentRows=parent.length;
 step='add-temp-FK-to-temp-real-key';
 await client.query('ALTER TABLE pg_temp.qa_t030_health_micro ADD CONSTRAINT qa_t030_health_micro_save_fk FOREIGN KEY(account_id,save_id) REFERENCES pg_temp.qa_t030_save_parent(account_id,id) ON DELETE CASCADE');
 step='A-full';await measure(step);
 await assertTemp();await client.query('ALTER TABLE pg_temp.qa_t030_health_micro DROP CONSTRAINT player_health_state_complete');
 step='B-without-strict-check';await measure(step);
 await assertTemp();await client.query('ALTER TABLE pg_temp.qa_t030_health_micro ADD CONSTRAINT player_health_state_complete CHECK(public.valid_player_health_state(state) IS TRUE)');
 await client.query('ALTER TABLE pg_temp.qa_t030_health_micro DROP CONSTRAINT qa_t030_health_micro_save_fk');
 step='C-without-temp-FK';await measure(step);
 await assertTemp();await assertTemp('qa_t030_save_parent');await client.query('ALTER TABLE pg_temp.qa_t030_health_micro ADD CONSTRAINT qa_t030_health_micro_save_fk FOREIGN KEY(account_id,save_id) REFERENCES pg_temp.qa_t030_save_parent(account_id,id) ON DELETE CASCADE');
 step='A-repeat';await measure(step);
 report.status='completed';
}catch(error){report.status='blocked';report.failure={step,name:error.name,code:error.code,message:error.message};process.exitCode=1;
}finally{
 if(active){await client.query('ROLLBACK');report.rollback=true;}
 report.after=await fingerprint();assert.deepEqual(report.after,report.before);
 report.sourcePreserved=true;
 report.tempAbsent=(await client.query("SELECT to_regclass('pg_temp.qa_t030_health_micro') IS NULL AS absent")).rows[0].absent;assert(report.tempAbsent);
 report.parentAbsent=(await client.query("SELECT to_regclass('pg_temp.qa_t030_save_parent') IS NULL AS absent")).rows[0].absent;assert(report.parentAbsent);
 client.release();await pool.end();
 report.limits='TEMP omits normal WAL/I/O; server execution and trigger times do not equal the previous 397–455 ms client observation. No public DML/DDL or settings were issued.';
 mkdirSync(resolve(output,'..'),{recursive:true});writeFileSync(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({status:report.status,failure:report.failure,plans:report.plans.length,rollback:report.rollback,sourcePreserved:report.sourcePreserved,tempAbsent:report.tempAbsent}));
}

import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import {Buffer} from 'node:buffer';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {URL} from 'node:url';
import {PostgresPlayerConsequenceStore} from '../../src/modules/player-health/infrastructure/postgres-player-consequences.js';
import {PostgresWorldStateReader} from '../../src/modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.js';
const {Pool}=createRequire(resolve('package.json'))('pg');
const [profilePath,directory]=process.argv.slice(2);assert(profilePath&&directory&&!existsSync(directory+'/result.json')&&!existsSync('.env'));
const profile=JSON.parse(readFileSync(profilePath,'utf8')),item=profile.cases.find(c=>c.sample===5);assert(item?.seedSample===2);
for(const key of ['DATABASE_ADMIN_URL','TEST_MIGRATOR_DATABASE_URL'])assert.equal(new URL(process.env[key]).host,'127.0.0.1:55478');
mkdirSync(directory,{recursive:true});const hash=s=>createHash('sha256').update(s).digest('hex');
const admin=new Pool({connectionString:process.env.DATABASE_ADMIN_URL,max:1});
try{const r=(await admin.query("SELECT (SELECT system_identifier::text FROM pg_control_system()) AS id,current_setting('data_directory') AS path")).rows[0];assert.deepEqual(r,{id:'7725132425213907052',path:'C:/w/t030-runs/pg55478/data'});}finally{await admin.end();}
const pool=new Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1}),client=await pool.connect();
const proof={sourceSha:'1871dc16a1d27f05793ca915de245f847691d427',node:process.version,scope:item.target,hypotheses:['OR/UNION identity selection may scan broad candidate sets','contract scope may estimate or visit far more candidates than the 11000 returned','server execution and client parse/transport must be distinguished'],queries:[]};
const fingerprint=async()=>(await client.query("SELECT revision::text,world_date::text,(SELECT encode(sha256(convert_to(string_agg(person_id::text||':'||state::text,E'\\n' ORDER BY person_id),'UTF8')),'hex') FROM save_player_health WHERE account_id=$1 AND save_id=$2) AS health_sha,(SELECT count(*)::int FROM save_player_effect_batches WHERE account_id=$1 AND save_id=$2) AS origins FROM saves WHERE account_id=$1 AND id=$2",[item.target.accountId,item.target.saveId])).rows[0];
let active=false;
try{
 const db=(await client.query("SELECT current_database() AS db,current_user,pg_get_userbyid(datdba) AS owner,shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()")).rows[0];assert.deepEqual(db,{db:'gestor_futebol_test',current_user:'futebas_migrator',owner:'futebas_migrator',marker:'futebas:task-004:test'});
 const migrations=(await client.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;assert.equal(migrations.length,93);assert.equal(migrations.at(-1).checksum,'b37d1f2a5d72423e784db7200b8d4c21b31dddf66edae25d5c232a51a4d045bb');
 proof.before=await fingerprint();await client.query('BEGIN READ ONLY');active=true;assert.equal((await client.query('SHOW transaction_read_only')).rows[0].transaction_read_only,'on');
 const batches=(await client.query(`SELECT b.payload FROM save_player_effect_batches b JOIN events e ON(e.account_id,e.save_id)=(b.account_id,b.save_id)
 AND e.event_type='player-consequences.applied' AND e.payload->>'competitionId'=b.competition_id AND e.payload->>'editionId'=b.edition_id AND e.payload->>'matchId'=b.match_id
 WHERE b.account_id=$1 AND b.save_id=$2 ORDER BY e.aggregate_revision,e.event_index`,[item.target.accountId,item.target.saveId])).rows.map(r=>r.payload);assert.equal(batches.length,500);
 const people=[...new Set(batches.flatMap(b=>b.health.map(h=>h.state.personId)))],occurrences=[...new Set(batches.flatMap(b=>b.discipline.map(d=>d.state.occurrenceId)))];assert.equal(people.length,11000);assert.equal(occurrences.length,1459);
 proof.input={matches:batches.length,people:people.length,occurrences:occurrences.length,peopleSha256:hash(JSON.stringify(people)),occurrencesSha256:hash(JSON.stringify(occurrences)),ordering:'persisted events.aggregate_revision,event_index; first occurrence in the original batch lists'};
 const stop=new Error('capture only');let identity;
 const capture={async query(sql,values){assert(/^SELECT\b|^WITH\b/.test(sql.trim()));if(sql.startsWith('SELECT occurrence_id,person_id::text,club_id,initial_state FROM save_effective_player_identities')){identity={sql,values};throw stop;}return client.query(sql,values);}};
 await assert.rejects(new PostgresPlayerConsequenceStore(capture).readMany(item.target,{personIds:people,occurrenceIds:occurrences}),e=>e===stop);assert(identity);
 async function explain(label,sql,values){const started=performance.now();const plan=(await client.query('EXPLAIN(ANALYZE,BUFFERS,FORMAT JSON) '+sql,values)).rows[0]['QUERY PLAN'][0];const elapsedMs=performance.now()-started;
 const record={label,sqlSha256:hash(sql),paramsSha256:hash(JSON.stringify(values)),parameterCardinalities:values.map(v=>Array.isArray(v)?v.length:null),requestBytes:Buffer.byteLength(JSON.stringify([sql,values])),elapsedMs,plan};proof.queries.push(record);writeFileSync(directory+'/'+label+'.sql',sql+'\n',{flag:'wx'});return record;}
 await explain('identity',identity.sql,identity.values);
 const started=performance.now(),identities=(await client.query(identity.sql,identity.values)).rows;
 proof.identityMaterialization={elapsedMs:performance.now()-started,rows:identities.length,responseJsonBytes:Buffer.byteLength(JSON.stringify(identities))};assert.equal(identities.length,11000);
 const clubs=[...new Set(identities.flatMap(r=>r.club_id===null?[]:[r.club_id]))],ids=identities.map(r=>r.occurrence_id);proof.contractInput={clubs:clubs.length,occurrences:ids.length,occurrencesSha256:hash(JSON.stringify(ids))};
 let contractCaptured=false;
 const contractExecutor={async query(sql,values){assert(/^SELECT\b|^WITH\b/.test(sql.trim()));if(sql.trimStart().startsWith('SELECT base.occurrence_id,base.person_id::text,base.original_club_id,')){await explain('contract',sql,values);contractCaptured=true;throw stop;}return client.query(sql,values);}};
 await assert.rejects(new PostgresWorldStateReader(contractExecutor).getContractMembershipData(item.target,clubs,ids),e=>e===stop);assert(contractCaptured);
 proof.status='completed';
}catch(e){proof.status='failed';proof.error={name:e.name,code:e.code,message:e.message};process.exitCode=1;}
finally{if(active){await client.query('ROLLBACK');proof.rollback=true;}proof.after=await fingerprint();assert.deepEqual(proof.after,proof.before);client.release();await pool.end();writeFileSync(directory+'/result.json',JSON.stringify(proof,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:proof.status,input:proof.input,contractInput:proof.contractInput,identityMaterialization:proof.identityMaterialization,queries:proof.queries.map(q=>({label:q.label,serverMs:q.plan['Execution Time'],clientMs:q.elapsedMs,rows:q.plan.Plan['Actual Rows'],planRows:q.plan.Plan['Plan Rows']})),preserved:true,error:proof.error}));}

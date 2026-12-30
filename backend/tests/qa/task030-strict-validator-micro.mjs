import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { URL } from 'node:url';
const { Pool }=createRequire(resolve('package.json'))('pg');
const [profilePath,directoryArg]=process.argv.slice(2),directory=resolve(directoryArg??'');
assert(profilePath?.endsWith('.private.json')&&directoryArg&&!existsSync('.env'));
assert(resolve(profilePath).replaceAll('\\','/').toLowerCase().startsWith('c:/w/t030-runs/'));
assert(!existsSync(directory+'/result.json'));
const candidateSql=readFileSync(directory+'/candidate.sql','utf8');
assert(candidateSql.startsWith('CREATE FUNCTION pg_temp.qa_t030_valid_health_candidate'));
const source=JSON.parse(readFileSync(profilePath,'utf8')).cases.find(item=>item.sample===2)?.target;assert(source);
for(const key of ['DATABASE_ADMIN_URL','TEST_MIGRATOR_DATABASE_URL'])assert.equal(new URL(process.env[key]).host,'127.0.0.1:55478');
const hash=value=>createHash('sha256').update(value).digest('hex');
const report={hypothesis:'integer-index bucket traversal and one numeric/date extraction after guards, all predicates and EXCEPTION false retained',
 order:['A','B','B','A','A','B','B','A'],minimumExploratoryMedianReduction:0.10,candidateSha256:hash(candidateSql),source,
 node:process.version,status:'prepared',comparisons:[],plans:[]};
mkdirSync(directory,{recursive:true});writeFileSync(directory+'/preregistered.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'});
const admin=new Pool({connectionString:process.env.DATABASE_ADMIN_URL,max:1});
try{report.identity=(await admin.query("SELECT inet_server_port() AS port,(SELECT system_identifier::text FROM pg_control_system()) AS id,current_setting('data_directory') AS directory,current_setting('server_version') AS version")).rows[0];
 assert.equal(report.identity.port,55478);assert.equal(report.identity.id,'7725132425213907052');assert.equal(report.identity.directory,'C:/w/t030-runs/pg55478/data');
}finally{await admin.end();}
const pool=new Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1}),client=await pool.connect();let active=false;
const fingerprint=async()=>(await client.query(`SELECT count(*)::int AS count,encode(sha256(convert_to(COALESCE(string_agg(person_id::text||':'||state::text,E'\\n' ORDER BY person_id),''),'UTF8')),'hex') AS sha256
 FROM public.save_player_health WHERE account_id=$1 AND save_id=$2`,[source.accountId,source.saveId])).rows[0];
const definition=async()=>(await client.query("SELECT pg_get_functiondef('public.valid_player_health_state(jsonb)'::regprocedure) AS sql")).rows[0].sql;
try{
 report.database=(await client.query("SELECT current_database() AS database,current_user,session_user,pg_get_userbyid(datdba) AS owner,shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()")).rows[0];
 assert.deepEqual(report.database,{database:'gestor_futebol_test',current_user:'futebas_migrator',session_user:'futebas_migrator',owner:'futebas_migrator',marker:'futebas:task-004:test'});
 report.migrations=(await client.query('SELECT version,checksum FROM public.schema_migrations ORDER BY version')).rows;assert.equal(report.migrations.length,92);
 report.before=await fingerprint();assert.equal(report.before.count,11000);report.referenceSha256=hash(await definition());
 await client.query('BEGIN');active=true;
 await client.query('CREATE TEMP TABLE pg_temp.qa_t030_validator_scope_guard(n integer) ON COMMIT DROP');
 const anchor=(await client.query("SELECT relpersistence,relnamespace=pg_my_temp_schema() AS own_namespace,pg_get_userbyid(relowner)=session_user AS own_owner FROM pg_class WHERE oid='pg_temp.qa_t030_validator_scope_guard'::regclass")).rows[0];
 assert.deepEqual(anchor,{relpersistence:'t',own_namespace:true,own_owner:true});
 await client.query(candidateSql);
 report.functionIdentity=(await client.query("SELECT pronamespace=pg_my_temp_schema() AS own_namespace,pg_get_userbyid(proowner)=session_user AS own_owner,proname,provolatile FROM pg_proc WHERE oid='pg_temp.qa_t030_valid_health_candidate(jsonb)'::regprocedure")).rows[0];
 assert.deepEqual(report.functionIdentity,{own_namespace:true,own_owner:true,proname:'qa_t030_valid_health_candidate',provolatile:'i'});
 const actual=(await client.query(`WITH evaluated AS MATERIALIZED(SELECT public.valid_player_health_state(state) AS reference,pg_temp.qa_t030_valid_health_candidate(state) AS candidate FROM public.save_player_health WHERE account_id=$1 AND save_id=$2)
  SELECT count(*)::int AS count,count(*) FILTER(WHERE reference IS DISTINCT FROM candidate)::int AS mismatches,count(*) FILTER(WHERE reference IS TRUE)::int AS reference_true,count(*) FILTER(WHERE candidate IS TRUE)::int AS candidate_true FROM evaluated`,[source.accountId,source.saveId])).rows[0];
 report.realEquivalence=actual;assert.deepEqual(actual,{count:11000,mismatches:0,reference_true:11000,candidate_true:11000});
 const example=(await client.query("SELECT state FROM public.save_player_health WHERE account_id=$1 AND save_id=$2 AND state->'injury'='null'::jsonb LIMIT 1",[source.accountId,source.saveId])).rows[0].state;
 const base=globalThis.structuredClone(example);base.personId='qa-micro-person';base.loadBuckets=[];base.injury=null;
 const injured={...globalThis.structuredClone(base),injury:{injuryId:'qa-micro-injury',startedOn:base.assessedOn,diagnosis:'contusion',severity:'minor',forecastReturnOn:base.assessedOn,recoveryUnitsRemaining:1000,lastProgressOn:base.assessedOn}};
 const cases=[];
 const add=(id,value,sqlNull=false)=>cases.push({id,raw:sqlNull?null:JSON.stringify(value),sqlNull});
 const mutate=(id,path,value,template=base)=>{const copy=globalThis.structuredClone(template);let parent=copy;for(const key of path.slice(0,-1))parent=parent[key];parent[path.at(-1)]=value;add(id,copy);};
 add('sql-null',null,true);for(const [id,value]of Object.entries({json_null:null,array:[],text:'bad',number:0,boolean:true,valid:base,valid_injury:injured}))add(id,value);
 for(const key of Object.keys(base)){const copy=globalThis.structuredClone(base);delete copy[key];add('missing-'+key,copy);mutate('null-'+key,[key],null);mutate('wrong-object-'+key,[key],{});}
 for(const value of [0,2,'1',null])mutate('schema-'+JSON.stringify(value),['schemaVersion'],value);
 for(const value of ['', '  ', '\u00a0', 1, [], null])mutate('person-'+JSON.stringify(value),['personId'],value);
 for(const key of ['conditionBps','revision'])for(const value of [-1,0,1,0.5,9999.5,10000,10001,2147483647,2147483648,1e100,'1',null,[]])mutate(key+'-'+JSON.stringify(value),[key],value);
 for(const date of ['2024-02-29','2000-02-29','1900-02-28','2023-02-29','1900-02-29','2027-04-31','2027-2-03','2027-02-3','0001-01-01','0000-01-01','9999-12-31','infinity','-infinity','','2027-07-30T00:00:00Z'])mutate('assessed-'+date,['assessedOn'],date);
 for(const value of [null,{},0,'[]',[null],[[]],[{}],[{date:base.assessedOn,load:0}],[{date:base.assessedOn,load:1},{date:base.assessedOn,load:2}],[{date:'2027-08-01',load:1}],[{date:'2027-02-30',load:1}],[{date:'2024-02-29',load:1}]])mutate('buckets-'+JSON.stringify(value),['loadBuckets'],value);
 for(const value of [-1,0,1,100000,100001,0.5,1e100,'1',null,{},[]])mutate('load-'+JSON.stringify(value),['loadBuckets'],[{date:base.assessedOn,load:value}]);
 const many=Array.from({length:64},(_,i)=>({date:new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10),load:i}));mutate('many-buckets-ascending',['loadBuckets'],many);mutate('many-buckets-descending',['loadBuckets'],[...many].reverse());
 for(const value of [null,{},[],1,'bad'])mutate('injury-'+JSON.stringify(value),['injury'],value);
 for(const key of Object.keys(injured.injury)){const copy=globalThis.structuredClone(injured);delete copy.injury[key];add('injury-missing-'+key,copy);mutate('injury-null-'+key,['injury',key],null,injured);}
 for(const key of ['diagnosis','severity','injuryId'])for(const value of ['', 'unknown',1,{},[]])mutate('injury-'+key+'-'+JSON.stringify(value),['injury',key],value,injured);
 for(const value of [-1,0,1,3650000,3650001,0.5,1e100,'1',null])mutate('units-'+JSON.stringify(value),['injury','recoveryUnitsRemaining'],value,injured);
 for(const key of ['startedOn','forecastReturnOn','lastProgressOn'])for(const value of ['2027-02-30','2027-07-29','2027-07-31','infinity',0,[],{}])mutate('injury-date-'+key+'-'+JSON.stringify(value),['injury',key],value,injured);
 for(const [id,path,template]of [['huge-condition',['conditionBps'],base],['huge-revision',['revision'],base],['huge-load',['loadBuckets',0,'load'],{...base,loadBuckets:[{date:base.assessedOn,load:1}]}],['huge-units',['injury','recoveryUnitsRemaining'],injured]]){
  const copy=globalThis.structuredClone(template);let parent=copy;for(const key of path.slice(0,-1))parent=parent[key];parent[path.at(-1)]='QA_NUMERIC_MARKER';
  cases.push({id,raw:JSON.stringify(copy).replace('"QA_NUMERIC_MARKER"','1e1000'),sqlNull:false});
 }
 for(const raw of ['{','not-json','{"conditionBps":1e1000000}','{"personId":"\\u0000"}'])cases.push({id:'input-parse-'+cases.length,raw,sqlNull:false});
 writeFileSync(directory+'/corpus.json',JSON.stringify(cases,null,2)+'\n',{flag:'wx'});
 async function classify(fn,item){
  await client.query('SAVEPOINT qa_t030_validator_case');
  let result;
  try{const value=(await client.query(`SELECT ${fn}($1::jsonb) AS result`,[item.sqlNull?null:item.raw])).rows[0].result;result={kind:value===null?'null':String(value)};}
  catch(error){await client.query('ROLLBACK TO SAVEPOINT qa_t030_validator_case');result={kind:'exception',code:error.code};}
  await client.query('RELEASE SAVEPOINT qa_t030_validator_case');return result;
 }
 for(const item of cases){const reference=await classify('public.valid_player_health_state',item),candidate=await classify('pg_temp.qa_t030_valid_health_candidate',item);report.comparisons.push({id:item.id,reference,candidate,equal:JSON.stringify(reference)===JSON.stringify(candidate)});}
 report.corpusCount=cases.length;report.mismatches=report.comparisons.filter(row=>!row.equal);writeFileSync(directory+'/equivalence.json',JSON.stringify({real:actual,comparisons:report.comparisons,mismatches:report.mismatches},null,2)+'\n',{flag:'wx'});
 assert.equal(report.mismatches.length,0,'Candidate differs from public reference; benchmark aborted');
 for(const [index,arm]of report.order.entries()){
  const fn=arm==='A'?'public.valid_player_health_state':'pg_temp.qa_t030_valid_health_candidate';
  const plan=(await client.query(`EXPLAIN(ANALYZE,BUFFERS,WAL,FORMAT JSON) SELECT count(*) FILTER(WHERE ${fn}(state) IS TRUE) AS valid FROM public.save_player_health WHERE account_id=$1 AND save_id=$2`,[source.accountId,source.saveId])).rows[0]['QUERY PLAN'][0];
  report.plans.push({index,arm,plan});
 }
 report.status='completed';
}catch(error){report.status='failed';report.failure={name:error.name,code:error.code,message:error.message};process.exitCode=1;
}finally{
 if(active){await client.query('ROLLBACK');report.rollback=true;}
 report.after=await fingerprint();assert.deepEqual(report.after,report.before);assert.equal(hash(await definition()),report.referenceSha256);report.publicPreserved=true;
 report.functionAbsent=(await client.query("SELECT to_regprocedure('pg_temp.qa_t030_valid_health_candidate(jsonb)') IS NULL AS absent")).rows[0].absent;assert(report.functionAbsent);
 report.anchorAbsent=(await client.query("SELECT to_regclass('pg_temp.qa_t030_validator_scope_guard') IS NULL AS absent")).rows[0].absent;assert(report.anchorAbsent);
 client.release();await pool.end();writeFileSync(directory+'/result.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({status:report.status,real:report.realEquivalence,corpus:report.corpusCount,mismatches:report.mismatches?.length,plans:report.plans.map(row=>({arm:row.arm,ms:row.plan['Execution Time']})),rollback:report.rollback,publicPreserved:report.publicPreserved,functionAbsent:report.functionAbsent,failure:report.failure}));
}

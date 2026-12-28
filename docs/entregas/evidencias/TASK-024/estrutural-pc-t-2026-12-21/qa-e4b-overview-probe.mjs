/* global process */
import pg from 'pg';
import {writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw Error('unsafe-target');
const accountId='a719aca8-9fc7-4281-8e6e-74c05a886577',saveId='5eb67bd7-59d3-5b89-b16d-de3454602ea8',clubId='c_00190b8166af917c';
const db=new pg.Client({connectionString:u.toString()});let app;
const out={at:new Date().toISOString(),samples:[]};
try{
 await db.connect();
 const id=(await db.query(`SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 if(id.db!=='gestor_futebol_test'||id.port!==5433||id.cluster!=='7719575185206327136'||id.marker!=='futebas:task-004:test')throw Error('identity');
 out.identity=id;
 app=createBackendComposition('test');
 const sample=async(label)=>{const rows=(await db.query(`SELECT pid,state,wait_event_type,wait_event,round(extract(epoch from now()-query_start)::numeric,3) age_s,left(query,1800) query FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND state='active' ORDER BY query_start`)).rows;out.samples.push({label,at:new Date().toISOString(),rows});};
 const timers=[setTimeout(()=>void sample('5s'),5000),setTimeout(()=>void sample('15s'),15000)];
 const start=performance.now();
 try{const result=await app.financeApplication.overview({accountId,saveId},clubId,'month','full',1,25);out.elapsedMs=performance.now()-start;out.result={clubId:result?.clubId,entryCount:result?.entries?.length,total:result?.pagination?.total,groupIds:result?.entries?.map(x=>x.groupObligationId).filter(Boolean)};}
 catch(e){out.elapsedMs=performance.now()-start;out.failure={message:e.message,code:e.code};}
 finally{for(const timer of timers)clearTimeout(timer);}
}finally{await writeFile(new URL('./qa-e4b-overview-probe.json',import.meta.url),JSON.stringify(out,null,2)+'\n');if(app)await app.close();await db.end();}

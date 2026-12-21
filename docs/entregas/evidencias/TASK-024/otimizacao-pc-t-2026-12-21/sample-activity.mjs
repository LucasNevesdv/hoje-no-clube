/* global process, console, setTimeout */
import pg from 'pg';
import {writeFile} from 'node:fs/promises';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const counts=new Map();
const samples=[];
try{
 const {rows:[id]}=await pool.query(`SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`);
 if(id.db!=='gestor_futebol_test'||id.port!==5433||id.cluster!=='7719575185206327136')throw Error('QA identity mismatch');
 for(let i=0;i<60;i++){
  const {rows}=await pool.query(`SELECT state,wait_event_type,wait_event,query FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()`);
  for(const r of rows){
   const q=r.query??'';
   const tag=/save_finance_obligations/i.test(q)?'obligations':/save_finance_entries/i.test(q)?'ledger':/catalog_players/i.test(q)?'roster':/save_world_advance_jobs/i.test(q)?'world_job':/event_outbox/i.test(q)?'outbox':/save_finance_transactions/i.test(q)?'transactions':/BEGIN|COMMIT/i.test(q)?'transaction':/save_worlds/i.test(q)?'world':/events/i.test(q)?'events':'other';
   const key=[r.state??'unknown',r.wait_event_type??'CPU',r.wait_event??'-',tag].join('|');
   counts.set(key,(counts.get(key)??0)+1);
  }
  samples.push({at:new Date().toISOString(),sessions:rows.length});
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
 const output={identity:id,startedAt:samples[0]?.at,endedAt:samples.at(-1)?.at,samples:samples.length,distribution:[...counts].map(([key,n])=>({key,n})).sort((a,b)=>b.n-a.n)};
 await writeFile(process.argv[2],JSON.stringify(output,null,2)+'\n');
 console.log(JSON.stringify({samples:output.samples,top:output.distribution.slice(0,12)}));
}finally{await pool.end()}

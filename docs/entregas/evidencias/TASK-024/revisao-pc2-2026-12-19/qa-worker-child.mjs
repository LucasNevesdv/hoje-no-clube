import { expectedPort, expectedCluster } from './qa-guard.mjs';
import process from 'node:process';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';

const saveId=process.argv[2];
if(!/^[0-9a-f-]{36}$/.test(saveId))throw Error('invalid-save-id');
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
if(identity.db!=='gestor_futebol_test'||identity.role!=='futebas_migrator'||identity.port!==expectedPort||
 identity.cluster!==expectedCluster)throw Error('qa-cluster-identity-mismatch');
process.send?.({type:'ready'});
let running=false;
process.on('message',async message=>{
 if(running||!['partial','finish'].includes(message?.type))return;
 running=true;
 try{
  let result,steps=0;
  for(;steps<600;steps++){
   result=await app.worldAdvance.runStep(saveId);
   const row=(await db.query(`SELECT j.processing_date::text processing_date,j.cursor_date::text cursor_date,
    j.status,s.world_date::text world_date,
    (SELECT count(*)::int FROM save_finance_obligations o WHERE o.save_id=j.save_id AND o.account_id=j.account_id
      AND o.source_type='salary.player' AND o.due_date='2027-01-31' AND o.state='settled') january_settled
    FROM save_world_advance_jobs j JOIN saves s ON s.account_id=j.account_id AND s.id=j.save_id
    WHERE j.save_id=$1 ORDER BY j.created_at DESC LIMIT 1`,[saveId])).rows[0];
   if(message.type==='partial'&&row?.processing_date==='2027-01-31'&&
    row.world_date==='2027-01-30'&&row.january_settled>0){process.send?.({type:'partial',steps,row});return;}
   if(message.type==='finish'&&row?.status==='completed'){process.send?.({type:'finished',steps,row});return;}
   if(result.status==='diagnostic'||result.status==='manual_stop')throw Error(`unexpected-${result.status}`);
   if(!result.claimed)await delay(10);
  }
  throw Error('worker-step-budget-exhausted');
 }catch(error){process.send?.({type:'error',message:error?.message});}
 finally{running=false;}
});
process.on('disconnect',async()=>{await Promise.allSettled([app.close(),db.end()]);});

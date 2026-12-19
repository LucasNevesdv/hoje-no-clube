import {terminateChild,ensureChildrenExited} from './qa-child-lifecycle.mjs';
import {evidencePath} from './qa-artifacts.mjs';
import { expectedPort, expectedCluster } from './qa-guard.mjs';
import process from 'node:process';
import {fork} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {setTimeout,clearTimeout} from 'node:timers';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[],workers:[]};
const children=[];let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
function waitMessage(child,type){return new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>{child.off('message',listener);reject(Error(`timeout-${type}`));},60_000);
 function listener(message){if(message?.type==='error'||message?.type===type){clearTimeout(timer);child.off('message',listener);
  if(message.type==='error')reject(Error(message.message));else resolve(message);}}
 child.on('message',listener);
 });}
async function startWorker(saveId){const child=fork('docs/entregas/evidencias/TASK-024/revisao-pc2-2026-12-19/qa-worker-child.mjs',[saveId],{
 execArgv:['--import=tsx'],stdio:['ignore','pipe','pipe','ipc'],env:process.env});
 children.push(child);await waitMessage(child,'ready');return child;}
async function stopWorker(child){const exit=once(child,'exit');child.kill('SIGKILL');
 const [code,signal]=await exit;report.workers.push({code,signal});}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
  (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&
  identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&
  report.before.active===fixture&&report.before.official_players>=0,'qa-before',report.before);
 const login=`qa_concurrent_workers_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Concurrent Workers',
  catalogVersion:fixture,clubId:'fixture-club-northvale',slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const state=await app.worldAdvance.state(context);
 const requested=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),'2027-01-31');
 check(requested.job?.targetDate==='2027-01-31','job-requested',{target:requested.job?.targetDate});
 const first=await startWorker(context.saveId),second=await startWorker(context.saveId);
 const both=[waitMessage(first,'finished'),waitMessage(second,'finished')];
 first.send({type:'finish'});second.send({type:'finish'});
 report.finished=await Promise.all(both);
 const after=await app.worldAdvance.state(context);
 const money=(await db.query(`SELECT
  (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
    AND source_type='salary.player' AND due_date='2027-01-31' AND state='settled') settled,
  (SELECT count(DISTINCT settlement_transaction_id)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
    AND source_type='salary.player' AND due_date='2027-01-31') unique_settlements,
  (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions,
  (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2
    AND club_id='fixture-club-northvale' AND account_code='cash') cash_delta,
  (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type='world.advance-day') day_receipts`,
  [accountId,context.saveId])).rows[0];
 report.result={worldDate:after.worldDate,status:after.job?.status,jobId:after.job?.id,money};
 check(after.worldDate==='2027-01-31'&&after.job?.status==='completed'&&after.job?.id===requested.job.id&&
  money.settled===4&&money.unique_settlements===4&&money.transactions===4&&
  money.cash_delta==='-800000'&&money.day_receipts===30,
  'two-worker-processes-one-day-and-one-settlement-per-source',report.result);
 await Promise.all([stopWorker(first),stopWorker(second)]);
 check(report.workers.length===2&&report.workers.every(worker=>worker.signal==='SIGKILL'),
  'two-worker-processes-terminated',report.workers);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{const stops=await Promise.allSettled(children.map(child=>terminateChild(child)));
 report.workerCleanup=stops.map(result=>({status:result.status,...(result.status==='rejected'?{error:result.reason.message}:{})}));
 try{ensureChildrenExited(stops);
 if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&
   report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-concurrent-workers.json'),JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}

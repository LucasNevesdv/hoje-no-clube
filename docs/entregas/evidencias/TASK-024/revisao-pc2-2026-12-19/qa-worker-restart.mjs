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
async function state(context){return(await db.query(`SELECT s.world_date::text world_date,s.revision::text revision,
 j.cursor_date::text cursor_date,j.processing_date::text processing_date,j.status,j.id job_id,
 (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type='world.advance-day') day_receipts,
 (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
  AND source_type='salary.player' AND due_date='2027-01-31' AND state='settled') january_settled,
 (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions
 FROM saves s JOIN save_world_advance_jobs j ON j.account_id=s.account_id AND j.save_id=s.id
 WHERE s.account_id=$1 AND s.id=$2 ORDER BY j.created_at DESC LIMIT 1`,
 [context.accountId,context.saveId])).rows[0];}
function waitMessage(child,type,timeoutMs=30_000){return new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>{child.off('message',onMessage);reject(Error(`timeout-${type}`));},timeoutMs);
 function onMessage(message){if(message?.type==='error'){clearTimeout(timer);child.off('message',onMessage);reject(Error(message.message));}
  if(message?.type===type){clearTimeout(timer);child.off('message',onMessage);resolve(message);}}
 child.on('message',onMessage);
 });}
async function startWorker(saveId){const child=fork('docs/entregas/evidencias/TASK-024/revisao-pc2-2026-12-19/qa-worker-child.mjs',[saveId],{
 execArgv:['--import=tsx'],stdio:['ignore','pipe','pipe','ipc'],env:process.env});
 children.push(child);await waitMessage(child,'ready');return child;}
async function killWorker(child,label){const exit=once(child,'exit');child.kill('SIGKILL');
 const [code,signal]=await exit;report.workers.push({label,code,signal});
 check(child.exitCode!==null||child.signalCode!==null,`${label}-process-exited`,{code,signal});}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&
  identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&
  report.before.active===fixture&&report.before.official_players>=0,'qa-before',report.before);
 const login=`qa_worker_restart_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Worker Restart',
  catalogVersion:fixture,clubId:'fixture-club-northvale',slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const initial=await app.worldAdvance.state(context);
 const requested=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(initial.revision),'2027-02-02');
 check(requested.job?.targetDate==='2027-02-02','job-requested',{target:requested.job?.targetDate});
 report.accepted=await state(context);
 const beforeChild=await startWorker(context.saveId);
 await killWorker(beforeChild,'before-first-checkpoint');
 const afterBeforeKill=await state(context);report.afterBeforeKill=afterBeforeKill;
 check(JSON.stringify(afterBeforeKill)===JSON.stringify(report.accepted),
  'kill-before-step-keeps-job-and-world-unchanged',afterBeforeKill);
 const partialChild=await startWorker(context.saveId);
 const partialWait=waitMessage(partialChild,'partial',60_000);partialChild.send({type:'partial'});
 const partialMessage=await partialWait;report.partialMessage=partialMessage;
 const partial=await state(context);report.partial=partial;
 check(partial.world_date==='2027-01-30'&&partial.cursor_date==='2027-01-30'&&
  partial.processing_date==='2027-01-31'&&partial.january_settled===4&&partial.transactions===4,
  'checkpoint-after-finance-before-date-commit',partial);
 await killWorker(partialChild,'after-finance-checkpoint');
 const afterPartialKill=await state(context);
 check(JSON.stringify(afterPartialKill)===JSON.stringify(partial),
  'kill-after-checkpoint-preserves-partial-state',afterPartialKill);
 const resumeChild=await startWorker(context.saveId);
 const finishWait=waitMessage(resumeChild,'finished',60_000);resumeChild.send({type:'finish'});
 const finished=await finishWait;report.finishedMessage=finished;
 const final=await state(context);report.final=final;
 check(final.world_date==='2027-02-02'&&final.cursor_date==='2027-02-02'&&
  final.processing_date===null&&final.status==='completed'&&final.job_id===partial.job_id&&
  final.january_settled===4&&final.transactions===4&&final.day_receipts===32,
  'restart-resumes-same-job-without-duplicate-finance-or-days',final);
 await killWorker(resumeChild,'after-finish');
 const settlements=(await db.query(`SELECT count(*)::int n,min(settled_game_date)::text first_date,
  max(settled_game_date)::text last_date,count(DISTINCT settlement_transaction_id)::int unique_transactions
  FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='salary.player'
  AND due_date='2027-01-31'`,[accountId,context.saveId])).rows[0];
 report.settlements=settlements;
 check(settlements.n===4&&settlements.unique_transactions===4&&
  settlements.first_date==='2027-01-31'&&settlements.last_date==='2027-01-31',
  'salary-settlement-identities-and-dates-stable-after-process-restart',settlements);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{
 const stops=await Promise.allSettled(children.map(child=>terminateChild(child)));
 report.workerCleanup=stops.map(result=>({status:result.status,...(result.status==='rejected'?{error:result.reason.message}:{})}));
 try{ensureChildrenExited(stops);
 if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&
   report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-worker-restart.json'),JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}

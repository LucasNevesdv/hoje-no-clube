import {evidencePath} from './qa-artifacts.mjs';
import {expectedPort,expectedCluster} from './qa-guard.mjs';
import process from 'node:process';
import {setTimeout,clearTimeout} from 'node:timers';
import {randomUUID,randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
import {parseApiConfig} from '../../../../../backend/src/presentation/http/api-config.ts';
import {buildServer} from '../../../../../backend/src/presentation/http/server.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const origin='http://127.0.0.1:5187';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const server=buildServer(parseApiConfig({...process.env,API_LOG_LEVEL:'silent',AUTH_ALLOWED_ORIGIN:origin}),undefined,
  app.authApplication,app.savesApplication,undefined,undefined,undefined,app.financeApplication,app.worldAdvance);
const report={at:new Date().toISOString(),checks:[],cases:[]};
let accountId,activeBarrier;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return (await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
function pauseMethod(object,method){
 const original=object[method];let enter,release;
 const entered=new Promise(resolve=>{enter=resolve;}),held=new Promise(resolve=>{release=resolve;});
 object[method]=async (...args)=>{enter();await held;return original.apply(object,args);};
 return {entered,release:()=>release(),restore:()=>{object[method]=original;}};
}
async function readySave(slot){
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:`QA Race ${slot}`,catalogVersion:fixture,
  clubId:'fixture-club-northvale',slotNumber:slot});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready',`save-${slot}-ready`);
 return context;
}
async function row(context){return (await pool.query(`SELECT s.revision::text,s.manager_name,s.lifecycle_state,
  (SELECT count(*)::int FROM account_save_slots WHERE account_id=s.account_id AND save_id=s.id) slot_count,
  (SELECT count(*)::int FROM events WHERE account_id=s.account_id AND save_id=s.id AND event_type IN ('save.renamed','save.deleted')) writer_events,
  (SELECT count(*)::int FROM command_receipts WHERE account_id=s.account_id AND save_id=s.id AND command_type IN ('save.rename','save.delete')) writer_receipts,
  (SELECT count(*)::int FROM command_receipts WHERE account_id=s.account_id AND save_id=s.id AND command_type LIKE 'finance.%') finance_receipts,
  (SELECT count(*)::int FROM save_finance_entries WHERE account_id=s.account_id AND save_id=s.id) finance_entries,
  (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=s.account_id AND save_id=s.id AND state='settled') settled_obligations,
  (SELECT processing_date::text FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id LIMIT 1) processing_date
  FROM saves s WHERE s.account_id=$1 AND s.id=$2`,[context.accountId,context.saveId])).rows[0];}
async function race(context,application,method,httpMethod,path,payload,cookie){
 const before=await row(context),barrier=pauseMethod(application,method);activeBarrier=barrier;
 const request=server.inject({method:httpMethod,url:path,headers:{origin,cookie,'idempotency-key':randomUUID(),
  'content-type':'application/json'},payload:{expectedRevision:before.revision,...payload}});
 let watchdog;
 const entered=await Promise.race([barrier.entered.then(()=>true),request.then(()=>false),
  new Promise(resolve=>{watchdog=setTimeout(()=>resolve(false),10000);})]);
 clearTimeout(watchdog);
 check(entered,`${method}-handler-entered-after-prehandler`);
 const state=await app.worldAdvance.state(context);
 const job=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),'2027-01-03');
 check(Boolean(job.job),`${method}-job-created`);
 let partial;
 for(let i=0;i<30;i++){
  await app.worldAdvance.runStep(context.saveId);
  partial=await row(context);
  if(partial.processing_date==='2027-01-02')break;
 }
 check(partial.processing_date==='2027-01-02',`${method}-processing-flag`,partial);
 barrier.release();const response=await request;barrier.restore();activeBarrier=null;
 const after=await row(context);
 report.cases.push({method,before,partial,after,http:{status:response.statusCode,body:response.json()}});
 check(response.statusCode===409&&after.revision===partial.revision&&after.manager_name===partial.manager_name&&
  after.lifecycle_state===partial.lifecycle_state&&after.slot_count===partial.slot_count&&
  after.writer_events===partial.writer_events&&after.writer_receipts===partial.writer_receipts&&
  after.finance_receipts===partial.finance_receipts&&after.finance_entries===partial.finance_entries&&
  after.settled_obligations===partial.settled_obligations,
  `${method}-rejected-after-prehandler-before-handler`,report.cases.at(-1));
}
try{
 const identity=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&report.before.active===fixture&&report.before.official_players>=0,'qa-before',report.before);
 const login=`qa_http_race_${randomUUID().replaceAll('-','')}`,password=`${randomBytes(24).toString('base64url')}A7!`;
 await app.authApplication.createInitialAccount(login,password);
 accountId=(await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const loginResponse=await server.inject({method:'POST',url:'/auth/login',headers:{origin},payload:{login,password}});
 check(loginResponse.statusCode===200,'login',{http:loginResponse.statusCode});
 const cookie=String(loginResponse.headers['set-cookie']).split(';')[0];
 const rename=await readySave(1);
 await race(rename,app.savesApplication,'rename','PATCH',`/saves/${rename.saveId}`,{managerName:'QA Race Changed'},cookie);
 const deletion=await readySave(2);
 await race(deletion,app.savesApplication,'delete','DELETE',`/saves/${deletion.saveId}`,{confirm:true},cookie);
 const finance=await readySave(3);
 await app.financeApplication.createObligation(finance,randomUUID(),BigInt((await app.savesApplication.get(finance)).revision),{
  direction:'payable',clubId:'fixture-club-northvale',counterpartyType:'organization',counterpartyId:null,
  counterpartyName:'QA Race Vendor',beneficiaryId:'qa-race-vendor',beneficiaryName:'QA Race Vendor',category:'QA Race Payment',
  sourceType:'qa.task024.race',sourceId:'qa-race-payment',installmentNumber:1,amountCents:'100',dueDate:'2027-01-05',currency:'BRL'});
 await race(finance,app.financeApplication,'payCategory','POST',
  `/saves/${finance.saveId}/finance/clubs/fixture-club-northvale/obligations/pay-category`,{category:'QA Race Payment'},cookie);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{
 if(activeBarrier){activeBarrier.release();activeBarrier.restore();}
 try{if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);report.after=await counts();
  report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-http-interleaving.json'),JSON.stringify(report,null,2)+'\n');
 await server.close();await app.close();await pool.end();
}

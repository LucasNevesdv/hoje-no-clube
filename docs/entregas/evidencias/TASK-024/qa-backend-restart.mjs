import process from 'node:process';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout,clearTimeout} from 'node:timers';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[],servers:[]};
const children=[];let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
function waitReady(child){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('server-ready-timeout')),15_000);
 child.once('message',message=>{clearTimeout(timer);if(message?.type==='ready')resolve(message);else reject(Error('server-not-ready'));});});}
async function startServer(){const child=fork('docs/entregas/evidencias/TASK-024/qa-paused-server.mjs',[],{
 execArgv:['--import=tsx'],stdio:['ignore','pipe','pipe','ipc'],env:process.env});
 children.push(child);await waitReady(child);return child;}
async function stopServer(child){const exit=once(child,'exit');child.kill('SIGTERM');
 const [code,signal]=await exit;report.servers.push({code,signal});
 check(code===0||signal==='SIGTERM','server-process-stopped',{code,signal});}
async function api(method,path,cookie,body,key){const headers={'content-type':'application/json',origin:'http://127.0.0.1:5173'};
 if(cookie)headers.cookie=cookie;if(key)headers['idempotency-key']=key;
 const response=await globalThis.fetch(`http://127.0.0.1:3000${path}`,{
  method,headers,body:body?JSON.stringify(body):undefined});
 return{status:response.status,headers:response.headers,body:await response.json()};}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&
  identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
  report.before.active===fixture&&report.before.official_players===78405,'qa-before',report.before);
 const login=`qa_backend_restart_${randomUUID().replaceAll('-','')}`;
 const password=`${randomBytes(24).toString('base64url')}A7!`;
 await app.authApplication.createInitialAccount(login,password);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Backend Restart',
  catalogVersion:fixture,clubId:'fixture-club-northvale',slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const firstServer=await startServer();
 const auth=await api('POST','/auth/login',null,{login,password});
 const cookie=auth.headers.get('set-cookie')?.split(';')[0];
 check(auth.status===200&&Boolean(cookie),'authenticated-http-before-restart',{status:auth.status});
 const before=await api('GET',`/saves/${context.saveId}/world-time`,cookie);
 check(before.status===200&&before.body.worldDate==='2027-01-01'&&before.body.nextCommitment?.date==='2027-01-31',
  'http-world-state-before-restart',{status:before.status,date:before.body.worldDate});
 const key=randomUUID();
 const requested=await api('POST',`/saves/${context.saveId}/world-time/continue`,cookie,
  {expectedRevision:before.body.revision},key);
 check(requested.status===202&&requested.body.job?.targetDate==='2027-01-31',
  'job-accepted-by-first-backend-process',{status:requested.status,target:requested.body.job?.targetDate});
 const jobId=requested.body.job.id;
 await stopServer(firstServer);
 const secondServer=await startServer();
 const resumed=await api('GET',`/saves/${context.saveId}/world-time`,cookie);
 report.afterRestart={status:resumed.status,date:resumed.body.worldDate,revision:resumed.body.revision,
  job:resumed.body.job?{id:resumed.body.job.id,status:resumed.body.job.status,targetDate:resumed.body.job.targetDate}:null};
 check(resumed.status===200&&resumed.body.worldDate==='2027-01-01'&&
  resumed.body.revision===before.body.revision&&resumed.body.job?.id===jobId&&
  resumed.body.job?.status==='accepted',
  'same-session-and-persisted-job-after-real-backend-restart',report.afterRestart);
 const replay=await api('POST',`/saves/${context.saveId}/world-time/continue`,cookie,
  {expectedRevision:before.body.revision},key);
 check(replay.status===202&&replay.body.job?.id===jobId&&
  replay.headers.get('idempotency-replayed')==='true',
  'same-key-http-replay-after-server-restart',{status:replay.status,replayed:replay.headers.get('idempotency-replayed')});
 let terminal,steps=0;
 for(;steps<100;steps++){terminal=await app.worldAdvance.runStep(context.saveId);
  if(terminal.status==='completed'||terminal.status==='manual_stop'||terminal.status==='diagnostic')break;}
 const final=await api('GET',`/saves/${context.saveId}/world-time`,cookie);
 const jobs=(await db.query('SELECT count(*)::int n FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2',
  [accountId,context.saveId])).rows[0].n;
 report.completed={steps,status:terminal?.status,http:final.status,date:final.body.worldDate,
  jobId:final.body.job?.id,jobs};
 check(terminal.status==='completed'&&final.status===200&&final.body.worldDate==='2027-01-31'&&
  final.body.job?.id===jobId&&jobs===1,'job-completes-once-after-backend-restart',report.completed);
 await stopServer(secondServer);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{for(const child of children)if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
 try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  report.after=await counts();report.cleanupPassed=report.after.accounts===0&&report.after.saves===0&&
   report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/qa-backend-restart.json',JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}

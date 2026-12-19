import {evidencePath} from './qa-artifacts.mjs';
import { expectedPort, expectedCluster } from './qa-guard.mjs';
import process from 'node:process';
import {setTimeout,clearTimeout} from 'node:timers';
import {randomUUID,randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {chromium} from '@playwright/test';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[],requests:[],errors:[]};
let accountId,browser,appClosed=false;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&report.before.active===fixture&&report.before.official_players>=0,'qa-before',report.before);
 const login=`qa_browser_retry_${randomUUID().replaceAll('-','')}`,password=`${randomBytes(24).toString('base64url')}A7!`;
 await app.authApplication.createInitialAccount(login,password);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Browser Retry',catalogVersion:fixture,
  clubId:'fixture-club-northvale',slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 await app.close();appClosed=true;
 browser=await chromium.launch({headless:true});
 const browserContext=await browser.newContext({locale:'pt-BR',timezoneId:'America/Sao_Paulo',viewport:{width:1440,height:900}});
 const page=await browserContext.newPage();
 page.on('pageerror',error=>report.errors.push({type:'pageerror',message:error.message}));
 await page.goto('http://127.0.0.1:5187/login');
 await page.getByLabel('Login').fill(login);await page.getByLabel('Senha').fill(password);
 await page.getByRole('button',{name:'Entrar'}).click();
 await page.getByRole('heading',{name:'Meus jogos'}).waitFor();
 await page.goto(`http://127.0.0.1:5187/career/${context.saveId}`);
 await page.getByRole('button',{name:'Continuar',exact:true}).waitFor();
 const calls=[];let firstCommitted,resolveSecond;
 const secondSeen=new Promise(resolve=>{resolveSecond=resolve;});
 await page.route('**/world-time/continue',async route=>{
  const req=route.request(),payload=req.postDataJSON();
  calls.push({key:req.headers()['idempotency-key'],expectedRevision:payload.expectedRevision});
  if(calls.length===1){const response=await route.fetch();firstCommitted=response.status();await route.abort('failed');}
  else{await route.continue();resolveSecond();}
 });
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await page.locator('.career-world-time p').filter({hasText:'28/02/2027'}).waitFor({timeout:90_000});
 check(firstCommitted===200||firstCommitted===202,'first-post-committed-response-lost',{status:firstCommitted});
 const apiAfterFirst=await page.evaluate(async id=>{const res=await globalThis.fetch(`http://127.0.0.1:3017/saves/${id}/world-time`,{credentials:'include'});return res.json();},context.saveId);
 check(apiAfterFirst.worldDate==='2027-01-31'&&apiAfterFirst.job?.status==='completed',
  'poll-observed-new-revision-after-lost-response',{date:apiAfterFirst.worldDate,revision:apiAfterFirst.revision,jobId:apiAfterFirst.job?.id});
 report.requests=[...calls];
 await page.screenshot({path:evidencePath('qa-browser-retry-after-poll.png')});
 const beforeReplay=(await db.query(`SELECT
  (SELECT count(*)::int FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2) jobs,
  (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type='world.advance-request') receipts,
  (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) events`,[accountId,context.saveId])).rows[0];
 check(calls.length===1&&Boolean(calls[0].key),'first-idempotency-key-captured',{calls});
 const replay=await page.evaluate(async ({id,key,revision})=>{
  const response=await globalThis.fetch(`http://127.0.0.1:3017/saves/${id}/world-time/continue`,{
   method:'POST',credentials:'include',headers:{'content-type':'application/json','idempotency-key':key},
   body:JSON.stringify({expectedRevision:revision})});
  return {status:response.status,body:await response.json()};
 },{id:context.saveId,key:calls[0].key,revision:calls[0].expectedRevision});
 let watchdog;
 await Promise.race([secondSeen,new Promise((_,reject)=>{watchdog=setTimeout(()=>reject(Error('second-post-timeout')),10000);})]);
 clearTimeout(watchdog);
 report.requests=calls;report.responses={first:firstCommitted,replay:replay.status};
 const dbState=(await db.query(`SELECT (SELECT count(*)::int FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2) jobs,
  (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type='world.advance-request') receipts,
  (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) events,
  (SELECT world_date::text FROM saves WHERE account_id=$1 AND id=$2) world_date`,[accountId,context.saveId])).rows[0];
 report.afterRetry={db:dbState,firstJobId:apiAfterFirst.job?.id};
 check(calls.length===2&&calls[0].key===calls[1].key&&calls[0].expectedRevision===calls[1].expectedRevision&&
  replay.status<400&&dbState.jobs===beforeReplay.jobs&&dbState.receipts===beforeReplay.receipts&&dbState.events===beforeReplay.events&&dbState.world_date==='2027-01-31',
  'retry-after-poll-replays-same-job-with-original-key-and-revision',{requests:calls,responses:report.responses,before:beforeReplay,db:dbState});
 await page.screenshot({path:evidencePath('qa-browser-retry-after-replay.png')});
 check(report.errors.length===0,'browser-no-pageerror',{errors:report.errors});
 await browserContext.close();
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{
 await browser?.close();
 try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);report.after=await counts();
  report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-browser-retry.json'),JSON.stringify(report,null,2)+'\n');
 if(!appClosed)await app.close();await db.end();
}

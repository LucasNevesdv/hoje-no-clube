import {evidencePath} from './qa-artifacts.mjs';
import { expectedPort, expectedCluster } from './qa-guard.mjs';
import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {chromium} from '@playwright/test';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[],errors:[]};
let accountId,browser;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
async function dbState(context){return(await db.query(`SELECT s.world_date::text world_date,s.revision::text revision,
 (SELECT count(*)::int FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2) jobs,
 (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type='world.advance-request') requests
 FROM saves s WHERE s.account_id=$1 AND s.id=$2`,[context.accountId,context.saveId])).rows[0];}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&
  identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&
  report.before.active===fixture&&report.before.official_players>=0,'qa-before',report.before);
 const login=`qa_refresh_job_${randomUUID().replaceAll('-','')}`;
 const password=`${randomBytes(24).toString('base64url')}A7!`;
 await app.authApplication.createInitialAccount(login,password);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Refresh Job',
  catalogVersion:fixture,clubId:'fixture-club-northvale',slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 browser=await chromium.launch({headless:true});
 const browserContext=await browser.newContext({viewport:{width:1440,height:900},locale:'pt-BR'});
 const page=await browserContext.newPage();
 page.on('pageerror',error=>report.errors.push({type:'pageerror',message:error.message}));
 page.on('response',response=>{if(response.status()>=500)report.errors.push({type:'http',status:response.status(),url:response.url()});});
 await page.goto('http://127.0.0.1:5187/login');
 await page.getByLabel('Login').fill(login);await page.getByLabel('Senha').fill(password);
 await page.getByRole('button',{name:'Entrar'}).click();
 await page.getByRole('heading',{name:'Meus jogos'}).waitFor();
 await page.goto(`http://127.0.0.1:5187/career/${context.saveId}`);
 await page.locator('.career-world-time p').filter({hasText:'31/01/2027'}).waitFor();
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await page.getByRole('button',{name:'Avançando calendário'}).waitFor();
 const accepted=await app.worldAdvance.state(context);report.accepted={state:accepted,db:await dbState(context)};
 check(accepted.worldDate==='2027-01-01'&&accepted.job?.status==='accepted'&&
  accepted.job?.targetDate==='2027-01-31'&&report.accepted.db.jobs===1,
  'accepted-job-stays-at-confirmed-date-before-worker',report.accepted.db);
 await page.screenshot({path:evidencePath('qa-browser-refresh-job-before.png')});
 await page.reload();
 await page.getByText('1 de janeiro de 2027').first().waitFor();
 await page.getByRole('button',{name:'Avançando calendário'}).waitFor();
 const afterRefresh=await app.worldAdvance.state(context);
 report.afterRefresh={state:afterRefresh,db:await dbState(context)};
 check(afterRefresh.worldDate==='2027-01-01'&&afterRefresh.job?.id===accepted.job.id&&
  afterRefresh.job?.status==='accepted'&&report.afterRefresh.db.jobs===1&&
  report.afterRefresh.db.requests===1,'refresh-reopens-same-pending-job-without-new-request',report.afterRefresh.db);
 await page.screenshot({path:evidencePath('qa-browser-refresh-job-after-reload.png')});
 let terminal,steps=0;for(;steps<100;steps++){terminal=await app.worldAdvance.runStep(context.saveId);
  if(terminal.status==='completed'||terminal.status==='manual_stop'||terminal.status==='diagnostic')break;}
 await page.getByText('31 de janeiro de 2027').first().waitFor({timeout:30_000});
 const final=await app.worldAdvance.state(context);report.completed={steps,status:terminal?.status,
  date:final.worldDate,jobId:final.job?.id,db:await dbState(context)};
 check(terminal.status==='completed'&&final.worldDate==='2027-01-31'&&
  final.job?.id===accepted.job.id&&report.completed.db.jobs===1&&
  report.completed.db.requests===1,'poll-reaches-confirmed-date-with-one-job-after-refresh',report.completed);
 check(report.errors.length===0,'browser-no-pageerror-or-http500',{errors:report.errors});
 await browserContext.close();
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{await browser?.close();
 try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&
   report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-browser-refresh-job.json'),JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}

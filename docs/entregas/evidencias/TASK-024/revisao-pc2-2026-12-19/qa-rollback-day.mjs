import {evidencePath} from './qa-artifacts.mjs';
import { expectedPort, expectedCluster } from './qa-guard.mjs';
import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};
let accountId,triggerName,functionName,createdTrigger=false,createdFunction=false;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
async function state(context){return(await db.query(`SELECT s.world_date::text save_date,s.revision::text revision,
 w.world_date::text world_date,j.cursor_date::text cursor_date,j.processing_date::text processing_date,
 j.status,j.id job_id,
 (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) events,
 (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) receipts,
 (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions
 FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
 JOIN save_world_advance_jobs j ON j.account_id=s.account_id AND j.save_id=s.id
 WHERE s.account_id=$1 AND s.id=$2 ORDER BY j.created_at DESC LIMIT 1`,
 [context.accountId,context.saveId])).rows[0];}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&
  identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&
  report.before.active===fixture&&report.before.official_players>=0,'qa-before',report.before);
 const login=`qa_rollback_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Rollback',
  catalogVersion:fixture,clubId:'fixture-club-northvale',slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const initial=await app.worldAdvance.state(context);
 const requested=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(initial.revision),'2027-01-02');
 check(requested.job?.targetDate==='2027-01-02','job-requested',{target:requested.job?.targetDate});
 let partial,steps=0;
 for(;steps<8;steps++){await app.worldAdvance.runStep(context.saveId);partial=await state(context);
  if(partial.processing_date==='2027-01-02')break;}
 report.partial=partial;
 check(partial.save_date==='2027-01-01'&&partial.world_date==='2027-01-01'&&
  partial.cursor_date==='2027-01-01'&&partial.processing_date==='2027-01-02',
  'processing-day-open-before-injected-error',{steps,partial});
 const suffix=randomUUID().replaceAll('-','');triggerName=`qa024_abort_${suffix}`;functionName=`qa024_abort_fn_${suffix}`;
 await db.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN RAISE EXCEPTION 'QA024_FORCE_ROLLBACK'; END $$`);createdFunction=true;
 await db.query(`CREATE TRIGGER ${triggerName} BEFORE UPDATE ON save_worlds FOR EACH ROW
  WHEN (NEW.account_id='${accountId}'::uuid AND NEW.save_id='${context.saveId}'::uuid
   AND NEW.world_date='2027-01-02'::date) EXECUTE FUNCTION ${functionName}()`);createdTrigger=true;
 let errorText;
 try{await app.worldAdvance.runStep(context.saveId);}catch(error){errorText=error?.message;}
 const afterError=await state(context);report.afterError={errorText,state:afterError};
 check(errorText?.includes('QA024_FORCE_ROLLBACK')&&afterError.status==='recoverable',
  'injected-error-was-raised-and-job-recoverable',report.afterError);
 check(afterError.save_date===partial.save_date&&afterError.world_date===partial.world_date&&
  afterError.cursor_date===partial.cursor_date&&afterError.processing_date===partial.processing_date&&
  afterError.revision===partial.revision&&afterError.events===partial.events&&
  afterError.receipts===partial.receipts&&afterError.transactions===partial.transactions,
  'failed-day-transaction-rolled-back-date-revision-events-receipts-and-finance',{before:partial,after:afterError});
 await db.query(`DROP TRIGGER ${triggerName} ON save_worlds`);createdTrigger=false;
 await db.query(`DROP FUNCTION ${functionName}()`);createdFunction=false;
 await delay(31_000);
 let resumed,last;
 for(let i=0;i<8;i++){last=await app.worldAdvance.runStep(context.saveId);resumed=await state(context);
  if(resumed.status==='completed')break;}
 report.resumed={last,state:resumed};
 check(resumed.status==='completed'&&resumed.save_date==='2027-01-02'&&resumed.world_date==='2027-01-02'&&
  resumed.cursor_date==='2027-01-02'&&resumed.processing_date===null&&resumed.job_id===partial.job_id&&
  BigInt(resumed.revision)===BigInt(partial.revision)+1n&&resumed.events===partial.events+1&&
  resumed.receipts===partial.receipts+1&&resumed.transactions===partial.transactions,
  'same-recoverable-job-resumes-after-trigger-removal-with-one-confirmed-day',report.resumed);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{
 try{if(createdTrigger)await db.query(`DROP TRIGGER IF EXISTS ${triggerName} ON save_worlds`);
  if(createdFunction)await db.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
  report.triggerRemaining=triggerName?(await db.query('SELECT count(*)::int n FROM pg_trigger WHERE tgname=$1',[triggerName])).rows[0].n:0;
  report.functionRemaining=functionName?(await db.query('SELECT count(*)::int n FROM pg_proc WHERE proname=$1',[functionName])).rows[0].n:0;
  check(report.triggerRemaining===0&&report.functionRemaining===0,'qa-trigger-and-function-removed');
  if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&
   report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players&&
   report.triggerRemaining===0&&report.functionRemaining===0;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-rollback-day.json'),JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}

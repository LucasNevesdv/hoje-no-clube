import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
async function job(id){return(await db.query(`SELECT status,failure_code,lease_until IS NULL lease_cleared,
 cursor_date::text,processing_date::text,steps FROM save_world_advance_jobs WHERE id=$1`,[id])).rows[0];}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&
  identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
  report.before.active===fixture&&report.before.official_players===78405&&report.before.migrations===29,'qa-before',report.before);
 const login=`qa_diagnostic_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Diagnostic',
  catalogVersion:fixture,clubId:'fixture-club-northvale',slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 await db.query(`INSERT INTO save_world_player_contract_overrides
 (account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents)
 VALUES($1,$2,'fixture-player-homonym-a','active','fixture-club-northvale',1,10000)`,
 [accountId,context.saveId]);
 const start=await app.worldAdvance.state(context);
 const requested=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(start.revision),'2027-01-31');
 check(Boolean(requested.job),'job-accepted',{jobId:requested.job?.id});
 const errors=[];let workSteps=0;for(;workSteps<100;workSteps++){
  try{await app.worldAdvance.runStep(context.saveId);}
  catch(error){errors.push(error?.message??String(error));break;}
 }
 const firstFailure=await job(requested.job.id),firstState=await app.worldAdvance.state(context);
 let secondClaim;try{secondClaim=await app.worldAdvance.runStep(context.saveId);}
 catch(error){errors.push(error?.message??String(error));}
 const current=await job(requested.job.id),state=await app.worldAdvance.state(context);
 report.result={errors,workSteps,firstFailure,secondClaim,job:current,worldDate:state.worldDate,
  revision:state.revision,firstDate:firstState.worldDate,firstRevision:firstState.revision};
 check(errors.length===1&&errors[0].includes('FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE')&&
  state.worldDate===firstState.worldDate&&state.revision===firstState.revision,
  'permanent-invalid-override-stops-without-new-date-or-revision',report.result);
 check(firstFailure.status==='diagnostic'&&current.status==='diagnostic'&&current.lease_cleared&&
  secondClaim?.claimed===false,
  'permanent-invalid-override-must-be-diagnostic-not-recoverable',report.result);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await counts();report.cleanupPassed=report.after.accounts===0&&report.after.saves===0&&
 report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405&&
 report.after.migrations===29;if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/desenvolvedor-recurring-diagnostic.json',JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}

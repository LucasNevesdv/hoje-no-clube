import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale',player='fixture-player-homonym-a';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&
  identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
  report.before.active===fixture&&report.before.official_players===78405&&report.before.migrations===29,'qa-before',report.before);
 const login=`qa_unknown_legacy_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Unknown Legacy',
  catalogVersion:fixture,clubId:club,slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 await db.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
 VALUES($1,$2,$3,$4::jsonb)`,[accountId,context.saveId,player,
 JSON.stringify({contractData:{endsOn:'2027-06-01'},birthDate:'2002-01-01'})]);
 await db.query(`INSERT INTO save_world_player_contract_overrides
 (account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents)
 VALUES($1,$2,$3,'active',$4,1,0)`,[accountId,context.saveId,player,club]);
 const legacyKey='qa-premature-'+randomUUID();
 await db.query(`INSERT INTO save_contract_expiry_alerts
 (account_id,save_id,occurrence_id,term_key,threshold_date,ends_on,created_game_date,active)
 VALUES($1,$2,$3,$4,'2027-01-01','2027-06-01','2027-01-01',true)`,
 [accountId,context.saveId,player,legacyKey]);
 const state=await app.worldAdvance.state(context);
 report.initial={worldDate:state.worldDate,nextCommitment:state.nextCommitment,contractAlerts:state.contractAlerts};
 check(state.contractAlerts.every(alert=>alert.occurrenceId!==player)&&state.nextCommitment?.kind!=='contract',
  'unknown-origin-legacy-alert-not-visible-in-get',report.initial);
 const requested=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),'2027-01-02');
 check(Boolean(requested.job),'one-day-requested',{job:requested.job?.id});
 let terminal,steps=0;for(;steps<80;steps++){terminal=await app.worldAdvance.runStep(context.saveId);
  if(terminal.status==='completed'||terminal.status==='manual_stop'||terminal.status==='diagnostic')break;}
 const after=await app.worldAdvance.state(context);
 const alerts=(await db.query(`SELECT term_key,active,threshold_date::text,created_game_date::text
 FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,
 [accountId,context.saveId,player])).rows;
 report.result={steps,terminal,worldDate:after.worldDate,contractAlerts:after.contractAlerts,alerts};
 check(terminal.status==='completed'&&after.worldDate==='2027-01-02','checkpoint-completed',report.result);
 check(alerts.length===1&&alerts[0].term_key===legacyKey&&!alerts[0].active&&
  after.contractAlerts.every(alert=>alert.occurrenceId!==player),
  'legacy-unknown-origin-alert-inactivated-no-new-alert',report.result);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await counts();report.cleanupPassed=report.after.accounts===0&&report.after.saves===0&&
 report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405&&
 report.after.migrations===29;if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/qa-unknown-legacy-alert.json',JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}

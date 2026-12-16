import process from 'node:process';
import {Buffer} from 'node:buffer';
import {createHash,randomUUID,randomBytes} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../backend/src/shared/composition.ts';
import {ImportCatalog} from '../../../../backend/src/modules/catalog/application/use-cases/import-catalog.ts';
import {validateCatalog} from '../../../../backend/src/modules/catalog/domain/validate-catalog.ts';
import {PostgresCatalogStore} from '../../../../backend/src/modules/catalog/infrastructure/postgres/postgres-catalog-store.ts';
import {PostgresIdentityReconciliationStore} from '../../../../backend/src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.ts';
import {PostgresWorldBasePreparation} from '../../../../backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.ts';
import {contractSixMonthThreshold,contractRemaining} from '../../../../backend/src/modules/tactics/domain/contract-dates.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale';
const oneDay=process.argv[2]==='one-day',legacyOrigin=process.argv[2]==='legacy-origin';
if(process.argv[2]&&!oneDay&&!legacyOrigin)throw Error('invalid-scenario');
const label=oneDay?'qa-initial-alert-one-day':legacyOrigin?'qa-initial-alert-legacy-origin':'qa-initial-alert';
const startsOn=legacyOrigin?'2026-01-01':'2027-01-01';
const endsOn=oneDay?'2027-01-02':'2027-04-01';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};
let accountId,variant;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return (await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
async function effects(context){return(await pool.query(`SELECT s.revision::text revision,s.world_date::text world_date,
 (SELECT count(*)::int FROM events WHERE account_id=s.account_id AND save_id=s.id) events,
 (SELECT count(*)::int FROM command_receipts WHERE account_id=s.account_id AND save_id=s.id) receipts,
 (SELECT count(*)::int FROM save_contract_expiry_alerts WHERE account_id=s.account_id AND save_id=s.id AND active) active_alerts
 FROM saves s WHERE s.account_id=$1 AND s.id=$2`,[context.accountId,context.saveId])).rows[0];}
try{
 const identity=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&report.before.active===fixture&&report.before.official_players===78405&&report.before.migrations===29,'qa-before',report.before);
 const document=JSON.parse(await readFile('backend/tests/fixtures/catalog/catalog-small-v1.json','utf8'));
 document._fixture={...document._fixture,variant:`qa024-${label}-`+randomUUID()};
 const selected=document.paises.flatMap(c=>c.divisoes).flatMap(d=>d.clubes).find(c=>c.id===club);
 check(Boolean(selected),'fixture-club-found');
 selected.jogadores=selected.jogadores.slice(0,1);
 selected.jogadores[0].financeiro.salario_mensal=0;
 selected.jogadores[0].contrato={...selected.jogadores[0].contrato,startsOn,endsOn};
 delete selected.financeiro.televisao;
 delete selected.financeiro.patrocinios_iniciais;
 const bytes=Buffer.from(JSON.stringify(document));variant=createHash('sha256').update(bytes).digest('hex');
 const validated=validateCatalog(document);
 await new ImportCatalog(new PostgresCatalogStore(pool,pool,false)).execute({sourceSha256:variant,sourceFile:`qa/task024-${label}`,sourceBytes:bytes.length,format:validated.document.formato},validated.document,false);
 await new PostgresIdentityReconciliationStore(pool).initializeAssignments(variant);
 await pool.query(`INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition)
   SELECT $1,division_id,season_label,definition FROM catalog_alignment_editions WHERE source_sha256=$2`,[variant,fixture]);
 await new PostgresWorldBasePreparation(pool).prepare(variant);
 const login=`qa_revenue_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Revenue Agenda',catalogVersion:variant,clubId:club,slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<100;i++){if((await app.savesApplication.get(context))?.status==='ready')break;await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const otherCreated=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Other Save',catalogVersion:variant,
  clubId:'fixture-club-eastfield',slotNumber:2});
 const other={accountId,saveId:otherCreated.save.id};
 for(let i=0;i<100;i++){if((await app.savesApplication.get(other))?.status==='ready')break;await app.worldInitializationWorker.runStep({saveId:other.saveId});}
 check((await app.savesApplication.get(other))?.status==='ready','other-save-ready');
 const otherBefore=await effects(other);
 const state=await app.worldAdvance.state(context);
 const persisted=(await pool.query(`SELECT (SELECT count(*)::int FROM save_finance_obligations WHERE save_id=$1) obligations,
  (SELECT count(*)::int FROM save_finance_recurring_progress WHERE save_id=$1) recurring_progress,
  (SELECT count(*)::int FROM save_finance_recurring_schedule_progress WHERE save_id=$1) schedule_progress,
  (SELECT count(*)::int FROM save_world_player_contracts WHERE save_id=$1 AND club_id=$2 AND monthly_salary_cents>0) positive_salary`,[context.saveId,club])).rows[0];
 const roster=await app.worldStateReader.getRoster(context,club);
 const athlete=roster.players[0];
 const threshold=contractSixMonthThreshold(endsOn),remaining=contractRemaining(state.worldDate,startsOn,endsOn);
 const alertsBefore=(await pool.query('SELECT count(*)::int AS count FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2',[accountId,context.saveId])).rows[0].count;
 report.scenario={worldDate:state.worldDate,nextMatch:state.nextMatch,nextCommitment:state.nextCommitment,persisted,
  athlete:{occurrenceId:athlete?.occurrenceId,remaining:athlete?.contract?.remaining},threshold,remaining,alertsBefore};
 check(persisted.positive_salary===0&&persisted.obligations===0&&persisted.recurring_progress===0&&persisted.schedule_progress===0,'no-player-salary-no-materialized-obligation',persisted);
 check(state.worldDate==='2027-01-01'&&threshold<=state.worldDate&&remaining.withinSixMonths&&athlete?.contract?.remaining?.withinSixMonths&&state.nextMatch===null&&
  state.nextCommitment?.date===state.worldDate&&state.nextCommitment.kind==='contract',
  'contract-already-within-six-months',report.scenario);
 const effectsBefore=await effects(context),key=randomUUID();
 const requested=await app.worldAdvance.request(context,key,BigInt(state.revision));
 report.request={job:requested.job?{targetDate:requested.job.targetDate,status:requested.job.status}:null,
  noCommitment:requested.noCommitment,alertsUpdated:requested.alertsUpdated,replayed:requested.replayed};
 const alertsAfter=(await pool.query('SELECT count(*)::int AS count FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2',[accountId,context.saveId])).rows[0].count;
 report.request.alertsAfter=alertsAfter;
 check(alertsBefore>0||alertsAfter>0||Boolean(requested.job),'initial-near-contract-is-actionable',report.request);
 check(requested.alertsUpdated===true&&!requested.job&&!requested.noCommitment&&alertsAfter===1,
  'same-day-alerts-updated-without-world-date-job',report.request);
 if(requested.job&&alertsAfter===0){
  let steps=0;for(;steps<300;steps++){const step=await app.worldAdvance.runStep(context.saveId);if(step.status==='completed'||step.status==='manual_stop')break;}
  report.request.afterWorker={steps,state:await app.worldAdvance.state(context),alerts:(await pool.query(`SELECT occurrence_id,threshold_date::text,created_game_date::text,active
    FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2`,[accountId,context.saveId])).rows};
  check(report.request.afterWorker.alerts.some(alert=>alert.occurrence_id===athlete.occurrenceId&&alert.active),
    'initial-near-contract-alert-created-after-continue',report.request.afterWorker);
 }
 const effectsAfter=await effects(context),stateAfter=await app.worldAdvance.state(context);
 const replay=await app.worldAdvance.request(context,key,BigInt(state.revision));
 const effectsReplay=await effects(context),otherAfter=await effects(other);
 report.request.effects={before:effectsBefore,after:effectsAfter,replayEffect:effectsReplay,otherBefore,otherAfter,
  nextCommitment:stateAfter.nextCommitment,contractAlerts:stateAfter.contractAlerts,
  replayResult:{replayed:replay.replayed,alertsUpdated:replay.alertsUpdated,jobId:replay.job?.id}};
 {
  check(effectsAfter.world_date===state.worldDate&&
    BigInt(effectsAfter.revision)>BigInt(effectsBefore.revision)&&effectsAfter.events>effectsBefore.events&&
    effectsAfter.receipts>effectsBefore.receipts&&effectsAfter.active_alerts===1,
    'synchronous-alert-committed-with-revision-event-receipt',report.request.effects);
  check(replay.replayed&&effectsReplay.revision===effectsAfter.revision&&effectsReplay.events===effectsAfter.events&&
    effectsReplay.receipts===effectsAfter.receipts&&effectsReplay.active_alerts===1&&
    stateAfter.nextCommitment?.date!==state.worldDate&&
    stateAfter.contractAlerts.some(alert=>alert.occurrenceId===athlete.occurrenceId),
    'same-key-replay-and-next-get-no-repeat',report.request.effects);
 }
 check(otherAfter.revision===otherBefore.revision&&otherAfter.world_date===otherBefore.world_date&&
  otherAfter.events===otherBefore.events&&otherAfter.receipts===otherBefore.receipts&&otherAfter.active_alerts===otherBefore.active_alerts,
  'other-save-untouched',report.request.effects);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{
 try{if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  if(variant){const client=await pool.connect();try{await client.query('BEGIN');
   for(const table of ['catalog_world_match_templates','catalog_world_edition_templates','catalog_world_calendar_templates','catalog_world_player_base','catalog_world_club_base','catalog_world_base_versions','catalog_alignment_editions','catalog_players','catalog_import_versions'])
    await client.query(`DELETE FROM ${table} WHERE source_sha256=$1`,[variant]);
   await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}finally{client.release();}}
  report.after=await counts();
  report.after.variant_versions=variant?(await pool.query('SELECT count(*)::int AS count FROM catalog_import_versions WHERE source_sha256=$1',[variant])).rows[0].count:0;
  report.cleanupPassed=!report.cleanupError&&report.after.variant_versions===0&&report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405&&report.after.migrations===29;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(`docs/entregas/evidencias/TASK-024/${label}.json`,JSON.stringify(report,null,2)+'\n');
 await app.close();await pool.end();
}

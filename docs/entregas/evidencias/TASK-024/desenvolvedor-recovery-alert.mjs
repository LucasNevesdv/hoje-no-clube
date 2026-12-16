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
import {PostgresSaveRecovery} from '../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-save-recovery.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};
let accountId,variant,copyId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return (await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
try{
 const identity=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&report.before.active===fixture&&report.before.official_players===78405&&report.before.migrations===29,'qa-before',report.before);
 const document=JSON.parse(await readFile('backend/tests/fixtures/catalog/catalog-small-v1.json','utf8'));
 document._fixture={...document._fixture,variant:'dev024-recovery-alert-'+randomUUID()};
 const selected=document.paises.flatMap(c=>c.divisoes).flatMap(d=>d.clubes).find(c=>c.id===club);
 check(Boolean(selected),'fixture-club-found');
 selected.jogadores=selected.jogadores.slice(0,1);
 selected.jogadores[0].financeiro.salario_mensal=0;
 selected.jogadores[0].contrato={...selected.jogadores[0].contrato,startsOn:'2027-01-01',endsOn:'2027-04-01'};
 delete selected.financeiro.televisao;
 delete selected.financeiro.patrocinios_iniciais;
 const bytes=Buffer.from(JSON.stringify(document));variant=createHash('sha256').update(bytes).digest('hex');
 const validated=validateCatalog(document);
 await new ImportCatalog(new PostgresCatalogStore(pool,pool,false)).execute({sourceSha256:variant,sourceFile:'qa/task024-initial-alert',sourceBytes:bytes.length,format:validated.document.formato},validated.document,false);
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
 const state=await app.worldAdvance.state(context);
 const persisted=(await pool.query(`SELECT (SELECT count(*)::int FROM save_finance_obligations WHERE save_id=$1) obligations,
  (SELECT count(*)::int FROM save_finance_recurring_progress WHERE save_id=$1) recurring_progress,
  (SELECT count(*)::int FROM save_finance_recurring_schedule_progress WHERE save_id=$1) schedule_progress,
  (SELECT count(*)::int FROM save_world_player_contracts WHERE save_id=$1 AND club_id=$2 AND monthly_salary_cents>0) positive_salary`,[context.saveId,club])).rows[0];
 const roster=await app.worldStateReader.getRoster(context,club);
 const athlete=roster.players[0];
 const end='2027-04-01',threshold=contractSixMonthThreshold(end),remaining=contractRemaining(state.worldDate,'2027-01-01',end);
 const alertsBefore=(await pool.query('SELECT count(*)::int AS count FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2',[accountId,context.saveId])).rows[0].count;
 report.scenario={worldDate:state.worldDate,nextMatch:state.nextMatch,nextCommitment:state.nextCommitment,persisted,
  athlete:{occurrenceId:athlete?.occurrenceId,remaining:athlete?.contract?.remaining},threshold,remaining,alertsBefore};
 check(persisted.positive_salary===0&&persisted.obligations===0&&persisted.recurring_progress===0&&persisted.schedule_progress===0,'no-player-salary-no-materialized-obligation',persisted);
 check(state.worldDate==='2027-01-01'&&threshold==='2026-10-01'&&remaining.withinSixMonths&&athlete?.contract?.remaining?.withinSixMonths&&state.nextMatch===null,
  'contract-already-within-six-months',report.scenario);
 check(state.nextCommitment?.date==='2027-01-01'&&state.nextCommitment.kind==='contract','initial-alert-action-offered',report.scenario);
 const requestKey=randomUUID();
 const requested=await app.worldAdvance.request(context,requestKey,BigInt(state.revision));
 report.request={job:requested.job?{targetDate:requested.job.targetDate,status:requested.job.status}:null,noCommitment:requested.noCommitment};
 const alertsAfter=(await pool.query('SELECT count(*)::int AS count FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2',[accountId,context.saveId])).rows[0].count;
 report.request.alertsAfter=alertsAfter;
 check(!requested.noCommitment&&requested.alertsUpdated&&requested.job===null&&alertsBefore===0&&alertsAfter===1,
  'request-records-current-alert-without-job',report.request);
 const replay=await app.worldAdvance.request(context,requestKey,BigInt(state.revision));
 check(replay.replayed&&replay.alertsUpdated&&replay.job===null,'request-replay-same-alert-action');
 const advanced=await app.worldAdvance.state(context);
 const persistedAlerts=(await pool.query(`SELECT term_key,threshold_date::text,created_game_date::text,active
  FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2`,[accountId,context.saveId])).rows;
 report.result={worldDate:advanced.worldDate,nextCommitment:advanced.nextCommitment,alerts:persistedAlerts,visible:advanced.contractAlerts};
 check(advanced.worldDate==='2027-01-01'&&persistedAlerts.length===1&&persistedAlerts[0].active&&
  persistedAlerts[0].threshold_date==='2027-01-01'&&persistedAlerts[0].created_game_date==='2027-01-01'&&
  advanced.contractAlerts.some(alert=>alert.occurrenceId===athlete.occurrenceId),
  'one-alert-current-date-without-advance',report.result);
 check(advanced.nextCommitment===null,'no-repeat-alert-loop',report.result);
 const noMore=await app.worldAdvance.request(context,randomUUID(),BigInt(advanced.revision));
 check(noMore.noCommitment&&noMore.job===null,'new-request-no-duplicate-job');
 const recovery=new PostgresSaveRecovery(pool),destination=`dev024-alert-copy-${randomUUID()}`;
 const copied=await recovery.copy(context.saveId,destination);copyId=copied.id;
 check(copied.usable&&copied.diagnostics.length===0,'intact-copy-usable',{usable:copied.usable,diagnostics:copied.diagnostics});
 const loaded=await recovery.loadCopy(destination);
 check(loaded.tables.save_contract_expiry_alerts?.length===1&&loaded.tables.save_contract_expiry_alerts[0].account_id===accountId,
  'intact-copy-preserves-alert');
 await pool.query(`UPDATE save_recovery_copies SET snapshot=jsonb_set(snapshot,
  '{tables,save_contract_expiry_alerts,0,account_id}',to_jsonb($2::text),false) WHERE id=$1`,[copyId,randomUUID()]);
 let rejected=false;try{await recovery.loadCopy(destination);}catch(error){rejected=String(error?.message).includes('CROSS_SAVE_REFERENCE:save_contract_expiry_alerts');}
 check(rejected,'corrupted-alert-owner-rejected');
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{
 try{if(copyId)await pool.query('DELETE FROM save_recovery_copies WHERE id=$1',[copyId]);
  if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  if(variant){const client=await pool.connect();try{await client.query('BEGIN');
   for(const table of ['catalog_world_match_templates','catalog_world_edition_templates','catalog_world_calendar_templates','catalog_world_player_base','catalog_world_club_base','catalog_world_base_versions','catalog_alignment_editions','catalog_players','catalog_import_versions'])
    await client.query(`DELETE FROM ${table} WHERE source_sha256=$1`,[variant]);
   await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}finally{client.release();}}
  report.after=await counts();
  report.after.variant_versions=variant?(await pool.query('SELECT count(*)::int AS count FROM catalog_import_versions WHERE source_sha256=$1',[variant])).rows[0].count:0;
  report.cleanupPassed=!report.cleanupError&&report.after.variant_versions===0&&report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405&&report.after.migrations===29;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/desenvolvedor-recovery-alert.json',JSON.stringify(report,null,2)+'\n');
 await app.close();await pool.end();
}

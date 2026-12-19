import {evidencePath} from './qa-artifacts.mjs';
import {expectedPort,expectedCluster} from './qa-guard.mjs';
import process from 'node:process';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';
import {ImportCatalog} from '../../../../../backend/src/modules/catalog/application/use-cases/import-catalog.ts';
import {validateCatalog} from '../../../../../backend/src/modules/catalog/domain/validate-catalog.ts';
import {PostgresCatalogStore} from '../../../../../backend/src/modules/catalog/infrastructure/postgres/postgres-catalog-store.ts';
import {PostgresIdentityReconciliationStore} from '../../../../../backend/src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.ts';
import {PostgresWorldBasePreparation} from '../../../../../backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.ts';

const fixture = '54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const db = new pg.Pool({ connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2 });
const app = createBackendComposition('test');
const report = { at:new Date().toISOString(),checks:[] };
let accountId,variant;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
  (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
  (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
  (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
async function effects(account,save){return(await db.query(`SELECT s.world_date::text world_date,s.revision::text revision,
  (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) events,
  (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) receipts,
  (SELECT count(*)::int FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2) jobs,
  (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='settled') settled,
  (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions,
  COALESCE((SELECT opening_balance_cents::text FROM save_finance_openings
    WHERE account_id=$1 AND save_id=$2 AND club_id='fixture-club-northvale'),
    (SELECT balance_cents::text FROM catalog_world_club_base WHERE source_sha256=$3 AND
      projection_version=1 AND club_id='fixture-club-northvale')) opening_cents,
  (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2
    AND club_id='fixture-club-northvale' AND account_code='cash') cash_delta_cents
  FROM saves s WHERE s.account_id=$1 AND s.id=$2`,[account,save,variant??fixture])).rows[0];}
try {
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
  (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&
  identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&
  report.before.active===fixture&&report.before.official_players>=0,'qa-before',report.before);
 const document=JSON.parse(await readFile('backend/tests/fixtures/catalog/catalog-small-v1.json','utf8'));
 document._fixture={...document._fixture,variant:`qa024-match-alert-order-${randomUUID()}`};
 const chosen=document.paises.flatMap(country=>country.divisoes).flatMap(division=>division.clubes)
  .find(club=>club.id==='fixture-club-northvale');
 check(Boolean(chosen)&&chosen.jogadores.length>0,'variant-club-and-player');
 chosen.jogadores[0].contrato={...chosen.jogadores[0].contrato,
  startsOn:'2027-01-01',endsOn:'2027-07-31'};
 const alertPlayerId=chosen.jogadores[0].id;
 const bytes=Buffer.from(JSON.stringify(document));variant=createHash('sha256').update(bytes).digest('hex');
 const validated=validateCatalog(document);
 await new ImportCatalog(new PostgresCatalogStore(db,db,false)).execute({sourceSha256:variant,
  sourceFile:'qa/task024-match-alert-order',sourceBytes:bytes.length,format:validated.document.formato},validated.document,false);
 await new PostgresIdentityReconciliationStore(db).initializeAssignments(variant);
 await db.query(`INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition)
  SELECT $1,division_id,season_label,definition FROM catalog_alignment_editions WHERE source_sha256=$2`,[variant,fixture]);
 await new PostgresWorldBasePreparation(db).prepare(variant);
 const login=`qa_manual_match_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Match Barrier',
  catalogVersion:variant,clubId:'fixture-club-northvale',slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const division=(await db.query('SELECT division_id FROM save_world_division_states WHERE account_id=$1 AND save_id=$2 ORDER BY division_id LIMIT 1',
  [accountId,context.saveId])).rows[0]?.division_id;
 const clubs=(await db.query('SELECT id FROM catalog_clubs WHERE source_sha256=$1 AND id=ANY($2::text[])',
  [variant,['fixture-club-northvale','fixture-club-eastfield']])).rows.map(row=>row.id);
 check(Boolean(division)&&clubs.length===2,'fixture-edition-and-clubs',{division,clubs});
 const editionId=`qa024-edition-${randomUUID()}`,matchId=`qa024-z-early-${randomUUID()}`,
  laterMatchId=`qa024-a-late-${randomUUID()}`;
 await db.query(`INSERT INTO save_world_editions(account_id,save_id,edition_id,division_id,definition)
  VALUES($1,$2,$3,$4,'{}'::jsonb)`,[accountId,context.saveId,editionId,division]);
 await db.query(`INSERT INTO save_world_matches(account_id,save_id,match_id,edition_id,phase_id,group_id,
  round_number,match_date,home_club_id,away_club_id,source_sha256)
  VALUES($1,$2,$3,$4,'qa-phase','qa-group',2,'2027-02-01','fixture-club-northvale','fixture-club-eastfield',$5)`,
  [accountId,context.saveId,laterMatchId,editionId,variant]);
 await db.query(`INSERT INTO save_world_matches(account_id,save_id,match_id,edition_id,phase_id,group_id,
  round_number,match_date,home_club_id,away_club_id,source_sha256)
  VALUES($1,$2,$3,$4,'qa-phase','qa-group',1,'2027-01-31','fixture-club-northvale','fixture-club-eastfield',$5)`,
  [accountId,context.saveId,matchId,editionId,variant]);
 const state=await app.worldAdvance.state(context),beforeEffects=await effects(accountId,context.saveId);
 report.initial={state,beforeEffects,matchId,laterMatchId,alertPlayerId};
 check(state.worldDate==='2027-01-01'&&state.nextMatch?.id===matchId&&state.nextMatch.date==='2027-01-31',
  'physical-insertion-order-does-not-beat-civil-date',report.initial);
 let barrierCode;
 try{await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),'2027-02-01');}
 catch(error){barrierCode=error?.code??error?.message;}
 const afterRejected=await effects(accountId,context.saveId);
 report.rejected={barrierCode,afterRejected};
 check(String(barrierCode).includes('MANUAL_MATCH_BARRIER')&&JSON.stringify(afterRejected)===JSON.stringify(beforeEffects),
  'cannot-request-past-manual-match',report.rejected);
 const request=await app.worldAdvance.request(context,randomUUID(),BigInt(state.revision));
 check(request.job?.targetDate==='2027-01-31','continue-targets-match-day',{request});
 let terminal,steps=0;
 for(;steps<220;steps++){terminal=await app.worldAdvance.runStep(context.saveId);
  if(terminal.status==='manual_stop'||terminal.status==='completed')break;}
 const after=await app.worldAdvance.state(context),finance=await effects(accountId,context.saveId);
 const match=(await db.query(`SELECT state,home_goals,away_goals,result_origin FROM save_world_matches
  WHERE account_id=$1 AND save_id=$2 AND match_id=$3`,[accountId,context.saveId,matchId])).rows[0];
 const settled=(await db.query(`SELECT count(*)::int n FROM save_finance_obligations
  WHERE account_id=$1 AND save_id=$2 AND club_id='fixture-club-northvale' AND due_date='2027-01-31' AND state='settled'`,
  [accountId,context.saveId])).rows[0].n;
 const alerts=(await db.query(`SELECT occurrence_id,threshold_date::text threshold_date,
  ends_on::text ends_on,created_game_date::text created_game_date,active
  FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,
  [accountId,context.saveId,alertPlayerId])).rows;
 report.result={steps,terminal,after,finance,match,settled,alerts};
 check(terminal.status==='manual_stop'&&after.job?.status==='manual_stop'&&after.worldDate==='2027-01-31'&&
  after.job?.manualMatchId===matchId,'stops-on-manual-match-date',report.result);
 check(match.state==='scheduled'&&match.home_goals===null&&match.away_goals===null&&match.result_origin===null,
  'no-fictitious-match-result',{match});
 check(settled>0&&finance.settled>0&&BigInt(finance.cash_delta_cents)<BigInt(beforeEffects.cash_delta_cents),
  'finance-settled-before-manual-stop',{settled,beforeCashDelta:beforeEffects.cash_delta_cents,
   afterCashDelta:finance.cash_delta_cents,openingCents:finance.opening_cents});
 check(alerts.length===1&&alerts[0].active&&alerts[0].threshold_date==='2027-01-31'&&
  alerts[0].created_game_date==='2027-01-31'&&alerts[0].ends_on==='2027-07-31',
  'contract-alert-at-same-date-before-manual-stop',{alerts});
 let pendingCode;
 try{await app.worldAdvance.request(context,randomUUID(),BigInt(after.revision));}
 catch(error){pendingCode=error?.code??error?.message;}
 const final=await effects(accountId,context.saveId);
 check(String(pendingCode).includes('MANUAL_MATCH_PENDING')&&JSON.stringify(final)===JSON.stringify(finance),
  'second-continue-does-not-skip-manual-match',{pendingCode,final});
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 if(variant){const client=await db.connect();try{await client.query('BEGIN');
  for(const table of ['catalog_world_match_templates','catalog_world_edition_templates','catalog_world_calendar_templates',
   'catalog_world_player_base','catalog_world_club_base','catalog_world_base_versions','catalog_alignment_editions',
   'catalog_players','catalog_import_versions'])await client.query(`DELETE FROM ${table} WHERE source_sha256=$1`,[variant]);
  await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}finally{client.release();}}
 report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&
  report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players&&
  !report.cleanupError&&(!variant||(await db.query('SELECT count(*)::int n FROM catalog_import_versions WHERE source_sha256=$1',[variant])).rows[0].n===0);
 if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-match-alert-order.json'),JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}

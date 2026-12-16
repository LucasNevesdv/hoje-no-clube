import process from 'node:process';
import {performance} from 'node:perf_hooks';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../backend/src/shared/composition.ts';
import {nextCivilDay} from '../../../../backend/src/modules/world-time/domain/calendar.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
let app=createBackendComposition('test'),accountId;
const report={at:new Date().toISOString(),checks:[],timingsMs:{}};
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) official_matches,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
async function timed(label,fn){const start=performance.now();const value=await fn();report.timingsMs[label]=Math.round(performance.now()-start);return value;}
async function financial(context,clubId){const overview=await timed('finance-overview',()=>app.financeApplication.overview(context,clubId,'month','summary'));
 const ledger=(await db.query(`SELECT
  COALESCE((SELECT opening_balance_cents::text FROM save_finance_openings WHERE account_id=$1 AND save_id=$2 AND club_id=$3),
   (SELECT balance_cents::text FROM save_world_clubs WHERE account_id=$1 AND save_id=$2 AND club_id=$3)) opening,
  (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries
    WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND account_code='cash') delta`,
  [context.accountId,context.saveId,clubId])).rows[0];
 return{cash:overview?.summary.cashCents,ledger};}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
  (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&
  identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
  report.before.active===fixture&&report.before.official_players===78405&&
  report.before.official_matches===8232&&report.before.migrations===29,'qa-before',report.before);
 const candidate=(await db.query(`SELECT c.id,COUNT(p.id)::int roster_count FROM catalog_clubs c
  JOIN catalog_world_calendar_templates t ON t.source_sha256=c.source_sha256 AND
    t.division_id=c.division_id AND t.world_date='2027-01-01' AND t.calendar_type='annual'
  JOIN catalog_players p ON p.source_sha256=c.source_sha256 AND p.club_id=c.id
  WHERE c.source_sha256=$1 AND NOT EXISTS (SELECT 1 FROM catalog_world_match_templates m
    WHERE m.source_sha256=c.source_sha256 AND m.match_date<='2027-01-02' AND
      (m.home_club_id=c.id OR m.away_club_id=c.id))
  GROUP BY c.id HAVING COUNT(p.id)>=16 ORDER BY c.id LIMIT 1`,[official])).rows[0];
 check(Boolean(candidate),'official-annual-club-with-roster-and-no-immediate-match',{candidate});
 const clubId=candidate.id;
 const login=`qa_official_legacy_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await timed('save-create',()=>app.savesApplication.create(accountId,randomUUID(),{
  managerName:'QA Official Legacy',catalogVersion:official,clubId,slotNumber:1}));
 const context={accountId,saveId:created.save.id};
 const initStart=performance.now();let initSteps=0;
 for(;initSteps<100;initSteps++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 report.timingsMs.saveInitialization=Math.round(performance.now()-initStart);
 check((await app.savesApplication.get(context))?.status==='ready','official-save-ready',{initSteps});
 const modelBefore=(await db.query('SELECT world_model,world_base_version FROM saves WHERE account_id=$1 AND id=$2',
  [accountId,context.saveId])).rows[0];
 check(modelBefore.world_model===2&&modelBefore.world_base_version===1,'starts-as-prepared-catalog-v2',modelBefore);
 const conversionStart=performance.now();
 const client=await db.connect();try{await client.query('BEGIN');
  await client.query('UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2',[accountId,context.saveId]);
  await client.query("UPDATE save_worlds SET storage_model='snapshot_v1',world_base_version=NULL WHERE account_id=$1 AND save_id=$2",
   [accountId,context.saveId]);
  await client.query(`INSERT INTO save_world_clubs(account_id,save_id,club_id,source_sha256,balance_cents)
   SELECT $1,$2,c.club_id,c.source_sha256,c.balance_cents FROM catalog_world_club_base c
   WHERE c.source_sha256=$3 AND c.projection_version=1 ON CONFLICT DO NOTHING`,[accountId,context.saveId,official]);
  await client.query(`INSERT INTO save_world_players(account_id,save_id,occurrence_id,source_sha256,person_id,club_id,
   age_years,age_basis,base_state,evolution_state)
   SELECT $1,$2,p.id,p.source_sha256,i.person_id,p.club_id,NULL,'unknown','{}'::jsonb,'{}'::jsonb
   FROM catalog_players p JOIN identity_occurrence_assignments i ON i.source_sha256=p.source_sha256
    AND i.occurrence_id=p.id WHERE p.source_sha256=$3 ON CONFLICT DO NOTHING`,[accountId,context.saveId,official]);
  await client.query(`INSERT INTO save_world_player_contracts(account_id,save_id,occurrence_id,club_id,
   years_remaining,monthly_salary_cents,assignment_kind)
   SELECT account_id,save_id,occurrence_id,club_id,2,0,'other-club-draw'
   FROM save_world_players WHERE account_id=$1 AND save_id=$2 AND club_id IS NOT NULL
   ON CONFLICT DO NOTHING`,[accountId,context.saveId]);
  await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 report.timingsMs.legacyConversion=Math.round(performance.now()-conversionStart);
 const snapshotCounts=(await db.query(`SELECT
  (SELECT count(*)::int FROM save_world_clubs WHERE account_id=$1 AND save_id=$2) clubs,
  (SELECT count(*)::int FROM save_world_players WHERE account_id=$1 AND save_id=$2) players,
  (SELECT count(*)::int FROM save_world_player_contracts WHERE account_id=$1 AND save_id=$2) contracts`,
  [accountId,context.saveId])).rows[0];
 report.legacySnapshot={clubId,rosterCount:candidate.roster_count,counts:snapshotCounts,
  construction:'synthetic snapshot_v1 compatibility from prepared official base; all placeholder contracts 2 years and zero salary; not a historical personal save'};
 check(snapshotCounts.clubs===3326&&snapshotCounts.players===78405&&snapshotCounts.contracts>0,
  'official-legacy-snapshot-materialized-from-prepared-base',report.legacySnapshot);
 const beforeState=await timed('central-before',()=>app.worldAdvance.state(context));
 const beforeRoster=await timed('roster-before',()=>app.worldStateReader.getRoster(context,clubId));
 const beforeFinance=await financial(context,clubId);
 report.beforeAdvance={worldDate:beforeState.worldDate,nextMatch:beforeState.nextMatch,
  rosterCount:beforeRoster.players.length,firstOccurrenceId:beforeRoster.players[0]?.occurrenceId,
  firstContract:beforeRoster.players[0]?.contract,
  finance:beforeFinance};
 check(beforeState.worldDate==='2027-01-01'&&beforeRoster.players.length>=16&&
  beforeRoster.players[0]?.contract?.remaining?.state==='active'&&
  BigInt(beforeFinance.ledger.opening)+BigInt(beforeFinance.ledger.delta)===BigInt(beforeFinance.cash),
  'legacy-central-roster-finance-before-consistent',report.beforeAdvance);
 const target=nextCivilDay(beforeState.worldDate);
 check(!beforeState.nextMatch||beforeState.nextMatch.date>target,'no-manual-match-on-first-advance',{target,match:beforeState.nextMatch});
 const request=await timed('advance-request',()=>app.worldAdvance.requestUntilForTest(context,randomUUID(),
  BigInt(beforeState.revision),target));
 check(request.job?.targetDate===target,'legacy-one-day-requested',{target});
 const processStart=performance.now();let terminal,steps=0;
 report.workerProgress=[];
 for(;steps<1000;steps++){terminal=await app.worldAdvance.runStep(context.saveId);
  if(steps%25===24){const progress=(await db.query(`SELECT
   (SELECT concat_ws(':',competence::text,cursor_club_id,completed::text) FROM save_finance_recurring_schedule_progress
     WHERE account_id=$1 AND save_id=$2) schedule,
   (SELECT concat_ws(':',cursor_date::text,processing_date::text,status,steps::text) FROM save_world_advance_jobs
     WHERE account_id=$1 AND save_id=$2 AND id=$3) job`,
   [accountId,context.saveId,request.job.id])).rows[0];
   report.workerProgress.push({step:steps+1,...progress});
   if(report.workerProgress.length>=2&&
    report.workerProgress.at(-1).schedule===report.workerProgress.at(-2).schedule&&
    report.workerProgress.at(-1).job===report.workerProgress.at(-2).job)
    throw Error('worker-progress-stalled');
  }
  if(terminal.status==='completed'||terminal.status==='manual_stop'||terminal.status==='diagnostic')break;}
 report.timingsMs.advanceProcessing=Math.round(performance.now()-processStart);
 check(terminal.status==='completed','legacy-one-day-completed',{steps,status:terminal.status});
 await app.close();app=null;app=createBackendComposition('test');
 const afterState=await timed('central-after-reopen',()=>app.worldAdvance.state(context));
 const afterRoster=await timed('roster-after-reopen',()=>app.worldStateReader.getRoster(context,clubId));
 const afterFinance=await financial(context,clubId);
 const events=(await db.query(`SELECT count(*)::int n FROM events WHERE account_id=$1 AND save_id=$2
  AND event_type='world.date-advanced'`,[accountId,context.saveId])).rows[0].n;
 const effects=(await db.query(`SELECT
  (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) receipts,
  (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) obligations,
  (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions,
  (SELECT count(*)::int FROM save_finance_entries WHERE account_id=$1 AND save_id=$2) entries`,
  [accountId,context.saveId])).rows[0];
 report.afterAdvance={target,date:afterState.worldDate,jobStatus:afterState.job?.status,
  rosterCount:afterRoster.players.length,firstOccurrenceId:afterRoster.players[0]?.occurrenceId,
  firstContract:afterRoster.players[0]?.contract,finance:afterFinance,
  dayEvents:events,workerBatches:steps+1,effects,steps};
 check(afterState.worldDate===target&&afterState.job?.status==='completed'&&events===1&&
  afterRoster.players.length===beforeRoster.players.length&&
  afterRoster.players[0]?.occurrenceId===beforeRoster.players[0]?.occurrenceId&&
  afterRoster.players[0]?.contract?.remaining?.endsOn===beforeRoster.players[0]?.contract?.remaining?.endsOn&&
  afterRoster.players[0]?.contract?.remaining?.text!==beforeRoster.players[0]?.contract?.remaining?.text&&
  BigInt(afterFinance.ledger.opening)+BigInt(afterFinance.ledger.delta)===BigInt(afterFinance.cash),
  'official-legacy-reopened-after-one-day-with-contract-and-finance-consistent',report.afterAdvance);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId){const start=performance.now();await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  report.timingsMs.cleanup=Math.round(performance.now()-start);}
  report.after=await counts();report.cleanupPassed=report.after.accounts===0&&report.after.saves===0&&
   report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405&&
   report.after.official_matches===8232&&report.after.migrations===29;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/qa-official-legacy.json',JSON.stringify(report,null,2)+'\n');
 await app?.close();await db.end();}

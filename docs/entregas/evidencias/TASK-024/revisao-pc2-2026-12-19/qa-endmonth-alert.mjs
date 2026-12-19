import {evidencePath} from './qa-artifacts.mjs';
import { expectedPort, expectedCluster, verifyMigrationInventory } from './qa-guard.mjs';
import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
import {contractRemaining,resolveContractDates,shiftCalendarMonths} from '../../../../../backend/src/modules/tactics/domain/contract-dates.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale',a='fixture-player-homonym-a',b='fixture-player-keeper';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
async function advance(context,target,limit){const state=await app.worldAdvance.state(context);
 const requested=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),target);
 let last,steps=0;for(;steps<limit;steps++){last=await app.worldAdvance.runStep(context.saveId);
  if(last.status==='completed'||last.status==='manual_stop'||last.status==='diagnostic')break;}
 return{steps:steps+1,status:last?.status,state:await app.worldAdvance.state(context),job:requested.job?.id};}
async function snapshot(context){const state=await app.worldAdvance.state(context);
 const roster=await app.worldStateReader.getRoster(context,club);
 const alerts=(await db.query(`SELECT occurrence_id,threshold_date::text,created_game_date::text,
 ends_on::text,active FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2
 ORDER BY occurrence_id`,[accountId,context.saveId])).rows;
 return{worldDate:state.worldDate,next:state.nextCommitment,active:state.contractAlerts,
  a:roster.players.find(x=>x.occurrenceId===a)?.contract?.remaining,
  b:roster.players.find(x=>x.occurrenceId===b)?.contract?.remaining,alerts};}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&
  identity.cluster===expectedCluster,'qa-identity',identity);
 report.migrationsBefore=await verifyMigrationInventory(db);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&
  report.before.active===fixture&&report.before.official_players>=0&&report.before.migrations===report.migrationsBefore.length,'qa-before',report.before);
 const origin={date:'2028-02-29',source:'initialization_event',referenceId:'qa-origin'};
 const leapOrigin=resolveContractDates({}, {yearsRemaining:1,assignmentKind:'other-club-draw'},origin);
 const jan31=contractRemaining('2027-01-30','2026-01-01','2027-01-31');
 const febCommon=contractRemaining('2027-02-27','2026-01-01','2027-02-28');
 const febLeap=contractRemaining('2028-02-28','2026-01-01','2028-02-29');
 report.pureBoundary={leapOrigin,jan31,febCommon,febLeap};
 check(leapOrigin.endsOn==='2029-02-28'&&jan31.days===1&&febCommon.days===1&&febLeap.days===1&&
  shiftCalendarMonths('2027-08-31',-6)==='2027-02-28'&&
  shiftCalendarMonths('2028-08-31',-6)==='2028-02-29',
  'domain-jan31-feb-common-leap-and-feb29-origin',report.pureBoundary);
 const login=`qa_endmonth_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA End Month',
  catalogVersion:fixture,clubId:club,slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 for(const [player,end] of [[a,'2027-08-31'],[b,'2028-08-31']])
  await db.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
  VALUES($1,$2,$3,$4::jsonb)`,[accountId,context.saveId,player,
   JSON.stringify({contractData:{startsOn:'2027-01-01',endsOn:end}})]);
 const first=await advance(context,'2027-02-27',200),beforeCommon=await snapshot(context);
 check(first.status==='completed'&&beforeCommon.worldDate==='2027-02-27'&&
  !beforeCommon.a.withinSixMonths&&beforeCommon.active.every(x=>x.occurrenceId!==a),
  'common-six-month-threshold-day-before',beforeCommon);
 const second=await advance(context,'2027-02-28',30),common=await snapshot(context);
 check(second.status==='completed'&&common.a.withinSixMonths&&
  common.alerts.some(x=>x.occurrence_id===a&&x.active&&
   x.threshold_date==='2027-02-28'&&x.created_game_date==='2027-02-28')&&
  common.active.some(x=>x.occurrenceId===a),'common-endmonth-alert-exact-threshold',common);
 const third=await advance(context,'2027-03-01',30),afterCommon=await snapshot(context);
 check(third.status==='completed'&&afterCommon.a.withinSixMonths&&
  afterCommon.alerts.filter(x=>x.occurrence_id===a).length===1,
  'day-after-common-threshold-no-duplicate',afterCommon);
 const fourth=await advance(context,'2028-02-28',1200),beforeLeap=await snapshot(context);
 check(fourth.status==='completed'&&beforeLeap.worldDate==='2028-02-28'&&
  !beforeLeap.b.withinSixMonths&&beforeLeap.active.every(x=>x.occurrenceId!==b),
  'leap-six-month-threshold-day-before',{steps:fourth.steps,...beforeLeap});
 const fifth=await advance(context,'2028-02-29',30),leap=await snapshot(context);
 report.integrated={common,afterCommon,beforeLeap,leap,steps:[first.steps,second.steps,third.steps,fourth.steps,fifth.steps]};
 check(fifth.status==='completed'&&leap.b.withinSixMonths&&
  leap.alerts.some(x=>x.occurrence_id===b&&x.active&&
   x.threshold_date==='2028-02-29'&&x.created_game_date==='2028-02-29')&&
  leap.alerts.some(x=>x.occurrence_id===a&&!x.active),
  'leap-endmonth-alert-exact-threshold-old-expired',report.integrated);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.migrationsAfter=await verifyMigrationInventory(db);
 report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&
 report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players&&
 report.after.migrations===report.before.migrations&&JSON.stringify(report.migrationsAfter)===JSON.stringify(report.migrationsBefore);if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-endmonth-alert.json'),JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}

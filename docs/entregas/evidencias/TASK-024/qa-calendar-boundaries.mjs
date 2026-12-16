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
async function run(context,target,limit){const state=await app.worldAdvance.state(context);
 const request=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),target);
 let terminal,steps=0;for(;steps<limit;steps++){terminal=await app.worldAdvance.runStep(context.saveId);
  if(terminal.status==='completed'||terminal.status==='manual_stop'||terminal.status==='diagnostic')break;}
 return{request,terminal,steps:steps+1,state:await app.worldAdvance.state(context)};}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&
  identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
  report.before.active===fixture&&report.before.official_players===78405&&report.before.migrations===29,'qa-before',report.before);
 const login=`qa_calendar_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Calendar',
  catalogVersion:fixture,clubId:'fixture-club-northvale',slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const one=await run(context,'2027-01-02',80);
 check(one.terminal.status==='completed'&&one.state.worldDate==='2027-01-02'&&one.steps>=1,
  'one-civil-day-committed',{steps:one.steps,worldDate:one.state.worldDate});
 const beforeInvalid=(await db.query(`SELECT revision::text,world_date::text FROM saves
 WHERE account_id=$1 AND id=$2`,[accountId,context.saveId])).rows[0];
 let invalidCode;try{await app.worldAdvance.requestUntilForTest(context,randomUUID(),
  BigInt(one.state.revision),'2027-01-01');}catch(error){invalidCode=error?.code??error?.message;}
 const afterInvalid=(await db.query(`SELECT revision::text,world_date::text FROM saves
 WHERE account_id=$1 AND id=$2`,[accountId,context.saveId])).rows[0];
 check(invalidCode==='MANUAL_MATCH_PENDING'&&JSON.stringify(beforeInvalid)===JSON.stringify(afterInvalid),
  'past-target-rejected-without-write',{invalidCode,beforeInvalid,afterInvalid});
 const long=await run(context,'2028-03-01',1200);
 report.long={steps:long.steps,status:long.terminal.status,date:long.state.worldDate};
 check(long.terminal.status==='completed'&&long.state.worldDate==='2028-03-01',
  'cross-year-and-leap-target-completed',report.long);
 const dates=(await db.query(`SELECT effective_game_date::text date,payload->>'from' as from_date,
 payload->>'to' as to_date,count(*)::int n
 FROM events WHERE account_id=$1 AND save_id=$2 AND event_type='world.date-advanced'
 AND effective_game_date IN ('2027-02-28','2027-03-01','2027-12-31','2028-01-01',
 '2028-02-28','2028-02-29','2028-03-01')
 GROUP BY effective_game_date,payload->>'from',payload->>'to' ORDER BY effective_game_date`,
 [accountId,context.saveId])).rows;
 const allDays=(await db.query(`SELECT count(*)::int n,count(DISTINCT effective_game_date)::int unique_dates
 FROM events WHERE account_id=$1 AND save_id=$2 AND event_type='world.date-advanced'`,
 [accountId,context.saveId])).rows[0];
 const expected=[
  ['2027-02-28','2027-02-27'],['2027-03-01','2027-02-28'],
  ['2027-12-31','2027-12-30'],['2028-01-01','2027-12-31'],
  ['2028-02-28','2028-02-27'],['2028-02-29','2028-02-28'],
  ['2028-03-01','2028-02-29']];
 report.boundaries={dates,allDays};
 const expectedDays=Math.round((Date.parse('2028-03-01T00:00:00Z')-
  Date.parse('2027-01-01T00:00:00Z'))/86400000);
 check(dates.length===expected.length&&expected.every(([date,from])=>dates.some(row=>
  row.date===date&&row.from_date===from&&row.to_date===date&&row.n===1))&&
  allDays.n===expectedDays&&allDays.unique_dates===expectedDays,
  'common-february-year-boundary-leap-day-exact-once',{expectedDays,...report.boundaries});
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await counts();report.cleanupPassed=report.after.accounts===0&&report.after.saves===0&&
 report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405&&
 report.after.migrations===29;if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/qa-calendar-boundaries.json',JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}

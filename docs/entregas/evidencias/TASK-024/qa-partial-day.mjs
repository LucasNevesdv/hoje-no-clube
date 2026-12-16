import process from 'node:process';
import pg from 'pg';
import {randomUUID,randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {createBackendComposition} from '../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
let accountId;
const report={at:new Date().toISOString(),checks:[]};
function check(ok,label,detail={}) {report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw new Error(label);}
async function counts(){return (await pool.query(`SELECT
  (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
  (SELECT count(*)::int FROM save_recovery_copies) copies,
  (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active_catalog,
  (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
async function dbState(context){return (await pool.query(`SELECT s.world_date::text confirmed,j.processing_date::text processing,
  j.cursor_date::text cursor,j.status,
  (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=s.account_id AND save_id=s.id AND state='settled' AND settled_game_date='2027-01-31') jan_settled,
  (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries WHERE account_id=s.account_id AND save_id=s.id AND club_id=s.club_id AND account_code='cash') cash_delta
  FROM saves s JOIN save_world_advance_jobs j ON j.account_id=s.account_id AND j.save_id=s.id
  WHERE s.account_id=$1 AND s.id=$2`,[context.accountId,context.saveId])).rows[0];}
try{
  const identity=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
  check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&
    identity.cluster==='7719575185206327136','qa-identity',identity);
  report.before=await counts();
  check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
    report.before.active_catalog===fixture&&report.before.official_players===78405,'qa-before',report.before);
  const login=`qa_partial_${randomUUID().replaceAll('-','')}`;
  await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
  accountId=(await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
  const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Parcial',catalogVersion:fixture,
    clubId:'fixture-club-northvale',slotNumber:1});
  const context={accountId,saveId:created.save.id};
  for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;await app.worldInitializationWorker.runStep({saveId:context.saveId});}
  check((await app.savesApplication.get(context))?.status==='ready','save-ready');
  const initial=await app.worldAdvance.state(context);
  await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(initial.revision),'2027-01-31');
  let partial;
  for(let i=0;i<500;i++){
    await app.worldAdvance.runStep(context.saveId);
    const row=await dbState(context);
    if(row?.confirmed==='2027-01-30'&&row.processing==='2027-01-31'&&row.jan_settled>0){partial=row;break;}
  }
  check(Boolean(partial),'found-finance-committed-before-date-confirmation',partial??{});
  const saveView=await app.savesApplication.get(context);
  const state=await app.worldAdvance.state(context);
  const readFinance=async operation=>{try{return {blocked:false,value:await operation()};}
    catch(error){return {blocked:true,code:error?.code,message:error?.message};}};
  const club='fixture-club-northvale';
  const summary=await readFinance(()=>app.financeApplication.overview(context,club,'month','summary'));
  const full=await readFinance(()=>app.financeApplication.overview(context,club,'month','full'));
  const agenda=await readFinance(()=>app.financeApplication.agenda(context,club));
  const ledger=await readFinance(()=>app.financeApplication.reconcile(context,club));
  const simulation=await readFinance(()=>app.financeApplication.simulateImpact(context,club,{
    immediateCents:'0',installments:[],monthlySalaryCents:'0',salaryStartsOn:'2027-01-31',salaryEndsOn:'2027-02-28'}));
  report.partial={db:partial,save:{worldDate:saveView?.worldDate,clubCashCents:saveView?.clubCashCents},
    state:{worldDate:state.worldDate,job:state.job?.status},
    financeSummary:summary.blocked?summary:{gameDate:summary.value?.gameDate,cashCents:summary.value?.summary.cashCents},
    financeFull:full.blocked?full:{gameDate:full.value?.gameDate,cashCents:full.value?.summary.cashCents,entries:full.value?.entries?.length},
    agenda:agenda.blocked?agenda:{gameDate:agenda.value?.gameDate},
    ledger:ledger.blocked?ledger:{gameDate:ledger.value?.gameDate},
    simulation:simulation.blocked?simulation:{gameDate:simulation.value?.gameDate}};
  check(saveView?.clubCashCents===null && [summary,full,agenda,ledger,simulation].every(x=>x.blocked&&x.code==='SAVE_LIFECYCLE_CONFLICT'),
    'finance-views-blocked-during-partial-day',report.partial);
  for(let i=0;i<50;i++){const step=await app.worldAdvance.runStep(context.saveId);if(step.status==='completed')break;}
  const final=await app.worldAdvance.state(context);
  check(final.worldDate==='2027-01-31'&&final.job?.status==='completed','finished-after-partial',
    {worldDate:final.worldDate,status:final.job?.status});
  report.final={date:final.worldDate,cash:(await app.financeApplication.overview(context,'fixture-club-northvale','month','summary'))?.summary.cashCents};
}finally{
  if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  report.after=await counts();
  report.cleanupPassed=report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&
    report.after.active_catalog===fixture&&report.after.official_players===78405;
  await writeFile('docs/entregas/evidencias/TASK-024/qa-partial-day.json',JSON.stringify(report,null,2)+'\n');
  await app.close();await pool.end();
  if(!report.cleanupPassed)process.exitCode=1;
}

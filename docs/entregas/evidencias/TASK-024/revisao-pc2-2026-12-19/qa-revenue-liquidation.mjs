import {evidencePath} from './qa-artifacts.mjs';
import {expectedPort,expectedCluster} from './qa-guard.mjs';
import process from 'node:process';
import {Buffer} from 'node:buffer';
import {createHash,randomUUID,randomBytes} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
import {ImportCatalog} from '../../../../../backend/src/modules/catalog/application/use-cases/import-catalog.ts';
import {validateCatalog} from '../../../../../backend/src/modules/catalog/domain/validate-catalog.ts';
import {PostgresCatalogStore} from '../../../../../backend/src/modules/catalog/infrastructure/postgres/postgres-catalog-store.ts';
import {PostgresIdentityReconciliationStore} from '../../../../../backend/src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.ts';
import {PostgresWorldBasePreparation} from '../../../../../backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.ts';
import {initialRevenueForCompetence} from '../../../../../backend/src/modules/finance/domain/recurring-contracts.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};
let accountId,variant;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return (await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
try{
 const identity=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&report.before.active===fixture&&report.before.official_players>=0&&report.before.migrations>=30,'qa-before',report.before);
 const document=JSON.parse(await readFile('backend/tests/fixtures/catalog/catalog-small-v1.json','utf8'));
 document._fixture={...document._fixture,variant:'qa024-revenue-agenda-'+randomUUID()};
 const selected=document.paises.flatMap(c=>c.divisoes).flatMap(d=>d.clubes).find(c=>c.id===club);
 check(Boolean(selected),'fixture-club-found');
 for(const player of selected.jogadores)player.financeiro.salario_mensal=0;
 selected.financeiro.televisao={pagamento:'mensal',valor_anual:'1200',valor_mensal:'100'};
 selected.financeiro.patrocinios_iniciais=[{categoria:'master',empresa:'QA Receita Real',duracao_anos:1,pagamento:'anual',valor_anual:'2400'}];
 const bytes=Buffer.from(JSON.stringify(document));variant=createHash('sha256').update(bytes).digest('hex');
 const validated=validateCatalog(document);
 await new ImportCatalog(new PostgresCatalogStore(pool,pool,false)).execute({sourceSha256:variant,sourceFile:'qa/task024-revenue-agenda',sourceBytes:bytes.length,format:validated.document.formato},validated.document,false);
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
 const tv=initialRevenueForCompetence({startsOn:state.worldDate,durationMonths:12,payment:'mensal',annualCents:'120000',monthlyCents:'10000'},state.worldDate.slice(0,7));
 const sponsor=initialRevenueForCompetence({startsOn:state.worldDate,durationMonths:12,payment:'anual',annualCents:'240000'},state.worldDate.slice(0,7));
 report.scenario={worldDate:state.worldDate,nextMatch:state.nextMatch,nextCommitment:state.nextCommitment,persisted,tv,sponsor};
 check(persisted.positive_salary===0&&persisted.obligations===0&&persisted.recurring_progress===0&&persisted.schedule_progress===0,'no-positive-salary-no-materialized-obligation',persisted);
 check(Boolean(tv)&&tv.dueDate>state.worldDate,'real-tv-term-due',tv??{});
 const requested=await app.worldAdvance.request(context,randomUUID(),BigInt(state.revision));
 report.request={job:requested.job?{targetDate:requested.job.targetDate,status:requested.job.status}:null,noCommitment:requested.noCommitment};
 check(Boolean(state.nextCommitment)&&state.nextCommitment.date===tv.dueDate&&!requested.noCommitment&&requested.job?.targetDate===tv.dueDate,'tv-due-in-agenda-and-continue',report.request);
 let firstTerminal,firstSteps=0;
 for(;firstSteps<100;firstSteps++){firstTerminal=await app.worldAdvance.runStep(context.saveId);
  if(firstTerminal.status==='completed'||firstTerminal.status==='manual_stop'||firstTerminal.status==='diagnostic')break;}
 const january=await app.worldAdvance.state(context);
 const januaryTv=(await pool.query(`SELECT due_date::text due_date,settled_game_date::text settled_game_date,
  state,amount_cents::text amount_cents FROM save_finance_obligations
  WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND source_type='tv.initial-catalog'`,
  [accountId,context.saveId,club])).rows;
 report.january={steps:firstSteps,status:firstTerminal?.status,date:january.worldDate,tv:januaryTv};
 check(firstTerminal?.status==='completed'&&january.worldDate==='2027-01-31'&&januaryTv.length===1&&
  januaryTv[0].due_date==='2027-01-31'&&januaryTv[0].settled_game_date==='2027-01-31'&&
  januaryTv[0].amount_cents==='10000'&&januaryTv[0].state==='settled',
  'real-tv-january-settled-on-due-date',report.january);
 const long=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(january.revision),'2027-12-31');
 check(long.job?.targetDate==='2027-12-31','single-controlled-job-to-december',{target:long.job?.targetDate});
 let yearTerminal,yearSteps=0;
 for(;yearSteps<900;yearSteps++){yearTerminal=await app.worldAdvance.runStep(context.saveId);
  if(yearTerminal.status==='completed'||yearTerminal.status==='manual_stop'||yearTerminal.status==='diagnostic')break;}
 const december=await app.worldAdvance.state(context);
 const obligations=(await pool.query(`SELECT source_type,source_id,installment_number,due_date::text due_date,
  settled_game_date::text settled_game_date,state,amount_cents::text amount_cents
  FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND club_id=$3
   AND source_type IN ('tv.initial-catalog','sponsor.initial-catalog')
  ORDER BY source_type,installment_number`,[accountId,context.saveId,club])).rows;
 const money=(await pool.query(`SELECT
  (SELECT opening_balance_cents::text FROM save_finance_openings WHERE account_id=$1 AND save_id=$2 AND club_id=$3) opening,
  (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries
   WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND account_code='cash') cash_delta`,
  [accountId,context.saveId,club])).rows[0];
 const overview=await app.financeApplication.overview(context,club,'month','summary');
 report.december={steps:yearSteps,status:yearTerminal?.status,date:december.worldDate,
  obligations,money,overviewCash:overview?.summary.cashCents};
 const tvRows=obligations.filter(row=>row.source_type==='tv.initial-catalog');
 const sponsorRows=obligations.filter(row=>row.source_type==='sponsor.initial-catalog');
 check(yearTerminal?.status==='completed'&&december.worldDate==='2027-12-31'&&tvRows.length===12&&
  sponsorRows.length===1&&tvRows.every((row,index)=>row.installment_number===index+1&&
   row.due_date===row.settled_game_date&&row.state==='settled'&&row.amount_cents==='10000')&&
  sponsorRows[0].due_date==='2027-12-31'&&sponsorRows[0].settled_game_date==='2027-12-31'&&
  sponsorRows[0].state==='settled'&&sponsorRows[0].amount_cents==='240000',
  'all-real-tv-months-and-sponsor-settled-on-own-dates',report.december);
 check(BigInt(money.cash_delta)===360000n&&BigInt(money.opening)+BigInt(money.cash_delta)===BigInt(overview.summary.cashCents),
  'revenue-cents-reconcile-with-cash-and-overview',{money,overviewCash:overview.summary.cashCents});
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{
 try{if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  if(variant){const client=await pool.connect();try{await client.query('BEGIN');
   for(const table of ['catalog_world_match_templates','catalog_world_edition_templates','catalog_world_calendar_templates','catalog_world_player_base','catalog_world_club_base','catalog_world_base_versions','catalog_alignment_editions','catalog_players','catalog_import_versions'])
    await client.query(`DELETE FROM ${table} WHERE source_sha256=$1`,[variant]);
   await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}finally{client.release();}}
  report.after=await counts();
  report.after.variant_versions=variant?(await pool.query('SELECT count(*)::int AS count FROM catalog_import_versions WHERE source_sha256=$1',[variant])).rows[0].count:0;
  report.cleanupPassed=!report.cleanupError&&report.after.variant_versions===0&&report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players&&report.after.migrations===report.before.migrations;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-revenue-liquidation.json'),JSON.stringify(report,null,2)+'\n');
 await app.close();await pool.end();
}

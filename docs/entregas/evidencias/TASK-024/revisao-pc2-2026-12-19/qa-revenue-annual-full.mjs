import {evidencePath} from './qa-artifacts.mjs';
import {expectedPort,expectedCluster} from './qa-guard.mjs';
import process from 'node:process';
import { Buffer } from 'node:buffer';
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
 document._fixture={...document._fixture,variant:'dev024-revenue-annual-'+randomUUID()};
 const selected=document.paises.flatMap(c=>c.divisoes).flatMap(d=>d.clubes).find(c=>c.id===club);
 check(Boolean(selected),'fixture-club-found');
 for(const player of selected.jogadores){player.financeiro.salario_mensal=0;player.contrato.startsOn='2027-01-01';player.contrato.endsOn='2032-01-01';}
 selected.financeiro.patrocinios_iniciais=[{categoria:'master',empresa:'QA Receita Real',duracao_anos:2,pagamento:'anual',valor_anual:'2400'}];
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
 const sponsor=initialRevenueForCompetence({startsOn:state.worldDate,durationMonths:24,payment:'anual',annualCents:'240000'},'2027-12');
 report.scenario={worldDate:state.worldDate,nextMatch:state.nextMatch,nextCommitment:state.nextCommitment,persisted,sponsor};
 check(persisted.positive_salary===0&&persisted.obligations===0&&persisted.recurring_progress===0&&persisted.schedule_progress===0,'no-positive-salary-no-materialized-obligation',persisted);
 check(Boolean(sponsor)&&sponsor.dueDate>state.worldDate,'real-sponsor-term-due',sponsor??{});
 const requested=await app.worldAdvance.request(context,randomUUID(),BigInt(state.revision));
 report.request={job:requested.job?{targetDate:requested.job.targetDate,status:requested.job.status}:null,noCommitment:requested.noCommitment};
 check(Boolean(state.nextCommitment)&&state.nextCommitment.date===sponsor.dueDate&&!requested.noCommitment&&requested.job?.targetDate===sponsor.dueDate,'sponsor-due-in-agenda-and-continue',report.request);
 check((await pool.query(`SELECT count(*)::int n FROM save_finance_transactions WHERE save_id=$1`,[context.saveId])).rows[0].n===0,
   'no-cash-before-due');
 let completed=false;
 for(let step=0;step<10000;step++){const work=await app.worldAdvance.runStep(context.saveId);if(work.status==='completed'){completed=true;break;}}
 check(completed&&(await app.worldAdvance.state(context)).worldDate===sponsor.dueDate,'sponsor-target-completed');
 const settled=(await pool.query(`SELECT o.due_date::text due_date,o.settled_game_date::text settled_date,
   o.amount_cents::text amount_cents,t.game_date::text transaction_date
   FROM save_finance_obligations o JOIN save_finance_transactions t ON t.transaction_id=o.settlement_transaction_id
   WHERE o.save_id=$1 AND o.source_type='sponsor.initial-catalog' ORDER BY o.due_date`,[context.saveId])).rows;
 report.settledSponsor=settled;
 check(settled.length===1&&settled[0].due_date===sponsor.dueDate&&settled[0].settled_date===sponsor.dueDate&&
   settled[0].transaction_date===sponsor.dueDate&&settled[0].amount_cents===sponsor.amountCents,'sponsor-cash-only-on-due',settled);
 const afterFirst=await app.worldAdvance.state(context);
 const secondDue=initialRevenueForCompetence({startsOn:state.worldDate,durationMonths:24,payment:'anual',annualCents:'240000'},'2028-12');
 report.second={nextCommitment:afterFirst.nextCommitment,expectedDue:secondDue?.dueDate};
 check(Boolean(secondDue)&&afterFirst.nextCommitment?.date===secondDue.dueDate,
   'second-annual-installment-visible-after-first',report.second);
 const secondRequest=await app.worldAdvance.request(context,randomUUID(),BigInt(afterFirst.revision));
 check(secondRequest.job?.targetDate===secondDue.dueDate&&!secondRequest.noCommitment,
   'second-annual-continue-target');
 let secondCompleted=false;
 for(let step=0;step<10000;step++){const work=await app.worldAdvance.runStep(context.saveId);if(work.status==='completed'){secondCompleted=true;break;}}
 check(secondCompleted&&(await app.worldAdvance.state(context)).worldDate===secondDue.dueDate,'second-annual-target-completed');
 const both=(await pool.query(`SELECT o.due_date::text due_date,o.settled_game_date::text settled_date,
   o.amount_cents::text amount_cents,t.game_date::text transaction_date
   FROM save_finance_obligations o JOIN save_finance_transactions t ON t.transaction_id=o.settlement_transaction_id
   WHERE o.save_id=$1 AND o.source_type='sponsor.initial-catalog' ORDER BY o.due_date`,[context.saveId])).rows;
 report.bothInstallments=both;
 check(both.length===2&&both[0].due_date==='2027-12-31'&&both[1].due_date==='2028-12-31'&&
   both.every(x=>x.settled_date===x.due_date&&x.transaction_date===x.due_date&&x.amount_cents==='240000'),
   'two-annual-installments-on-correct-dates',both);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{
 try{if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  if(variant){const client=await pool.connect();try{await client.query('BEGIN');
   for(const table of ['catalog_world_match_templates','catalog_world_edition_templates','catalog_world_calendar_templates','catalog_world_player_base','catalog_world_club_base','catalog_world_base_versions','catalog_alignment_editions','catalog_players','catalog_import_versions'])
    await client.query(`DELETE FROM ${table} WHERE source_sha256=$1`,[variant]);
   await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}finally{client.release();}}
  report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players&&report.after.migrations===report.before.migrations;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-revenue-annual.json'),JSON.stringify(report,null,2)+'\n');
 await app.close();await pool.end();
}

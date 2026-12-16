import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
import { strict as assert } from 'node:assert';
import { createBackendComposition } from '../../src/shared/composition.js';
import { ImportCatalog } from '../../src/modules/catalog/application/use-cases/import-catalog.js';
import { validateCatalog } from '../../src/modules/catalog/domain/validate-catalog.js';
import { PostgresCatalogStore } from '../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js';
import { PostgresIdentityReconciliationStore } from '../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js';
import { PostgresWorldBasePreparation } from '../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js';
import { alignmentDefinition } from '../fixtures/catalog/alignment-definition.js';
import { salaryForCompetence } from '../../src/modules/finance/domain/recurring-contracts.js';
import type { Impact } from '../../../frontend/src/features/finance/impact.js';
import type { LightMyRequestResponse } from 'fastify';
import type { FinanceOverview } from '../../src/modules/finance/domain/overview.js';
import { parseApiConfig } from '../../src/presentation/http/api-config.js';
import { buildServer } from '../../src/presentation/http/server.js';

const evidence='docs/entregas/evidencias/TASK-023/revisao-2026-12-16';
const runtimeUrl=process.env.TEST_DATABASE_URL!,migratorUrl=process.env.TEST_MIGRATOR_DATABASE_URL!;
for(const url of [runtimeUrl,migratorUrl]){
 const parsed=new URL(url);assert.equal(parsed.hostname,'127.0.0.1');assert.equal(parsed.port,'5435');assert.equal(parsed.pathname,'/gestor_futebol_test');
}
const admin=new pg.Pool({connectionString:migratorUrl}),runtime=new pg.Pool({connectionString:runtimeUrl});
const composition=createBackendComposition('test');
const report:Record<string,unknown>={baseline:'a1fe9aaaad423e43c996768188002451843ed998',mode:'before-product-patch'};
const club='alignment-0-0';
/** Historical baseline function from a1fe9aaa: retained ONLY in QA, never used by product.
 * The first baseline execution imported the real frontend implementation, before its removal. */
function legacyImpactAt(impact:Impact,gameDate:string,end:string):bigint {
 let total=BigInt(impact.immediateCents);
 for(const row of impact.installments)if(row.date>=gameDate&&row.date<=end)total+=BigInt(row.cents);
 let cursor=gameDate.slice(0,7)+'-01';
 while(cursor<=end){
  const date=new Date(cursor+'T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+1);date.setUTCDate(0);
  const due=date.toISOString().slice(0,10);
  if(due>=gameDate&&due<=end&&due>=impact.salaryStartsOn&&due<=impact.salaryEndsOn)total-=BigInt(impact.monthlySalaryCents);
  date.setUTCDate(date.getUTCDate()+1);cursor=date.toISOString().slice(0,10);
 }
 return total;
}
let server:ReturnType<typeof buildServer>|undefined;
try{
 const identity=(await admin.query(`SELECT current_database() AS database,inet_server_port() AS port,
   shobj_description(d.oid,'pg_database') AS marker,pg_get_userbyid(d.datdba) AS owner,
   (SELECT count(*)::int FROM accounts) AS accounts,(SELECT count(*)::int FROM saves) AS saves,
   (SELECT count(*)::int FROM save_recovery_copies) AS copies,
   (SELECT count(*)::int FROM schema_migrations) AS migrations
   FROM pg_database d WHERE datname=current_database()`)).rows[0];
 assert.equal(identity.port,5435);assert.equal(identity.owner,'futebas_migrator');assert.equal(identity.marker,'futebas:task-004:test');
 assert.equal(identity.accounts,0);assert.equal(identity.saves,0);assert.equal(identity.copies,0);
 report.preflight=identity;
 await composition.verifyRuntimeDatabase();
 const document=JSON.parse(await readFile('backend/tests/fixtures/catalog/catalog-alignment-v1.json','utf8'));
 document._fixture={...document._fixture,variant:'task023-independent-qa-'+randomUUID()};
 const bytes=Buffer.from(JSON.stringify(document)),hash=createHash('sha256').update(bytes).digest('hex');
 const validated=validateCatalog(document);
 await new ImportCatalog(new PostgresCatalogStore(admin,runtime,false)).execute({sourceSha256:hash,sourceFile:'qa/task023-review-baseline',sourceBytes:bytes.length,format:validated.document.formato},validated.document,false);
 await new PostgresIdentityReconciliationStore(admin).initializeAssignments(hash);
 await admin.query(`UPDATE catalog_players SET financial_data=jsonb_set(financial_data,'{salario_mensal}','0') WHERE source_sha256=$1`,[hash]);
 await admin.query(`UPDATE catalog_clubs SET financial_data=financial_data||$3::jsonb WHERE source_sha256=$1 AND id=$2`,[hash,club,{
   televisao:{pagamento:'mensal',valor_anual:'30000000',valor_mensal:'2500000'},
   patrocinios_iniciais:[{categoria:'master',empresa:'QA Annual Sponsor',duracao_anos:1,pagamento:'mensal',valor_anual:'18000000',valor_mensal:'1500000'}]
 }]);
 for(const [kind,year] of [['annual',2027],['crossed',2026],['crossed',2027]] as const){
  const definition=alignmentDefinition(kind,year);
  await admin.query('INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition) VALUES($1,$2,$3,$4)',[hash,`fixture-division-${kind}`,definition.edition.seasonLabel,definition]);
 }
 await new PostgresWorldBasePreparation(admin).prepare(hash);
 const login='qa023_'+randomUUID().replaceAll('-',''),password=randomUUID()+randomUUID();
 await composition.authApplication.createInitialAccount(login,password);
 const owner=(await admin.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id as string;
 server=buildServer(parseApiConfig({...process.env,API_LOG_LEVEL:'silent',AUTH_ALLOWED_ORIGIN:'http://127.0.0.1:5185'}),undefined,composition.authApplication,composition.savesApplication,undefined,undefined,undefined,composition.financeApplication);
 const session=await server.inject({method:'POST',url:'/auth/login',headers:{origin:'http://127.0.0.1:5185'},payload:{login,password}});
 assert.equal(session.statusCode,200);const cookie=session.headers['set-cookie']!.toString().split(';')[0]!;
 const views=[];
 for(const model of [2,1] as const){
  const created=await composition.savesApplication.create(owner,randomUUID(),{managerName:'Independent QA model '+model,catalogVersion:hash,clubId:club,slotNumber:model});
  const context={accountId:owner,saveId:created.save.id};
  for(let i=0;i<100;i++){const step=await composition.worldInitializationWorker.runStep({saveId:context.saveId,batchSize:500});if(!step.claimed)break;}
  if(model===1){
   await admin.query(`INSERT INTO save_world_clubs(account_id,save_id,source_sha256,club_id,balance_cents)
    SELECT $1,$2,source_sha256,club_id,2000000000 FROM catalog_world_club_base WHERE source_sha256=$3 AND projection_version=(SELECT world_base_version FROM saves WHERE id=$2)`,[owner,context.saveId,hash]);
   await admin.query('UPDATE saves SET world_model=1 WHERE id=$1',[context.saveId]);
   await admin.query("UPDATE save_worlds SET storage_model='snapshot_v1',world_base_version=NULL WHERE save_id=$1",[context.saveId]);
  }else await admin.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{"balanceCents":"2000000000"}')`,[owner,context.saveId,club]);
  await admin.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
   VALUES($1,$2,'qa-three-million-payroll','staff','qa-coach','QA contracted payroll',$3,'2027-01-01','2028-01-01',300000000,'qa-task023','salary')`,[owner,context.saveId,club]);
  const counts=async()=>(await admin.query(`SELECT (SELECT count(*)::int FROM save_finance_obligations WHERE save_id=$1) AS obligations,
   (SELECT count(*)::int FROM save_finance_transactions WHERE save_id=$1) AS transactions,(SELECT count(*)::int FROM events WHERE save_id=$1) AS events,
   (SELECT count(*)::int FROM event_outbox WHERE save_id=$1) AS outbox,(SELECT count(*)::int FROM command_receipts WHERE save_id=$1) AS receipts,
   (SELECT count(*)::int FROM save_finance_openings WHERE save_id=$1) AS openings`,[context.saveId])).rows[0];
  const before=await counts();
  const url=`/saves/${context.saveId}/finance/clubs/${club}/overview`;
  const response:LightMyRequestResponse=await server.inject({method:'GET',url,headers:{cookie}});assert.equal(response.statusCode,200,response.body);
  const value:FinanceOverview=response.json().finance;
  const annual=value.projections!.find((p:{end:string})=>p.end==='2027-12-31')!;
  assert.equal(annual.contractedCents,'2000000000');assert.notEqual(annual.contractedCents,'3200000000');
  assert.deepEqual(await counts(),before);
  const recurring=await composition.financeRecurringWorker.runStep({saveId:context.saveId});
  const afterScheduling:FinanceOverview=(await server.inject({method:'GET',url,headers:{cookie}})).json().finance;
  const annualAfter=afterScheduling.projections!.find((p:{end:string})=>p.end==='2027-12-31')!;
  assert.equal(annualAfter.contractedCents,'2400000000');
  views.push({model,saveId:context.saveId,gameDate:value.gameDate,httpStatus:response.statusCode,cash:value.summary.cashCents,
   expectedAnnualCents:'3200000000',beforeMaterializationAnnualCents:annual.contractedCents,countsBeforeGet:before,
   countsAfterGet:before,afterJanuaryScheduleAnnualCents:annualAfter.contractedCents,recurring,countsAfterScheduling:await counts(),
   missingCategoryComposition:!('categories' in value)&&!('categories' in value.summary)});
 }
 report.FIN02301={status:'REPRODUZIDO',annualOracle:{opening:'2000000000',tv:'3000000000',sponsor:'1800000000',salary:'3600000000',result:'3200000000'},views};
 const term={termId:'qa',kind:'staff' as const,subjectId:'qa',subjectName:'QA',clubId:club,startsOn:'2027-01-16',endsOn:'2028-01-01',monthlySalaryCents:'310000'};
 const salary=salaryForCompetence(term,'2027-01')!;
 const impact=legacyImpactAt({immediateCents:'0',installments:[],monthlySalaryCents:'310000',salaryStartsOn:term.startsOn,salaryEndsOn:term.endsOn},'2027-01-16','2027-01-31');
 assert.equal(salary.amountCents,'160000');assert.equal(impact,-310000n);
 report.FIN02303={status:'REPRODUZIDO',startsOn:term.startsOn,endsOn:term.endsOn,monthlyCents:term.monthlySalaryCents,realPayrollCents:salary.amountCents,simulatorPayableCents:(-impact).toString()};
 const frontend=await readFile('frontend/src/features/finance/finance-screen.tsx','utf8'),client=await readFile('frontend/src/features/finance/finance-api.ts','utf8');
 report.FIN02302={status:'CONFIRMADO_ESTATICAMENTE',screenHasCategoryPayment:frontend.includes('pay-category'),clientHasCategoryPayment:client.includes('pay-category'),browserExecuted:false};
 report.FIN02304={status:'CONFIRMADO_HTTP_PARCIAL',categoriesAbsent:true,reversalExecuted:false,note:'Two HTTP responses expose no category totals. Reversal runtime and browser reserved for final QA.'};
 report.preservedFixture={accountId:owner,catalogVersion:hash,note:'Dedicated QA-only rows retained for developer reproduction; no credentials stored.'};
 await writeFile(`${evidence}/qa-baseline.json`,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({result:'BASELINE_DEFECTS_REPRODUCED',models:views.length,fin01Expected:'3200000000',fin01Observed:['2000000000','2400000000'],fin03Real:'160000',fin03Preview:'310000'}));
}finally{await server?.close();await composition.close();await runtime.end();await admin.end();}

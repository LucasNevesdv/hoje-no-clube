/** Annual sponsorship, July origin and expired contract: independent persisted QA fixtures. */
import {strict as assert} from 'node:assert';import {createHash,randomUUID} from 'node:crypto';import {readFile,writeFile} from 'node:fs/promises';import pg from 'pg';
import {createBackendComposition} from '../../src/shared/composition.js';import {ImportCatalog} from '../../src/modules/catalog/application/use-cases/import-catalog.js';import {validateCatalog} from '../../src/modules/catalog/domain/validate-catalog.js';import {PostgresCatalogStore} from '../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js';import {PostgresIdentityReconciliationStore} from '../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js';import {PostgresWorldBasePreparation} from '../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js';import {alignmentDefinition} from '../fixtures/catalog/alignment-definition.js';
import {parseApiConfig} from '../../src/presentation/http/api-config.js';import {buildServer} from '../../src/presentation/http/server.js';
import {nodePayloadHasher} from '../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';
assert.equal(process.env.QA_TASK023_WRITE_AUTH,'isolated-5435');for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[key]!);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5435');assert.equal(u.pathname,'/gestor_futebol_test');}
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL}),app=createBackendComposition('test');const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16';const report:unknown[]=[];
const originUrl='http://127.0.0.1:5185';const server=buildServer(parseApiConfig({...process.env,API_LOG_LEVEL:'silent',AUTH_ALLOWED_ORIGIN:originUrl}),undefined,app.authApplication,app.savesApplication,undefined,undefined,undefined,app.financeApplication);
try{
 await app.verifyRuntimeDatabase();const document=JSON.parse(await readFile('backend/tests/fixtures/catalog/catalog-alignment-v1.json','utf8'));document._fixture.variant='qa023-annual-'+randomUUID();
 for(const country of document.paises)for(const division of country.divisoes)for(const club of division.clubes){
  for(const player of club.jogadores)player.financeiro.salario_mensal=0;
  delete club.financeiro.televisao;club.financeiro.patrocinios_iniciais=[{categoria:'master',empresa:'QA Annual',duracao_anos:1,pagamento:'anual',valor_anual:120}];
 }
 const bytes=Buffer.from(JSON.stringify(document)),hash=createHash('sha256').update(bytes).digest('hex'),validated=validateCatalog(document);
 await new ImportCatalog(new PostgresCatalogStore(db,db,false)).execute({sourceSha256:hash,sourceFile:'qa/task023-annual-revenue',sourceBytes:bytes.length,format:validated.document.formato},validated.document,false);await new PostgresIdentityReconciliationStore(db).initializeAssignments(hash);
 for(const[kind,year]of[['annual',2027],['crossed',2026],['crossed',2027]]as const){const d=alignmentDefinition(kind,year);await db.query('INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition) VALUES($1,$2,$3,$4)',[hash,`fixture-division-${kind}`,d.edition.seasonLabel,d]);}
 await new PostgresWorldBasePreparation(db).prepare(hash);const login='qa023_annual_'+randomUUID().replaceAll('-',''),password=randomUUID()+randomUUID();await app.authApplication.createInitialAccount(login,password);const accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id as string;
 const session=await server.inject({method:'POST',url:'/auth/login',headers:{origin:originUrl},payload:{login,password}});assert.equal(session.statusCode,200);const cookie=session.headers['set-cookie']!.toString().split(';')[0]!;
 for(const[slot,clubId,origin,expected]of[[1,'alignment-0-0','2027-01-01','111200'],[2,'alignment-1-0','2027-07-01','100000']]as const){
  const save=await app.savesApplication.create(accountId,randomUUID(),{managerName:'Independent QA annual '+slot,catalogVersion:hash,clubId,slotNumber:slot});const ctx={accountId,saveId:save.save.id};for(let i=0;i<100;i++)if(!(await app.worldInitializationWorker.runStep({saveId:ctx.saveId,batchSize:500})).claimed)break;
  await db.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{"balanceCents":"100000"}')`,[accountId,ctx.saveId,clubId]);
  if(slot===1)await db.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
   VALUES($1,$2,'until-september','staff','qa-until-september','QA expires September',$3,'2027-01-01','2027-09-01',100,'qa.task023.annual','until-september')`,[accountId,ctx.saveId,clubId]);
  const count=async()=>(await db.query(`SELECT s.revision::text,(SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,
   (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,(SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events FROM saves s WHERE s.account_id=$1 AND s.id=$2`,[accountId,ctx.saveId])).rows[0];
  const before=await count();const response=await server.inject({method:'GET',url:`/saves/${ctx.saveId}/finance/clubs/${clubId}/overview`,headers:{cookie}});assert.equal(response.statusCode,200,response.body);
  const view=response.json().finance;assert.equal(view.gameDate,origin);assert.equal(view.projections.find((row:{end:string})=>row.end==='2027-12-31').contractedCents,expected);assert.equal(view.projections[0].contractedCents,slot===1?'99900':'100000');assert.deepEqual(await count(),before);
  const sample:{slot:number;saveId:string;origin:string;annualContractedCents:string;httpStatus:number;readOnlyCounts:unknown;expiredAnnualContractedCents?:string;leap?:unknown;futureMaterialized?:unknown}={slot,saveId:ctx.saveId,origin,annualContractedCents:expected,httpStatus:response.statusCode,readOnlyCounts:before};
  if(slot===1){
   await app.financeApplication.createObligation(ctx,randomUUID(),BigInt((await app.savesApplication.get(ctx))!.revision),{direction:'payable',clubId,counterpartyType:'person',counterpartyId:null,
    counterpartyName:'QA expires September',beneficiaryId:'qa-until-september',beneficiaryName:'QA expires September',category:'salario_funcionarios',sourceType:'salary.staff',sourceId:nodePayloadHasher.hash(['until-september',clubId,'2027-08']),installmentNumber:1,amountCents:'100',dueDate:'2027-08-31',currency:'BRL'});
   const futureBefore=await count();const futureResponse=await server.inject({method:'GET',url:`/saves/${ctx.saveId}/finance/clubs/${clubId}/overview`,headers:{cookie}});assert.equal(futureResponse.statusCode,200,futureResponse.body);
   assert.equal(futureResponse.json().finance.projections.find((row:{end:string})=>row.end==='2027-12-31').contractedCents,expected);assert.deepEqual(await count(),futureBefore);
   sample.futureMaterialized={competence:'2027-08',amountCents:'100',annualUnchangedCents:expected,httpStatus:200,readOnlyCounts:futureBefore};
   await db.query("UPDATE saves SET world_date='2027-12-31' WHERE account_id=$1 AND id=$2",[accountId,ctx.saveId]);await db.query("UPDATE save_worlds SET world_date='2027-12-31' WHERE account_id=$1 AND save_id=$2",[accountId,ctx.saveId]);
   for(let i=0;i<100;i++){const r=await app.financeRecurringWorker.runStep({saveId:ctx.saveId});assert.deepEqual(r.blocked??[],[]);if(!r.claimed)break;}
   await app.financeApplication.processDue(ctx,randomUUID(),BigInt((await app.savesApplication.get(ctx))!.revision));assert.equal((await app.financeApplication.reconcile(ctx,clubId))!.balanceCents,'111200');
   await db.query("UPDATE saves SET world_date='2028-01-01' WHERE account_id=$1 AND id=$2",[accountId,ctx.saveId]);await db.query("UPDATE save_worlds SET world_date='2028-01-01' WHERE account_id=$1 AND save_id=$2",[accountId,ctx.saveId]);
   const expired=await app.financeApplication.overview(ctx,clubId);assert.equal(expired!.projections!.find(row=>row.end==='2028-12-31')!.contractedCents,'111200');sample.expiredAnnualContractedCents='111200';
   await db.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
    VALUES($1,$2,'leap-future-staff','staff','qa-leap','QA leap future staff',$3,'2028-02-16','2028-03-01',290000,'qa.task023.annual','leap')`,[accountId,ctx.saveId,clubId]);
   await db.query("UPDATE saves SET world_date='2028-02-15' WHERE account_id=$1 AND id=$2",[accountId,ctx.saveId]);await db.query("UPDATE save_worlds SET world_date='2028-02-15' WHERE account_id=$1 AND save_id=$2",[accountId,ctx.saveId]);
   const leapBefore=await count();const leap=await server.inject({method:'GET',url:`/saves/${ctx.saveId}/finance/clubs/${clubId}/overview`,headers:{cookie}});assert.equal(leap.statusCode,200,leap.body);
   const leapMonth=leap.json().finance.projections.find((row:{end:string})=>row.end==='2028-02-29');assert.equal(leapMonth.payablesCents,'140000');assert.equal(leapMonth.contractedCents,'-28800');assert.deepEqual(await count(),leapBefore);
   sample.leap={worldDate:'2028-02-15',httpStatus:200,monthEnd:leapMonth.end,monthlySalaryCents:'290000',effectiveDays:14,payablesCents:leapMonth.payablesCents,contractedCents:leapMonth.contractedCents,readOnlyCounts:leapBefore};
  }
  report.push(sample);
 }
 console.log(JSON.stringify(report));
}finally{await writeFile(`${path}/qa-final-annual-revenue.json`,JSON.stringify(report,null,2));await server.close();await Promise.all([app.close(),db.end()]);}

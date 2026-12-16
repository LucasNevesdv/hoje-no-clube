/** Two independent worker compositions, one reused August origin plus missing origins in the same batch. */
import{strict as assert}from'node:assert';import{randomUUID}from'node:crypto';import{readFile,writeFile}from'node:fs/promises';import pg from'pg';import{createBackendComposition}from'../../src/shared/composition.js';import{nodePayloadHasher}from'../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';
assert.equal(process.env.QA_TASK023_WRITE_AUTH,'isolated-5435');for(const k of['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[k]!);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5435');assert.equal(u.pathname,'/gestor_futebol_test');}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16',pre=JSON.parse(await readFile(`${path}/qa-future-materialization-prestate.json`,'utf8'));
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL}),first=createBackendComposition('test'),second=createBackendComposition('test');const report:Record<string,unknown>={};
try{
 await first.verifyRuntimeDatabase();await second.verifyRuntimeDatabase();const accountId=pre.save.account_id as string,clubId='alignment-0-0';
 const save=await first.savesApplication.create(accountId,randomUUID(),{managerName:'Independent QA two recurring workers',catalogVersion:pre.save.catalog_version_sha256,clubId,slotNumber:2}),ctx={accountId,saveId:save.save.id};report.saveId=ctx.saveId;
 for(let n=0;n<100;n++)if(!(await first.worldInitializationWorker.runStep({saveId:ctx.saveId,batchSize:500})).claimed)break;
 await db.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{"balanceCents":"100000"}')`,[accountId,ctx.saveId,clubId]);
 for(const term of['concurrent-A','concurrent-B'])await db.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
  VALUES($1,$2,$3,'staff',$3,$3,$4,'2027-01-01','2027-09-01',100,'qa.task023.concurrent',$3)`,[accountId,ctx.saveId,term,clubId]);
 const original=await first.financeApplication.createObligation(ctx,randomUUID(),BigInt((await first.savesApplication.get(ctx))!.revision),{direction:'payable',clubId,counterpartyType:'person',counterpartyId:null,counterpartyName:'concurrent-A',beneficiaryId:'concurrent-A',beneficiaryName:'concurrent-A',category:'salario_funcionarios',sourceType:'salary.staff',sourceId:nodePayloadHasher.hash(['concurrent-A',clubId,'2027-08']),installmentNumber:1,amountCents:'100',dueDate:'2027-08-31',currency:'BRL'});
 await db.query("UPDATE saves SET world_date='2027-12-31' WHERE account_id=$1 AND id=$2",[accountId,ctx.saveId]);await db.query("UPDATE save_worlds SET world_date='2027-12-31' WHERE account_id=$1 AND save_id=$2",[accountId,ctx.saveId]);
 const rounds:unknown[]=[];let exhausted=false;
 for(let n=0;n<100;n++){
  const results=await Promise.all([first.financeRecurringWorker.runStep({saveId:ctx.saveId}),second.financeRecurringWorker.runStep({saveId:ctx.saveId})]);
  for(const result of results)assert.deepEqual(result.blocked??[],[]);rounds.push(results);
  if(results.every(result=>!result.claimed)){exhausted=true;break;}
 }
 assert.equal(exhausted,true);
 const counts=(await db.query(`SELECT count(*)::int AS total,count(DISTINCT(source_type,source_id,installment_number))::int AS unique_origins,
  count(*) FILTER(WHERE source_type='salary.staff')::int AS salary_count,sum(amount_cents) FILTER(WHERE source_type='salary.staff')::text AS salary_cents
  FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2`,[accountId,ctx.saveId])).rows[0];assert.equal(counts.total,24);assert.equal(counts.unique_origins,24);assert.equal(counts.salary_count,16);assert.equal(counts.salary_cents,'1600');
 const duplicateEvents=(await db.query(`SELECT payload->>'sourceType' AS type,payload->>'sourceId' AS id,payload->>'installmentNumber' AS installment,count(*)::int AS count
  FROM events WHERE account_id=$1 AND save_id=$2 AND event_type='finance.obligation-recorded' GROUP BY 1,2,3 HAVING count(*)>1`,[accountId,ctx.saveId])).rows;assert.deepEqual(duplicateEvents,[]);
 const reused=(await db.query('SELECT obligation_id,amount_cents::text,state FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND obligation_id=$3',[accountId,ctx.saveId,original.obligation.obligationId])).rows;assert.deepEqual(reused,[{obligation_id:original.obligation.obligationId,amount_cents:'100',state:'scheduled'}]);
 const due=(await db.query('SELECT competence::text,cursor_club_id,completed FROM save_finance_recurring_progress WHERE account_id=$1 AND save_id=$2',[accountId,ctx.saveId])).rows;assert.deepEqual(due,[{competence:'2027-12-01',cursor_club_id:null,completed:true}]);
 assert.equal((await first.financeApplication.overview(ctx,clubId))!.projections!.find(row=>row.end==='2027-12-31')!.contractedCents,'110400');
 report.rounds=rounds;report.counts=counts;report.duplicateEvents=duplicateEvents;report.reused=reused;report.due=due;report.annualContractedCents='110400';
}catch(error){report.failure=error instanceof Error?error.stack:String(error);throw error;}
finally{await writeFile(`${path}/qa-two-recurring-workers.json`,JSON.stringify(report,null,2));await Promise.all([db.end(),first.close(),second.close()]);}

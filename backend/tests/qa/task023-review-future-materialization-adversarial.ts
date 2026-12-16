/** Existing economic origin: labels/settled must reuse, amount/date/beneficiary divergence must roll back. */
import{strict as assert}from'node:assert';import{randomUUID}from'node:crypto';import{readFile,writeFile}from'node:fs/promises';import pg from'pg';import{createBackendComposition}from'../../src/shared/composition.js';import{nodePayloadHasher}from'../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';
assert.equal(process.env.QA_TASK023_WRITE_AUTH,'isolated-5435');for(const k of['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[k]!);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5435');assert.equal(u.pathname,'/gestor_futebol_test');}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16',pre=JSON.parse(await readFile(`${path}/qa-future-materialization-prestate.json`,'utf8'));
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL}),app=createBackendComposition('test');const report:{cases:unknown[];failure?:string}={cases:[]};
try{
 await app.verifyRuntimeDatabase();const login='qa023_origins_'+randomUUID().replaceAll('-','');await app.authApplication.createInitialAccount(login,randomUUID()+randomUUID());const accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id as string;
 const tests=[{id:'labels',amount:'100',due:'2027-08-31',beneficiary:'qa-until-september',conflict:false,settled:false},
  {id:'settled',amount:'100',due:'2027-08-31',beneficiary:'qa-until-september',conflict:false,settled:true},
  {id:'amount',amount:'101',due:'2027-08-31',beneficiary:'qa-until-september',conflict:true,settled:false},
  {id:'date',amount:'100',due:'2027-08-30',beneficiary:'qa-until-september',conflict:true,settled:false},
  {id:'beneficiary',amount:'100',due:'2027-08-31',beneficiary:'different-economic-beneficiary',conflict:true,settled:false}];
 for(const[index,test]of tests.entries()){
  const clubId='alignment-0-0',created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'Independent QA origin '+test.id,catalogVersion:pre.save.catalog_version_sha256,clubId,slotNumber:index+1});const ctx={accountId,saveId:created.save.id};
  for(let i=0;i<100;i++)if(!(await app.worldInitializationWorker.runStep({saveId:ctx.saveId,batchSize:500})).claimed)break;
  await db.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{"balanceCents":"100000"}')`,[accountId,ctx.saveId,clubId]);
  await db.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
   VALUES($1,$2,'until-september','staff','qa-until-september','QA expires September',$3,'2027-01-01','2027-09-01',100,'qa.task023.annual','until-september')`,[accountId,ctx.saveId,clubId]);
  const revision=async()=>BigInt((await app.savesApplication.get(ctx))!.revision);
  const booked=await app.financeApplication.createObligation(ctx,randomUUID(),await revision(),{direction:'payable',clubId,counterpartyType:'person',counterpartyId:null,counterpartyName:test.id==='labels'?'Old display label':'QA expires September',
   beneficiaryId:test.beneficiary,beneficiaryName:test.id==='labels'?'Old display label':'QA expires September',category:'salario_funcionarios',sourceType:'salary.staff',sourceId:nodePayloadHasher.hash(['until-september',clubId,'2027-08']),installmentNumber:1,amountCents:test.amount,dueDate:test.due,currency:'BRL'});
  const setDate=async(date:string)=>{await db.query('UPDATE saves SET world_date=$3 WHERE account_id=$1 AND id=$2',[accountId,ctx.saveId,date]);await db.query('UPDATE save_worlds SET world_date=$3 WHERE account_id=$1 AND save_id=$2',[accountId,ctx.saveId,date]);};
  if(test.settled){await setDate('2027-08-31');await app.financeApplication.processDue(ctx,randomUUID(),await revision());}
  await setDate('2027-12-31');
  const existing=async()=>(await db.query(`SELECT obligation_id,origin_fingerprint,beneficiary_name,counterparty_name,amount_cents::text,due_date::text,state FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND obligation_id=$3`,[accountId,ctx.saveId,booked.obligation.obligationId])).rows[0];
  const original=await existing();
  const atomicState=async()=>({save:(await db.query('SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2',[accountId,ctx.saveId])).rows,
   due:(await db.query('SELECT competence::text,cursor_club_id,completed FROM save_finance_recurring_progress WHERE account_id=$1 AND save_id=$2',[accountId,ctx.saveId])).rows,
   schedule:(await db.query('SELECT competence::text,cursor_club_id,completed FROM save_finance_recurring_schedule_progress WHERE account_id=$1 AND save_id=$2',[accountId,ctx.saveId])).rows,
   count:(await db.query(`SELECT (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,(SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events,(SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) AS receipts`,[accountId,ctx.saveId])).rows});
  let stopped=false,conflictReason='',rollbackState:unknown,reusedBatchNoEffects=false;
  for(let i=0;i<100;i++){
   const before=await atomicState(),step=await app.financeRecurringWorker.runStep({saveId:ctx.saveId});
   if(step.blocked?.length){assert.equal(test.conflict,true,JSON.stringify(step));assert.equal(step.blocked.length,1);conflictReason=step.blocked[0]!.reason;assert(!conflictReason.includes('unique constraint'),'Conflict must be semantic, not SQL collision');assert.deepEqual(await atomicState(),before,'Rejected origin must not advance cursor/revision/effects');rollbackState=before;stopped=true;break;}
   if(!test.conflict&&before.due[0]?.competence==='2027-07-01'&&before.schedule[0]?.competence==='2027-08-01'&&step.claimed){
    const after=await atomicState();assert.equal(step.obligations,0);assert.deepEqual(after.save,before.save);assert.deepEqual(after.count,before.count);reusedBatchNoEffects=true;
   }
   if(!step.claimed){assert.equal(test.conflict,false,'Divergent origin must not silently be reused');stopped=true;break;}
  }
  assert.equal(stopped,true);assert.deepEqual(await existing(),original,'Persisted labels, fingerprint, ID, amount and state are immutable');
  if(!test.conflict)assert.equal((await app.financeApplication.overview(ctx,clubId))!.projections!.find(row=>row.end==='2027-12-31')!.contractedCents,'111200');
  if(!test.conflict)assert.equal(reusedBatchNoEffects,true);
  report.cases.push({id:test.id,saveId:ctx.saveId,conflict:test.conflict,conflictReason,original,originalPreserved:true,rollbackState,reusedBatchNoEffects,annualContractedCents:test.conflict?null:'111200'});
 }
}catch(error){report.failure=error instanceof Error?error.stack:String(error);throw error;}
finally{await writeFile(`${path}/qa-future-materialization-adversarial.json`,JSON.stringify(report,null,2));await Promise.all([db.end(),app.close()]);}

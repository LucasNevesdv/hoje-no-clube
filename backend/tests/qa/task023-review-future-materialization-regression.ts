/** Correct oracle for future salary already persisted under the shared economic identity. */
import {strict as assert}from'node:assert';import{writeFile}from'node:fs/promises';import pg from'pg';import{createBackendComposition}from'../../src/shared/composition.js';
assert.equal(process.env.QA_TASK023_WRITE_AUTH,'isolated-5435');for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[key]!);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5435');assert.equal(u.pathname,'/gestor_futebol_test');}
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL}),app=createBackendComposition('test');const saveId='49a8c0e1-d9cb-518d-89a1-79198b41cd22';const results:unknown[]=[];
try{
 const save=(await db.query('SELECT account_id,manager_name,world_date::text FROM saves WHERE id=$1',[saveId])).rows[0];assert.equal(save.manager_name,'Independent QA annual 1');const ctx={accountId:save.account_id as string,saveId};
 const futureBefore=(await db.query("SELECT obligation_id,source_type,source_id,installment_number,amount_cents::text,due_date::text,state FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='salary.staff' AND due_date='2027-08-31'",[ctx.accountId,saveId])).rows;assert.equal(futureBefore.length,1);
 const counts=async()=>(await db.query(`SELECT s.revision::text,(SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,
  (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events,(SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) AS receipts FROM saves s WHERE s.account_id=$1 AND s.id=$2`,[ctx.accountId,saveId])).rows[0];
 for(let i=0;i<100;i++){
  const before=await counts(),step=await app.financeRecurringWorker.runStep({saveId}),after=await counts();results.push({step,before,after});console.log(JSON.stringify(step));assert.deepEqual(step.blocked??[],[],'Worker must reuse an existing identical future salary obligation, never stop on duplicate economic identity');
  if(step.claimed&&step.obligations===0)assert.deepEqual(after,before,'A cursor-only/all-reused batch cannot append obligations/events/receipts or advance revision');
  if(!step.claimed)break;
 }
 const futureAfter=(await db.query("SELECT obligation_id,source_type,source_id,installment_number,amount_cents::text,due_date::text,state FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='salary.staff' AND due_date='2027-08-31'",[ctx.accountId,saveId])).rows;
 assert.deepEqual(futureAfter,futureBefore,'Original obligation identity and amount must survive worker materialization');
 assert.equal((await app.financeApplication.overview(ctx,'alignment-0-0'))!.projections!.find(row=>row.end==='2027-12-31')!.contractedCents,'111200');
}finally{await writeFile('docs/entregas/evidencias/TASK-023/revisao-2026-12-16/qa-future-materialization-regression.json',JSON.stringify({saveId,results},null,2));await Promise.all([db.end(),app.close()]);}

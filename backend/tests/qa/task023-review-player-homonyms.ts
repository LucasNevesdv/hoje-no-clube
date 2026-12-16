/** Two actual player occurrences, identical name and full-month salary, distinct economic obligations. */
import{strict as assert}from'node:assert';import{readFile,writeFile}from'node:fs/promises';import pg from'pg';import{createBackendComposition}from'../../src/shared/composition.js';
assert.equal(process.env.QA_TASK023_WRITE_AUTH,'isolated-5435');for(const k of['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[k]!);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5435');assert.equal(u.pathname,'/gestor_futebol_test');}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16',proof=JSON.parse(await readFile(`${path}/qa-complete-review-fixtures.json`,'utf8'));
const fixture=proof.fixtures.find((row:{case:string;model:number})=>row.case==='future-B-current-A'&&row.model===1),ctx={accountId:fixture.accountId as string,saveId:fixture.saveId as string};
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL}),app=createBackendComposition('test');
try{
 await app.verifyRuntimeDatabase();const save=(await db.query('SELECT manager_name,world_date::text FROM saves WHERE account_id=$1 AND id=$2',[ctx.accountId,ctx.saveId])).rows[0];assert.match(save.manager_name,/^Independent QA reviewer /);assert.equal(save.world_date,'2027-01-16');
 await db.query("UPDATE saves SET world_date='2027-01-31' WHERE account_id=$1 AND id=$2",[ctx.accountId,ctx.saveId]);await db.query("UPDATE save_worlds SET world_date='2027-01-31' WHERE account_id=$1 AND save_id=$2",[ctx.accountId,ctx.saveId]);
 for(let n=0;n<50;n++){const r=await app.financeRecurringWorker.runStep({saveId:ctx.saveId});assert.deepEqual(r.blocked??[],[]);if(!r.claimed)break;}
 const rows=(await db.query(`SELECT beneficiary_id,beneficiary_name,amount_cents::text,source_type,source_id,installment_number
  FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND club_id='alignment-0-0' AND source_type='salary.player' AND due_date='2027-01-31' ORDER BY beneficiary_id`,[ctx.accountId,ctx.saveId])).rows;
 assert.equal(rows.length,2);for(const row of rows){assert.equal(row.beneficiary_name,'Alex QA Homonym');assert.equal(row.amount_cents,'310000');}
 assert.equal(new Set(rows.map(row=>row.source_id)).size,2);assert.equal(new Set(rows.map(row=>row.beneficiary_id)).size,2);
 assert.equal((await app.financeApplication.overview(ctx,'alignment-0-1'))!.projections!.find(row=>row.end==='2027-12-31')!.payablesCents,'3720000');
 await writeFile(`${path}/qa-player-homonyms.json`,JSON.stringify({saveId:ctx.saveId,model:1,rows,totalCents:'620000',sameNameSameSalaryDifferentOccurrences:true},null,2));
}finally{await Promise.all([db.end(),app.close()]);}

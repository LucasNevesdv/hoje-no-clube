import{strict as assert}from'node:assert';import{readFile,writeFile}from'node:fs/promises';import pg from'pg';import{createBackendComposition}from'../../src/shared/composition.js';
for(const k of['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[k]!);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5435');assert.equal(u.pathname,'/gestor_futebol_test');}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16',baseline=JSON.parse(await readFile(`${path}/qa-baseline.json`,'utf8')),temporal=JSON.parse(await readFile(`${path}/qa-final-annual-revenue.json`,'utf8'));
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL}),app=createBackendComposition('test'),report:unknown[]=[];
try{
 await app.verifyRuntimeDatabase();
 for(const[id,expected,done]of[...baseline.FIN02301.views.map((row:{saveId:string})=>[row.saveId,'3200000000',true]),[temporal.find((row:{slot:number})=>row.slot===2).saveId,'100000',false]]as [string,string,boolean][]){
  const save=(await db.query('SELECT account_id,manager_name,world_model FROM saves WHERE id=$1',[id])).rows[0];assert.match(save.manager_name,/^Independent QA /);const ctx={accountId:save.account_id as string,saveId:id};
  const counts=async()=>(await db.query(`SELECT s.revision::text,(SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,(SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,(SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events,(SELECT count(*)::int FROM event_outbox WHERE account_id=$1 AND save_id=$2) AS outbox,(SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) AS receipts,(SELECT count(*)::int FROM save_finance_openings WHERE account_id=$1 AND save_id=$2) AS openings FROM saves s WHERE s.account_id=$1 AND s.id=$2`,[ctx.accountId,id])).rows[0];
  const before=await counts();
  for(let n=0;n<3;n++){const summary=await app.financeApplication.overview(ctx,'alignment-'+(done?'0':'1')+'-0','month','summary');assert.equal(summary!.summary.cashCents,expected);assert.equal('projections'in summary!,false);assert.equal('composition'in summary!,false);assert.equal('entries'in summary!,false);}
  assert.deepEqual(await counts(),before);
  if(done){const restarted=createBackendComposition('test');try{const result=await restarted.financeRecurringWorker.runStep({saveId:id});assert.equal(result.claimed,false);assert.deepEqual(result.blocked??[],[]);assert.deepEqual(await counts(),before);}finally{await restarted.close();}}
  report.push({saveId:id,model:save.world_model,summaryReads:3,cashCents:expected,countsUnchanged:before,coldOpening:!done,restartedWorkerNoWork:done});
 }
}finally{await writeFile(`${path}/qa-summary-readonly.json`,JSON.stringify(report,null,2));await Promise.all([db.end(),app.close()]);}

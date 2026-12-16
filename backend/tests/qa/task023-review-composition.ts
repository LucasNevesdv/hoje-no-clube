/** Read-only category/account reconciliation of the two completed annual fixtures. */
import { strict as assert } from 'node:assert';
import { readFile,writeFile } from 'node:fs/promises';
import pg from 'pg';
import { createBackendComposition } from '../../src/shared/composition.js';
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){
 const url=new URL(process.env[key]!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'5435');assert.equal(url.pathname,'/gestor_futebol_test');
}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16';
const proof=JSON.parse(await readFile(`${path}/qa-baseline.json`,'utf8'));
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL});const app=createBackendComposition('test');
const report:unknown[]=[];
try{
 await app.verifyRuntimeDatabase();
 for(const fixture of proof.FIN02301.views){
  const ctx={accountId:proof.preservedFixture.accountId as string,saveId:fixture.saveId as string};
  const before=(await db.query('SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2',[ctx.accountId,ctx.saveId])).rows[0];
  const first=await app.financeApplication.overview(ctx,'alignment-0-0','year','full',1,1);
  const second=await app.financeApplication.overview(ctx,'alignment-0-0','year','full',2,25);
  assert.deepEqual(first!.composition,second!.composition,'Composition must not depend on page or size');
  assert(first!.pagination.total>25);assert.equal(first!.entries!.length,1);
  const c=first!.composition!;assert.equal(c.operationalResultCents,'1200000000');assert.equal(c.netCents,'1200000000');
  assert.equal(c.nonOperationalCents,'0');assert.equal(c.financingCents,'0');
  assert.equal(c.categories.find(row=>row.category==='direitos_tv')!.revenueCents,'3000000000');
  assert.equal(c.categories.find(row=>row.category==='patrocinio')!.revenueCents,'1800000000');
  assert.equal(c.categories.find(row=>row.category==='salario_funcionarios')!.expenseCents,'3600000000');
  const rec=await app.financeApplication.reconcile(ctx,'alignment-0-0');
  assert.equal(rec!.operationalRevenueCents,'4800000000');assert.equal(rec!.operationalExpenseCents,'3600000000');
  assert.equal(rec!.infrastructureDebtCents,'0');assert.equal(rec!.balanceCents,'3200000000');assert.equal(rec!.reconciled,true);
  assert.equal(c.categories.reduce((sum,row)=>sum+BigInt(row.resultCents),0n).toString(),c.operationalResultCents);
  assert.equal((BigInt(c.operationalResultCents)+BigInt(c.nonOperationalCents)).toString(),c.netCents);
  assert.deepEqual((await db.query('SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2',[ctx.accountId,ctx.saveId])).rows[0],before);
  report.push({model:fixture.model,totalEntries:first!.pagination.total,pageOneEntries:first!.entries!.length,composition:c,reconciliation:{
   revenueCents:rec!.operationalRevenueCents,expenseCents:rec!.operationalExpenseCents,debtCents:rec!.infrastructureDebtCents,cashCents:rec!.balanceCents},readOnlyRevision:before});
 }
 console.log(JSON.stringify(report));
}finally{await writeFile(`${path}/qa-final-composition.json`,JSON.stringify(report,null,2));await Promise.all([db.end(),app.close()]);}

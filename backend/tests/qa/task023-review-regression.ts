import {readFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import {createBackendComposition} from '../../src/shared/composition.js';
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){
 const url=new URL(process.env[key]!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'5435');assert.equal(url.pathname,'/gestor_futebol_test');
}
const proof=JSON.parse(await readFile('docs/entregas/evidencias/TASK-023/revisao-2026-12-16/qa-baseline.json','utf8'));
const app=createBackendComposition('test');
try{
 await app.verifyRuntimeDatabase();
 const failures:string[]=[];
 for(const fixture of proof.FIN02301.views){
  const view=await app.financeApplication.overview({accountId:proof.preservedFixture.accountId,saveId:fixture.saveId},'alignment-0-0');
  const annual=view!.projections!.find(row=>row.end==='2027-12-31')!;
  console.log(JSON.stringify({model:fixture.model,expectedAnnualCents:'3200000000',observedAnnualCents:annual.contractedCents}));
  if(annual.contractedCents!=='3200000000')failures.push(`model ${fixture.model}: expected 3200000000, received ${annual.contractedCents}`);
 }
 assert.deepEqual(failures,[],'FIN-023-01 contractual projection must include the full effective year without ledger writes');
}finally{await app.close();}

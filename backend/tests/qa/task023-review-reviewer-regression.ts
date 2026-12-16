/** Read-only correct oracle for the preserved fixtures that demonstrated reviewer blockers. */
import { strict as assert } from 'node:assert';
import { readFile, writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../src/shared/composition.js';
for (const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']) {
  const url=new URL(process.env[key]!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'5435');assert.equal(url.pathname,'/gestor_futebol_test');
}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16';
const proof=JSON.parse(await readFile(`${path}/qa-reproduced-review-blockers.json`,'utf8'));
const app=createBackendComposition('test');
const results:unknown[]=[],failures:string[]=[];
try {
 await app.verifyRuntimeDatabase();
 for(const row of proof.fixtures){
  const club=row.case==='future-B-current-A'?'alignment-0-1':'alignment-0-0';
  const expected=row.case==='future-B-current-A'?'3720000':'3870000';
  try {
   const view=await app.financeApplication.overview({accountId:row.accountId,saveId:row.saveId},club);
   const actual=view!.projections!.find(value=>value.end==='2027-12-31')!.payablesCents;
   results.push({case:row.case,model:row.model,expectedCents:expected,observedCents:actual});
   if(actual!==expected)failures.push(`${row.case}/${row.model}: expected ${expected}, observed ${actual}`);
  }catch(error){const message=String(error);results.push({case:row.case,model:row.model,error:message});failures.push(message);}
 }
 console.log(JSON.stringify(results));
 assert.deepEqual(failures,[],'Review blockers must be fixed in the same preserved fixtures');
}finally{await writeFile(`${path}/qa-reviewer-regression.json`,JSON.stringify(results,null,2));await app.close();}

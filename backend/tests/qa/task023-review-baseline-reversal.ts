import {readFile,writeFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {createBackendComposition} from '../../src/shared/composition.js';
const evidence='docs/entregas/evidencias/TASK-023/revisao-2026-12-16';
const proof=JSON.parse(await readFile(`${evidence}/qa-baseline.json`,'utf8'));
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL'])assert.equal(new URL(process.env[key]!).port,'5435');
const app=createBackendComposition('test');
try{
 await app.verifyRuntimeDatabase();
 const context={accountId:proof.preservedFixture.accountId as string,saveId:proof.FIN02301.views[0].saveId as string};
 const clubId='alignment-0-0';
 const rev=async()=>BigInt((await app.savesApplication.get(context))!.revision);
 const financing=await app.financeApplication.recordInfrastructureFinancing(context,randomUUID(),await rev(),{
  clubId,principalCents:'10000',gameDate:'2027-01-01',sourceType:'qa-fin023-reversal',sourceId:randomUUID()});
 const reversal=await app.financeApplication.reverse(context,randomUUID(),await rev(),financing.result.transactionId);
 const view=await app.financeApplication.overview(context,clubId);
 const rec=await app.financeApplication.reconcile(context,clubId);
 assert.equal(view!.summary.cashCents,'2000000000');assert.equal(view!.summary.netCents,'0');
 assert.equal(rec!.operationalRevenueCents,'0');assert.equal(rec!.operationalExpenseCents,'0');assert.equal(rec!.infrastructureDebtCents,'0');
 const entry=view!.entries!.find(row=>row.originalTransactionId===financing.result.transactionId);
 assert.equal(entry?.classification,'Estorno');assert.equal(entry?.cents,'-10000');
 const frontend=await readFile('frontend/src/features/finance/finance-screen.tsx','utf8');
 proof.FIN02304={status:'REPRODUZIDO_PARTE_APRESENTACAO',categoriesAbsent:!('categories' in view!),
  cashCents:view!.summary.cashCents,netCents:view!.summary.netCents,
  ledgerOperationalRevenueCents:rec!.operationalRevenueCents,ledgerOperationalExpenseCents:rec!.operationalExpenseCents,debtCents:rec!.infrastructureDebtCents,
  originalTransactionId:financing.result.transactionId,reversalTransactionId:reversal.result.transactionId,
  returnedEntry:entry,frontendRendersRawOriginalId:frontend.includes('Estorno do movimento {row.originalTransactionId}'),
  limitation:'No baseline arithmetic defect asserted for this financing/reversal pair: cash and debt reconcile; category composition and readable original description are absent.'};
 await writeFile(`${evidence}/qa-baseline.json`,JSON.stringify(proof,null,2)+'\n');
 console.log('FIN-023-04 baseline: category composition absent; reversal original UUID rendered; cash and debt arithmetic remains correct.');
}finally{await app.close();}

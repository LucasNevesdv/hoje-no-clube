/** Financing in January, reversal in February: composition must follow the original account nature. */
import {strict as assert} from 'node:assert';
import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {createBackendComposition} from '../../src/shared/composition.js';
assert.equal(process.env.QA_TASK023_WRITE_AUTH,'isolated-5435');
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[key]!);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5435');assert.equal(u.pathname,'/gestor_futebol_test');}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16';
const proof=JSON.parse(await readFile(`${path}/qa-baseline.json`,'utf8'));
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL});const app=createBackendComposition('test');
try{
 await app.verifyRuntimeDatabase();const login='qa023_reversal_'+randomUUID().replaceAll('-','');await app.authApplication.createInitialAccount(login,randomUUID()+randomUUID());
 const accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id as string;
 const saved=await app.savesApplication.create(accountId,randomUUID(),{managerName:'Independent QA cross-month reversal',catalogVersion:proof.preservedFixture.catalogVersion,clubId:'alignment-0-0',slotNumber:1});
 const ctx={accountId,saveId:saved.save.id},clubId='alignment-0-0';
 for(let i=0;i<100;i++)if(!(await app.worldInitializationWorker.runStep({saveId:ctx.saveId,batchSize:500})).claimed)break;
 await db.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{"balanceCents":"10000"}')`,[accountId,ctx.saveId,clubId]);
 const revision=async()=>BigInt((await app.savesApplication.get(ctx))!.revision);
 const original=await app.financeApplication.recordInfrastructureFinancing(ctx,randomUUID(),await revision(),{clubId,principalCents:'10000',gameDate:'2027-01-01',sourceType:'qa.task023.outside-reversal',sourceId:randomUUID()});
 await db.query("UPDATE saves SET world_date='2027-02-01' WHERE account_id=$1 AND id=$2",[accountId,ctx.saveId]);
 await db.query("UPDATE save_worlds SET world_date='2027-02-01' WHERE account_id=$1 AND save_id=$2",[accountId,ctx.saveId]);
 await app.financeApplication.reverse(ctx,randomUUID(),await revision(),original.result.transactionId);
 const month=await app.financeApplication.overview(ctx,clubId,'month','full',1,1);
 const year=await app.financeApplication.overview(ctx,clubId,'year','full',1,1);
 assert.equal(month!.summary.cashCents,'10000');assert.equal(month!.composition!.operationalResultCents,'0');
 assert.equal(month!.composition!.nonOperationalCents,'-10000');assert.equal(month!.composition!.financingCents,'-10000');assert.equal(month!.composition!.netCents,'-10000');
 assert.equal(year!.composition!.netCents,'0');assert.equal(year!.composition!.financingCents,'0');
 const row=month!.entries![0]!;assert.equal(row.originalDate,'2027-01-01');assert(row.originalClassification&&!row.originalClassification.includes(original.result.transactionId));
 const rec=await app.financeApplication.reconcile(ctx,clubId);assert.equal(rec!.operationalRevenueCents,'0');assert.equal(rec!.operationalExpenseCents,'0');assert.equal(rec!.infrastructureDebtCents,'0');assert.equal(rec!.reconciled,true);
 await writeFile(`${path}/qa-final-outside-reversal.json`,JSON.stringify({saveId:ctx.saveId,month,yearComposition:year!.composition,reconciliation:rec},null,2));
}finally{await Promise.all([db.end(),app.close()]);}

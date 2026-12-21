/* global process */
import pg from 'pg';
import { randomBytes,randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';
import { PostgresUnitOfWork } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.ts';
import { PostgresTransaction } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-transaction.ts';
import { PostgresFinanceStore } from '../../../../../backend/src/modules/finance/infrastructure/postgres/postgres-finance-store.ts';
import { PostgresDailyFinanceProcessor } from '../../../../../backend/src/modules/finance/infrastructure/postgres/postgres-daily-finance-processor.ts';
import { PostgresDailyFinanceWriter } from '../../../../../backend/src/modules/finance/infrastructure/postgres/postgres-daily-finance-writer.ts';
import { nodeIdGenerator,nodePayloadHasher } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/node-runtime-services.ts';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[key]);
 if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw new Error('unsafe-target');}
const admin=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const runtime=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,max:1});
const report={at:new Date().toISOString(),checks:[]};
const check=(ok,name,detail={})=>{report.checks.push({name,passed:!!ok,...detail});if(!ok)throw new Error(name);};
const inventory=async()=>(await admin.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT count(*)::int FROM schema_migrations) migrations,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
 (SELECT count(*)::int FROM finance_validation_queue) queue,
 (SELECT count(*)::int FROM finance_validation_arm) arm`,[official])).rows[0];
let app,accountId,originalWrite;
try{
 const id=(await admin.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
 shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 check(id.db==='gestor_futebol_test'&&id.role==='futebas_migrator'&&id.port===5433&&
 id.cluster==='7719575185206327136'&&id.owner==='futebas_migrator'&&id.marker==='futebas:task-004:test','qa-identity');
 report.before=await inventory();
 check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
 report.before.migrations===40&&report.before.players===78405&&report.before.queue===0&&report.before.arm===0,'preflight-empty-m40');
 app=createBackendComposition('test');
 const login=`qa_e3_retry_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,randomBytes(24).toString('hex')+'A!');
 accountId=(await admin.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const clubId=(await admin.query('SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id COLLATE "C" LIMIT 1',[official])).rows[0].id;
 const save=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA E3 retry',catalogVersion:official,clubId,slotNumber:1});
 const context={accountId,saveId:save.save.id};
 for(let i=0;i<80&&(await app.savesApplication.get(context))?.status!=='ready';i++)await app.worldInitializationWorker.runStep({saveId:context.saveId});
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const created=await app.financeApplication.createObligation(context,randomUUID(),BigInt((await app.savesApplication.get(context)).revision),{
 direction:'payable',clubId,counterpartyType:'organization',counterpartyId:null,counterpartyName:'QA',
 beneficiaryId:'qa-e3',beneficiaryName:'QA',category:'QA',sourceType:'qa-e3-retry',sourceId:randomUUID(),
 installmentNumber:1,amountCents:'1',dueDate:'2027-01-01',currency:'BRL'});
 const obligationId=created.obligation.obligationId;
 const state=async()=>(await admin.query(`SELECT
 (SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2) revision,
 (SELECT state FROM save_finance_obligations WHERE obligation_id=$3) obligation_state,
 (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions,
 (SELECT count(*)::int FROM save_finance_entries WHERE account_id=$1 AND save_id=$2) entries,
 (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) receipts,
 (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) events,
 (SELECT count(*)::int FROM event_outbox WHERE account_id=$1 AND save_id=$2) outbox,
 (SELECT count(*)::int FROM save_finance_recurring_progress WHERE account_id=$1 AND save_id=$2) recurring,
 (SELECT count(*)::int FROM finance_validation_queue) queue,
 (SELECT count(*)::int FROM finance_validation_arm) arm`,[accountId,context.saveId,obligationId])).rows[0];
 const baseline=await state();report.baseline=baseline;
 const uow=new PostgresUnitOfWork(runtime,client=>Object.assign(new PostgresTransaction(client),{finance:new PostgresFinanceStore(client)}),32);
 const processor=new PostgresDailyFinanceProcessor(nodeIdGenerator,nodePayloadHasher);
 const baselineGuc=(await runtime.query('SHOW enable_seqscan')).rows[0].enable_seqscan;
 report.guc={baseline:baselineGuc};
 originalWrite=PostgresDailyFinanceWriter.prototype.write;
 PostgresDailyFinanceWriter.prototype.write=async function(...args){await originalWrite.apply(this,args);throw new Error('QA_E3_FAULT_BEFORE_COMMIT');};
 let fault=null;
 try{await uow.execute(tx=>processor.process(tx,context,'2027-01-01',null));}catch(error){fault=error.message;}
 PostgresDailyFinanceWriter.prototype.write=originalWrite;originalWrite=null;
 check(fault==='QA_E3_FAULT_BEFORE_COMMIT','fault-injected-after-write',{fault});
 report.afterFault=await state();
 check(JSON.stringify(report.afterFault)===JSON.stringify(baseline),'atomic-rollback-no-side-effects');
 report.guc.afterRollback=(await runtime.query('SHOW enable_seqscan')).rows[0].enable_seqscan;
 check(report.guc.afterRollback===baselineGuc,'seqscan-restored-after-rollback',report.guc);
 const first=await uow.execute(tx=>processor.process(tx,context,'2027-01-01',null));
 report.first={changed:first.changed,writeStages:first.writeStages};report.afterSuccess=await state();
 report.guc.afterSuccess=(await runtime.query('SHOW enable_seqscan')).rows[0].enable_seqscan;
 check(report.guc.afterSuccess===baselineGuc,'seqscan-restored-after-success',report.guc);
 check(first.changed&&report.afterSuccess.obligation_state==='settled'&&report.afterSuccess.transactions===1&&
 report.afterSuccess.entries===2&&report.afterSuccess.queue===0&&report.afterSuccess.arm===0,'retry-settles-once');
 const replay=await uow.execute(tx=>processor.process(tx,context,'2027-01-01',null));
 report.replay={changed:replay.changed};report.afterReplay=await state();
 check(JSON.stringify(report.afterReplay)===JSON.stringify(report.afterSuccess),'replay-no-duplicates');
 report.guc.afterReplay=(await runtime.query('SHOW enable_seqscan')).rows[0].enable_seqscan;
 check(report.guc.afterReplay===baselineGuc,'seqscan-restored-after-replay',report.guc);
 const ledger=(await admin.query(`SELECT coalesce(sum(amount_cents),0)::text total,
 count(*)::int entries,count(DISTINCT transaction_id)::int transactions
 FROM save_finance_entries WHERE account_id=$1 AND save_id=$2`,[accountId,context.saveId])).rows[0];
 check(ledger.total==='0'&&ledger.entries===2&&ledger.transactions===1,'ledger-balanced',ledger);
}finally{
 if(originalWrite)PostgresDailyFinanceWriter.prototype.write=originalWrite;
 try{if(app)await app.close();if(accountId)await admin.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await inventory();check(report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&
 report.after.migrations===40&&report.after.players===78405&&report.after.queue===0&&report.after.arm===0,'postflight-clean');}
 catch(error){report.cleanupError={message:error.message,sqlstate:error.code};}
 await runtime.end();await admin.end();
 await writeFile(new URL('./qa-e3-seqscan-scope.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 if(report.cleanupError)process.exitCode=1;
}

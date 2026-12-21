/* global URL, process, performance, Buffer */
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';
import { createPostgresPool } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.ts';
import { PostgresUnitOfWork } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.ts';
import { PostgresTransaction } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-transaction.ts';
import { PostgresFinanceStore } from '../../../../../backend/src/modules/finance/infrastructure/postgres/postgres-finance-store.ts';
import { createFinanceApplication } from '../../../../../backend/src/modules/finance/application/finance-application.ts';
import { nodeIdGenerator,nodePayloadHasher } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/node-runtime-services.ts';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){
 const u=new URL(process.env[key]);
 if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw new Error('unsafe target');
}
if(process.env.FUTEBAS_QA_AUTO_EXPLAIN!=='1')throw new Error('worker auto_explain not enabled');
const admin=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const superuser=new pg.Pool({connectionString:process.env.DATABASE_ADMIN_URL,max:1});
const report={at:new Date().toISOString(),checks:[]};
const notices=[];
const originalEmit=pg.Client.prototype.emit;
pg.Client.prototype.emit=function(event,...args){
 if(event==='notice'&&typeof args[0]?.message==='string'&&args[0].message.includes('Query Text:')) notices.push(args[0].message);
 return originalEmit.call(this,event,...args);
};
const check=(ok,name,detail={})=>{report.checks.push({name,passed:!!ok,...detail});if(!ok)throw new Error(name);};
const inventory=async()=>(await admin.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT count(*)::int FROM schema_migrations) migrations,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players`,[official])).rows[0];
let app,workerPool,accountId,noticeEnabled=false;
try{
 const id=(await admin.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
 shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 check(id.db==='gestor_futebol_test'&&id.role==='futebas_migrator'&&id.port===5433&&
 id.cluster==='7719575185206327136'&&id.owner==='futebas_migrator'&&id.marker==='futebas:task-004:test','identity');
 report.before=await inventory();
 check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
 report.before.migrations===37&&report.before.players===78405,'empty-qa-schema37');
 const activity=(await admin.query(`SELECT pid,datname,application_name FROM pg_stat_activity
 WHERE backend_type='client backend' AND pid<>pg_backend_pid()`)).rows;
 check(activity.length===0,'exclusive-qa-before');
 await superuser.query("ALTER ROLE futebas_app IN DATABASE gestor_futebol_test SET auto_explain.log_level = 'notice'");
 noticeEnabled=true;
 app=createBackendComposition('test');
 const login=`qa_e1_plans_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,randomBytes(24).toString('hex')+'A!');
 accountId=(await admin.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const clubId=(await admin.query('SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id COLLATE "C" LIMIT 1',[official])).rows[0].id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{
 managerName:'QA E1 plans before',catalogVersion:official,clubId,slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80&&(await app.savesApplication.get(context))?.status!=='ready';i++)
   await app.worldInitializationWorker.runStep({saveId:context.saveId});
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const initialRevision=BigInt((await app.savesApplication.get(context)).revision);
 const input={direction:'payable',clubId,counterpartyType:'organization',counterpartyId:null,
 counterpartyName:'QA',beneficiaryId:'qa-e1-salary',beneficiaryName:'QA salary',category:'salario_funcionarios',
 sourceType:'qa-e1-salary',sourceId:randomUUID(),installmentNumber:1,amountCents:'1',dueDate:'2027-01-01',currency:'BRL'};
 const obligation=await app.financeApplication.createObligation(context,randomUUID(),initialRevision,input);
 notices.length=0;
 const startRecurring=performance.now();
 const recurring=await app.financeRecurringWorker.runStep({saveId:context.saveId});
 report.recurring={...recurring,ms:performance.now()-startRecurring};
 check(recurring.claimed===true&&recurring.obligations>0,'recurring-batch');
 workerPool=createPostgresPool(process.env.TEST_DATABASE_URL,2);
 const uow=new PostgresUnitOfWork(workerPool,client=>Object.assign(new PostgresTransaction(client),{
 finance:new PostgresFinanceStore(client)}),32,true);
 const workerFinance=createFinanceApplication(uow,{ids:nodeIdGenerator,payloadHasher:nodePayloadHasher});
 const revision=BigInt((await app.savesApplication.get(context)).revision);
 const startDue=performance.now();
 const due=await workerFinance.processDueStep(context,`qa-e1-due-${randomUUID()}`,revision);
 report.due={settled:due.settled.length,overdue:due.overdue.length,ms:performance.now()-startDue};
 check(due.settled.some(x=>x.obligationId===obligation.obligation.obligationId),'due-settled');
 const ledger=(await admin.query(`SELECT count(DISTINCT t.transaction_id)::int transactions,
 count(e.entry_number)::int entries,coalesce(sum(e.amount_cents),0)::text total
 FROM save_finance_obligations o JOIN save_finance_transactions t
 ON t.account_id=o.account_id AND t.save_id=o.save_id AND t.transaction_id=o.settlement_transaction_id
 JOIN save_finance_entries e
 ON e.account_id=t.account_id AND e.save_id=t.save_id AND e.transaction_id=t.transaction_id
 WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=$3`,[accountId,context.saveId,obligation.obligation.obligationId])).rows[0];
 check(ledger.transactions===1&&ledger.entries===2&&ledger.total==='0','ledger-balanced',ledger);
 const excerpt=notices.join('\n\n');
 report.planNotices=notices.length;
 report.planBytes=Buffer.byteLength(excerpt);
 await writeFile(new URL('./qa-e1-plans-final-0037.log',import.meta.url),excerpt+'\n');
 check(excerpt.includes('Query Text:')&&excerpt.includes('finance_validation_queue'),'nested-plans-present',
 {planNotices:report.planNotices,planBytes:report.planBytes});
}finally{
 try{
 if(workerPool)await workerPool.end();
 if(app)await app.close();
 if(accountId)await admin.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await inventory();
 check(report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&
 report.after.migrations===37&&report.after.players===78405,'own-fixture-cleaned');
 }catch(error){report.cleanupError={message:error.message,sqlstate:error.code};}
 try{if(noticeEnabled)await superuser.query('ALTER ROLE futebas_app IN DATABASE gestor_futebol_test RESET auto_explain.log_level');}
 catch(error){report.roleResetError={message:error.message,sqlstate:error.code};}
 await superuser.end();
 await admin.end();
 await writeFile(new URL('./qa-e1-plans-final-0037.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 if(report.cleanupError||report.roleResetError)process.exitCode=1;
}

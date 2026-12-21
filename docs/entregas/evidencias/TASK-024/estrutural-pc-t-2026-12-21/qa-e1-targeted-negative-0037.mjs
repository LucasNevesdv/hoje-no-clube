/* global URL, process */
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';
import { PostgresUnitOfWork } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.ts';
import { PostgresTransaction } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-transaction.ts';
import { PostgresFinanceStore } from '../../../../../backend/src/modules/finance/infrastructure/postgres/postgres-finance-store.ts';
import { createFinanceApplication } from '../../../../../backend/src/modules/finance/application/finance-application.ts';
import { nodeIdGenerator,nodePayloadHasher } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/node-runtime-services.ts';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const report={at:new Date().toISOString(),checks:[]};
const check=(pass,name,detail={})=>{report.checks.push({name,passed:!!pass,...detail});if(!pass)throw new Error(name);};
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){
 const u=new URL(process.env[key]); if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw new Error('unsafe target');
}
const admin=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const runtime=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,max:2});
const inventory=async()=>(await admin.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT count(*)::int FROM schema_migrations) migrations,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players`,[official])).rows[0];
let app,accountId;
try{
 const id=(await admin.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
 shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 check(id.db==='gestor_futebol_test'&&id.role==='futebas_migrator'&&id.port===5433&&
 id.cluster==='7719575185206327136'&&id.owner==='futebas_migrator'&&id.marker==='futebas:task-004:test','qa-identity');
 report.before=await inventory();
 check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
 report.before.migrations===37&&report.before.players===78405,'preflight-empty-m37');
 const grants=(await runtime.query(`SELECT has_column_privilege(current_user,'event_outbox','dispatched_at','UPDATE') dispatch,
 has_column_privilege(current_user,'event_outbox','attempts','UPDATE') attempts,
 has_column_privilege(current_user,'event_outbox','event_id','UPDATE') event_id,
 has_column_privilege(current_user,'event_outbox','account_id','UPDATE') account_id,
 has_column_privilege(current_user,'event_outbox','save_id','UPDATE') save_id`)).rows[0];
 check(grants.dispatch&&grants.attempts&&!grants.event_id&&!grants.account_id&&!grants.save_id,'outbox-dispatcher-grants',grants);
 app=createBackendComposition('test');
 const login=`qa_e1_negative_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,randomBytes(24).toString('hex')+'A!');
 accountId=(await admin.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const clubs=(await admin.query('SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id COLLATE "C" LIMIT 2',[official])).rows.map(x=>x.id);
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA E1 negatives',catalogVersion:official,clubId:clubs[0],slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80&&(await app.savesApplication.get(context))?.status!=='ready';i++)await app.worldInitializationWorker.runStep({saveId:context.saveId});
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const revision=()=>app.savesApplication.get(context).then(s=>BigInt(s.revision));
 const input={direction:'payable',clubId:clubs[0],counterpartyType:'club',counterpartyId:clubs[1],
 counterpartyName:'QA club',beneficiaryId:'qa-e1-club',beneficiaryName:'QA club',category:'QA',
 sourceType:'qa-e1-negative',sourceId:randomUUID(),installmentNumber:1,amountCents:'1',dueDate:'2027-01-01',currency:'BRL'};
 const uow=new PostgresUnitOfWork(runtime,client=>{
  const store=new PostgresFinanceStore(client),original=store.insertObligation.bind(store);
  store.insertObligation=(ctx,o)=>original(ctx,{...o,counterpartyId:o.clubId});
  return Object.assign(new PostgresTransaction(client),{finance:store});
 });
 const finance=createFinanceApplication(uow,{ids:nodeIdGenerator,payloadHasher:nodePayloadHasher});
 const self=await finance.createObligation(context,randomUUID(),await revision(),input);
 check(self.obligation?.counterpartyId===clubs[1],'self-fixture-api-input-normal');
 const stored=(await admin.query(`SELECT obligation_id,counterparty_id,state FROM save_finance_obligations
 WHERE account_id=$1 AND save_id=$2 AND source_type='qa-e1-negative'`,[accountId,context.saveId])).rows[0];
 check(stored.counterparty_id===clubs[0]&&stored.state==='scheduled','self-fixture-stored');
 let selfCode=null;
 try{await finance.processDueStep(context,randomUUID(),await revision());}catch(error){selfCode=error.code??error.cause?.code??null;}
 const selfAfter=(await admin.query(`SELECT state,settlement_transaction_id FROM save_finance_obligations WHERE obligation_id=$1`,[stored.obligation_id])).rows[0];
 check(selfCode==='23514'&&selfAfter.state==='scheduled'&&selfAfter.settlement_transaction_id===null,
 'same-club-settlement-rejected',{sqlstate:selfCode,state:selfAfter.state});
 const outbox=(await admin.query(`SELECT event_id FROM event_outbox WHERE account_id=$1 AND save_id=$2 LIMIT 1`,[accountId,context.saveId])).rows[0];
 let appCode=null;
 try{await runtime.query('UPDATE event_outbox SET event_id=$1 WHERE account_id=$2 AND save_id=$3 AND event_id=$4',
 [randomUUID(),accountId,context.saveId,outbox.event_id]);}catch(error){appCode=error.code;}
 check(appCode==='42501','app-outbox-identity-update-denied',{sqlstate:appCode});
 let ownerCode=null;
 try{await admin.query('UPDATE event_outbox SET event_id=$1 WHERE account_id=$2 AND save_id=$3 AND event_id=$4',
 [randomUUID(),accountId,context.saveId,outbox.event_id]);}catch(error){ownerCode=error.code;}
 check(ownerCode==='55000','owner-outbox-identity-trigger',{sqlstate:ownerCode});
}finally{
 try{if(app)await app.close();if(accountId)await admin.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await inventory();check(report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&
 report.after.migrations===37&&report.after.players===78405,'postflight-clean');}
 catch(error){report.cleanupError={message:error.message,sqlstate:error.code};}
 await runtime.end();await admin.end();
 await writeFile(new URL('./qa-e1-targeted-negative-0037.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 if(report.cleanupError)process.exitCode=1;
}

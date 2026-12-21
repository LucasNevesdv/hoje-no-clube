/* global URL, process */
import pg from 'pg';
import { randomBytes,randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[key]);
 if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw new Error('unsafe-target');}
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const report={at:new Date().toISOString(),checks:[]};
const check=(ok,name,detail={})=>{report.checks.push({name,passed:!!ok,...detail});if(!ok)throw new Error(name);};
const inventory=async()=>(await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT count(*)::int FROM schema_migrations) migrations,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players`,[official])).rows[0];
let app,accountId;
try{
 const id=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
 shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 check(id.db==='gestor_futebol_test'&&id.role==='futebas_migrator'&&id.port===5433&&
 id.cluster==='7719575185206327136'&&id.owner==='futebas_migrator'&&id.marker==='futebas:task-004:test','qa-identity');
 report.before=await inventory();
 check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
 report.before.migrations===37&&report.before.players===78405,'preflight-empty-m37');
 app=createBackendComposition('test');
 const login=`qa_e1_direct_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,randomBytes(24).toString('hex')+'A!');
 accountId=(await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const clubId=(await pool.query('SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id COLLATE "C" LIMIT 1',[official])).rows[0].id;
 const save=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA E1 direct',catalogVersion:official,clubId,slotNumber:1});
 const context={accountId,saveId:save.save.id};
 for(let i=0;i<80&&(await app.savesApplication.get(context))?.status!=='ready';i++)await app.worldInitializationWorker.runStep({saveId:context.saveId});
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const rev=()=>app.savesApplication.get(context).then(s=>BigInt(s.revision));
 const created=await app.financeApplication.createObligation(context,randomUUID(),await rev(),{
 direction:'payable',clubId,counterpartyType:'organization',counterpartyId:null,counterpartyName:'QA',
 beneficiaryId:'qa-e1-direct',beneficiaryName:'QA',category:'QA',sourceType:'qa-e1-direct',
 sourceId:randomUUID(),installmentNumber:1,amountCents:'1',dueDate:'2027-01-01',currency:'BRL'});
 const due=await app.financeApplication.processDueStep(context,randomUUID(),await rev());
 check(due.settled.length===1,'valid-settlement-baseline');
 const original=created.obligation.obligationId;
 const cloneId=randomUUID(),cloneTx=randomUUID();let code=null,message=null;
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query(`INSERT INTO save_finance_transactions
    SELECT (jsonb_populate_record(NULL::save_finance_transactions,to_jsonb(t)||jsonb_build_object(
      'transaction_id',$3::text,'source_id',$4::text,'event_id',o.created_event_id::text))).*
    FROM save_finance_transactions t JOIN save_finance_obligations o
    ON o.account_id=t.account_id AND o.save_id=t.save_id AND o.settlement_transaction_id=t.transaction_id
    WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=$5`,
    [accountId,context.saveId,cloneTx,cloneId,original]);
  await client.query(`INSERT INTO save_finance_entries
    (account_id,save_id,transaction_id,source_sha256,entry_number,club_id,account_code,amount_cents,counterparty_club_id)
    SELECT account_id,save_id,$3,source_sha256,entry_number,club_id,account_code,amount_cents,counterparty_club_id
    FROM save_finance_entries WHERE account_id=$1 AND save_id=$2
    AND transaction_id=(SELECT settlement_transaction_id FROM save_finance_obligations WHERE obligation_id=$4)`,
    [accountId,context.saveId,cloneTx,original]);
  await client.query(`INSERT INTO save_finance_obligations
    SELECT (jsonb_populate_record(NULL::save_finance_obligations,to_jsonb(o)||jsonb_build_object(
      'obligation_id',$3::text,'source_id',$3::text,'settlement_transaction_id',$4::text,
      'settlement_event_id',o.created_event_id::text))).*
    FROM save_finance_obligations o WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=$5`,
    [accountId,context.saveId,cloneId,cloneTx,original]);
  await client.query('COMMIT');
 }catch(error){code=error.code;message=error.message;await client.query('ROLLBACK');}
 finally{client.release();}
 const persisted=(await pool.query(`SELECT (SELECT count(*)::int FROM save_finance_obligations WHERE obligation_id=$1) obligations,
 (SELECT count(*)::int FROM save_finance_transactions WHERE transaction_id=$2) transactions`,[cloneId,cloneTx])).rows[0];
 report.directInsert={sqlstate:code,message,persisted};
 check(code==='23514'&&persisted.obligations===0&&persisted.transactions===0,
 'direct-settled-clone-rejected-atomically',{sqlstate:code,persisted});
}finally{
 try{if(app)await app.close();if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await inventory();check(report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&
 report.after.migrations===37&&report.after.players===78405,'postflight-clean');}
 catch(error){report.cleanupError={message:error.message,sqlstate:error.code};}
 await pool.end();
 await writeFile(new URL('./qa-e1-direct-settled-insert-0037.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 if(report.cleanupError)process.exitCode=1;
}

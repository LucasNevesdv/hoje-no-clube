/* global process, performance */
import pg from 'pg';
import { randomBytes,randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[key]);
 if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw new Error('unsafe-target');}
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const report={at:new Date().toISOString(),batches:[],checks:[]};
const check=(ok,name,detail={})=>{report.checks.push({name,passed:!!ok,...detail});if(!ok)throw new Error(name);};
const inventory=async()=>(await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT count(*)::int FROM schema_migrations) migrations,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
 (SELECT count(*)::int FROM finance_validation_queue) queue,
 (SELECT count(*)::int FROM finance_validation_arm) arm`,[official])).rows[0];
let app,accountId;
try{
 const id=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
 shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 check(id.db==='gestor_futebol_test'&&id.role==='futebas_migrator'&&id.port===5433&&
 id.cluster==='7719575185206327136'&&id.owner==='futebas_migrator'&&id.marker==='futebas:task-004:test','qa-identity');
 report.before=await inventory();
 check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
 report.before.migrations===38&&report.before.players===78405&&report.before.queue===0&&report.before.arm===0,'preflight-empty-m38');
 app=createBackendComposition('test');
 const login=`qa_e2_batch_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,randomBytes(24).toString('hex')+'A!');
 accountId=(await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const clubId=(await pool.query('SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id COLLATE "C" LIMIT 1',[official])).rows[0].id;
 const save=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA E2 batch',catalogVersion:official,clubId,slotNumber:1});
 const context={accountId,saveId:save.save.id};
 for(let i=0;i<80&&(await app.savesApplication.get(context))?.status!=='ready';i++)await app.worldInitializationWorker.runStep({saveId:context.saveId});
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 await pool.query(`INSERT INTO save_finance_openings(account_id,save_id,source_sha256,club_id,opening_balance_cents,opening_source,source_reference)
 VALUES($1,$2,$3,$4,0,'catalog_base_v2','{}'::jsonb) ON CONFLICT DO NOTHING`,[accountId,context.saveId,official,clubId]);
 for(const size of [1000,5000,10000]){
  const c=await pool.connect(),item={size};const begin=performance.now();
  try{
   await c.query('BEGIN');await c.query("SET LOCAL statement_timeout='30000ms'");
   const rev=(await c.query('UPDATE saves SET revision=revision+1 WHERE account_id=$1 AND id=$2 RETURNING revision::text',[accountId,context.saveId])).rows[0].revision;
   const commandId=randomUUID();
   await c.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result)
    VALUES($1,$2,$3,$4,'qa.e2-batch',1,$5,$6,'{}'::jsonb)`,[commandId,accountId,context.saveId,randomUUID(),String(BigInt(rev)-1n),'a'.repeat(64)]);
   await c.query(`CREATE TEMP TABLE qa_rows ON COMMIT DROP AS SELECT n,gen_random_uuid() event_id,gen_random_uuid() obligation_id,
    gen_random_uuid()::text source_id FROM generate_series(1,$1::int) n`,[size]);
   const writeStart=performance.now();
   await c.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
    SELECT event_id,$1,$2,$3,$3,$4::bigint,n-1,'finance.obligation-recorded',1,'2027-01-01'::date,
    jsonb_build_object('obligationId',obligation_id,'sourceType','qa.e2-batch','sourceId',source_id,
      'installmentNumber',1,'amountCents','1','clubId',$5::text) FROM qa_rows`,[accountId,context.saveId,commandId,rev,clubId]);
   await c.query(`INSERT INTO event_outbox(event_id,account_id,save_id) SELECT event_id,$1,$2 FROM qa_rows`,[accountId,context.saveId]);
   await c.query(`INSERT INTO save_finance_obligations(obligation_id,account_id,save_id,source_sha256,club_id,direction,
    counterparty_type,counterparty_id,counterparty_name,beneficiary_id,beneficiary_name,beneficiary_sort_key,
    category,source_type,source_id,installment_number,amount_cents,due_date,origin_fingerprint,created_game_date,
    created_by_type,created_by_id,created_event_id)
    SELECT obligation_id,$1,$2,$3,$4,'payable','organization',NULL,'QA','qa-e2','QA','qa','QA',
    'qa.e2-batch',source_id,1,1,'2027-02-01','a'||repeat('0',63),'2027-01-01','system','qa:e2',event_id FROM qa_rows`,
    [accountId,context.saveId,official,clubId]);
   item.writeMs=performance.now()-writeStart;
   item.queueBeforeCommit=(await c.query('SELECT count(*)::int n FROM finance_validation_queue WHERE xid=pg_current_xact_id()')).rows[0].n;
   const commitStart=performance.now();await c.query('COMMIT');item.commitMs=performance.now()-commitStart;
   item.totalMs=performance.now()-begin;
   const got=(await pool.query('SELECT count(*)::int n FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type=$3',
    [accountId,context.saveId,'qa.e2-batch'])).rows[0].n;
   item.totalRows=got;check(got===report.batches.reduce((a,b)=>a+b.size,0)+size,'batch-persisted-'+size,{rows:got});
   report.batches.push(item);
  }catch(error){item.error={message:error.message,sqlstate:error.code};report.batches.push(item);try{await c.query('ROLLBACK');}catch{};break;}
  finally{c.release();}
 }
}finally{
 try{if(app)await app.close();if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await inventory();check(report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&
 report.after.migrations===38&&report.after.players===78405&&report.after.queue===0&&report.after.arm===0,'postflight-clean');}
 catch(error){report.cleanupError={message:error.message,sqlstate:error.code};}
 await pool.end();await writeFile(new URL('./qa-e2-valid-batch-0038.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 if(report.cleanupError||report.batches.some(x=>x.error))process.exitCode=1;
}

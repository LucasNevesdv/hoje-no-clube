/* global process, URL */
import pg from 'pg';import {randomBytes,randomUUID} from 'node:crypto';import {writeFile} from 'node:fs/promises';
import {createBackendComposition} from '../../src/shared/composition.ts';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
for(const [k,role] of [['TEST_DATABASE_URL','futebas_app'],['TEST_MIGRATOR_DATABASE_URL','futebas_migrator']]){
 const u=new URL(process.env[k]);if(u.hostname!=='127.0.0.1'||u.port!=='5433'||
 u.pathname!=='/gestor_futebol_test'||u.username!==role)throw Error('unsafe target');}
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const report={at:new Date().toISOString(),checks:[]};
const check=(v,n,d={})=>{report.checks.push({name:n,passed:!!v,...d});if(!v)throw Error(n);};
const inv=async()=>(await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT count(*)::int FROM schema_migrations) migrations,
 (SELECT count(*)::int FROM save_finance_ai_payroll_groups) payroll_groups,
 (SELECT count(*)::int FROM save_finance_ai_payroll_details) payroll_details,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players`,[official])).rows[0];
let app,accountId,saveId,clubId,aiClub;
async function attempt(name,fn,code){const c=await pool.connect();let observed=null;
 try{await c.query('BEGIN');await fn(c);await c.query('COMMIT');}catch(e){observed=e.code;await c.query('ROLLBACK');}finally{c.release();}
 check(observed===code,name,{sqlstate:observed,expected:code});}
async function groupTx(c,{amount=3,count=2,detailAmounts=[1,2],category='salario_jogadores',groupCategory=category,club=aiClub,
 sourceId=randomUUID(),detailSourceIds=[randomUUID(),randomUUID()],state='settled'}={}){
 const id=randomUUID(),tx=randomUUID(),recorded=randomUUID(),settled=randomUUID(),cmd=randomUUID();
 const rev=(await c.query('UPDATE saves SET revision=revision+1 WHERE account_id=$1 AND id=$2 RETURNING revision::text',[accountId,saveId])).rows[0].revision;
 await c.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result)
 VALUES($1,$2,$3,$4,'qa.e4b',1,$5,$6,'{}'::jsonb)`,[cmd,accountId,saveId,randomUUID(),String(BigInt(rev)-1n),'a'.repeat(64)]);
 await c.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
 VALUES($1,$2,$3,$4,$4,$5,0,'finance.obligation-recorded',1,'2027-01-01',
 jsonb_build_object('obligationId',$6::text,'sourceType','salary.ai-payroll-group','sourceId',$7::text,'installmentNumber',1,'amountCents',$8::text,'clubId',$9::text))`,
 [recorded,accountId,saveId,cmd,rev,id,sourceId,String(amount),club]);
 if(state==='settled')await c.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
 VALUES($1,$2,$3,$4,$4,$5,1,'finance.obligation-settled',1,'2027-01-31',
 jsonb_build_object('obligationId',$6::text,'transactionId',$7::text,'amountCents',$8::text,
 'direction','payable','settledGameDate','2027-01-31','payerClubId',$9::text,'recipientClubId',NULL))`,
 [settled,accountId,saveId,cmd,rev,id,tx,String(amount),club]);
 await c.query(`INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)`,[recorded,accountId,saveId]);
 if(state==='settled'){
 await c.query('INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)',[settled,accountId,saveId]);
 await c.query(`INSERT INTO save_finance_transactions(transaction_id,account_id,save_id,source_sha256,transaction_type,game_date,amount_cents,source_type,source_id,source_fingerprint,command_id,event_id)
 VALUES($1,$2,$3,$4,'obligation_payment','2027-01-31',$5,'finance.obligation-settlement',$6,$7,$8,$9)`,
 [tx,accountId,saveId,official,amount,id,'b'.repeat(64),cmd,settled]);
 await c.query(`INSERT INTO save_finance_entries(account_id,save_id,transaction_id,source_sha256,entry_number,club_id,account_code,amount_cents)
 VALUES($1,$2,$3,$4,1,$5,'cash',$6),($1,$2,$3,$4,2,$5,'operational_expense',$7)`,
 [accountId,saveId,tx,official,club,-amount,amount]);}
 await c.query(`INSERT INTO save_finance_obligations(obligation_id,account_id,save_id,source_sha256,club_id,direction,counterparty_type,counterparty_name,
 beneficiary_id,beneficiary_name,beneficiary_sort_key,category,source_type,source_id,installment_number,amount_cents,due_date,origin_fingerprint,
 created_game_date,created_by_type,created_by_id,created_event_id,state,settled_game_date,settled_by_type,settled_by_id,
 settlement_transaction_id,settlement_event_id,settled_at)
 VALUES($1,$2,$3,$4,$5,'payable','organization','QA','qa-e4b','QA','qa',$6,'salary.ai-payroll-group',$7,1,$8,'2027-01-31',$9,
 '2027-01-01','system','qa:e4b',$10,$11,$12,$13,$14,$15,$16,
 CASE WHEN $11='settled' THEN clock_timestamp() ELSE NULL END)`,
 [id,accountId,saveId,official,club,category,sourceId,amount,'c'.repeat(64),recorded,state,
 state==='settled'?'2027-01-31':null,state==='settled'?'system':null,state==='settled'?'qa:e4b':null,
 state==='settled'?tx:null,state==='settled'?settled:null]);
 await c.query(`INSERT INTO save_finance_ai_payroll_groups(account_id,save_id,group_obligation_id,source_sha256,club_id,category,competence,due_date,expected_count,expected_amount_cents,created_xid)
 VALUES($1,$2,$3,$4,$5,$6,'2027-01-01','2027-01-31',$7,$8,pg_current_xact_id())`,
 [accountId,saveId,id,official,club,groupCategory,count,amount]);
 for(let i=0;i<detailAmounts.length;i++)await c.query(`INSERT INTO save_finance_ai_payroll_details(account_id,save_id,group_obligation_id,source_type,source_id,installment_number,
 club_id,category,due_date,beneficiary_id,beneficiary_name,amount_cents,origin_fingerprint)
 VALUES($1,$2,$3,'salary.player',$4,1,$5,$6,'2027-01-31',$7,'QA',$8,$9)`,
 [accountId,saveId,id,detailSourceIds[i],club,category,`qa-person-${i}`,detailAmounts[i],'d'.repeat(64)]);
 return{id,tx,recorded,settled,detailSourceIds};
}
try{
 const id=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
 pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 check(id.db==='gestor_futebol_test'&&id.role==='futebas_migrator'&&id.port===5433&&id.cluster==='7719575185206327136'&&id.owner==='futebas_migrator'&&id.marker==='futebas:task-004:test','identity');
 report.before=await inv();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&report.before.migrations===46&&report.before.players===78405&&report.before.payroll_groups===0&&report.before.payroll_details===0,'empty-m46');
 const version=(await pool.query(`SELECT checksum FROM schema_migrations
   WHERE version='0046_ai_payroll_detail_integrity_without_fk'`)).rows[0];
 check(typeof version?.checksum==='string'&&version.checksum.length===64,'migration-0046-registered');
 const shape=(await pool.query(`SELECT
   (SELECT count(*)::int FROM pg_constraint WHERE conrelid='save_finance_ai_payroll_details'::regclass
     AND contype='f' AND confrelid='save_finance_ai_payroll_groups'::regclass) detail_fk,
   (SELECT count(*)::int FROM pg_trigger WHERE tgrelid='save_finance_ai_payroll_groups'::regclass
     AND tgname='ai_payroll_group_no_truncate') truncate_guard,
   (SELECT count(*)::int FROM pg_trigger WHERE tgrelid='save_finance_ai_payroll_groups'::regclass
     AND tgname='ai_payroll_group_delete_details') cascade_guard,
   (SELECT count(*)::int FROM pg_class WHERE relname='save_finance_ai_payroll_details_group_idx') detail_index`)).rows[0];
 check(shape.detail_fk===0&&shape.truncate_guard===1&&shape.cascade_guard===1&&shape.detail_index===1,
   'migration-0046-shape',shape);
 const privileges=(await pool.query(`SELECT
   has_table_privilege('futebas_app','save_finance_ai_origin_guard','SELECT') guard_select,
   has_table_privilege('futebas_app','save_finance_ai_origin_guard','INSERT') guard_insert,
   has_table_privilege('futebas_app','save_finance_ai_origin_guard','UPDATE') guard_update,
   has_function_privilege('futebas_app',
     'touch_save_finance_ai_origin_guard(uuid,uuid)','EXECUTE') guard_execute,
   has_table_privilege('futebas_app','save_finance_ai_payroll_details','INSERT') detail_insert`)).rows[0];
 check(!privileges.guard_select&&!privileges.guard_insert&&!privileges.guard_update&&
   !privileges.guard_execute&&privileges.detail_insert,'migration-0046-runtime-privileges',privileges);
 app=createBackendComposition('test');const login=`qa_e4b_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,randomBytes(24).toString('hex')+'A!');
 accountId=(await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const clubs=(await pool.query('SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id COLLATE "C" LIMIT 8',[official])).rows.map(x=>x.id);
 clubId=clubs[0];aiClub=clubs[1];const save=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA E4b schema',catalogVersion:official,clubId,slotNumber:1});saveId=save.save.id;
 for(let i=0;i<80&&(await app.savesApplication.get({accountId,saveId}))?.status!=='ready';i++)await app.worldInitializationWorker.runStep({saveId});
 check((await app.savesApplication.get({accountId,saveId}))?.status==='ready','save-ready');
 await pool.query(`INSERT INTO save_finance_openings(account_id,save_id,source_sha256,club_id,opening_balance_cents,opening_source,source_reference)
 VALUES($1,$2,$3,$4,100,'catalog_base_v2','{}') ON CONFLICT DO NOTHING`,[accountId,saveId,official,aiClub]);
 const c=await pool.connect();let good;try{await c.query('BEGIN');good=await groupTx(c);await c.query('COMMIT');}finally{c.release();}
 const valid=(await pool.query(`SELECT g.expected_count,g.expected_amount_cents,count(d.*)::int details,sum(d.amount_cents)::text detail_sum,
 o.state,(SELECT count(*)::int FROM save_finance_entries e WHERE e.transaction_id=o.settlement_transaction_id) entries,
 (SELECT coalesce(sum(e.amount_cents),0)::text FROM save_finance_entries e WHERE e.transaction_id=o.settlement_transaction_id) ledger_sum
 FROM save_finance_ai_payroll_groups g JOIN save_finance_ai_payroll_details d USING(account_id,save_id,group_obligation_id)
 JOIN save_finance_obligations o ON o.obligation_id=g.group_obligation_id WHERE g.group_obligation_id=$1
 GROUP BY g.expected_count,g.expected_amount_cents,o.state,o.settlement_transaction_id`,[good.id])).rows[0];
 check(valid.expected_count===2&&valid.expected_amount_cents==='3'&&valid.details===2&&valid.detail_sum==='3'&&valid.state==='settled'&&valid.entries===2&&valid.ledger_sum==='0','valid-group-ledger',valid);
 await attempt('duplicate-business-key',c=>c.query(`INSERT INTO save_finance_ai_payroll_groups(account_id,save_id,group_obligation_id,source_sha256,club_id,category,competence,due_date,expected_count,expected_amount_cents,created_xid) SELECT account_id,save_id,gen_random_uuid(),source_sha256,club_id,category,competence,due_date,expected_count,expected_amount_cents,pg_current_xact_id()
 FROM save_finance_ai_payroll_groups WHERE group_obligation_id=$1`,[good.id]),'23505');
 await attempt('detail-after-commit',c=>c.query(`INSERT INTO save_finance_ai_payroll_details SELECT account_id,save_id,group_obligation_id,source_type,$2,installment_number,club_id,category,due_date,beneficiary_id,beneficiary_name,amount_cents,origin_fingerprint
 FROM save_finance_ai_payroll_details WHERE group_obligation_id=$1 LIMIT 1`,[good.id,randomUUID()]),'23514');
 await pool.query(`INSERT INTO save_finance_openings(account_id,save_id,source_sha256,club_id,opening_balance_cents,opening_source,source_reference)
   VALUES($1,$2,$3,$4,100,'catalog_base_v2','{}') ON CONFLICT DO NOTHING`,[accountId,saveId,official,clubs[6]]);
 await attempt('late-detail-after-immediate',async c=>{
  const late=await groupTx(c,{club:clubs[6],state:'scheduled'});
  await c.query('SET CONSTRAINTS ai_payroll_group_consistent IMMEDIATE');
  await c.query(`INSERT INTO save_finance_ai_payroll_details SELECT account_id,save_id,group_obligation_id,source_type,$2,installment_number,club_id,category,due_date,beneficiary_id,beneficiary_name,amount_cents,origin_fingerprint
    FROM save_finance_ai_payroll_details WHERE group_obligation_id=$1 LIMIT 1`,[late.id,randomUUID()]);
 },'23514');
 await attempt('controlled-club',c=>c.query(`INSERT INTO save_finance_ai_payroll_groups(account_id,save_id,group_obligation_id,source_sha256,club_id,category,competence,due_date,expected_count,expected_amount_cents,created_xid)
 VALUES($1,$2,gen_random_uuid(),$3,$4,'salario_jogadores','2027-01-01','2027-01-31',1,1,pg_current_xact_id())`,[accountId,saveId,official,clubId]),'23514');
 for(let i=2;i<=5;i++)await pool.query(`INSERT INTO save_finance_openings(account_id,save_id,source_sha256,club_id,opening_balance_cents,opening_source,source_reference)
 VALUES($1,$2,$3,$4,100,'catalog_base_v2','{}') ON CONFLICT DO NOTHING`,[accountId,saveId,official,clubs[i]]);
 await attempt('sum-mismatch',c=>groupTx(c,{club:clubs[2],amount:4,state:'scheduled'}),'23514');
 await attempt('count-mismatch',c=>groupTx(c,{club:clubs[3],count:3,state:'scheduled'}),'23514');
 await attempt('group-category-mismatch',c=>groupTx(c,{club:clubs[4],groupCategory:'salario_funcionarios',state:'scheduled'}),'23514');
 const individualSource=randomUUID();
 await app.financeApplication.createObligation({accountId,saveId},randomUUID(),BigInt((await app.savesApplication.get({accountId,saveId})).revision),{
 direction:'payable',clubId,counterpartyType:'organization',counterpartyId:null,counterpartyName:'QA',beneficiaryId:'qa-individual',beneficiaryName:'QA',
 category:'salario_jogadores',sourceType:'salary.player',sourceId:individualSource,installmentNumber:1,amountCents:'1',dueDate:'2027-01-31',currency:'BRL'});
 await attempt('individual-origin-then-detail',c=>groupTx(c,{club:clubs[5],detailSourceIds:[individualSource,randomUUID()],state:'scheduled'}),'23505');
 let detailThenIndividual=null;
 try{await app.financeApplication.createObligation({accountId,saveId},randomUUID(),BigInt((await app.savesApplication.get({accountId,saveId})).revision),{
 direction:'payable',clubId,counterpartyType:'organization',counterpartyId:null,counterpartyName:'QA',beneficiaryId:'qa-individual-2',beneficiaryName:'QA',
 category:'salario_jogadores',sourceType:'salary.player',sourceId:good.detailSourceIds[0],installmentNumber:1,amountCents:'1',dueDate:'2027-01-31',currency:'BRL'});}
 catch(e){detailThenIndividual=e.code??e.cause?.code??null;}
 check(detailThenIndividual==='23505','detail-origin-then-individual',{sqlstate:detailThenIndividual});
 await attempt('owner-truncate-group-rejected',c=>c.query(
   'TRUNCATE save_finance_ai_payroll_groups'),'55000');
 const appDb=new pg.Client({connectionString:process.env.TEST_DATABASE_URL});
 try {
  await appDb.connect();
  let directInsertCode=null,directDeleteCode=null;
  try {await appDb.query(`INSERT INTO save_finance_ai_payroll_details(account_id,save_id,group_obligation_id,
     source_type,source_id,installment_number,club_id,category,due_date,
     beneficiary_id,beneficiary_name,amount_cents,origin_fingerprint)
     VALUES($1,$2,gen_random_uuid(),'salary.player',$3,1,$4,'salario_jogadores',
       '2027-01-31',$3,'QA',1,$5)`,[accountId,saveId,randomUUID(),aiClub,'d'.repeat(64)]);}
  catch(e){directInsertCode=e.code;}
  check(directInsertCode==='23514','app-direct-orphan-detail',{sqlstate:directInsertCode});
  try {await appDb.query('DELETE FROM save_finance_ai_payroll_groups WHERE group_obligation_id=$1',[good.id]);}
  catch(e){directDeleteCode=e.code;}
  check(directDeleteCode==='42501','app-direct-group-delete-denied',{sqlstate:directDeleteCode});
 }finally{await appDb.end();}
 const a=await pool.connect(),b=await pool.connect();
 try {
  await a.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  await b.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  await a.query('SELECT id FROM saves WHERE id=$1',[saveId]);
  await b.query('SELECT id FROM saves WHERE id=$1',[saveId]);
  await a.query('SELECT touch_save_finance_ai_origin_guard($1,$2)',[accountId,saveId]);
  await a.query('COMMIT');
  let rrCode=null;
  try {await b.query('SELECT touch_save_finance_ai_origin_guard($1,$2)',[accountId,saveId]);}
  catch(e){rrCode=e.code;}
  check(rrCode==='40001','rr-stale-snapshot-guard',{sqlstate:rrCode});
 } finally {await a.query('ROLLBACK').catch(()=>{});await b.query('ROLLBACK').catch(()=>{});a.release();b.release();}
 for(const [name,table,key,column] of [['group','save_finance_ai_payroll_groups','group_obligation_id','expected_amount_cents'],['detail','save_finance_ai_payroll_details','group_obligation_id','amount_cents']]){
  await attempt(`update-${name}`,c=>c.query(`UPDATE ${table} SET ${column}=${column}+1 WHERE ${key}=$1`,[good.id]),'55000');
  await attempt(`delete-${name}`,c=>c.query(`DELETE FROM ${table} WHERE ${key}=$1`,[good.id]),'55000');
 }
}finally{
 try{if(app)await app.close();if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);report.after=await inv();check(report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&report.after.migrations===46&&report.after.players===78405&&report.after.payroll_groups===0&&report.after.payroll_details===0,'cascade-clean');}
 catch(e){report.cleanupError={message:e.message,sqlstate:e.code};}
 await pool.end();await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-0046-integrity.json',JSON.stringify(report,null,2)+'\n');if(report.cleanupError)process.exitCode=1;
}

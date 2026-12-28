/* global process, performance, URL, Buffer */
import pg from 'pg';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const expectedCluster='7722108184948354668';
const expectedDataDirectory='C:/Users/user/AppData/Local/FUTEBAS/qa-task024-2026-12-22-5434';
const sourceUrls=[['TEST_DATABASE_URL','futebas_app'],['TEST_MIGRATOR_DATABASE_URL','futebas_migrator'],
 ['DATABASE_ADMIN_URL','postgres']];
for(const [key,role] of sourceUrls){
 const raw=process.env[key];if(!raw)throw new Error(`missing-${key}`);
 const u=new URL(raw);
 if(u.hostname!=='127.0.0.1'||u.port!=='5434'||decodeURIComponent(u.pathname)!=='/gestor_futebol_test'||
   decodeURIComponent(u.username)!==role)throw new Error(`unsafe-target-${key}`);
}
const superUrl=new URL(process.env.DATABASE_ADMIN_URL);
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const planPool=new pg.Pool({connectionString:superUrl.toString(),max:1});
const outputDir=new URL(`./qa-e2-settlement-plan-0053-${new Date().toISOString().replace(/[:.]/g,'')}-${randomUUID()}/`,import.meta.url);
await mkdir(outputDir);
const notices=[];
const report={at:new Date().toISOString(),target:{port:5434,cluster:expectedCluster,catalog:official},
 expectedSettlementCount:6671,oldScheduledCount:3328,newDueCount:3343,
 historicalSeriesSettlementCount:6683,batches:[],checks:[],preflightVerified:false,
 planCaptureMode:'filtered',
 timingMode:'INSTRUMENTED: auto_explain analyze/timing/buffers and queue inspection add overhead; do not compare directly with normal worker latency'};
const check=(ok,name,detail={})=>{report.checks.push({name,passed:!!ok,...detail});if(!ok)throw new Error(name);};
const inventory=async(client=planPool)=>(await client.query(`SELECT
 (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_worlds) worlds,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT count(*)::int FROM save_world_advance_jobs) jobs,
 (SELECT count(*)::int FROM schema_migrations) migrations,(SELECT max(version) FROM schema_migrations) latest_migration,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
 (SELECT count(*)::int FROM catalog_clubs WHERE source_sha256=$1) clubs,
 (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches,
 (SELECT count(*)::int FROM catalog_countries WHERE source_sha256=$1) countries,
 (SELECT count(*)::int FROM catalog_divisions WHERE source_sha256=$1) divisions,
 (SELECT count(*)::int FROM catalog_import_versions WHERE source_sha256=$1 AND is_active) active_catalog,
 (SELECT count(*)::int FROM finance_validation_queue) queue,
 (SELECT count(*)::int FROM finance_validation_arm) arm,
 (SELECT count(*)::int FROM pg_stat_activity WHERE datname=current_database() AND backend_type='client backend'
    AND pid<>pg_backend_pid()) other_clients`,[official])).rows[0];
const relationStats=async(client=planPool)=>(await client.query(`SELECT c.relname,pg_relation_size(c.oid)::bigint table_bytes,
 pg_indexes_size(c.oid)::bigint index_bytes,s.n_live_tup,s.n_dead_tup,s.last_autovacuum
 FROM pg_class c LEFT JOIN pg_stat_user_tables s ON s.relid=c.oid
 WHERE c.relname IN ('finance_validation_queue','finance_validation_arm','save_finance_obligations',
 'save_finance_transactions','save_finance_entries') ORDER BY c.relname`)).rows;
const functionSnapshot=async()=>{
 const rows=(await planPool.query(`SELECT p.oid::regprocedure::text identity,pg_get_functiondef(p.oid) definition,
   pg_get_userbyid(p.proowner) owner,p.prosecdef security_definer,p.proconfig settings,p.proacl::text acl,
   l.lanname language,p.provolatile volatility
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
   WHERE n.nspname='public' AND p.proname IN ('validate_finance_batch',
     'queue_finance_transaction_validation','queue_finance_obligation_validation','queue_finance_alert_validation')
   ORDER BY p.oid::regprocedure::text`)).rows;
 const triggers=(await planPool.query(`SELECT format('%I.%I',n.nspname,c.relname) relation,
   pg_get_userbyid(c.relowner) table_owner,t.tgname name,pg_get_triggerdef(t.oid) definition,
   t.tgenabled enabled,t.tgisinternal internal,t.tgdeferrable deferrable,t.tginitdeferred initially_deferred,
   p.oid::regprocedure::text function
   FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
   JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace pn ON pn.oid=p.pronamespace
   WHERE pn.nspname='public' AND p.proname IN ('validate_finance_batch',
     'queue_finance_transaction_validation','queue_finance_obligation_validation','queue_finance_alert_validation')
   ORDER BY n.nspname,c.relname,t.tgname`)).rows;
 const canonical=JSON.stringify({functions:rows,triggers});
 return {sha256:createHash('sha256').update(canonical).digest('hex'),functions:rows,triggers};
};
const verifyMigrations=async()=>{
 const applied=(await planPool.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;
 const dir=new URL('../../../../../backend/migrations/',import.meta.url);
 const names=(await readdir(dir)).filter(name=>/^\d{4}_.+\.sql$/i.test(name)).sort();
 check(applied.length===53&&names.length===53,'migration-count-53',{applied:applied.length,files:names.length});
 for(const name of names){const version=name.slice(0,-4),row=applied.find(item=>item.version===version);
  const digest=createHash('sha256').update(await readFile(new URL(name,dir))).digest('hex');
  check(row?.checksum===digest,`migration-checksum-${version}`);}
 return applied;
};
let app,accountId,ownLogin,preflightVerified=false;
try{
 const id=(await planPool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 host(inet_server_addr()) address,current_setting('data_directory') data_directory,
 (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
 shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 check(id.db==='gestor_futebol_test'&&id.role==='postgres'&&id.port===5434&&
 id.address==='127.0.0.1'&&id.data_directory?.replaceAll('\\','/')===expectedDataDirectory&&
 id.cluster===expectedCluster&&id.owner==='futebas_migrator'&&id.marker==='futebas:task-004:test','qa-identity',
 {identity:id});
 report.identity=id;
 report.before=await inventory();
 report.relationStatsBefore=await relationStats();
 report.functionSignatureBefore=await functionSnapshot();
 check(report.functionSignatureBefore.functions.some(row=>row.identity.endsWith('validate_finance_batch()'))&&
   report.functionSignatureBefore.triggers.some(row=>row.function.endsWith('validate_finance_batch()')),
   'validation-function-and-trigger-present');
 const capturedTriggers=report.functionSignatureBefore.triggers;
 const deferred=capturedTriggers.filter(row=>row.name==='finance_validation_at_commit');
 check(capturedTriggers.length>0&&capturedTriggers.every(row=>row.enabled==='O')&&
   deferred.length===1&&deferred[0].relation==='public.finance_validation_arm'&&
   /AFTER INSERT ON (?:public\.)?finance_validation_arm\b/i.test(deferred[0].definition)&&
   deferred[0].deferrable===true&&deferred[0].initially_deferred===true,
   'validation-triggers-enabled-and-deferred',{triggers:capturedTriggers.map(row=>({name:row.name,
    enabled:row.enabled,deferrable:row.deferrable,initiallyDeferred:row.initially_deferred}))});
 const adminReplication=(await planPool.query("SELECT current_setting('session_replication_role') AS value")).rows[0]?.value;
 check(adminReplication==='origin','admin-replication-role-origin');
 report.migrationsBefore=await verifyMigrations();
 check(report.before.accounts===0&&report.before.saves===0&&report.before.worlds===0&&
 report.before.copies===0&&report.before.jobs===0&&report.before.queue===0&&report.before.arm===0&&
 report.before.other_clients===0&&report.before.migrations===53&&
 report.before.latest_migration==='0053_recovery_chunk_limit'&&
 report.before.players===78405&&report.before.clubs===3326&&report.before.matches===8232&&
 report.before.countries===96&&report.before.divisions===200&&report.before.active_catalog===1,
 'preflight-empty-official-m53');
 preflightVerified=true;report.preflightVerified=true;
 const runtimeProbe=new pg.Client({connectionString:process.env.TEST_DATABASE_URL});
 try{await runtimeProbe.connect();const role=(await runtimeProbe.query(
   "SELECT current_user role,current_setting('session_replication_role') replication_role")).rows[0];
  check(role?.role==='futebas_app'&&role.replication_role==='origin','runtime-role-and-triggers-origin');
 }finally{await runtimeProbe.end();}
 const migrator=(await pool.query(`SELECT current_user role,pg_backend_pid() pid,
   current_setting('session_replication_role') replication_role`)).rows[0];
 check(migrator?.role==='futebas_migrator'&&migrator.replication_role==='origin',
   'migrator-role-and-triggers-origin');
 const clients=(await planPool.query(`SELECT pid,usename role FROM pg_stat_activity WHERE datname=current_database()
   AND backend_type='client backend' AND pid<>pg_backend_pid()`)).rows;
 check(clients.length===1&&clients[0].pid===migrator.pid&&clients[0].role==='futebas_migrator',
   'exclusive-qa-after-role-probes',{clients:clients.length});
 app=createBackendComposition('test');
 ownLogin=`qa_e2_batch_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(ownLogin,randomBytes(24).toString('hex')+'A!');
 accountId=(await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[ownLogin])).rows[0].account_id;
 const selected=(await pool.query(`SELECT c.id,t.world_date::text world_date FROM catalog_world_calendar_templates t
   JOIN catalog_clubs c ON c.source_sha256=t.source_sha256 AND c.division_id=t.division_id
   WHERE t.source_sha256=$1 AND t.is_default AND t.calendar_type='crossed'
     AND EXISTS(SELECT 1 FROM catalog_players p WHERE p.source_sha256=c.source_sha256 AND p.club_id=c.id)
   ORDER BY c.id COLLATE "C" LIMIT 1`,[official])).rows[0];
 check(selected?.world_date==='2027-07-01','crossed-career-origin-july');
 const clubId=selected.id;
 const save=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA E2 batch',catalogVersion:official,clubId,slotNumber:1});
 const context={accountId,saveId:save.save.id};
 for(let i=0;i<80&&(await app.savesApplication.get(context))?.status!=='ready';i++)await app.worldInitializationWorker.runStep({saveId:context.saveId});
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const worldDate=(await pool.query('SELECT world_date::text date FROM saves WHERE account_id=$1 AND id=$2',
   [accountId,context.saveId])).rows[0]?.date;
 check(worldDate==='2027-07-01','crossed-save-date-july-origin',{worldDate});
 for(const size of [6671]){
  const oldCount=3328,newCount=3343;
  const c=await planPool.connect(),item={size,oldCount,newCount};const begin=performance.now();
  let noticePhase='setup';
  const onNotice=notice=>{
   if(noticePhase!=='settlement'||!notice.message?.includes('WITH queued'))return;
   const jsonStart=notice.message.indexOf('\n{');
   if(jsonStart<0)return;
   let queryText;
   try{queryText=JSON.parse(notice.message.slice(jsonStart+1))['Query Text'];}
   catch{return;}
   if(typeof queryText!=='string')return;
   const planKind=queryText.includes('WITH queued_keys AS')?'tx':
    queryText.includes('WITH queued AS')&&queryText.includes('obligation_insert')&&
     queryText.includes('obligation_update')?'obligation':
     queryText.includes('WITH queued AS')&&queryText.includes("kind='alert'")?'alert':null;
   if(planKind)notices.push({at:new Date().toISOString(),planKind,severity:notice.severity,
    code:notice.code,message:notice.message,detail:notice.detail,where:notice.where});
  };
  c.on('notice',onNotice);
  try{
   check((await c.query("SELECT current_setting('session_replication_role') AS value")).rows[0]?.value==='origin',
     'diagnostic-session-triggers-origin');
   await c.query('BEGIN');await c.query("SET LOCAL statement_timeout='60000ms'");
   await c.query(`CREATE TEMP TABLE qa_clubs ON COMMIT PRESERVE ROWS AS
     SELECT row_number() OVER(ORDER BY id COLLATE "C")::int ordinal,id club_id
     FROM catalog_clubs WHERE source_sha256=$1`,[official]);
   const clubCount=(await c.query('SELECT count(*)::int n FROM qa_clubs')).rows[0].n;
   check(clubCount===3326,'materialized-official-clubs',{clubs:clubCount});
   await c.query(`INSERT INTO save_finance_openings(account_id,save_id,source_sha256,club_id,
     opening_balance_cents,opening_source,source_reference)
     SELECT s.account_id,s.id,s.catalog_version_sha256,ids.club_id,
       CASE WHEN s.world_model=1 THEN snapshot_club.balance_cents
            WHEN club_override.field_overrides ? 'balanceCents'
              THEN (club_override.field_overrides->>'balanceCents')::bigint
            ELSE base_club.balance_cents END,
       CASE WHEN s.world_model=1 THEN 'snapshot_v1'
            WHEN club_override.field_overrides ? 'balanceCents' THEN 'legacy_catalog_override'
            ELSE 'catalog_base_v2' END,
       jsonb_build_object('worldModel',s.world_model,'catalogVersion',s.catalog_version_sha256,
         'worldBaseVersion',s.world_base_version,'worldDate',s.world_date::text,
         'balanceSource',CASE WHEN s.world_model=1 THEN 'save_world_clubs.balance_cents'
           WHEN club_override.field_overrides ? 'balanceCents'
             THEN 'save_world_club_overrides.balanceCents'
           ELSE 'catalog_world_club_base.balance_cents' END)
     FROM qa_clubs ids JOIN saves s ON s.account_id=$1 AND s.id=$2
       AND s.lifecycle_state='ready' AND s.world_date IS NOT NULL
     LEFT JOIN save_world_clubs snapshot_club ON snapshot_club.account_id=s.account_id
       AND snapshot_club.save_id=s.id AND snapshot_club.club_id=ids.club_id AND s.world_model=1
     LEFT JOIN catalog_world_club_base base_club ON base_club.source_sha256=s.catalog_version_sha256
       AND base_club.projection_version=s.world_base_version AND base_club.club_id=ids.club_id
       AND s.world_model=2
     LEFT JOIN save_world_club_overrides club_override ON club_override.account_id=s.account_id
       AND club_override.save_id=s.id AND club_override.club_id=ids.club_id AND s.world_model=2
     WHERE (s.world_model=1 AND snapshot_club.club_id IS NOT NULL)
        OR (s.world_model=2 AND base_club.club_id IS NOT NULL)
     ON CONFLICT (account_id,save_id,club_id) DO NOTHING`,[accountId,context.saveId]);
   const openingCount=(await c.query(`SELECT count(*)::int n FROM qa_clubs ids
     JOIN save_finance_openings o ON o.account_id=$1 AND o.save_id=$2 AND o.club_id=ids.club_id
       AND o.source_sha256=$3`,[accountId,context.saveId,official])).rows[0].n;
   check(openingCount===clubCount,'official-openings-for-all-materialized-clubs',
     {clubs:clubCount,openings:openingCount});
   const rev=(await c.query('UPDATE saves SET revision=revision+1 WHERE account_id=$1 AND id=$2 RETURNING revision::text',[accountId,context.saveId])).rows[0].revision;
   const commandId=randomUUID();
   await c.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result)
    VALUES($1,$2,$3,$4,'qa.e2-batch',1,$5,$6,'{}'::jsonb)`,[commandId,accountId,context.saveId,randomUUID(),String(BigInt(rev)-1n),'a'.repeat(64)]);
   await c.query(`CREATE TEMP TABLE qa_rows ON COMMIT DROP AS
     SELECT series.n,clubs.club_id,gen_random_uuid() event_id,gen_random_uuid() obligation_id,
       gen_random_uuid()::text source_id FROM generate_series(1,$1::int) series(n)
     JOIN qa_clubs clubs ON clubs.ordinal=((series.n-1)%$2::int)+1`,[oldCount,clubCount]);
   const distribution=(await c.query(`SELECT count(*)::int rows,count(DISTINCT club_id)::int clubs,
     min(per_club)::int min_per_club,max(per_club)::int max_per_club FROM (
       SELECT club_id,count(*) per_club FROM qa_rows GROUP BY club_id) grouped`)).rows[0];
   check(distribution.rows===clubCount&&distribution.clubs===clubCount&&
     distribution.min_per_club===1&&distribution.max_per_club===2,
     'deterministic-old-club-distribution',{distribution});
   const writeStart=performance.now();
   await c.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
    SELECT event_id,$1,$2,$3,$3,$4::bigint,n-1,'finance.obligation-recorded',1,'2027-06-01'::date,
    jsonb_build_object('obligationId',obligation_id,'sourceType','qa.e2-batch','sourceId',source_id,
      'installmentNumber',1,'amountCents','1','clubId',club_id) FROM qa_rows`,[accountId,context.saveId,commandId,rev]);
   await c.query(`INSERT INTO event_outbox(event_id,account_id,save_id) SELECT event_id,$1,$2 FROM qa_rows`,[accountId,context.saveId]);
   await c.query(`INSERT INTO save_finance_obligations(obligation_id,account_id,save_id,source_sha256,club_id,direction,
    counterparty_type,counterparty_id,counterparty_name,beneficiary_id,beneficiary_name,beneficiary_sort_key,
    category,source_type,source_id,installment_number,amount_cents,due_date,origin_fingerprint,created_game_date,
    created_by_type,created_by_id,created_event_id)
    SELECT obligation_id,$1,$2,$3,club_id,'payable','organization',NULL,'QA','qa-e2','QA','qa',$4::text,
    'qa.e2-batch',source_id,1,1,'2027-06-30','a'||repeat('0',63),'2027-06-01','system','qa:e2',event_id FROM qa_rows`,
    [accountId,context.saveId,official,`QA-${size}`]);
   item.writeMs=performance.now()-writeStart;
   item.queueBeforeCommit=(await c.query('SELECT count(*)::int n FROM finance_validation_queue WHERE xid=pg_current_xact_id()')).rows[0].n;
   const commitStart=performance.now();await c.query('COMMIT');item.commitMs=performance.now()-commitStart;
   item.totalMs=performance.now()-begin;
   const got=(await pool.query('SELECT count(*)::int n FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type=$3',
    [accountId,context.saveId,'qa.e2-batch'])).rows[0].n;
   item.oldRows=got;check(got===oldCount,'old-batch-persisted-'+oldCount,{rows:got});
   item.queueAfterSetup=(await pool.query(`SELECT count(*)::int n FROM finance_validation_queue`)).rows[0].n;
   item.armAfterSetup=(await pool.query(`SELECT count(*)::int n FROM finance_validation_arm`)).rows[0].n;
   check(item.queueAfterSetup===0&&item.armAfterSetup===0,'setup-validation-queue-drained');
   const settleBegin=performance.now();
   noticePhase='settlement';
   await c.query('BEGIN');await c.query("SET LOCAL statement_timeout='60000ms'");
   await c.query("LOAD 'auto_explain'");
   await c.query("SET LOCAL auto_explain.log_level='notice'");
   await c.query("SET LOCAL auto_explain.log_min_duration='0'");
   await c.query("SET LOCAL auto_explain.log_nested_statements='on'");
   await c.query("SET LOCAL auto_explain.log_analyze='on'");
   await c.query("SET LOCAL auto_explain.log_buffers='on'");
   await c.query("SET LOCAL auto_explain.log_timing='on'");
   await c.query("SET LOCAL auto_explain.log_format='json'");
   await c.query("SET LOCAL auto_explain.log_parameter_max_length='0'");
   const parameterLimit=(await c.query(
     "SELECT current_setting('auto_explain.log_parameter_max_length') AS value")).rows[0]?.value;
   check(parameterLimit==='0','auto-explain-parameters-disabled');
   const settleRev=(await c.query('UPDATE saves SET revision=revision+1 WHERE account_id=$1 AND id=$2 RETURNING revision::text',[accountId,context.saveId])).rows[0].revision;
   const settleCommand=randomUUID();
   await c.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result)
    VALUES($1,$2,$3,$4,'qa.e2-settle',1,$5,$6,'{}'::jsonb)`,[settleCommand,accountId,context.saveId,randomUUID(),String(BigInt(settleRev)-1n),'b'.repeat(64)]);
   await c.query(`CREATE TEMP TABLE qa_new_rows ON COMMIT DROP AS
     SELECT series.n,clubs.club_id,gen_random_uuid() event_id,gen_random_uuid() obligation_id,
       gen_random_uuid()::text source_id FROM generate_series(1,$1::int) series(n)
     JOIN qa_clubs clubs ON clubs.ordinal=((series.n+$2::int-1)%$3::int)+1`,
    [newCount,oldCount,clubCount]);
   item.newDistribution=(await c.query(`SELECT count(*)::int rows,count(DISTINCT club_id)::int clubs,
     min(per_club)::int min_per_club,max(per_club)::int max_per_club FROM (
       SELECT club_id,count(*) per_club FROM qa_new_rows GROUP BY club_id) grouped`)).rows[0];
   check(item.newDistribution.rows===clubCount&&item.newDistribution.clubs===clubCount&&
     item.newDistribution.min_per_club===1&&item.newDistribution.max_per_club===2,
     'deterministic-new-club-distribution',{distribution:item.newDistribution});
   await c.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,
     event_index,event_type,schema_version,effective_game_date,payload)
     SELECT event_id,$1,$2,$3,$3,$4::bigint,n-1,'finance.obligation-recorded',1,'2027-07-01'::date,
       jsonb_build_object('obligationId',obligation_id,'sourceType','qa.e2-batch','sourceId',source_id,
         'installmentNumber',1,'amountCents','1','clubId',club_id)
     FROM qa_new_rows`,[accountId,context.saveId,settleCommand,settleRev]);
   await c.query(`INSERT INTO event_outbox(event_id,account_id,save_id)
     SELECT event_id,$1,$2 FROM qa_new_rows`,[accountId,context.saveId]);
   await c.query(`INSERT INTO save_finance_obligations(obligation_id,account_id,save_id,source_sha256,
     club_id,direction,counterparty_type,counterparty_id,counterparty_name,beneficiary_id,
     beneficiary_name,beneficiary_sort_key,category,source_type,source_id,installment_number,
     amount_cents,due_date,origin_fingerprint,created_game_date,created_by_type,created_by_id,created_event_id)
     SELECT obligation_id,$1,$2,$3,club_id,'payable','organization',NULL,'QA','qa-e2','QA','qa',
       $4::text,'qa.e2-batch',source_id,1,1,'2027-07-31','a'||repeat('0',63),
       '2027-07-01','system','qa:e2',event_id FROM qa_new_rows`,
    [accountId,context.saveId,official,`QA-${size}`]);
   item.createdDateGroups=(await c.query(`SELECT created_game_date::text created_date,due_date::text due_date,
     count(*)::int rows FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
       AND category=$3 GROUP BY created_game_date,due_date ORDER BY created_game_date,due_date`,
    [accountId,context.saveId,`QA-${size}`])).rows;
   check(item.createdDateGroups.length===2&&
     item.createdDateGroups[0].created_date==='2027-06-01'&&
     item.createdDateGroups[0].due_date==='2027-06-30'&&item.createdDateGroups[0].rows===oldCount&&
     item.createdDateGroups[1].created_date==='2027-07-01'&&
     item.createdDateGroups[1].due_date==='2027-07-31'&&item.createdDateGroups[1].rows===newCount,
     'old-new-created-and-due-dates',{groups:item.createdDateGroups});
   const eventMismatch=(await c.query(`SELECT count(*)::int n FROM save_finance_obligations o
     LEFT JOIN events e ON e.account_id=o.account_id AND e.save_id=o.save_id AND e.event_id=o.created_event_id
     WHERE o.account_id=$1 AND o.save_id=$2 AND o.category=$3 AND
       (e.event_id IS NULL OR e.effective_game_date IS DISTINCT FROM o.created_game_date OR
        e.payload->>'obligationId' IS DISTINCT FROM o.obligation_id::text OR
        e.payload->>'clubId' IS DISTINCT FROM o.club_id OR
        e.payload->>'amountCents' IS DISTINCT FROM o.amount_cents::text)`,
    [accountId,context.saveId,`QA-${size}`])).rows[0].n;
   check(eventMismatch===0,'created-events-match-obligations',{mismatches:eventMismatch});
   await c.query(`CREATE TEMP TABLE qa_due ON COMMIT DROP AS SELECT row_number() OVER(ORDER BY obligation_id)::int n,
    obligation_id,club_id,source_type,source_id,direction,due_date,amount_cents,gen_random_uuid() event_id,
    gen_random_uuid() transaction_id FROM save_finance_obligations
    WHERE account_id=$1 AND save_id=$2 AND category=$3 AND state='scheduled'`,[accountId,context.saveId,`QA-${size}`]);
   const dueCount=(await c.query('SELECT count(*)::int n FROM qa_due')).rows[0].n;
   check(dueCount===oldCount+newCount&&dueCount===size,'due-count-'+size,{rows:dueCount});
   const settleWriteStart=performance.now();
   await c.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,event_index,
    event_type,schema_version,effective_game_date,payload)
    SELECT event_id,$1,$2,$3,$3,$4::bigint,$5::int+n-1,'finance.obligation-settled',1,'2027-07-31',
      jsonb_build_object('obligationId',obligation_id,'transactionId',transaction_id,'amountCents',amount_cents::text,
       'direction',direction,'settledGameDate','2027-07-31','payerClubId',club_id,'recipientClubId',NULL,
       'dueDate',due_date::text,'sourceType',source_type,'sourceId',source_id)
    FROM qa_due`,[accountId,context.saveId,settleCommand,settleRev,newCount]);
   await c.query('INSERT INTO event_outbox(event_id,account_id,save_id) SELECT event_id,$1,$2 FROM qa_due',[accountId,context.saveId]);
   await c.query(`INSERT INTO save_finance_transactions(transaction_id,account_id,save_id,source_sha256,transaction_type,
    game_date,amount_cents,source_type,source_id,source_fingerprint,command_id,event_id)
    SELECT transaction_id,$1,$2,$3,'obligation_payment','2027-07-31',amount_cents,
      'finance.obligation-settlement',obligation_id::text,'b'||repeat('0',63),$4,event_id FROM qa_due`,
    [accountId,context.saveId,official,settleCommand]);
   await c.query(`INSERT INTO save_finance_entries(account_id,save_id,transaction_id,source_sha256,entry_number,
    club_id,account_code,amount_cents,counterparty_club_id)
    SELECT $1,$2,d.transaction_id,$3,e.n,d.club_id,e.code,e.amount,NULL
    FROM qa_due d CROSS JOIN LATERAL (VALUES (1,'cash'::text,-d.amount_cents),
      (2,'operational_expense'::text,d.amount_cents)) e(n,code,amount)`,[accountId,context.saveId,official]);
   await c.query(`UPDATE save_finance_obligations o SET state='settled',settled_game_date='2027-07-31',
    settled_by_type='system',settled_by_id='qa:e2',settlement_transaction_id=d.transaction_id,
    settlement_event_id=d.event_id,settled_at=clock_timestamp()
    FROM qa_due d WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=d.obligation_id`,[accountId,context.saveId]);
   item.settleWriteMs=performance.now()-settleWriteStart;
   item.settleQueueRows=(await c.query(`SELECT kind,key,account_id,save_id FROM finance_validation_queue
     WHERE xid=pg_current_xact_id() ORDER BY kind,key`)).rows;
   item.settleQueueBeforeCommit=item.settleQueueRows.length;
   item.settleQueueByKind=(await c.query(`SELECT kind,count(*)::int rows FROM finance_validation_queue
     WHERE xid=pg_current_xact_id() GROUP BY kind ORDER BY kind`)).rows;
   const queueKinds=Object.fromEntries(item.settleQueueByKind.map(row=>[row.kind,row.rows]));
   check(queueKinds.tx===size&&queueKinds.obligation_insert===newCount&&
     queueKinds.obligation_update===size&&item.settleQueueBeforeCommit===size*2+newCount,
     'mixed-insert-update-settlement-queue',{byKind:item.settleQueueByKind,
      queueRows:item.settleQueueBeforeCommit});
   item.relationStatsBeforeCommit=await relationStats(pool);
   item.autovacuumActivity=(await pool.query(`SELECT pid,relid::regclass::text relation,phase
     FROM pg_stat_progress_vacuum`)).rows;
   const settleCommitStart=performance.now();await c.query('COMMIT');item.settleCommitMs=performance.now()-settleCommitStart;
   item.settleTotalMs=performance.now()-settleBegin;
   const settled=(await pool.query(`SELECT count(*)::int n FROM save_finance_obligations
    WHERE account_id=$1 AND save_id=$2 AND category=$3 AND state='settled'`,[accountId,context.saveId,`QA-${size}`])).rows[0].n;
   check(settled===size,'settled-persisted-'+size,{rows:settled});
   item.reconciliation=(await pool.query(`SELECT count(DISTINCT o.obligation_id)::int obligations,
     count(DISTINCT t.transaction_id)::int transactions,count(e.entry_number)::int entries,
     coalesce(sum(e.amount_cents),0)::text balanced_cents,
     coalesce(sum(e.amount_cents) FILTER(WHERE e.account_code='cash'),0)::text cash_cents,
     coalesce(sum(e.amount_cents) FILTER(WHERE e.account_code='operational_expense'),0)::text expense_cents
     FROM save_finance_obligations o
     LEFT JOIN save_finance_transactions t ON t.account_id=o.account_id AND t.save_id=o.save_id
       AND t.transaction_id=o.settlement_transaction_id
     LEFT JOIN save_finance_entries e ON e.account_id=t.account_id AND e.save_id=t.save_id
       AND e.transaction_id=t.transaction_id
     WHERE o.account_id=$1 AND o.save_id=$2 AND o.category=$3 AND o.state='settled'`,
    [accountId,context.saveId,`QA-${size}`])).rows[0];
   check(item.reconciliation.obligations===size&&item.reconciliation.transactions===size&&
     item.reconciliation.entries===size*2&&item.reconciliation.balanced_cents==='0'&&
     item.reconciliation.cash_cents===String(-size)&&item.reconciliation.expense_cents===String(size),
     'finance-reconciliation-'+size,{reconciliation:item.reconciliation});
   item.queueAfterCommit=(await pool.query(`SELECT count(*)::int n FROM finance_validation_queue`)).rows[0].n;
   item.armAfterCommit=(await pool.query(`SELECT count(*)::int n FROM finance_validation_arm`)).rows[0].n;
   check(item.queueAfterCommit===0&&item.armAfterCommit===0,'validation-queue-drained');
   const txPlan=notices.some(row=>row.planKind==='tx');
   const obligationPlan=notices.some(row=>row.planKind==='obligation');
   const alertPlan=notices.some(row=>row.planKind==='alert');
   item.validatorPlans={tx:txPlan,obligation:obligationPlan,alert:alertPlan};
   check(txPlan&&obligationPlan&&alertPlan,'all-three-validator-nested-plans-captured',
     {notices:notices.length,branches:item.validatorPlans});
   report.batches.push(item);
  }catch(error){item.error={message:error.message,sqlstate:error.code};report.batches.push(item);
   try{await c.query('ROLLBACK');}catch{/* Preserve the original SQL failure; postflight records rollback fallout. */}
   break;}
  finally{c.off('notice',onNotice);c.release();}
 }
}catch(error){report.error={message:error.message,sqlstate:error.code};process.exitCode=1;}
finally{
 try{
  if(app){await app.close();app=undefined;}
  if(preflightVerified&&ownLogin){
   const own=(await planPool.query(`SELECT a.id::text id,c.login_normalized login,
     (SELECT count(*)::int FROM save_world_advance_jobs j WHERE j.account_id=a.id
       AND j.status IN ('accepted','running','recoverable')) active_jobs
     FROM accounts a JOIN account_credentials c ON c.account_id=a.id WHERE c.login_normalized=$1`,[ownLogin])).rows;
   const present=(await planPool.query('SELECT count(*)::int n FROM accounts')).rows[0].n;
   check(own.length===1&&present===1&&own[0].active_jobs===0&&
     (!accountId||own[0].id===accountId),'exact-owned-account-cleanup-gate',
     {owned:own.length,accounts:present,activeJobs:own[0]?.active_jobs});
   const c=await planPool.connect();
   try{
    await c.query('BEGIN');await c.query("SET LOCAL statement_timeout='60000ms'");
    const deleted=await c.query(`DELETE FROM accounts a USING account_credentials c
      WHERE a.id=$1 AND c.account_id=a.id AND c.login_normalized=$2 RETURNING a.id`,[own[0].id,ownLogin]);
    check(deleted.rowCount===1,'exact-owned-account-deleted');
    await c.query('COMMIT');
   }catch(error){report.cleanupError={message:error.message,sqlstate:error.code};process.exitCode=1;
    try{await c.query('ROLLBACK');}catch{/* Postflight will expose any surviving rows. */}}
   finally{c.release();}
  }
 }catch(error){report.cleanupError={message:error.message,sqlstate:error.code};process.exitCode=1;}
 try{await pool.end();}catch(error){report.migratorCloseError={message:error.message};process.exitCode=1;}
 if(preflightVerified){
  try{
   report.after=await inventory();
   report.relationStatsAfter=await relationStats();
   report.functionSignatureAfter=await functionSnapshot();
   report.migrationsAfter=await verifyMigrations();
   check(report.after.accounts===0&&report.after.saves===0&&report.after.worlds===0&&
     report.after.copies===0&&report.after.jobs===0&&report.after.queue===0&&report.after.arm===0&&
     report.after.other_clients===0&&report.after.migrations===53&&
     report.after.latest_migration==='0053_recovery_chunk_limit'&&
     report.after.players===78405&&report.after.clubs===3326&&report.after.matches===8232&&
     report.after.countries===96&&report.after.divisions===200&&report.after.active_catalog===1,
     'postflight-empty-official-m53');
   check(report.functionSignatureAfter.sha256===report.functionSignatureBefore.sha256,
     'function-trigger-sha-unchanged',{before:report.functionSignatureBefore.sha256,
      after:report.functionSignatureAfter.sha256});
   check(JSON.stringify(report.migrationsAfter)===JSON.stringify(report.migrationsBefore),
     'migration-checksums-unchanged');
  }catch(error){report.postflightError={message:error.message,sqlstate:error.code};process.exitCode=1;}
 }
 report.planNotices=notices.length;
 report.planBytes=Buffer.byteLength(notices.map(row=>row.message).join('\n\n'));
 report.planFile='auto-explain-notices.json';
 try{await planPool.end();}catch(error){report.adminCloseError={message:error.message};process.exitCode=1;}
 await writeFile(new URL('./auto-explain-notices.json',outputDir),JSON.stringify(notices,null,2)+'\n');
 await writeFile(new URL('./qa-e2-settlement-plan-0053.json',outputDir),JSON.stringify(report,null,2)+'\n');
 if(report.cleanupError||report.postflightError||report.batches.some(x=>x.error))process.exitCode=1;
}

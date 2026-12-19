/* global performance, URL */
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import process from 'node:process';
import pg from 'pg';
import { createBackendComposition } from '../../../../../../backend/src/shared/composition.js';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const expectedCluster='7721002215889191840'; const expectedPort=5438;
const admin=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2}); const app=createBackendComposition('test');
const report={startedAt:new Date().toISOString(),node:process.version}; let accountId; let saveId; let plans=[];
async function inventory(){return (await admin.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
(SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
(SELECT count(*)::int FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=1) prepared_players,
(SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) match_templates,(SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0]}
async function explain(label,sql,values){const start=performance.now();const r=await admin.query(`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ${sql}`,values);return {label,clientMs:performance.now()-start,plan:r.rows[0]['QUERY PLAN']};}
try{
 await admin.query('BEGIN READ ONLY');
 const id=(await admin.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
 pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 report.before=await inventory();
 const cat=(await admin.query(`SELECT count(*) FILTER(WHERE status='complete')::int complete FROM catalog_import_versions WHERE source_sha256=$1`,[official])).rows[0];
 const proj=(await admin.query(`SELECT count(*)::int ready FROM catalog_world_base_versions WHERE source_sha256=$1 AND projection_version=1 AND is_current`,[official])).rows[0];
 await admin.query('ROLLBACK'); report.preflight={dbOk:id.db==='gestor_futebol_test',roleOk:id.role==='futebas_migrator',port:id.port,cluster:id.cluster,ownerOk:id.owner==='futebas_migrator',markerOk:id.marker==='futebas:task-004:test',before:report.before,catalog:cat,projection:proj};
 if(id.db!=='gestor_futebol_test'||id.role!=='futebas_migrator'||id.port!==expectedPort||id.cluster!==expectedCluster||id.owner!=='futebas_migrator'||id.marker!=='futebas:task-004:test'||Number(report.before.accounts)!==0||Number(report.before.saves)!==0||Number(report.before.copies)!==0||Number(report.before.official_players)!==78405||Number(report.before.prepared_players)!==78405||Number(report.before.match_templates)!==8232||Number(report.before.migrations)!==30||Number(cat.complete)!==1||Number(proj.ready)!==1) throw new Error('preflight mismatch');
 const club='c_000b22ada279b05f'; const login=`qa_perf_hotpath_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`); accountId=(await admin.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'TASK-024 isolated performance probe',catalogVersion:official,clubId:club,slotNumber:1});saveId=created.save.id;
 let ready=false;let init=0;const initStart=performance.now();for(;init<100;init++){if((await app.savesApplication.get({accountId,saveId}))?.status==='ready'){ready=true;break;}await app.worldInitializationWorker.runStep({saveId});}
 report.initialization={ready,steps:init,elapsedMs:performance.now()-initStart};if(!ready)throw new Error('init not ready');
 const scheduleStart=performance.now();let scheduleSteps=0;let scheduleIdle=false;
 for(;scheduleSteps<500;scheduleSteps++){const r=await app.financeRecurringWorker.runStep({saveId});if(!r.claimed){scheduleIdle=true;break;}}
 report.recurringSchedule={steps:scheduleSteps,idle:scheduleIdle,elapsedMs:performance.now()-scheduleStart};
 if(!scheduleIdle)throw new Error('recurring schedule did not reach idle');
 const state=await app.worldAdvance.state({accountId,saveId});report.start={worldDate:state.worldDate,revision:state.revision,nextCommitment:state.nextCommitment,nextMatch:state.nextMatch};
 if(state.worldDate!=='2027-01-01'||state.nextCommitment?.date!=='2027-01-31'||state.nextMatch!==null)throw new Error('annual hotpath scenario differs');
 const request=await app.worldAdvance.request({accountId,saveId},`qa-perf-${randomUUID()}`,BigInt(state.revision));report.request={targetDate:request.job?.targetDate,status:request.job?.status};if(request.job?.targetDate!=='2027-01-31')throw new Error('wrong request target');
 const advanceStart=performance.now();let steps=0;let processing;let lastJob;
 for(;steps<120 && performance.now()-advanceStart<180_000;steps++){
  const j=(await admin.query(`SELECT processing_date::text,cursor_date::text,status FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2`,[accountId,saveId])).rows[0];
  lastJob=j;
  if(j?.processing_date==='2027-01-31'){processing=j;break;}
  const step=await app.worldAdvance.runStep(saveId);if(!step.claimed)throw new Error('advance worker idle before target processing date');
 }
 report.advanceToProcessingDate={steps,elapsedMs:performance.now()-advanceStart,processing,lastJob};if(processing?.processing_date!=='2027-01-31')throw new Error('processing date target not reached within safety bound');
 const recurringStart=performance.now();let recSteps=0;let idle=false;
 for(;recSteps<500;recSteps++){const r=await app.financeRecurringWorker.runStep({saveId,effectiveDate:'2027-01-31'});if(!r.claimed){idle=true;break;}}
 report.recurringSalary={steps:recSteps,idle,elapsedMs:performance.now()-recurringStart};
 const scheduled=(await admin.query(`SELECT count(*)::int total,count(*) FILTER(WHERE direction='payable')::int payable,
 count(*) FILTER(WHERE direction='receivable' AND counterparty_type='club')::int interclub,
 count(*) FILTER(WHERE direction='receivable' AND counterparty_type<>'club')::int external,
 count(*) FILTER(WHERE due_date='2027-01-31' AND state='scheduled')::int scheduled_jan31
 FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2`,[accountId,saveId])).rows[0];
 report.obligations=scheduled;
 const dueParam='2027-01-31';
 const groups=`WITH due_groups AS MATERIALIZED (SELECT CASE WHEN direction='payable' THEN club_id ELSE counterparty_id END payer_club_id,sum(amount_cents)::numeric total_cents
 FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='scheduled' AND due_date<=$3 AND NOT(direction='receivable' AND counterparty_type<>'club') GROUP BY 1),
 cash_delta AS MATERIALIZED(SELECT e.club_id,sum(e.amount_cents)::numeric cents FROM save_finance_entries e JOIN due_groups g ON g.payer_club_id=e.club_id WHERE e.account_id=$1 AND e.save_id=$2 AND e.account_code='cash' GROUP BY e.club_id)
 SELECT g.payer_club_id,g.total_cents::text,(opening.opening_balance_cents::numeric+COALESCE(cash_delta.cents,0))::text balance_cents FROM due_groups g
 LEFT JOIN save_finance_openings opening ON opening.account_id=$1 AND opening.save_id=$2 AND opening.club_id=g.payer_club_id LEFT JOIN cash_delta ON cash_delta.club_id=g.payer_club_id ORDER BY g.payer_club_id COLLATE "C"`;
 plans.push(await explain('readDuePayerGroups-current',groups,[accountId,saveId,dueParam]));
 const batch=`SELECT o.obligation_id,o.account_id,o.save_id,o.club_id,o.direction,o.direction perspective,
 CASE WHEN o.direction='payable' THEN o.club_id WHEN o.counterparty_type='club' THEN o.counterparty_id ELSE NULL END payer_club_id,
 o.counterparty_type,o.counterparty_id,o.counterparty_name,o.beneficiary_id,o.beneficiary_name,o.category,o.source_type,o.source_id,o.origin_fingerprint,o.installment_number,
 o.amount_cents::text,o.currency,o.due_date::text,o.state,o.created_game_date::text,o.created_event_id,o.settled_game_date::text,o.settlement_transaction_id,o.settlement_event_id,o.settled_by_type,o.settled_by_id
 FROM save_finance_obligations o WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='scheduled' AND o.due_date<=$3
 AND (($4='external' AND o.direction='receivable' AND o.counterparty_type<>'club') OR ($4='payers' AND CASE WHEN o.direction='payable' THEN o.club_id ELSE o.counterparty_id END=ANY($5::text[])))
 ORDER BY o.due_date,o.club_id COLLATE "C",o.beneficiary_sort_key COLLATE "C",o.beneficiary_id COLLATE "C",o.obligation_id LIMIT $6`;
 const groupIds=(await admin.query(`SELECT DISTINCT CASE WHEN direction='payable' THEN club_id ELSE counterparty_id END payer_club_id
 FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='scheduled' AND due_date<=$3
 AND NOT(direction='receivable' AND counterparty_type<>'club') ORDER BY payer_club_id COLLATE "C" LIMIT 16`,[accountId,saveId,dueParam])).rows.map(x=>x.payer_club_id);
 plans.push(await explain('readDueScoped-payers-current',batch,[accountId,saveId,dueParam,'payers',groupIds,2147483647]));
 report.plans=plans;
} catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1}
finally{
 try{await app.close()}catch{/* app may already be closed */}
 try{if(accountId)await admin.query('DELETE FROM accounts WHERE id=$1',[accountId])}catch(e){report.cleanupError=e?.message;process.exitCode=1}
 try{report.after=await inventory();report.cleanupPassed=JSON.stringify(report.after)===JSON.stringify(report.before);if(!report.cleanupPassed)process.exitCode=1}catch(e){report.cleanupError??=e?.message;process.exitCode=1}
 report.finishedAt=new Date().toISOString();await writeFile(resolve(fileURLToPath(new URL('.',import.meta.url)),'hotpath-official-explain.json'),`${JSON.stringify(report,null,2)}\n`);await admin.end();
}

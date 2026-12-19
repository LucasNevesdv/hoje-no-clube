/* global performance, URL */
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import pg from 'pg';
import { createBackendComposition } from '../../../../../../backend/src/shared/composition.js';

const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const expectedCluster='7721002215889191840'; const expectedPort=5438;
const admin=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test');
const result={startedAt:new Date().toISOString(),node:process.version}; let accountId; let saveId;
async function inv(){return (await admin.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
(SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
(SELECT count(*)::int FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=1) prepared_players,
(SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) match_templates,
(SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0]}
async function explain(sql,values,label){const started=performance.now(); const r=await admin.query(`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ${sql}`,values); return {label,clientMs:performance.now()-started,plan:r.rows[0]['QUERY PLAN']};}
try{
 await admin.query('BEGIN READ ONLY');
 const identity=(await admin.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
 shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 const before=await inv();
 const catalog=(await admin.query(`SELECT count(*) FILTER(WHERE is_active)::int active,
 count(*) FILTER(WHERE status='complete')::int complete FROM catalog_import_versions WHERE source_sha256=$1`,[official])).rows[0];
 const projection=(await admin.query(`SELECT count(*)::int versions FROM catalog_world_base_versions WHERE source_sha256=$1 AND projection_version=1 AND is_current`,[official])).rows[0];
 await admin.query('ROLLBACK');
 result.preflight={identity:{db:identity.db,roleOk:identity.role==='futebas_migrator',port:identity.port,cluster:identity.cluster,ownerOk:identity.owner==='futebas_migrator',markerOk:identity.marker==='futebas:task-004:test'},before,catalog,projection};
 if(identity.db!=='gestor_futebol_test'||identity.role!=='futebas_migrator'||identity.port!==expectedPort||identity.cluster!==expectedCluster||identity.owner!=='futebas_migrator'||identity.marker!=='futebas:task-004:test'||Number(before.accounts)!==0||Number(before.saves)!==0||Number(before.copies)!==0||Number(before.official_players)!==78405||Number(before.prepared_players)!==78405||Number(before.match_templates)!==8232||Number(before.migrations)!==30||Number(catalog.complete)!==1||Number(projection.versions)!==1) throw new Error('QA5438 preflight mismatch');
 const club=(await admin.query(`SELECT c.id FROM catalog_world_calendar_templates t JOIN catalog_clubs c ON c.source_sha256=t.source_sha256 AND c.division_id=t.division_id WHERE t.source_sha256=$1 AND t.is_default AND t.calendar_type='annual' AND EXISTS(SELECT 1 FROM catalog_players p WHERE p.source_sha256=c.source_sha256 AND p.club_id=c.id) ORDER BY c.id COLLATE "C" LIMIT 1`,[official])).rows[0]?.id;
 if(!club) throw new Error('official annual club missing');
 const login=`qa_perf_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await admin.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'TASK-024 Perf Probe',catalogVersion:official,clubId:club,slotNumber:1});
 saveId=created.save.id; result.fixture={model:'catalog_base_v2',clubId:club,worldDate:created.save.worldDate ?? null};
 const initStarted=performance.now(); let ready=false; let initSteps=0;
 for(;initSteps<100;initSteps++){const s=await app.savesApplication.get({accountId,saveId}); if(s?.status==='ready'){ready=true;break;} await app.worldInitializationWorker.runStep({saveId});}
 result.fixture.initialization={ready,steps:initSteps,elapsedMs:performance.now()-initStarted}; if(!ready) throw new Error('official career initialization did not reach ready');
 const world=(await admin.query(`SELECT w.world_date::text,w.storage_model,w.world_base_version,w.rules_version,encode(w.random_seed,'hex') seed FROM save_worlds w WHERE w.account_id=$1 AND w.save_id=$2`,[accountId,saveId])).rows[0]; result.fixture.world=world;
 const recurStarted=performance.now(); let recurSteps=0; let idle;
 for(;recurSteps<500;recurSteps++){const s=await app.financeRecurringWorker.runStep({saveId}); if(!s.claimed){idle=true;break;}}
 result.fixture.recurring={steps:recurSteps,idle,elapsedMs:performance.now()-recurStarted};
 const aggregates=(await admin.query(`SELECT count(*)::int obligations,count(*) FILTER(WHERE state='scheduled')::int scheduled,
 count(*) FILTER(WHERE state='scheduled' AND due_date<='2027-01-31')::int scheduled_due_jan31,
 count(*) FILTER(WHERE direction='payable')::int payable,count(*) FILTER(WHERE direction='receivable' AND counterparty_type='club')::int interclub_receivables,
 count(*) FILTER(WHERE direction='receivable' AND counterparty_type<>'club')::int external_receivables FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2`,[accountId,saveId])).rows[0];
 result.fixture.obligations=aggregates;
 const clubs=(await admin.query(`SELECT DISTINCT payer_club_id FROM (
  SELECT CASE WHEN direction='payable' THEN club_id ELSE counterparty_id END payer_club_id FROM save_finance_obligations
  WHERE account_id=$1 AND save_id=$2 AND state='scheduled' AND due_date<='2027-01-31'
   AND NOT(direction='receivable' AND counterparty_type<>'club')) d ORDER BY payer_club_id COLLATE "C" LIMIT 16`,[accountId,saveId])).rows.map(x=>x.payer_club_id);
 if(world.world_date!=='2027-01-01') throw new Error('expected annual start 2027-01-01');
 const ctx=[accountId,saveId,'2027-01-31'];
 const groupsSql=`WITH due_groups AS MATERIALIZED (SELECT CASE WHEN direction='payable' THEN club_id ELSE counterparty_id END payer_club_id,sum(amount_cents)::numeric total_cents
 FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='scheduled' AND due_date<=$3 AND NOT(direction='receivable' AND counterparty_type<>'club') GROUP BY 1),
 cash_delta AS MATERIALIZED(SELECT e.club_id,sum(e.amount_cents)::numeric cents FROM save_finance_entries e JOIN due_groups g ON g.payer_club_id=e.club_id WHERE e.account_id=$1 AND e.save_id=$2 AND e.account_code='cash' GROUP BY e.club_id)
 SELECT g.payer_club_id,g.total_cents::text,(opening.opening_balance_cents::numeric+COALESCE(cash_delta.cents,0))::text balance_cents FROM due_groups g
 LEFT JOIN save_finance_openings opening ON opening.account_id=$1 AND opening.save_id=$2 AND opening.club_id=g.payer_club_id
 LEFT JOIN cash_delta ON cash_delta.club_id=g.payer_club_id ORDER BY g.payer_club_id COLLATE "C"`;
 result.plans=[];
 result.plans.push(await explain(groupsSql,ctx,'readDuePayerGroups/current'));
 const dueSql=`SELECT o.obligation_id,o.account_id,o.save_id,o.club_id,o.direction,o.direction perspective,
 CASE WHEN o.direction='payable' THEN o.club_id WHEN o.counterparty_type='club' THEN o.counterparty_id ELSE NULL END payer_club_id,
 o.counterparty_type,o.counterparty_id,o.counterparty_name,o.beneficiary_id,o.beneficiary_name,o.category,o.source_type,o.source_id,o.origin_fingerprint,o.installment_number,
 o.amount_cents::text,o.currency,o.due_date::text,o.state,o.created_game_date::text,o.created_event_id,o.settled_game_date::text,o.settlement_transaction_id,o.settlement_event_id,o.settled_by_type,o.settled_by_id
 FROM save_finance_obligations o WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='scheduled' AND o.due_date<=$3
 AND ((o.direction='payable' AND o.club_id=ANY($4::text[])) OR (o.direction='receivable' AND o.counterparty_type='club' AND o.counterparty_id=ANY($4::text[])))
 ORDER BY o.due_date,o.club_id COLLATE 'C',o.beneficiary_sort_key COLLATE 'C',o.beneficiary_id COLLATE 'C',o.obligation_id LIMIT 2147483647`;
 result.plans.push(await explain(dueSql,[...ctx,clubs],'readDuePayerBatch/current'));
 result.generatedAt=new Date().toISOString();
} catch(error){result.error={name:error?.name,message:error?.message};process.exitCode=1}
finally{
 try{await app.close();}catch{/* app may already be closed */}
 try{if(accountId) await admin.query('DELETE FROM accounts WHERE id=$1',[accountId]);}catch(error){result.cleanupError=error?.message;process.exitCode=1}
 try{result.after=await inv(); result.cleanupPassed=JSON.stringify(result.after)===JSON.stringify(result.preflight?.before); if(!result.cleanupPassed)process.exitCode=1;}catch(error){result.cleanupError??=error?.message;process.exitCode=1}
 await writeFile(resolve(fileURLToPath(new URL('.',import.meta.url)),'microbench-official-readonly.json'),`${JSON.stringify(result,null,2)}\n`); await admin.end();
}

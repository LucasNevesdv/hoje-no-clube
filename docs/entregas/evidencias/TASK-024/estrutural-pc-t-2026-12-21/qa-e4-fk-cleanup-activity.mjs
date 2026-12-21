/* global URL, process, console */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_migrator')
  throw new Error('Unsafe QA target');
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const { rows: [identity] } = await pool.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (identity.db !== 'gestor_futebol_test' || identity.role !== 'futebas_migrator' ||
      identity.port !== 5433 || identity.cluster !== '7719575185206327136' ||
      identity.owner !== 'futebas_migrator' || identity.marker !== 'futebas:task-004:test')
    throw new Error('QA identity mismatch');
  const { rows: [counts] } = await pool.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players`);
  const { rows: activity } = await pool.query(`SELECT pid,datname,application_name,state,wait_event_type,wait_event,
    now()-xact_start xact_age, left(query,180) query
    FROM pg_stat_activity WHERE backend_type='client backend' AND pid<>pg_backend_pid() ORDER BY pid`);
  const { rows: saves } = await pool.query(`SELECT s.account_id,s.id save_id,s.world_date::text,s.revision::text,
    j.status,j.cursor_date::text,j.processing_date::text,j.steps,
    (SELECT count(*)::int FROM save_finance_obligations o WHERE o.account_id=s.account_id AND o.save_id=s.id) obligations,
    (SELECT count(*)::int FROM save_finance_transactions t WHERE t.account_id=s.account_id AND t.save_id=s.id) transactions
    FROM saves s LEFT JOIN LATERAL (SELECT * FROM save_world_advance_jobs
      WHERE account_id=s.account_id AND save_id=s.id ORDER BY created_at DESC LIMIT 1) j ON true`);
  const { rows: locks } = await pool.query(`SELECT a.pid,pg_blocking_pids(a.pid) blockers,
    l.locktype,l.mode,l.granted,l.transactionid::text
    FROM pg_stat_activity a JOIN pg_locks l ON l.pid=a.pid
    WHERE a.datname=current_database() AND l.locktype='transactionid' ORDER BY a.pid,l.granted`);
  const { rows: prepared } = await pool.query(`SELECT gid,owner,database,prepared FROM pg_prepared_xacts
    WHERE database=current_database()`);
  const { rows: blockers } = await pool.query(`SELECT pid,datname,usename,backend_type,state,
    wait_event_type,wait_event,now()-xact_start xact_age,left(query,240) query
    FROM pg_stat_activity WHERE pid=ANY($1::int[])`,
    [locks.flatMap(row => row.blockers)]);
  const adminUrl = new URL(process.env.DATABASE_ADMIN_URL);
  if (adminUrl.hostname !== '127.0.0.1' || adminUrl.port !== '5433' ||
      adminUrl.pathname !== '/postgres' || adminUrl.username !== 'postgres')
    throw new Error('Unsafe admin diagnostic target');
  const observer = new pg.Pool({ connectionString: adminUrl.toString(), max: 1 });
  let visibleBlockers;
  let visibleActivity;
  try {
    const { rows: [observerId] } = await observer.query(`SELECT inet_server_port() port,
      (SELECT system_identifier::text FROM pg_control_system()) cluster`);
    if (observerId.port !== 5433 || observerId.cluster !== identity.cluster)
      throw new Error('Admin observer cluster mismatch');
    visibleBlockers = (await observer.query(`SELECT pid,datname,usename,backend_type,state,
      wait_event_type,wait_event,now()-xact_start xact_age,left(query,300) query
      FROM pg_stat_activity WHERE pid=ANY($1::int[])`,
      [locks.flatMap(row => row.blockers)])).rows;
    visibleActivity = (await observer.query(`SELECT pid,datname,usename,application_name,
      backend_type,state,wait_event_type,wait_event,now()-xact_start xact_age,
      left(query,300) query FROM pg_stat_activity
      WHERE datname='gestor_futebol_test' AND backend_type='client backend'`)).rows;
  } finally { await observer.end(); }
  const report = { at: new Date().toISOString(), identity, counts, activity, saves, locks, blockers,
    visibleBlockers, visibleActivity, prepared };
  await writeFile(new URL('./qa-e4-fk-cleanup-activity.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally { await pool.end(); }

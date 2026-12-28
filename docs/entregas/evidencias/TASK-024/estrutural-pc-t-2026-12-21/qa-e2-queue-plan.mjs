/* global URL, process, console, performance */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_migrator')
  throw new Error('Unsafe QA target');
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
const client = await pool.connect();
const report = { at: new Date().toISOString(), cases: [] };
try {
  const { rows: [id] } = await client.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  const { rows: [counts] } = await client.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players,
    (SELECT count(*)::int FROM finance_validation_queue) queued,
    (SELECT count(*)::int FROM finance_validation_arm) armed`);
  const { rows: active } = await client.query(`SELECT pid FROM pg_stat_activity
    WHERE backend_type='client backend' AND pid<>pg_backend_pid()`);
  report.preflight = { id, counts, active };
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' ||
      id.port !== 5433 || id.cluster !== '7719575185206327136' ||
      id.owner !== 'futebas_migrator' || id.marker !== 'futebas:task-004:test' ||
      counts.accounts !== 0 || counts.saves !== 0 || counts.copies !== 0 ||
      counts.migrations !== 37 || counts.players !== 78405 ||
      counts.queued !== 0 || counts.armed !== 0 || active.length) throw new Error('QA preflight');
  for (const size of [1000, 5000, 10000]) {
    const row = { size };
    await client.query('BEGIN');
    try {
      await client.query("SET LOCAL statement_timeout='12s'");
      await client.query(`INSERT INTO finance_validation_queue(xid,kind,account_id,save_id,key)
        SELECT pg_current_xact_id(),'obligation_update',
          '00000000-0000-0000-0000-000000000001'::uuid,
          '00000000-0000-0000-0000-000000000002'::uuid,
          md5(g::text)::uuid::text FROM generate_series(1,$1) AS g`, [size]);
      for (const [name, query] of [
        ['current', `WITH keys AS MATERIALIZED
          (SELECT array_agg(DISTINCT key::uuid) arr FROM finance_validation_queue
            WHERE xid=pg_current_xact_id() AND kind IN ('obligation_insert','obligation_update'))
          SELECT count(*) FROM keys, LATERAL unnest(keys.arr) k(id)
          JOIN finance_validation_queue q ON q.xid=pg_current_xact_id()
            AND q.key=k.id::text AND q.kind IN ('obligation_insert','obligation_update')`],
        ['direct', `SELECT count(*) FROM finance_validation_queue q
          WHERE q.xid=pg_current_xact_id()
            AND q.kind IN ('obligation_insert','obligation_update')`]
      ]) {
        const start = performance.now();
        const result = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query}`);
        row[name] = { wallMs: performance.now() - start, plan: result.rows[0]['QUERY PLAN'][0] };
      }
    } catch (error) { row.error = { message: error.message, sqlstate: error.code }; }
    finally { await client.query('ROLLBACK'); }
    report.cases.push(row);
    if (row.error) break;
  }
  const { rows: [after] } = await client.query(`SELECT
    (SELECT count(*)::int FROM finance_validation_queue) queued,
    (SELECT count(*)::int FROM finance_validation_arm) armed,
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves`);
  report.postflight = after;
  if (after.queued || after.armed || after.accounts || after.saves) throw new Error('QA postflight');
  await writeFile(new URL('./qa-e2-queue-plan.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ cases: report.cases.map(x => ({ size: x.size,
    currentMs: x.current?.wallMs, directMs: x.direct?.wallMs, error: x.error })), postflight: after }));
} finally { client.release(); await pool.end(); }

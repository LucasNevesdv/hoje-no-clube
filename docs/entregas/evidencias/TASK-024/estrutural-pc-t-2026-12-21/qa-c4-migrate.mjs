/* global URL, process, console */
import pg from 'pg';
import { runMigrations } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.ts';

const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
url.hostname = '127.0.0.1';
url.port = '5433';
url.pathname = '/gestor_futebol_test';
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const { rows: [id] } = await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`);
  const { rows: [n] } = await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players`);
  const { rows: [activity] } = await pool.query(`SELECT count(*)::int n FROM pg_stat_activity
    WHERE datname=current_database() AND pid<>pg_backend_pid() AND state<>'idle'`);
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' || id.port !== 5433 ||
      id.cluster !== '7719575185206327136' || id.owner !== 'futebas_migrator' ||
      id.marker !== 'futebas:task-004:test' || n.accounts !== 0 || n.saves !== 0 ||
      n.copies !== 0 || n.migrations !== 33 || n.players !== 78405 || activity.n !== 0) {
    throw new Error('QA preflight mismatch ' + JSON.stringify({ id, n, activity }));
  }
  const result = await runMigrations(pool, 'test', 'C:/Pj/FUTEBAS/backend/migrations');
  const { rows: [after] } = await pool.query('SELECT count(*)::int n FROM schema_migrations');
  console.log(JSON.stringify({ id, before: n, applied: result.applied, migrationsAfter: after.n }));
} finally {
  await pool.end();
}

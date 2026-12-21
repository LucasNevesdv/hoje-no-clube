/* global URL, process, console */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
import { runMigrations } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.ts';

const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_migrator') {
  throw new Error('Unsafe migration target');
}
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
const report = { at: new Date().toISOString() };
try {
  const { rows: [id] } = await pool.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  const { rows: [counts] } = await pool.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=
      'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players`);
  const { rows: active } = await pool.query(`SELECT pid,datname,application_name
    FROM pg_stat_activity WHERE backend_type='client backend' AND pid<>pg_backend_pid()`);
  report.before = { id, counts, active };
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' ||
      id.port !== 5433 || id.cluster !== '7719575185206327136' ||
      id.owner !== 'futebas_migrator' || id.marker !== 'futebas:task-004:test' ||
      counts.accounts !== 0 || counts.saves !== 0 || counts.copies !== 0 ||
      counts.migrations !== 36 || counts.players !== 78405 || active.length !== 0) {
    throw new Error('QA migration preflight failed');
  }
  report.migration = await runMigrations(pool, 'test', 'C:/Pj/FUTEBAS/backend/migrations');
  const { rows: [after] } = await pool.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM schema_migrations) migrations`);
  report.after = after;
  if (report.migration.applied.length !== 1 ||
      report.migration.applied[0] !== '0037_restore_obligation_creation_revalidation' ||
      after.accounts !== 0 || after.saves !== 0 || after.migrations !== 37) {
    throw new Error('QA migration postflight failed');
  }
  console.log(JSON.stringify({ applied: report.migration.applied, after }));
} finally {
  await writeFile(new URL('./qa-e1-migration-0037.json', import.meta.url),
    JSON.stringify(report, null, 2) + '\n');
  await pool.end();
}

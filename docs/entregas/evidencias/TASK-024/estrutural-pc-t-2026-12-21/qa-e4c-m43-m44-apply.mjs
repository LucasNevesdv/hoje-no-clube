/* global process, URL */
import pg from 'pg';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { runMigrations } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.ts';

const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_migrator')
  throw new Error('Unsafe QA target');
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
const names = ['0043_ai_catalog_revenue_groups','0044_guard_ai_payroll_detail_cardinality'];
const hashes = Object.fromEntries(await Promise.all(names.map(async name => [name,
  createHash('sha256').update(await readFile(resolve(`backend/migrations/${name}.sql`))).digest('hex')])));
const inspect = async () => {
  const id = (await pool.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  const counts = (await pool.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players WHERE
      source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players`)).rows[0];
  const sessions = (await pool.query(`SELECT count(*)::int n FROM pg_stat_activity
    WHERE datname=current_database() AND pid<>pg_backend_pid()`)).rows[0].n;
  return { id, counts, sessions };
};
const report = { at:new Date().toISOString(), hashes };
try {
  report.preflight = await inspect();
  const { id, counts, sessions } = report.preflight;
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' ||
      id.port !== 5433 || id.cluster !== '7719575185206327136' ||
      id.owner !== 'futebas_migrator' || id.marker !== 'futebas:task-004:test' ||
      counts.accounts !== 0 || counts.saves !== 0 || counts.copies !== 0 ||
      counts.migrations !== 42 || counts.players !== 78405 || sessions !== 0)
    throw new Error('QA preflight failed');
  report.migration = await runMigrations(pool, 'test', resolve('backend/migrations'));
  if (JSON.stringify(report.migration.applied) !== JSON.stringify(names))
    throw new Error('Unexpected migration set');
  report.postflight = await inspect();
  if (report.postflight.counts.migrations !== 44 ||
      report.postflight.counts.accounts !== 0 || report.postflight.counts.saves !== 0 ||
      report.postflight.counts.copies !== 0 || report.postflight.counts.players !== 78405 ||
      report.postflight.sessions !== 0)
    throw new Error('QA postflight failed');
} finally {
  await pool.end();
  await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4c-m43-m44-apply.json',
    JSON.stringify(report,null,2));
}

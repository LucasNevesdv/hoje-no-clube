import { createPostgresPool } from '../../../../../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.ts';
import { runMigrations } from '../../../../../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.ts';

const url = process.env.TASK024_QA_MIGRATOR_URL;
if (!url || !url.startsWith('postgresql://futebas_migrator:') || !url.includes('@127.0.0.1:5434/gestor_futebol_test')) {
  throw new Error('Expected explicit QA5434 migrator URL');
}
const pool = createPostgresPool(url, 1);
try {
  const result = await runMigrations(pool, 'test', 'backend/migrations');
  const state = await pool.query(`SELECT current_database() database,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT max(version) FROM schema_migrations) latest,
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM save_world_advance_jobs) jobs`);
  const identity = state.rows[0];
  if (identity?.database !== 'gestor_futebol_test' || identity.port !== 5434 ||
      identity.cluster !== '7722108184948354668' || identity.migrations !== 53 ||
      identity.latest !== '0053_recovery_chunk_limit' || identity.accounts !== 0 || identity.saves !== 0 ||
      identity.copies !== 0 || identity.jobs !== 0 || result.applied.length !== 0 || result.versions.length !== 53) {
    throw new Error('Migration verification postflight mismatch');
  }
  console.log(JSON.stringify({ result, identity }, null, 2));
} finally {
  await pool.end();
}

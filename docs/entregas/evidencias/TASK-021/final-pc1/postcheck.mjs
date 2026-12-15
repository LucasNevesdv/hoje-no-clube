import pg from 'pg';
import process from 'node:process';

const pool = new pg.Pool({connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1});
try {
  const {rows: [row]} = await pool.query(`SELECT
    (SELECT count(*)::int FROM pg_trigger WHERE tgname='qa21_final_legacy') AS qa_triggers,
    (SELECT count(*)::int FROM pg_proc WHERE proname='qa21_final_legacy') AS qa_functions,
    (SELECT count(*)::int FROM schema_migrations) AS migrations,
    (SELECT count(*)::int FROM accounts) AS accounts,
    (SELECT count(*)::int FROM saves) AS saves,
    (SELECT count(*)::int FROM save_recovery_copies) AS recovery_copies,
    (SELECT count(*)::int FROM catalog_import_versions WHERE is_active) AS active_catalogs,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') AS official_players`);
  process.stdout.write(`${JSON.stringify(row)}\n`);
  if (row.qa_triggers || row.qa_functions || row.migrations !== 24 || row.accounts || row.saves || row.recovery_copies || row.active_catalogs !== 1 || row.official_players !== 78405) process.exitCode = 2;
} finally {await pool.end();}

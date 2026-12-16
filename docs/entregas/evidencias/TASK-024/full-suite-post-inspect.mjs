import pg from 'pg';
import process from 'node:process';

const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
try {
  const identity = await pool.query(`SELECT current_database() AS db, inet_server_port() AS port,
    current_user AS role, (SELECT system_identifier::text FROM pg_control_system()) AS cluster_id`);
  if (identity.rows[0]?.db !== 'gestor_futebol_test' || identity.rows[0]?.port !== 5433 ||
      identity.rows[0]?.role !== 'futebas_migrator' || identity.rows[0]?.cluster_id !== '7719575185206327136') {
    throw new Error('QA test identity mismatch');
  }
  const catalogs = await pool.query(`SELECT source_sha256,status,is_active,source_file
    FROM catalog_import_versions ORDER BY source_sha256`);
  const copies = await pool.query(`SELECT id::text,destination,source_save_id::text,source_account_id::text,
    source_revision,status,created_at
    FROM save_recovery_copies ORDER BY created_at`);
  const activity = await pool.query(`SELECT pid,usename,application_name,state,left(query,100) AS query
    FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()`);
  process.stdout.write(`${JSON.stringify({ identity: identity.rows[0], catalogs: catalogs.rows,
    copies: copies.rows, activity: activity.rows })}\n`);
} finally {
  await pool.end();
}

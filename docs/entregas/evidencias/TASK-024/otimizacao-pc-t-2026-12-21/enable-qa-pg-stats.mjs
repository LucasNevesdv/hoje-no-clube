/* global URL, process */
import pg from 'pg';

const adminUrl = new URL(process.env.DATABASE_ADMIN_URL);
if (adminUrl.hostname !== '127.0.0.1' || adminUrl.port !== '5433' || adminUrl.pathname !== '/postgres' || adminUrl.username !== 'postgres') {
  throw new Error('QA admin URL mismatch');
}
adminUrl.pathname = '/gestor_futebol_test';
const pool = new pg.Pool({ connectionString: adminUrl.toString(), max: 1 });
try {
  const { rows: [identity] } = await pool.query(`SELECT system_identifier::text AS cluster FROM pg_control_system()`);
  const { rows: [location] } = await pool.query(`SELECT inet_server_port() AS port, current_database() AS db, current_user AS role,
    pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()`);
  if (identity.cluster !== '7719575185206327136' || location.port !== 5433 || location.db !== 'gestor_futebol_test' ||
      location.role !== 'postgres' || location.owner !== 'futebas_migrator' || location.marker !== 'futebas:task-004:test') {
    throw new Error('QA test identity mismatch');
  }
  const { rows: [counts] } = await pool.query(`SELECT (SELECT count(*)::int FROM accounts) AS accounts,
    (SELECT count(*)::int FROM saves) AS saves, (SELECT count(*)::int FROM save_recovery_copies) AS copies,
    (SELECT count(*)::int FROM schema_migrations) AS migrations`);
  if (counts.accounts !== 0 || counts.saves !== 0 || counts.copies !== 0 || counts.migrations !== 30) throw new Error('QA test inventory mismatch');
  const { rows: [setting] } = await pool.query(`SELECT current_setting('shared_preload_libraries') AS preload,
    current_setting('pg_stat_statements.track') AS track, current_setting('track_functions') AS functions`);
  if (!setting.preload.split(',').map(part => part.trim()).includes('pg_stat_statements') || setting.track !== 'all' || setting.functions !== 'all') {
    throw new Error('QA statistics settings mismatch');
  }
  await pool.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
  const { rows: [extension] } = await pool.query(`SELECT extversion FROM pg_extension WHERE extname='pg_stat_statements'`);
  const { rows: [view] } = await pool.query(`SELECT count(*)::int AS rows FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database())`);
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), identity, location, counts, settings: setting, extension, viewRows: view.rows })}\n`);
} finally {
  await pool.end();
}

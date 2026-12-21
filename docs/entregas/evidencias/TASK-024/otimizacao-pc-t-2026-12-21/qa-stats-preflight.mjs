/* global process */
import pg from 'pg';

const expected = '7719575185206327136';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 1 });
try {
  const { rows: [identity] } = await pool.query(`SELECT system_identifier::text AS cluster FROM pg_control_system()`);
  const { rows: [location] } = await pool.query(`SELECT inet_server_port() AS port, current_database() AS db, current_user AS role`);
  if (identity.cluster !== expected || location.port !== 5433 || location.db !== 'postgres' || location.role !== 'postgres') throw new Error('QA admin identity mismatch');
  const { rows: activity } = await pool.query(`SELECT datname, state, count(*)::int AS sessions FROM pg_stat_activity
    WHERE pid <> pg_backend_pid() AND backend_type = 'client backend' GROUP BY datname, state ORDER BY datname, state`);
  const { rows: settings } = await pool.query(`SELECT name, setting FROM pg_settings
    WHERE name IN ('shared_preload_libraries','pg_stat_statements.track','track_functions') ORDER BY name`);
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), cluster: identity.cluster, location, activity, settings })}\n`);
} finally {
  await pool.end();
}

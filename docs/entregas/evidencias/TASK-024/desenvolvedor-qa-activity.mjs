import pg from 'pg';
import process from 'node:process';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 1 });
try {
  const identity = (await pool.query(`SELECT current_database() AS db,inet_server_port() AS port,
    (SELECT system_identifier::text FROM pg_control_system()) AS cluster`)).rows[0];
  if (identity.db !== 'postgres' || identity.port !== 5433 ||
      identity.cluster !== '7719575185206327136') throw new Error('QA identity mismatch');
  const activity = (await pool.query(`SELECT pid,state,application_name,usename,backend_type FROM pg_stat_activity
    WHERE datname='gestor_futebol_test' ORDER BY pid`)).rows;
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), identity, activity })}\n`);
  if (activity.length) process.exitCode = 1;
} finally {
  await pool.end();
}

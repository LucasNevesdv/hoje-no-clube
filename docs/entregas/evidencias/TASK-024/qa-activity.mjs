import pg from 'pg';
import process from 'node:process';
import console from 'node:console';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 1 });
try {
  const { rows: [cluster] } = await pool.query('SELECT system_identifier::text AS id FROM pg_control_system()');
  if (cluster.id !== '7719575185206327136') throw new Error('Wrong QA cluster');
  const { rows } = await pool.query(`SELECT datname, pid, usename, backend_type, application_name, state,
      wait_event_type, wait_event, client_addr::text AS client_addr,
      backend_start::text AS backend_start, query_start::text AS query_start,
      left(query,120) AS query_excerpt
    FROM pg_stat_activity WHERE datname IN ('gestor_futebol_dev','gestor_futebol_test')
      AND pid <> pg_backend_pid() ORDER BY datname,pid`);
  console.log(JSON.stringify({ clusterId: cluster.id, activity: rows }));
} finally { await pool.end(); }

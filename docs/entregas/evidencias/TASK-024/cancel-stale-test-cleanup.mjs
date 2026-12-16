import pg from 'pg';
import process from 'node:process';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 1 });
try {
  const { rows } = await pool.query(`SELECT pid,query,datname,usename,application_name,state FROM pg_stat_activity WHERE pid=$1`,[23412]);
  const target = rows[0];
  if (!target || target.datname !== 'gestor_futebol_test' || target.usename !== 'futebas_migrator' || target.application_name !== 'gestor-de-futebol' ||
      target.state !== 'active' || target.query !== 'DELETE FROM accounts WHERE id=ANY($1::uuid[])')
    throw new Error('Stale harness query identity changed; refusing cancellation');
  const { rows: [result] } = await pool.query('SELECT pg_cancel_backend($1) AS canceled',[target.pid]);
  if (!result.canceled) throw new Error('Harness query was not canceled');
  process.stdout.write(`Canceled stale test cleanup query PID ${target.pid}.\n`);
} finally { await pool.end(); }

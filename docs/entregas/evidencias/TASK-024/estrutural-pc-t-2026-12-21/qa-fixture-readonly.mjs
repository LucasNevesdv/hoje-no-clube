/* global URL, process, console */
import pg from 'pg';
const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
url.hostname = '127.0.0.1'; url.port = '5433'; url.pathname = '/gestor_futebol_test';
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const id = (await pool.query(`SELECT current_database() db,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
  if (id.db !== 'gestor_futebol_test' || id.port !== 5433 ||
      id.cluster !== '7719575185206327136') throw new Error('QA identity mismatch');
  const { rows: fixtures } = await pool.query(`SELECT c.login_normalized login,
    s.id save_id,s.lifecycle_state save_state,s.created_at save_created
    FROM account_credentials c LEFT JOIN saves s ON s.account_id=c.account_id
    ORDER BY c.login_normalized`);
  console.log(JSON.stringify({ id, fixtures }));
} finally { await pool.end(); }

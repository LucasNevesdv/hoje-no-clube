/* global process, URL, console */
import pg from 'pg';

const url = new URL(process.env.TEST_DATABASE_URL);
if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_app')
  throw new Error('Unsafe QA target');
const client = new pg.Client({ connectionString: url.toString() });
try {
  await client.connect();
  const result = await client.query(`SELECT current_database() AS db,current_user AS role,
    inet_server_port() AS port,has_table_privilege(current_user,
    'save_finance_ai_payroll_groups','MAINTAIN') AS can_analyze`);
  console.log(JSON.stringify(result.rows[0]));
} finally {
  await client.end();
}

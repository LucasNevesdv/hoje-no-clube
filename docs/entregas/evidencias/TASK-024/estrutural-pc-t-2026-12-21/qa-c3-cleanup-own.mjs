/* global URL, process, console */
import pg from 'pg';
const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
url.hostname = '127.0.0.1'; url.port = '5433'; url.pathname = '/gestor_futebol_test';
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const id = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) marker`)).rows[0];
  const { rows: fixtures } = await pool.query(`SELECT c.account_id,c.login_normalized,s.id save_id
    FROM account_credentials c JOIN saves s ON s.account_id=c.account_id`);
  const expected = fixtures[0];
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' || id.port !== 5433 ||
      id.cluster !== '7719575185206327136' || id.marker !== 'futebas:task-004:test' ||
      fixtures.length !== 1 || expected.login_normalized !== 'qa_c3_4b92645588ae496589e46b669dd143c3' ||
      expected.save_id !== '934d74fe-b239-5e22-9246-5de3c5e9bdaf') {
    throw new Error('Own fixture identity mismatch');
  }
  const result = await pool.query('DELETE FROM accounts WHERE id=$1', [expected.account_id]);
  const after = (await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies`)).rows[0];
  if (result.rowCount !== 1 || after.accounts !== 0 || after.saves !== 0 || after.copies !== 0) {
    throw new Error('Own fixture cleanup failed');
  }
  console.log(JSON.stringify({ deletedOwnAccount: 1, after }));
} finally { await pool.end(); }

/* global URL, process, console */
import pg from 'pg';
const expected = new Map([
  ['00861b18-6ec3-43a9-8d35-fafc530e1cd1','task020_df6c3bc699e444bf882ee55da7b15cf0'],
  ['d8582387-7069-4211-a968-02a770e1dbf0','task020_other_51b13517a3c14c9c8b2f8e13ab4c5a5e'],
  ['0275ca04-4ad7-4608-9727-7aad850c008d','task021_5461f3ec1a08404299fd2c20d6d5b82b'],
  ['5968e77d-8e46-4a8d-a511-32ef4e0cc345','task021_edge_2488cbc3dc164e20ad3d0ed58e05db47'],
  ['4c644161-361f-4c95-a242-54bb5853eeab','task021_rollover_8350e47b379349a89bf1b8a831e74796']
]);
const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (url.pathname !== '/gestor_futebol_test') throw new Error('database');
url.hostname = '127.0.0.1'; url.port = '5433';
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
const client = await pool.connect();
try {
  const id = (await client.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' || id.port !== 5433 ||
      id.cluster !== '7719575185206327136' || id.owner !== 'futebas_migrator' ||
      id.marker !== 'futebas:task-004:test') throw new Error('identity');
  const accounts = (await client.query('SELECT a.id,c.login_normalized FROM accounts a JOIN account_credentials c ON c.account_id=a.id')).rows;
  if (accounts.length !== expected.size || accounts.some(a => expected.get(a.id) !== a.login_normalized)) throw new Error('fixture identity');
  await client.query('BEGIN');
  await client.query("SET LOCAL lock_timeout='5s'");
  await client.query('DELETE FROM accounts WHERE id=ANY($1::uuid[])', [[...expected.keys()]]);
  const counts = (await client.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') official_players`)).rows[0];
  if (counts.accounts !== 0 || counts.saves !== 0 || counts.copies !== 0 || counts.official_players !== 78405) throw new Error('postflight');
  await client.query('COMMIT');
  console.log(JSON.stringify({ deletedOwnAccounts: expected.size, after: counts }));
} catch (error) { await client.query('ROLLBACK'); throw error; }
finally { client.release(); await pool.end(); }

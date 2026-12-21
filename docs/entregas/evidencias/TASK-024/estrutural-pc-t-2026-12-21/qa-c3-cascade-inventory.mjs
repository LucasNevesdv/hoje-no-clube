/* global URL, process, console */
import pg from 'pg';
const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (url.pathname !== '/gestor_futebol_test') throw new Error('database');
url.hostname = '127.0.0.1'; url.port = '5433';
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const identity = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  if (identity.db !== 'gestor_futebol_test' || identity.role !== 'futebas_migrator' ||
      identity.port !== 5433 || identity.cluster !== '7719575185206327136' ||
      identity.owner !== 'futebas_migrator' || identity.marker !== 'futebas:task-004:test') throw new Error('identity');
  const accounts = (await pool.query(`SELECT a.id,c.login_normalized,
    (SELECT count(*)::int FROM saves s WHERE s.account_id=a.id) saves,
    (SELECT count(*)::int FROM save_finance_obligations o WHERE o.account_id=a.id) obligations,
    (SELECT count(*)::int FROM save_recovery_copies r WHERE r.source_account_id=a.id) copies
    FROM accounts a LEFT JOIN account_credentials c ON c.account_id=a.id ORDER BY c.login_normalized`)).rows;
  const catalogs = (await pool.query(`SELECT source_sha256,source_file FROM catalog_import_versions
    WHERE source_file='integration-test/task020-finance.json'`)).rows;
  console.log(JSON.stringify({ identity, accounts, catalogs }, null, 2));
} finally { await pool.end(); }

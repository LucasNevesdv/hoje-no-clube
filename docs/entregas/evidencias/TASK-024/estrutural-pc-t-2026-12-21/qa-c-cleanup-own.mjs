/* global process, console */
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
try {
  const { rows: [identity] } = await pool.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (identity.db !== 'gestor_futebol_test' || identity.role !== 'futebas_migrator' || identity.port !== 5433 ||
    identity.cluster !== '7719575185206327136' || identity.owner !== 'futebas_migrator' ||
    identity.marker !== 'futebas:task-004:test') throw new Error('QA identity mismatch');
  const { rows: [counts] } = await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations`);
  const { rows: own } = await pool.query(`SELECT a.id FROM accounts a JOIN account_credentials c
    ON c.account_id=a.id WHERE c.login_normalized LIKE 'qa_c_slice_%'`);
  if (counts.accounts !== 1 || counts.saves !== 1 || counts.copies !== 0 || counts.migrations !== 31 || own.length !== 1) {
    throw new Error('Unexpected QA inventory; refusing cleanup');
  }
  await pool.query('DELETE FROM accounts WHERE id=$1', [own[0].id]);
  const { rows: [after] } = await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies`);
  if (after.accounts !== 0 || after.saves !== 0 || after.copies !== 0) throw new Error('Cleanup incomplete');
  console.log(JSON.stringify({ cleanedOwnAccount: true, before: counts, after }));
} finally { await pool.end(); }

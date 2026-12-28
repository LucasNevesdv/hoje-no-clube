/* global process, console */
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
const client = await pool.connect();
try {
  const { rows: [id] } = await client.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`);
  const { rows: [counts] } = await client.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations`);
  const { rows: [constraint] } = await client.query(`SELECT convalidated FROM pg_constraint
    WHERE conrelid='save_finance_entries'::regclass AND conname='save_finance_entries_two_postings'`);
  const { rows: [trigger] } = await client.query(`SELECT count(*)::int n FROM pg_trigger
    WHERE tgrelid='save_finance_entries'::regclass AND tgname='save_finance_entries_balanced'`);
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' || id.port !== 5433 ||
    id.cluster !== '7719575185206327136' || id.owner !== 'futebas_migrator' ||
    id.marker !== 'futebas:task-004:test' || counts.accounts !== 0 || counts.saves !== 0 ||
    counts.copies !== 0 || counts.migrations !== 32 || constraint?.convalidated !== true || trigger.n !== 0) {
    throw new Error('QA B state mismatch');
  }
  await client.query('BEGIN');
  try {
    await client.query(`CREATE CONSTRAINT TRIGGER save_finance_entries_balanced
      AFTER INSERT ON save_finance_entries DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION validate_save_finance_transaction()`);
    await client.query(`ALTER TABLE save_finance_entries DROP CONSTRAINT save_finance_entries_two_postings`);
    const removed = await client.query(`DELETE FROM schema_migrations WHERE version=$1`,
      ['0032_finance_two_postings_header_guard']);
    if (removed.rowCount !== 1) throw new Error('Expected exact 0032 migration record');
    const { rows: [after] } = await client.query(`SELECT (SELECT count(*)::int FROM schema_migrations) migrations,
      (SELECT count(*)::int FROM pg_trigger WHERE tgrelid='save_finance_entries'::regclass
        AND tgname='save_finance_entries_balanced' AND tgdeferrable AND tginitdeferred) triggers,
      (SELECT count(*)::int FROM pg_constraint WHERE conrelid='save_finance_entries'::regclass
        AND conname='save_finance_entries_two_postings') constraints`);
    if (after.migrations !== 31 || after.triggers !== 1 || after.constraints !== 0) throw new Error('A state verification failed');
    await client.query('COMMIT');
    console.log(JSON.stringify({ at: new Date().toISOString(), identity: id, before: counts, after }));
  } catch (error) { await client.query('ROLLBACK'); throw error; }
} finally { client.release(); await pool.end(); }

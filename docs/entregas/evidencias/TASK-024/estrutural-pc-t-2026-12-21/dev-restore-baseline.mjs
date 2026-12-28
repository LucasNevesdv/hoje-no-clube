/* global process, console */
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const raw = await readFile('backend/migrations/0030_world_time_lookup_indexes.sql', 'utf8');
const offset = raw.indexOf('CREATE OR REPLACE FUNCTION validate_settled_finance_obligation()');
if (offset < 0) throw new Error('Baseline function source missing');
const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
const client = await pool.connect();
try {
  const { rows: [id] } = await client.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`);
  const { rows: [state] } = await client.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT md5(pg_get_functiondef('validate_settled_finance_obligation()'::regprocedure))) function_hash`);
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' || id.port !== 5433 ||
    id.cluster !== '7719575185206327136' || id.owner !== 'futebas_migrator' ||
    id.marker !== 'futebas:task-004:test' || state.accounts !== 0 || state.saves !== 0 ||
    state.copies !== 0 || state.migrations !== 31 || state.function_hash !== '42d85b4d02cb61ef7f2842ae3d07c34a') {
    throw new Error('QA identity/inventory/function mismatch; refusing restore');
  }
  await client.query('BEGIN');
  try {
    await client.query(raw.slice(offset).trim());
    const removed = await client.query(`DELETE FROM schema_migrations WHERE version=$1`,
      ['0031_finance_obligation_join_event_outbox']);
    if (removed.rowCount !== 1) throw new Error('Expected exact migration record');
    const { rows: [after] } = await client.query(`SELECT (SELECT count(*)::int FROM schema_migrations) migrations,
      md5(pg_get_functiondef('validate_settled_finance_obligation()'::regprocedure)) function_hash`);
    if (after.migrations !== 30 || after.function_hash !== 'd2b95ad815ded60b38c45e850527df67') {
      throw new Error('Baseline restore verification failed');
    }
    await client.query('COMMIT');
    console.log(JSON.stringify({ at: new Date().toISOString(), identity: id, before: state, after }));
  } catch (error) { await client.query('ROLLBACK'); throw error; }
} finally { client.release(); await pool.end(); }

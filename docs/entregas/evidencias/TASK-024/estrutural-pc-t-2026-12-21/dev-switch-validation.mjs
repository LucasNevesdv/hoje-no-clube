/* global process, console */
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const mode = process.argv[2];
if (mode !== 'A' && mode !== 'B') throw new Error('Choose A or B');
const source = mode === 'A' ? 'backend/migrations/0030_world_time_lookup_indexes.sql'
  : 'backend/migrations/0031_finance_obligation_join_event_outbox.sql';
const raw = await readFile(source, 'utf8');
const offset = raw.indexOf('CREATE OR REPLACE FUNCTION validate_settled_finance_obligation()');
if (offset < 0) throw new Error('Function source missing');
const sql = raw.slice(offset).trim();
const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
const client = await pool.connect();
try {
  const { rows: [identity] } = await client.query(`SELECT current_database() db, current_user role,
    inet_server_port() port, (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner, shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  const { rows: [counts] } = await client.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves, (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations`);
  if (identity.db !== 'gestor_futebol_test' || identity.role !== 'futebas_migrator' || identity.port !== 5433 ||
    identity.cluster !== '7719575185206327136' || identity.owner !== 'futebas_migrator' ||
    identity.marker !== 'futebas:task-004:test' || counts.accounts !== 0 || counts.saves !== 0 ||
    counts.copies !== 0 || counts.migrations !== 31) throw new Error('QA identity/inventory mismatch');
  await client.query('BEGIN');
  try { await client.query(sql); await client.query('COMMIT'); }
  catch (error) { await client.query('ROLLBACK'); throw error; }
  const { rows: [fn] } = await client.query(`SELECT md5(pg_get_functiondef('validate_settled_finance_obligation()'::regprocedure)) hash`);
  console.log(JSON.stringify({ at: new Date().toISOString(), mode, identity, counts, functionHash: fn.hash }));
} finally { client.release(); await pool.end(); }

/* global URL, process, console */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';

const target = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (target.hostname !== '127.0.0.1' || target.port !== '5433' ||
    target.pathname !== '/gestor_futebol_test' || target.username !== 'futebas_migrator')
  throw new Error('Expected isolated QA test database');
const pool = new pg.Pool({ connectionString: target.toString(), max: 1 });
try {
  const { rows: [identity] } = await pool.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (identity.db !== 'gestor_futebol_test' || identity.role !== 'futebas_migrator' ||
      identity.port !== 5433 || identity.cluster !== '7719575185206327136' ||
      identity.owner !== 'futebas_migrator' || identity.marker !== 'futebas:task-004:test')
    throw new Error('QA identity mismatch');
  const { rows: indexes } = await pool.query(`SELECT s.relname table_name,i.relname index_name,
    x.idx_scan,x.idx_tup_read,x.idx_tup_fetch,pg_relation_size(i.oid) bytes,
    pg_get_indexdef(i.oid) definition
    FROM pg_stat_user_indexes x
    JOIN pg_class i ON i.oid=x.indexrelid JOIN pg_class s ON s.oid=x.relid
    WHERE s.relname IN ('save_finance_obligations','save_finance_transactions',
      'save_finance_entries','events','event_outbox','command_receipts')
    ORDER BY s.relname,i.relname`);
  const { rows: counts } = await pool.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies`);
  const result = { at: new Date().toISOString(), identity, counts: counts[0], indexes };
  await writeFile(new URL('./qa-e4-index-use.json', import.meta.url), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ identity, counts: counts[0], indexes: indexes.map(row => ({
    table: row.table_name, index: row.index_name, scans: row.idx_scan, bytes: row.bytes
  })) }));
} finally { await pool.end(); }

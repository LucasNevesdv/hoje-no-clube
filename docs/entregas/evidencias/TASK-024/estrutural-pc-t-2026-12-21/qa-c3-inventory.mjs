/* global URL, process, console */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
url.hostname = '127.0.0.1'; url.port = '5433'; url.pathname = '/gestor_futebol_test';
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const { rows: [identity] } = await pool.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) marker`);
  if (identity.db !== 'gestor_futebol_test' || identity.role !== 'futebas_migrator' ||
      identity.port !== 5433 || identity.cluster !== '7719575185206327136' ||
      identity.marker !== 'futebas:task-004:test') throw new Error('QA identity mismatch');
  const { rows: constraints } = await pool.query(`SELECT conrelid::regclass::text relation,
    conname,name_ref.relname referenced,confdeltype,pg_get_constraintdef(c.oid) definition
    FROM pg_constraint c LEFT JOIN pg_class name_ref ON name_ref.oid=c.confrelid
    WHERE conrelid IN ('events'::regclass,'command_receipts'::regclass,
      'save_finance_transactions'::regclass,'save_finance_obligations'::regclass,
      'save_finance_openings'::regclass)
    AND contype='f' ORDER BY relation,conname`);
  const { rows: indexes } = await pool.query(`SELECT tablename,indexname,indexdef FROM pg_indexes
    WHERE schemaname='public' AND tablename IN ('events','save_finance_entries',
      'save_finance_obligations') ORDER BY tablename,indexname`);
  const report = { identity, constraints, indexes };
  await writeFile(new URL('./qa-c3-inventory.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ identity, constraints: constraints.length, indexes: indexes.length }));
} finally { await pool.end(); }

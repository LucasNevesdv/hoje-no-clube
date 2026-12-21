/* global URL, process, console */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const u = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (u.hostname !== '127.0.0.1' || u.port !== '5433' || u.pathname !== '/gestor_futebol_test' ||
    u.username !== 'futebas_migrator') throw new Error('Unsafe QA target');
const pool = new pg.Pool({ connectionString: u.toString(), max: 1 });
try {
  const { rows: [id] } = await pool.query(`SELECT inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (id.port !== 5433 || id.cluster !== '7719575185206327136' ||
      id.owner !== 'futebas_migrator' || id.marker !== 'futebas:task-004:test')
    throw new Error('QA identity mismatch');
  const { rows } = await pool.query(`SELECT relname,n_live_tup,n_dead_tup,vacuum_count,
    autovacuum_count,last_vacuum,last_autovacuum,pg_total_relation_size(relid) bytes
    FROM pg_stat_user_tables WHERE relname IN ('events','event_outbox','command_receipts',
      'save_finance_obligations','save_finance_transactions','save_finance_entries') ORDER BY relname`);
  const report = { at: new Date().toISOString(), identity: id, rows };
  await writeFile(new URL('./qa-e4-dead-tuples.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally { await pool.end(); }

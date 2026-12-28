/* global process, console */
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
try {
  const { rows: [identity] } = await pool.query(`SELECT current_database() db, current_user role,
    inet_server_port() port, (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner, shobj_description(oid, 'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (identity.db !== 'gestor_futebol_test' || identity.role !== 'futebas_migrator' ||
      identity.port !== 5433 || identity.cluster !== '7719575185206327136' ||
      identity.owner !== 'futebas_migrator' || identity.marker !== 'futebas:task-004:test') {
    throw new Error('QA index inventory target mismatch');
  }
  const { rows: indexes } = await pool.query(`SELECT tablename, indexname, indexdef
    FROM pg_indexes WHERE schemaname='public' AND tablename = ANY($1::text[])
    ORDER BY tablename, indexname`, [[
    'save_finance_obligations', 'save_finance_transactions', 'save_finance_entries',
    'events', 'event_outbox'
  ]]);
  const { rows: triggers } = await pool.query(`SELECT c.relname table_name, t.tgname trigger_name,
    t.tgdeferrable, t.tginitdeferred, pg_get_triggerdef(t.oid) definition
    FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
    WHERE NOT t.tgisinternal AND c.relname = ANY($1::text[])
    ORDER BY c.relname, t.tgname`, [['save_finance_obligations', 'save_finance_transactions']]);
  console.log(JSON.stringify({ at: new Date().toISOString(), identity, indexes, triggers }));
} finally {
  await pool.end();
}

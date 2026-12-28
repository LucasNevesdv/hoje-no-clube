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
    throw new Error('QA settings target mismatch');
  }
  const { rows: settings } = await pool.query(`SELECT name, setting, unit FROM pg_settings WHERE name = ANY($1::text[])
    ORDER BY name`, [[
    'synchronous_commit', 'synchronous_standby_names', 'wal_sync_method', 'commit_delay',
    'fsync', 'track_functions', 'shared_preload_libraries', 'track_wal_io_timing'
  ]]);
  const { rows: constraints } = await pool.query(`SELECT conrelid::regclass::text table_name, conname, contype
    FROM pg_constraint WHERE condeferrable AND condeferred ORDER BY table_name, conname`);
  const { rows: triggers } = await pool.query(`SELECT tgrelid::regclass::text table_name, tgname
    FROM pg_trigger WHERE tgdeferrable AND tginitdeferred AND NOT tgisinternal ORDER BY table_name, tgname`);
  console.log(JSON.stringify({ at: new Date().toISOString(), identity, settings, constraints, triggers }));
} finally {
  await pool.end();
}

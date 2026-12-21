/* global URL, process, console */
import pg from 'pg';

const url = new URL(process.env.DATABASE_ADMIN_URL);
url.hostname = '127.0.0.1';
url.port = '5433';
url.pathname = '/postgres';
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const { rows: [identity] } = await pool.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`);
  const { rows: [activity] } = await pool.query(`SELECT count(*)::int active FROM pg_stat_activity
    WHERE pid <> pg_backend_pid() AND backend_type='client backend' AND state <> 'idle'`);
  const { rows: [testDatabase] } = await pool.query(`SELECT pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname='gestor_futebol_test'`);
  if (identity.db !== 'postgres' || identity.role !== 'postgres' || identity.port !== 5433 ||
      identity.cluster !== '7719575185206327136' || activity.active !== 0 ||
      testDatabase?.owner !== 'futebas_migrator' || testDatabase?.marker !== 'futebas:task-004:test') {
    throw new Error('QA cluster or activity mismatch ' + JSON.stringify({ identity, activity, testDatabase }));
  }
  const values = [
    ['shared_buffers', '2GB'], ['effective_cache_size', '8GB'],
    ['max_wal_size', '8GB'], ['min_wal_size', '1GB'],
    ['checkpoint_timeout', '15min'], ['checkpoint_completion_target', '0.9'],
    ['wal_compression', 'lz4'], ['fsync', 'on'], ['synchronous_commit', 'on']
  ];
  const { rows: compression } = await pool.query(`SELECT enumvals FROM pg_settings WHERE name='wal_compression'`);
  if (!compression[0]?.enumvals?.includes('lz4')) throw new Error('PostgreSQL build lacks lz4');
  for (const [name, value] of values) await pool.query(`ALTER SYSTEM SET ${name} = '${value}'`);
  await pool.query('SELECT pg_reload_conf()');
  const { rows: settings } = await pool.query(`SELECT name,setting,unit,pending_restart FROM pg_settings
    WHERE name=ANY($1::text[]) ORDER BY name`, [values.map(([name]) => name)]);
  console.log(JSON.stringify({ identity, active: activity.active, testDatabase, settings }));
} finally { await pool.end(); }

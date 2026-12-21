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
  const { rows: settings } = await pool.query(`SELECT name,setting,unit,enumvals,context
    FROM pg_settings WHERE name=ANY($1::text[]) ORDER BY name`, [[
      'shared_buffers', 'effective_cache_size', 'max_wal_size', 'min_wal_size',
      'checkpoint_timeout', 'checkpoint_completion_target', 'wal_compression',
      'work_mem', 'fsync', 'synchronous_commit'
    ]]);
  const { rows: [admin] } = await pool.query(`SELECT rolsuper,rolreplication FROM pg_roles WHERE rolname=current_user`);
  const { rows: [storage] } = await pool.query(`SELECT current_setting('data_directory') data_directory`);
  if (identity.db !== 'postgres' || identity.port !== 5433 ||
      identity.cluster !== '7719575185206327136') throw new Error('Unexpected QA cluster');
  console.log(JSON.stringify({ identity, admin, storage, settings }));
} finally { await pool.end(); }

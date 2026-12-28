/* global process, console */
import pg from 'pg';
import { URL } from 'node:url';

const source = process.env.DATABASE_ADMIN_URL ?? process.env.TEST_MIGRATOR_DATABASE_URL;
if (!source) throw new Error('No approved local database URL is configured');
const target = new URL(source);
target.port = '5433';
const pool = new pg.Pool({ connectionString: target.toString(), max: 1 });
try {
  const { rows } = await pool.query(`SELECT current_database() AS db, current_user AS role,
    inet_server_addr()::text AS address, inet_server_port() AS port,
    (SELECT system_identifier::text FROM pg_control_system()) AS cluster,
    pg_get_userbyid(datdba) AS owner, shobj_description(oid, 'pg_database') AS marker
    FROM pg_database WHERE datname=current_database()`);
  console.log(JSON.stringify(rows[0]));
} finally {
  await pool.end();
}

import pg from 'pg';
import process from 'node:process';

const admin = new pg.Pool({connectionString: process.env.DATABASE_ADMIN_URL, max: 1});
const dev = new pg.Pool({connectionString: process.env.MIGRATOR_DATABASE_URL, max: 1});
try {
  const {rows: [cluster]} = await admin.query('SELECT system_identifier::text AS id FROM pg_control_system()');
  const {rows: [identity]} = await admin.query("SELECT pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname='gestor_futebol_dev'");
  const {rows: [location]} = await dev.query('SELECT inet_server_addr()::text AS host, inet_server_port() AS port, current_database() AS db, current_user AS role');
  const {rows: [schema]} = await dev.query("SELECT count(*)::int AS tables FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'");
  const {rows: [activity]} = await admin.query("SELECT count(*)::int AS sessions FROM pg_stat_activity WHERE datname='gestor_futebol_dev' AND pid<>pg_backend_pid()");
  const safeEmpty = cluster.id === '7719575185206327136' && identity?.owner === 'futebas_migrator' &&
    identity?.marker === 'futebas:task-004:development' && location.port === 5433 &&
    location.db === 'gestor_futebol_dev' && location.role === 'futebas_migrator' && schema.tables === 0;
  process.stdout.write(`${JSON.stringify({at: new Date().toISOString(), clusterId: cluster.id, identity, location, tables: schema.tables, sessions: activity.sessions, safeEmpty})}\n`);
  if (!safeEmpty) process.exitCode = 2;
} finally {
  await Promise.all([admin.end(), dev.end()]);
}

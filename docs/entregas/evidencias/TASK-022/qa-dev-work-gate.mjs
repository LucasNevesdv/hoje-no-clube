import pg from 'pg';
import process from 'node:process';

const officialSha = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const admin = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 1 });
const dev = new pg.Pool({ connectionString: process.env.MIGRATOR_DATABASE_URL, max: 1 });
try {
  const { rows: [cluster] } = await admin.query('SELECT system_identifier::text AS id FROM pg_control_system()');
  const { rows: [identity] } = await admin.query("SELECT pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname='gestor_futebol_dev'");
  const { rows: [location] } = await dev.query('SELECT inet_server_port() AS port, current_database() AS db, current_user AS role');
  const { rows: [counts] } = await dev.query(`
    SELECT (SELECT count(*)::int FROM schema_migrations) AS migrations,
      (SELECT count(*)::int FROM accounts) AS accounts,
      (SELECT count(*)::int FROM saves) AS saves,
      (SELECT count(*)::int FROM save_recovery_copies) AS recovery_copies,
      (SELECT count(*)::int FROM auth_sessions) AS sessions`);
  const { rows: catalogs } = await dev.query('SELECT source_sha256, status, is_active FROM catalog_import_versions');
  const safe = cluster.id === '7719575185206327136' && identity?.owner === 'futebas_migrator' &&
    identity?.marker === 'futebas:task-004:development' && location.port === 5433 &&
    location.db === 'gestor_futebol_dev' && location.role === 'futebas_migrator' &&
    counts.migrations === 27 && counts.accounts === 0 && counts.saves === 0 &&
    counts.recovery_copies === 0 && counts.sessions === 0 && catalogs.length === 1 &&
    catalogs[0].source_sha256 === officialSha && catalogs[0].status === 'complete' && catalogs[0].is_active === true;
  process.stdout.write(`${JSON.stringify({at: new Date().toISOString(), clusterId: cluster.id,
    identity, location, counts, catalogs, safeForTask022Write: safe})}\n`);
  if (!safe) process.exitCode = 2;
} finally {
  await Promise.all([admin.end(), dev.end()]);
}

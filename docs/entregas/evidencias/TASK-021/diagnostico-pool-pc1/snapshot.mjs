import pg from 'pg';
import process from 'node:process';

const officialSha = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const admin = new pg.Pool({connectionString: process.env.DATABASE_ADMIN_URL, max: 1});

async function database(name, connectionString) {
  const pool = new pg.Pool({connectionString, max: 1});
  try {
    const {rows: [location]} = await pool.query('SELECT inet_server_addr()::text AS host, inet_server_port() AS port, current_database() AS db, current_user AS role');
    const {rows: [counts]} = await pool.query(`SELECT
      (SELECT count(*)::int FROM schema_migrations) AS migrations,
      (SELECT count(*)::int FROM accounts) AS accounts,
      (SELECT count(*)::int FROM saves) AS saves,
      (SELECT count(*)::int FROM save_recovery_copies) AS recovery_copies,
      (SELECT count(*)::int FROM auth_sessions) AS auth_sessions`);
    const {rows: catalogs} = await pool.query(`SELECT source_sha256, status, is_active,
      (SELECT count(*)::int FROM catalog_countries c WHERE c.source_sha256 = v.source_sha256) AS countries,
      (SELECT count(*)::int FROM catalog_divisions d WHERE d.source_sha256 = v.source_sha256) AS divisions,
      (SELECT count(*)::int FROM catalog_clubs c WHERE c.source_sha256 = v.source_sha256) AS clubs,
      (SELECT count(*)::int FROM catalog_players p WHERE p.source_sha256 = v.source_sha256) AS player_occurrences
      FROM catalog_import_versions v WHERE is_active OR source_sha256 = $1 ORDER BY source_sha256`, [officialSha]);
    const {rows: [identity]} = await admin.query("SELECT pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=$1", [name]);
    return {name, identity, location, counts, catalogs};
  } finally {
    await pool.end();
  }
}

try {
  const {rows: [cluster]} = await admin.query('SELECT system_identifier::text AS id FROM pg_control_system()');
  const {rows: [version]} = await admin.query('SHOW server_version');
  const names = process.argv.slice(2);
  const urls = {
    gestor_futebol_dev: process.env.MIGRATOR_DATABASE_URL,
    gestor_futebol_test: process.env.TEST_MIGRATOR_DATABASE_URL
  };
  const databases = [];
  for (const name of names) databases.push(await database(name, urls[name]));
  process.stdout.write(`${JSON.stringify({at: new Date().toISOString(), cluster_id: cluster.id, postgres_version: version.server_version, databases})}\n`);
} finally {
  await admin.end();
}

import pg from 'pg';
import process from 'node:process';

const officialSha = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const admin = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 1 });
const targets = [
  ['gestor_futebol_dev', process.env.MIGRATOR_DATABASE_URL],
  ['gestor_futebol_test', process.env.TEST_MIGRATOR_DATABASE_URL]
];
const { rows: [cluster] } = await admin.query('SELECT system_identifier::text AS id FROM pg_control_system()');
const databases = [];
try {
  for (const [name, url] of targets) {
    const pool = new pg.Pool({ connectionString: url, max: 1 });
    const client = await pool.connect();
    try {
      await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const { rows: [location] } = await client.query('SELECT inet_server_port() AS port, current_database() AS db, current_user AS role');
      if (location.db !== name || location.port !== 5432 || location.role !== 'futebas_migrator') {
        throw new Error('Original database identity mismatch');
      }
      const { rows: [identity] } = await admin.query("SELECT pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=$1", [name]);
      const { rows: [counts] } = await client.query(`SELECT
        (SELECT count(*)::int FROM schema_migrations) AS migrations,
        (SELECT count(*)::int FROM accounts) AS accounts,
        (SELECT count(*)::int FROM saves) AS saves,
        (SELECT count(*)::int FROM save_recovery_copies) AS recovery_copies,
        (SELECT count(*)::int FROM auth_sessions) AS sessions`);
      const { rows: catalogs } = await client.query(`SELECT v.source_sha256,v.status,v.is_active,
        (SELECT count(*)::int FROM catalog_countries c WHERE c.source_sha256=v.source_sha256) AS countries,
        (SELECT count(*)::int FROM catalog_divisions d WHERE d.source_sha256=v.source_sha256) AS divisions,
        (SELECT count(*)::int FROM catalog_clubs c WHERE c.source_sha256=v.source_sha256) AS clubs,
        (SELECT count(*)::int FROM catalog_players p WHERE p.source_sha256=v.source_sha256) AS players
        FROM catalog_import_versions v WHERE v.is_active OR v.source_sha256=$1 ORDER BY v.source_sha256`, [officialSha]);
      const { rows: prepared } = await client.query(`SELECT source_sha256,projection_version,player_count,club_count,
        division_count,calendar_row_count,edition_count,match_count,prepared_bytes,preparation_ms
        FROM catalog_world_base_versions WHERE source_sha256=$1 ORDER BY projection_version`, [officialSha]);
      const { rows: [copyDigest] } = await client.query(`SELECT md5(coalesce(string_agg(
        id::text || ':' || source_save_id::text || ':' || source_revision || ':' ||
        md5(snapshot::text), '|' ORDER BY id::text), '')) AS sha
        FROM save_recovery_copies`);
      await client.query('ROLLBACK');
      databases.push({ name, identity, location, counts, catalogs, prepared,
        recoveryCopyDigest: copyDigest.sha });
    } finally {
      client.release();
      await pool.end();
    }
  }
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), clusterId: cluster.id, databases })}\n`);
} finally {
  await admin.end();
}

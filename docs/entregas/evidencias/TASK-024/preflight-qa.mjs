import pg from 'pg';
import process from 'node:process';

const officialSha = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const admin = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 1 });
try {
  const { rows: [cluster] } = await admin.query('SELECT system_identifier::text AS id FROM pg_control_system()');
  if (cluster.id !== '7719575185206327136') throw new Error('QA cluster identity mismatch');
  const databases = [];
  for (const [name, url, marker] of [
    ['gestor_futebol_dev', process.env.MIGRATOR_DATABASE_URL, 'futebas:task-004:development'],
    ['gestor_futebol_test', process.env.TEST_MIGRATOR_DATABASE_URL, 'futebas:task-004:test']
  ]) {
    const pool = new pg.Pool({ connectionString: url, max: 1 });
    const client = await pool.connect();
    try {
      await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const { rows: [location] } = await client.query('SELECT inet_server_port() AS port, current_database() AS db, current_user AS role');
      const { rows: [identity] } = await admin.query("SELECT pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=$1", [name]);
      if (location.port !== 5433 || location.db !== name || location.role !== 'futebas_migrator' ||
          identity.owner !== 'futebas_migrator' || identity.marker !== marker) throw new Error('QA database marker mismatch');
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
      await client.query('ROLLBACK');
      databases.push({ name, identity, location, counts, catalogs, prepared });
    } finally {
      client.release();
      await pool.end();
    }
  }
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), clusterId: cluster.id, databases })}\n`);
} finally {
  await admin.end();
}

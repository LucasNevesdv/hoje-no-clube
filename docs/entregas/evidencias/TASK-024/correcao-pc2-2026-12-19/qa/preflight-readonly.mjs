import process from 'node:process';
import { writeFile } from 'node:fs/promises';
import pg from 'pg';

const envUrl = new URL(process.env.TEST_MIGRATOR_DATABASE_URL ?? '');
if (!['127.0.0.1', 'localhost'].includes(envUrl.hostname)) {
  throw new Error('Non-local source URL; no database operation performed');
}
envUrl.hostname = '127.0.0.1';
envUrl.port = '5438';
envUrl.pathname = '/gestor_futebol_test';

const pool = new pg.Pool({ connectionString: envUrl.toString(), max: 1 });
try {
  const identity = (await pool.query(`SELECT current_database() AS db, current_user AS role,
    inet_server_port() AS port, (SELECT system_identifier::text FROM pg_control_system()) AS cluster,
    pg_get_userbyid(datdba) AS owner, shobj_description(oid, 'pg_database') AS marker
    FROM pg_database WHERE datname = current_database()`)).rows[0];
  if (identity.db !== 'gestor_futebol_test' || identity.port !== 5438 || identity.cluster !== '7721002215889191840' ||
      identity.role !== 'futebas_migrator' || identity.owner !== 'futebas_migrator' || identity.marker !== 'futebas:task-004:test') {
    throw new Error('QA5438 identity/owner/marker mismatch; no data written');
  }
  const counts = (await pool.query(`SELECT
    (SELECT count(*)::int FROM accounts) AS accounts,
    (SELECT count(*)::int FROM saves) AS saves,
    (SELECT count(*)::int FROM save_recovery_copies) AS copies,
    (SELECT count(*)::int FROM catalog_import_versions) AS catalog_versions,
    (SELECT count(*)::int FROM catalog_players) AS catalog_players,
    (SELECT count(*)::int FROM catalog_world_player_base) AS prepared_players,
    (SELECT count(*)::int FROM catalog_clubs) AS catalog_clubs`)).rows[0];
  const catalog = (await pool.query(`SELECT b.source_sha256, b.projection_version, b.rules_version,
      b.player_count, b.club_count, b.match_count, b.prepared_bytes, v.is_active
    FROM catalog_world_base_versions b
    JOIN catalog_import_versions v USING (source_sha256)
    ORDER BY b.source_sha256, b.projection_version`)).rows;
  const migrations = (await pool.query('SELECT version, checksum FROM schema_migrations ORDER BY version')).rows;
  const report = { at: new Date().toISOString(), identity, counts, catalog, migrationCount: migrations.length, migrations };
  await writeFile(new URL('./preflight-readonly.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
  console.info(JSON.stringify({ identity, counts, catalog, migrationCount: migrations.length }));
  if (counts.accounts !== 0 || counts.saves !== 0 || counts.copies !== 0) {
    process.exitCode = 2;
  }
} finally {
  await pool.end();
}
/* global URL, console */

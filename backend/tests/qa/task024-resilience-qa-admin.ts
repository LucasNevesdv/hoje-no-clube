import { createPostgresPool } from '../../src/modules/save-context/infrastructure/postgres/database-pool.js';
import { verifyDatabaseIdentity } from '../../src/modules/save-context/infrastructure/postgres/migration-runner.js';
import { readTestDatabaseSettings } from '../../src/shared/config/database-config.js';

const catalogSha = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const activateOfficial = process.argv.includes('--activate-official');
const restoreArgument = process.argv.find(arg => arg.startsWith('--restore-sha='));
const restoreSha = restoreArgument?.slice('--restore-sha='.length) ?? null;
if (activateOfficial && restoreSha) throw new Error('TASK024_RESILIENCE_ONE_CATALOG_ACTION_ONLY');
if (restoreSha && !/^[0-9a-f]{64}$/.test(restoreSha))
  throw new Error('TASK024_RESILIENCE_RESTORE_SHA_INVALID');
const settings = readTestDatabaseSettings();
for (const [url, role] of [[settings.migratorUrl, 'futebas_migrator'],
  [settings.runtimeUrl, 'futebas_app']] as const) {
  const target = new URL(url);
  if (target.hostname !== '127.0.0.1' || target.port !== '5433' ||
      target.pathname !== '/gestor_futebol_test' || target.username !== role)
    throw new Error('TASK024_RESILIENCE_DATABASE_TARGET_MISMATCH');
}
const db = createPostgresPool(settings.migratorUrl, 2);
try {
  await verifyDatabaseIdentity(db, 'test', 'futebas_migrator');
  const identity = (await db.query<{cluster:string;marker:string;owner:string;port:number}>(`
    SELECT (SELECT system_identifier::text FROM pg_control_system()) cluster,
      shobj_description(oid,'pg_database') marker,pg_get_userbyid(datdba) owner,
      inet_server_port() port FROM pg_database WHERE datname=current_database()`)).rows[0];
  if (identity?.cluster !== '7723584197814071980' || identity.port !== 5433 ||
      identity.owner !== 'futebas_migrator' || identity.marker !== 'futebas:task-004:test')
    throw new Error('TASK024_RESILIENCE_DATABASE_IDENTITY_MISMATCH');
  const state = (await db.query<{
    accounts:number;saves:number;copies:number;jobs:number;active:number;
    active_catalogs:number;countries:number;divisions:number;clubs:number;
    players:number;matches:number;latest_migration:string;
    active_sha:string|null;prepared_bases:number;
  }>(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM save_world_advance_jobs) jobs,
    (SELECT count(*)::int FROM save_world_advance_jobs WHERE status IN ('accepted','running','recoverable')) active,
    (SELECT count(*)::int FROM catalog_import_versions WHERE source_sha256=$1 AND is_active AND status='complete') active_catalogs,
    (SELECT count(*)::int FROM catalog_countries WHERE source_sha256=$1) countries,
    (SELECT count(*)::int FROM catalog_divisions WHERE source_sha256=$1) divisions,
    (SELECT count(*)::int FROM catalog_clubs WHERE source_sha256=$1) clubs,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches,
    (SELECT source_sha256 FROM catalog_import_versions WHERE is_active AND status='complete' LIMIT 1) active_sha,
    (SELECT count(*)::int FROM catalog_world_base_versions WHERE source_sha256=$1) prepared_bases,
    (SELECT max(version) FROM schema_migrations) latest_migration`, [catalogSha])).rows[0];
  console.log(JSON.stringify({ identity, state }));
  if (!state || state.accounts !== 0 || state.saves !== 0 || state.copies !== 0 ||
      state.jobs !== 0 || state.active !== 0)
    throw new Error('TASK024_RESILIENCE_DATABASE_NOT_EMPTY');
  if (activateOfficial || restoreSha) {
    if (state.clubs !== 3326 || state.players !== 78405 || state.matches !== 8232 ||
        state.prepared_bases < 1 || !state.active_sha ||
        (restoreSha && state.active_sha !== catalogSha))
      throw new Error('TASK024_RESILIENCE_CATALOG_SWITCH_PRECONDITION_FAILED');
    const target = activateOfficial ? catalogSha : restoreSha!;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE catalog_import_versions SET is_active=false WHERE is_active');
      const changed = await client.query(`UPDATE catalog_import_versions SET is_active=true
        WHERE source_sha256=$1 AND status='complete'`, [target]);
      if (changed.rowCount !== 1) throw new Error('TASK024_RESILIENCE_TARGET_CATALOG_NOT_COMPLETE');
      await client.query('COMMIT');
      console.log(JSON.stringify({ activeBefore: state.active_sha, activeAfter: target }));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
} finally { await db.end(); }

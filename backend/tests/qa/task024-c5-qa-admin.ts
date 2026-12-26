import { createPostgresPool } from '../../src/modules/save-context/infrastructure/postgres/database-pool.js';
import { verifyDatabaseIdentity } from '../../src/modules/save-context/infrastructure/postgres/migration-runner.js';
import { readMigratorDatabaseUrl, readRuntimeDatabaseUrl } from '../../src/shared/config/database-config.js';

const officialCatalogSha = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const expectedCluster = '7723584197814071980';
const saveArgument = process.argv.find(arg => arg.startsWith('--save-id='));
const saveId = saveArgument?.slice('--save-id='.length) ?? null;
const cleanup = process.argv.includes('--cleanup');
if (cleanup && !saveId) throw new Error('C5_QA_CLEANUP_REQUIRES_SAVE_ID');
if (saveId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saveId))
  throw new Error('C5_QA_SAVE_ID_INVALID');
const migratorUrl = readMigratorDatabaseUrl('development');
const runtimeUrl = readRuntimeDatabaseUrl('development');
for (const [url, role] of [[migratorUrl, 'futebas_migrator'], [runtimeUrl, 'futebas_app']] as const) {
  const target = new URL(url);
  if (target.hostname !== '127.0.0.1' || target.port !== '5433' ||
      target.pathname !== '/gestor_futebol_dev' || target.username !== role)
    throw new Error('C5_QA_DATABASE_TARGET_MISMATCH');
}
const db = createPostgresPool(migratorUrl, 2);
try {
  await verifyDatabaseIdentity(db, 'development', 'futebas_migrator');
  const identity = (await db.query<{ cluster: string; marker: string; owner: string }>(
    `SELECT (SELECT system_identifier::text FROM pg_control_system()) cluster,
      shobj_description(oid,'pg_database') marker,pg_get_userbyid(datdba) owner
      FROM pg_database WHERE datname=current_database()`)).rows[0];
  if (identity?.cluster !== expectedCluster || identity.marker !== 'futebas:task-004:development' ||
      identity.owner !== 'futebas_migrator') throw new Error('C5_QA_DATABASE_IDENTITY_MISMATCH');
  const catalog = await db.query<{ source_sha256: string }>(
    `SELECT source_sha256 FROM catalog_import_versions WHERE is_active AND status='complete'`);
  if (catalog.rows.length !== 1 || catalog.rows[0]?.source_sha256 !== officialCatalogSha)
    throw new Error('C5_QA_CATALOG_MISMATCH');
  const accounts = await db.query<{ id: string; login_normalized: string }>(
    `SELECT a.id,c.login_normalized FROM accounts a JOIN account_credentials c ON c.account_id=a.id`);
  const saves = await db.query<{ id: string; account_id: string }>(`SELECT id,account_id FROM saves`);
  const jobs = await db.query<{ status: string; count: number }>(
    `SELECT status,count(*)::int count FROM save_world_advance_jobs GROUP BY status ORDER BY status`);
  const active = jobs.rows.filter(row => ['accepted', 'running', 'recoverable'].includes(row.status))
    .reduce((sum, row) => sum + row.count, 0);
  console.log(JSON.stringify({ accountCount: accounts.rows.length, saveCount: saves.rows.length,
    jobs: jobs.rows, active }));
  if (cleanup) {
    if (accounts.rows.length !== 1 || !accounts.rows[0]?.login_normalized.startsWith('c5_e2e_') ||
        saves.rows.length !== 1 || saves.rows[0]?.id !== saveId ||
        saves.rows[0]?.account_id !== accounts.rows[0]?.id || active !== 0)
      throw new Error('C5_QA_CLEANUP_OWNERSHIP_OR_ACTIVE_JOB_MISMATCH');
    const removed = await db.query(`DELETE FROM accounts WHERE id=$1 RETURNING id`, [accounts.rows[0].id]);
    if (removed.rowCount !== 1) throw new Error('C5_QA_CLEANUP_DELETE_FAILED');
    const after = await db.query<{ accounts: number; saves: number; jobs: number }>(
      `SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
         (SELECT count(*)::int FROM save_world_advance_jobs) jobs`);
    if (after.rows[0]?.accounts !== 0 || after.rows[0].saves !== 0 || after.rows[0].jobs !== 0)
      throw new Error('C5_QA_CLEANUP_POSTCHECK_FAILED');
    console.log(JSON.stringify({ cleanupVerified: true, ...after.rows[0] }));
  }
} finally { await db.end(); }

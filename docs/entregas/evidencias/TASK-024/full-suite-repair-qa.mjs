import pg from 'pg';
import { writeFile } from 'node:fs/promises';
import process from 'node:process';

const fixture = '54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const expectedCopies = [
  ['50b012f7-c05c-4739-be90-0cce78bc838b', 'task021-obligations-v2-af8005b2-94aa-4a5f-93a8-cbd7e7f1e946'],
  ['9893ad4e-7ef2-4470-95dc-3943582f4ef1', 'task021-alert-date-rollover-1db8f7bc-fb1e-4fc0-a7d0-fc15078e975f']
];
const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
const client = await pool.connect();
try {
  await client.query('BEGIN');
  const { rows: [identity] } = await client.query(`SELECT current_database() AS db, inet_server_port() AS port,
    current_user AS role, (SELECT system_identifier::text FROM pg_control_system()) AS cluster_id`);
  if (identity.db !== 'gestor_futebol_test' || identity.port !== 5433 || identity.role !== 'futebas_migrator' ||
      identity.cluster_id !== '7719575185206327136') throw new Error('QA identity mismatch');
  const { rows: [counts] } = await client.query(`SELECT
    (SELECT count(*)::int FROM accounts) AS accounts,
    (SELECT count(*)::int FROM saves) AS saves,
    (SELECT count(*)::int FROM save_recovery_copies) AS copies,
    (SELECT count(*)::int FROM catalog_import_versions WHERE is_active) AS active,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) AS official_players,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) AS official_matches`, [official]);
  if (counts.accounts !== 0 || counts.saves !== 0 || counts.copies !== 2 || counts.active !== 0 ||
      counts.official_players !== 78405 || counts.official_matches !== 8232) throw new Error('QA pre-repair counts mismatch');
  const { rows: catalogs } = await client.query(`SELECT source_sha256,status,is_active,source_file
    FROM catalog_import_versions WHERE source_sha256=ANY($1::text[]) ORDER BY source_sha256`, [[fixture, official]]);
  if (catalogs.length !== 2 || catalogs.find(row => row.source_sha256 === fixture)?.status !== 'complete' ||
      catalogs.find(row => row.source_sha256 === fixture)?.source_file !== 'backend/tests/fixtures/catalog/catalog-small-v1.json' ||
      catalogs.find(row => row.source_sha256 === official)?.status !== 'complete') throw new Error('Catalog identity mismatch');
  const { rows: copies } = await client.query(`SELECT id::text,destination,source_account_id::text,created_at
    FROM save_recovery_copies ORDER BY id`);
  for (const row of copies) {
    const expected = expectedCopies.find(([id]) => id === row.id);
    if (!expected || expected[1] !== row.destination || new Date(row.created_at).toISOString().slice(0,16) !== '2026-12-16T14:33') {
      throw new Error('Recovery copy does not match disposable full-suite artifact');
    }
    const owner = await client.query('SELECT 1 FROM accounts WHERE id=$1', [row.source_account_id]);
    if (owner.rowCount !== 0) throw new Error('Recovery copy source account still exists');
  }
  const deleted = await client.query('DELETE FROM save_recovery_copies WHERE id=ANY($1::uuid[])', [expectedCopies.map(([id]) => id)]);
  if (deleted.rowCount !== 2) throw new Error('Unexpected recovery copy delete count');
  const activated = await client.query('UPDATE catalog_import_versions SET is_active=true WHERE source_sha256=$1 AND status=$2', [fixture, 'complete']);
  if (activated.rowCount !== 1) throw new Error('Fixture activation mismatch');
  await client.query('COMMIT');
  const { rows: [after] } = await client.query(`SELECT
    (SELECT count(*)::int FROM accounts) AS accounts,
    (SELECT count(*)::int FROM saves) AS saves,
    (SELECT count(*)::int FROM save_recovery_copies) AS copies,
    (SELECT count(*)::int FROM catalog_import_versions WHERE is_active) AS active,
    (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) AS active_sha,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) AS official_players,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) AS official_matches`, [official]);
  const result = { at: new Date().toISOString(), identity, before: counts, copies: copies.map(({ id, destination }) => ({ id, destination })), after };
  await writeFile('docs/entregas/evidencias/TASK-024/full-suite-repair-qa.json', JSON.stringify(result, null, 2));
  process.stdout.write(`${JSON.stringify(result)}\n`);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}

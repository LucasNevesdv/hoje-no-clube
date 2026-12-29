import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { ImportCatalog } from '../../src/modules/catalog/application/use-cases/import-catalog.js';
import { validateCatalog } from '../../src/modules/catalog/domain/validate-catalog.js';
import { PostgresCatalogStore } from '../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js';
import { createPostgresPool } from '../../src/modules/save-context/infrastructure/postgres/database-pool.js';
import { verifyDatabaseIdentity } from '../../src/modules/save-context/infrastructure/postgres/migration-runner.js';
import { nodePayloadHasher } from '../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';
import { readTestDatabaseSettings } from '../../src/shared/config/database-config.js';

it('keeps the catalog salary projection synchronized with import and changes to a source occurrence', async () => {
  const settings = readTestDatabaseSettings();
  const db = createPostgresPool(settings.migratorUrl, 2);
  let version: string | undefined;
  try {
    await verifyDatabaseIdentity(db, 'test', 'futebas_migrator');
    const raw = JSON.parse(await readFile('backend/tests/fixtures/catalog/catalog-small-v1.json', 'utf8'));
    raw._fixture = { ...raw._fixture, variant: `task029-payroll-${randomUUID()}` };
    const bytes = Buffer.from(JSON.stringify(raw));
    version = createHash('sha256').update(bytes).digest('hex');
    const { document } = validateCatalog(raw);
    await new ImportCatalog(new PostgresCatalogStore(db, db, false)).execute({
      sourceSha256: version, sourceFile: 'integration-test/task029-payroll.json', sourceBytes: bytes.byteLength,
      format: document.formato
    }, document, false);

    const projection = await db.query<{ count: number; players: number; can_write: boolean }>(
      `SELECT (SELECT count(*)::int FROM catalog_initial_player_salary WHERE source_sha256=$1) AS count,
        (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) AS players,
        has_table_privilege('futebas_app','catalog_initial_player_salary','INSERT,UPDATE,DELETE,TRUNCATE') AS can_write`, [version]);
    expect(projection.rows[0]?.count).toBeGreaterThan(0);
    expect(projection.rows[0]?.count).toBe(projection.rows[0]?.players);
    expect(projection.rows[0]?.can_write).toBe(false);

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const { id } = (await client.query<{ id: string }>(
        'SELECT id FROM catalog_players WHERE source_sha256=$1 ORDER BY id LIMIT 1', [version])).rows[0]!;
      const key = [version, id];
      const projected = async () => (await client.query<{ cents: string | null }>(
        'SELECT monthly_cents::text AS cents FROM catalog_initial_player_salary WHERE source_sha256=$1 AND occurrence_id=$2', key)).rows[0]?.cents;
      const original = await projected();
      await client.query(`UPDATE catalog_players SET financial_data='{"salario_mensal":"5.07"}',contract_data='{}',name='Nome QA'
        WHERE source_sha256=$1 AND id=$2`, key);
      expect(await projected()).toBe('507');
      await client.query(`UPDATE catalog_players SET contract_data='{"startsOn":"2027-07-16"}' WHERE source_sha256=$1 AND id=$2`, key);
      expect(await projected()).toBeNull();
      await client.query(`UPDATE catalog_players SET contract_data='{}',name=$3 WHERE source_sha256=$1 AND id=$2`,
        [...key, '\u00A0Nome QA']);
      expect(await projected()).toBeNull();
      await client.query('ROLLBACK');
      expect(await projected()).toBe(original);
    } finally {
      try { await client.query('ROLLBACK'); } finally { client.release(); }
    }

    const origin = ['initial:acentuação"\\\u0001😺', 'clube/📘', '2027-07'];
    const result = await db.query<{ origin: string }>(
      `SELECT encode(sha256(convert_to(array_to_json($1::text[])::text,'UTF8')), 'hex') AS origin`, [origin]);
    expect(result.rows[0]?.origin).toBe(nodePayloadHasher.hash(origin));
  } finally {
    try {
      if (version) {
        await db.query('DELETE FROM catalog_players WHERE source_sha256=$1', [version]);
        await db.query('DELETE FROM catalog_import_versions WHERE source_sha256=$1 AND NOT is_active', [version]);
      }
    } finally { await db.end(); }
  }
});

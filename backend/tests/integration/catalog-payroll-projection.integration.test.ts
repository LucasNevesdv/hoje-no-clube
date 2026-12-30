import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { expect, it } from 'vitest';
import { ImportCatalog } from '../../src/modules/catalog/application/use-cases/import-catalog.js';
import { validateCatalog } from '../../src/modules/catalog/domain/validate-catalog.js';
import { PostgresCatalogStore } from '../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js';
import { PostgresIdentityReconciliationStore } from '../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js';
import { PostgresWorldBasePreparation } from '../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js';
import { createPostgresPool } from '../../src/modules/save-context/infrastructure/postgres/database-pool.js';
import { verifyDatabaseIdentity } from '../../src/modules/save-context/infrastructure/postgres/migration-runner.js';
import { nodePayloadHasher } from '../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';
import { readTestDatabaseSettings } from '../../src/shared/config/database-config.js';

async function refreshWhileStatisticsLocked(db: Pool, projectionKey: [string, number]): Promise<void> {
  const locker = await db.connect();
  try {
    await locker.query('BEGIN');
    await locker.query('LOCK TABLE catalog_initial_player_salary IN SHARE UPDATE EXCLUSIVE MODE');
    const probe = await db.connect();
    try {
      await probe.query('BEGIN');
      await probe.query("SET LOCAL lock_timeout = '250ms'");
      await probe.query('SELECT refresh_catalog_monthly_payroll($1,$2::smallint)', projectionKey);
    } finally {
      try { await probe.query('ROLLBACK'); } finally { probe.release(); }
    }
  } finally {
    try { await locker.query('ROLLBACK'); } finally { locker.release(); }
  }
}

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

    await new PostgresIdentityReconciliationStore(db).initializeAssignments(version);
    const prep = new PostgresWorldBasePreparation(db);
    const { projectionVersion, clubCount } = await prep.prepare(version);
    const projectionKey: [string, number] = [version, projectionVersion];
    const freshRows = `SELECT count(*)::int AS count FROM catalog_monthly_payroll_projection p
      LEFT JOIN catalog_payroll_projection_epochs e USING(source_sha256)
      WHERE p.source_sha256=$1 AND p.projection_version=$2 AND p.epoch=COALESCE(e.epoch,0)`;
    expect((await db.query(freshRows,projectionKey)).rows[0]?.count).toBe(clubCount);
    await expect(refreshWhileStatisticsLocked(db, projectionKey)).resolves.toBeUndefined();

    const subject = (await db.query<{ occurrence_id: string; original_club_id: string }>(
      `SELECT occurrence_id,original_club_id FROM catalog_world_player_base
       WHERE source_sha256=$1 AND projection_version=$2 AND original_club_id IS NOT NULL ORDER BY occurrence_id LIMIT 1`,
      projectionKey)).rows[0]!;
    const oldSnapshot = await db.connect();
    try {
      await oldSnapshot.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      expect((await oldSnapshot.query(freshRows,projectionKey)).rows[0]?.count).toBe(clubCount);
      await db.query(`UPDATE catalog_players SET financial_data=jsonb_set(financial_data,'{salario_mensal}','"5.07"')
        WHERE source_sha256=$1 AND id=$2`, [version, subject.occurrence_id]);
      expect((await db.query(freshRows,projectionKey)).rows[0]?.count).toBe(0);
      // The isolated old snapshot must not make that stale epoch current again.
      await oldSnapshot.query('SELECT refresh_catalog_monthly_payroll($1,$2::smallint)',projectionKey);
      await oldSnapshot.query('COMMIT');
      expect((await db.query(freshRows,projectionKey)).rows[0]?.count).toBe(0);
    } finally { try { await oldSnapshot.query('ROLLBACK'); } finally { oldSnapshot.release(); } }

    await expect(refreshWhileStatisticsLocked(db, projectionKey)).rejects.toMatchObject({ code: '55P03' });
    expect((await db.query(freshRows,projectionKey)).rows[0]?.count).toBe(0);
    expect((await prep.prepare(version)).reused).toBe(true);
    expect((await db.query(freshRows,projectionKey)).rows[0]?.count).toBe(clubCount);
    const actual = (await db.query<{ summary: string; exact: string }>(
      `SELECT p.monthly_cents::text AS summary,
        (SELECT sum(s.monthly_cents)::text FROM catalog_world_player_base b JOIN catalog_initial_player_salary s
          USING(source_sha256,occurrence_id) WHERE b.source_sha256=$1 AND b.projection_version=$2 AND b.original_club_id=$3) AS exact
       FROM catalog_monthly_payroll_projection p WHERE p.source_sha256=$1 AND p.projection_version=$2 AND p.club_id=$3`,
      [...projectionKey,subject.original_club_id])).rows[0];
    expect(actual?.summary).toBe(actual?.exact);

    const different = (await db.query<{ club_id: string }>(`SELECT club_id FROM catalog_monthly_payroll_projection
      WHERE source_sha256=$1 AND projection_version=$2 AND club_id<>$3 ORDER BY club_id LIMIT 1`,
      [...projectionKey,subject.original_club_id])).rows[0]!;
    await db.query(`UPDATE catalog_world_player_base SET original_club_id=$3
      WHERE source_sha256=$1 AND projection_version=$2 AND occurrence_id=$4`,
    [...projectionKey,different.club_id,subject.occurrence_id]);
    expect((await db.query(freshRows,projectionKey)).rows[0]?.count).toBe(0);
    expect((await db.query(`SELECT has_table_privilege('futebas_app','catalog_monthly_payroll_projection','INSERT,UPDATE,DELETE')
      OR has_table_privilege('futebas_app','catalog_payroll_projection_epochs','INSERT,UPDATE,DELETE')
      OR has_function_privilege('futebas_app','refresh_catalog_monthly_payroll(text,smallint)','EXECUTE') AS can_write`)).rows[0]?.can_write)
      .toBe(false);
  } finally {
    try {
      if (version) {
        for (const table of ['catalog_world_match_templates', 'catalog_world_edition_templates',
          'catalog_world_calendar_templates', 'catalog_world_club_base', 'catalog_world_player_base', 'catalog_world_base_versions',
          'identity_occurrence_assignments']) await db.query(`DELETE FROM ${table} WHERE source_sha256=$1`, [version]);
        await db.query('DELETE FROM catalog_players WHERE source_sha256=$1', [version]);
        await db.query('DELETE FROM catalog_import_versions WHERE source_sha256=$1 AND NOT is_active', [version]);
      }
    } finally { await db.end(); }
  }
});

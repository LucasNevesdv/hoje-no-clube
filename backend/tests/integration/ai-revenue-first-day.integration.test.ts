import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { createPostgresPool } from '../../src/modules/save-context/infrastructure/postgres/database-pool.js';
import { verifyDatabaseIdentity } from '../../src/modules/save-context/infrastructure/postgres/migration-runner.js';
import { PostgresSaveRecovery } from '../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js';
import { readTestDatabaseSettings } from '../../src/shared/config/database-config.js';
import { createBackendComposition } from '../../src/shared/composition.js';
import { nextCivilDay } from '../../src/modules/world-time/domain/calendar.js';
import { ImportCatalog } from '../../src/modules/catalog/application/use-cases/import-catalog.js';
import { validateCatalog } from '../../src/modules/catalog/domain/validate-catalog.js';
import { PostgresCatalogStore } from '../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js';
import { PostgresIdentityReconciliationStore } from '../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js';
import { PostgresWorldBasePreparation } from '../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js';
import { PostgresFinanceStore } from '../../src/modules/finance/infrastructure/postgres/postgres-finance-store.js';

const selectedClubId = 'fixture-club-northvale';
const fixturePath = resolve('backend/tests/fixtures/catalog/catalog-small-v1.json');
const settings = readTestDatabaseSettings();
const url = new URL(settings.migratorUrl);
const runtimeUrl = new URL(settings.runtimeUrl);
const expectedQaPort = Number(process.env.WORLD_TIME_EXPECTED_PORT ?? (url.port || '5432'));
const expectedQaCluster = process.env.WORLD_TIME_EXPECTED_CLUSTER;
if (url.hostname !== '127.0.0.1' || Number(url.port || '5432') !== expectedQaPort ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_migrator' ||
    runtimeUrl.hostname !== '127.0.0.1' || Number(runtimeUrl.port || '5432') !== expectedQaPort ||
    runtimeUrl.pathname !== '/gestor_futebol_test' || runtimeUrl.username !== 'futebas_app')
  throw new Error(`AI revenue probe requires isolated QA port ${expectedQaPort}`);
const admin = createPostgresPool(settings.migratorUrl, 2);
const composition = createBackendComposition('test');
let accountId: string | null = null;
let saveId: string | null = null;
let copyId: string | null = null;
let catalogVersion: string | null = null;
let baselineMigrationCount: number | null = null;

afterAll(async () => {
  try {
    if (accountId) {
      await verifyDatabaseIdentity(admin, 'test', 'futebas_migrator');
      if (copyId && saveId) {
        const removed = await admin.query(`DELETE FROM save_recovery_copies
          WHERE id=$1 AND source_save_id=$2 AND source_account_id=$3
            AND destination LIKE 'qa-revenue-%' RETURNING id`, [copyId, saveId, accountId]);
        expect(removed.rowCount).toBe(1);
      }
      await admin.query('DELETE FROM accounts WHERE id=$1', [accountId]);
      const post = await admin.query<{ accounts: number; saves: number; copies: number; migrations: number }>(
        `SELECT (SELECT count(*)::int FROM accounts) accounts,
          (SELECT count(*)::int FROM saves) saves,
          (SELECT count(*)::int FROM save_recovery_copies) copies,
          (SELECT count(*)::int FROM schema_migrations) migrations`);
      expect(post.rows[0]).toEqual({ accounts: 0, saves: 0, copies: 0, migrations: baselineMigrationCount });
    }
    if (catalogVersion) {
      for (const table of ['catalog_world_match_templates', 'catalog_world_edition_templates',
        'catalog_world_calendar_templates', 'catalog_world_club_base', 'catalog_world_player_base'])
        await admin.query(`DELETE FROM ${table} WHERE source_sha256=$1`, [catalogVersion]);
      await admin.query('DELETE FROM catalog_world_base_versions WHERE source_sha256=$1', [catalogVersion]);
      await admin.query('DELETE FROM identity_occurrence_assignments WHERE source_sha256=$1', [catalogVersion]);
      await admin.query('DELETE FROM catalog_players WHERE source_sha256=$1', [catalogVersion]);
      await admin.query('DELETE FROM catalog_clubs WHERE source_sha256=$1', [catalogVersion]);
      await admin.query('DELETE FROM catalog_divisions WHERE source_sha256=$1', [catalogVersion]);
      await admin.query('DELETE FROM catalog_countries WHERE source_sha256=$1', [catalogVersion]);
      await admin.query('DELETE FROM catalog_root_data WHERE source_sha256=$1', [catalogVersion]);
      await admin.query('DELETE FROM catalog_import_versions WHERE source_sha256=$1 AND is_active=false', [catalogVersion]);
    }
  } finally {
    await composition.close();
    await admin.end();
  }
});

it('posts aggregate AI revenue on its due day, keeps controlled detail, and copies the ledger', async () => {
  await verifyDatabaseIdentity(admin, 'test', 'futebas_migrator');
  const identity = await admin.query<{ port: number; cluster: string; owner: string; marker: string }>(
    `SELECT inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
       pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
       FROM pg_database WHERE datname=current_database()`);
  expect(identity.rows[0]).toMatchObject({ port: expectedQaPort,
    owner: 'futebas_migrator', marker: 'futebas:task-004:test' });
  if (expectedQaCluster !== undefined) expect(identity.rows[0]?.cluster).toBe(expectedQaCluster);
  const pre = await admin.query<{ accounts: number; saves: number; copies: number; migrations: number }>(
    `SELECT (SELECT count(*)::int FROM accounts) accounts,
      (SELECT count(*)::int FROM saves) saves,
      (SELECT count(*)::int FROM save_recovery_copies) copies,
      (SELECT count(*)::int FROM schema_migrations) migrations`);
  expect(pre.rows[0]).toMatchObject({ accounts: 0, saves: 0, copies: 0 });
  expect(pre.rows[0]?.migrations).toBeGreaterThanOrEqual(53);
  baselineMigrationCount = pre.rows[0]?.migrations ?? null;
  const source = JSON.parse((await readFile(fixturePath)).toString('utf8')) as {
    _fixture: Record<string, unknown>;
    paises: Array<{ divisoes: Array<{ clubes: Array<{ financeiro: Record<string, unknown> }> }> }>;
    formato: string;
  };
  source._fixture = { ...source._fixture, variant: `ai-revenue-${randomUUID()}` };
  for (const country of source.paises) for (const division of country.divisoes) for (const club of division.clubes) {
    club.financeiro = { ...club.financeiro,
      televisao: { pagamento: 'mensal', valor_anual: 120000, valor_mensal: 10000 },
      patrocinios_iniciais: [
        { categoria: 'master', empresa: 'QA Master', duracao_anos: 2, pagamento: 'mensal', valor_anual: 60000, valor_mensal: 5000 },
        { categoria: 'comum', empresa: 'QA Partner', duracao_anos: 2, pagamento: 'mensal', valor_anual: 24000, valor_mensal: 2000 }
      ] };
  }
  const catalogBytes = Buffer.from(JSON.stringify(source));
  catalogVersion = createHash('sha256').update(catalogBytes).digest('hex');
  const validated = validateCatalog(source);
  await new ImportCatalog(new PostgresCatalogStore(admin, admin, false)).execute({
    sourceSha256: catalogVersion, sourceFile: 'integration-test/ai-revenue-first-day.json',
    sourceBytes: catalogBytes.byteLength, format: validated.document.formato
  }, validated.document, false);
  await new PostgresIdentityReconciliationStore(admin).initializeAssignments(catalogVersion);
  await new PostgresWorldBasePreparation(admin).prepare(catalogVersion);
  const catalog = await admin.query<{ source_sha256: string; players: number }>(
    `SELECT c.source_sha256,
       (SELECT count(*)::int FROM catalog_players p WHERE p.source_sha256=c.source_sha256) players
       FROM catalog_clubs c WHERE c.source_sha256=$1 AND c.id=$2 LIMIT 1`, [catalogVersion, selectedClubId]);
  expect(catalog.rows[0]).toMatchObject({ source_sha256: catalogVersion });
  expect(catalog.rows[0]?.players).toBeGreaterThan(0);
  const login = `qa_revenue_${randomUUID().replaceAll('-', '')}`;
  await composition.authApplication.createInitialAccount(login, `${randomBytes(24).toString('base64url')}A7!`);
  accountId = (await admin.query<{ account_id: string }>(
    'SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0]?.account_id ?? null;
  expect(accountId).not.toBeNull();
  const created = await composition.savesApplication.create(accountId!, randomUUID(), {
    managerName: 'QA revenue first day', catalogVersion,
    clubId: selectedClubId, slotNumber: 1
  });
  const context = { accountId: accountId!, saveId: created.save.id };
  saveId = context.saveId;
  for (let step = 0; step < 80; step += 1) {
    if ((await composition.savesApplication.get(context))?.status === 'ready') break;
    await composition.worldInitializationWorker.runStep({ saveId: context.saveId });
  }
  expect((await composition.savesApplication.get(context))?.status).toBe('ready');
  const before = await composition.worldAdvance.state(context);
  const dueDate = nextCivilDay(before.worldDate);
  const shortDue = await composition.financeApplication.createObligation(context, randomUUID(),
    BigInt(before.revision), { direction: 'payable', clubId: selectedClubId,
      counterpartyType: 'person', counterpartyId: null, counterpartyName: 'QA one day',
      beneficiaryId: 'qa-revenue-one-day', beneficiaryName: 'QA one day', category: 'QA one day',
      sourceType: 'task024.ai-revenue-day', sourceId: randomUUID(), installmentNumber: 1,
      amountCents: '1', dueDate, currency: 'BRL' });
  const requested = await composition.worldAdvance.request(context, randomUUID(), BigInt(shortDue.revision), before.worldDate);
  expect(requested.job).not.toBeNull();
  expect(requested.job?.targetDate).toBe(dueDate);
  for (let i = 0; i < 5; i += 1) {
    await composition.worldAdvance.runStep(context.saveId);
    if ((await composition.worldAdvance.state(context)).worldDate !== before.worldDate) break;
  }
  const after = await composition.worldAdvance.state(context);
  expect(after.worldDate).not.toBe(before.worldDate);
  for (let i = 0; i < 8; i += 1) {
    const pending = await admin.query<{ n: number }>(
      `SELECT count(*)::int n FROM save_world_advance_jobs
       WHERE account_id=$1 AND save_id=$2 AND status IN ('accepted','running','recoverable','diagnostic')`,
      [context.accountId, context.saveId]);
    if (pending.rows[0]?.n === 0) break;
    await composition.worldAdvance.runStep(context.saveId);
  }
  const pending = await admin.query<{ n: number }>(
    `SELECT count(*)::int n FROM save_world_advance_jobs
     WHERE account_id=$1 AND save_id=$2 AND status IN ('accepted','running','recoverable','diagnostic')`,
    [context.accountId, context.saveId]);
  expect(pending.rows[0]?.n).toBe(0);
  const firstDayGroups = await admin.query<{ n: number }>(
    `SELECT count(*)::int n FROM save_finance_ai_revenue_groups WHERE account_id=$1 AND save_id=$2`,
    [context.accountId, context.saveId]);
  expect(firstDayGroups.rows[0]?.n).toBe(0);
  for (let day = after.worldDate; day < '2027-01-31';) {
    const state = await composition.worldAdvance.state(context);
    const next = nextCivilDay(state.worldDate);
    const advance = await composition.worldAdvance.request(context, randomUUID(), BigInt(state.revision), state.worldDate);
    expect(advance.job?.targetDate).toBe(next);
    for (let step = 0; step < 25; step += 1) {
      await composition.worldAdvance.runStep(context.saveId);
      const current = await composition.worldAdvance.state(context);
      if (current.worldDate === next) break;
    }
    const current = await composition.worldAdvance.state(context);
    expect(current.worldDate).toBe(next);
    day = current.worldDate;
  }
  const rows = await admin.query<{
    postings: number; details: number; parent_total: string; controlled: number;
    ledger_total: string; cash_delta: string;
  }>(`SELECT
    (SELECT count(*)::int FROM save_finance_ai_daily_postings WHERE account_id=$1 AND save_id=$2) postings,
    (SELECT count(*)::int FROM save_finance_ai_revenue_details WHERE account_id=$1 AND save_id=$2) details,
    (SELECT coalesce(sum(tv_cents::numeric+sponsor_cents::numeric),0)::text FROM save_finance_ai_daily_postings
      WHERE account_id=$1 AND save_id=$2) parent_total,
    (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
      AND club_id=$3 AND source_type IN ('tv.initial-catalog','sponsor.initial-catalog')) controlled,
    (SELECT coalesce(sum(amount_cents),0)::text FROM save_finance_entries
      WHERE account_id=$1 AND save_id=$2) ledger_total,
    (SELECT coalesce(sum(cash_delta_cents),0)::text FROM save_finance_ai_daily_postings
      WHERE account_id=$1 AND save_id=$2) cash_delta`,
  [context.accountId, context.saveId, selectedClubId]);
  expect(rows.rows[0]).toMatchObject({ postings: 2, details: 0, controlled: 3, ledger_total: '0' });
  expect(BigInt(rows.rows[0]!.parent_total)).toBeGreaterThan(0n);
  const group = await admin.query<{ club_id: string; tv_cents: string; sponsor_cents: string; cash_delta_cents: string }>(
    `SELECT club_id,tv_cents::text,sponsor_cents::text,cash_delta_cents::text
     FROM save_finance_ai_daily_postings WHERE account_id=$1 AND save_id=$2
     ORDER BY club_id LIMIT 1`, [context.accountId, context.saveId]);
  const header = group.rows[0]!;
  const overviewData = await new PostgresFinanceStore(admin).readOverviewData(context,header.club_id,'2027-01-31',
    '2027-01-01',1,25,true);
  expect(overviewData?.legacyAggregateRevenueKeys).toContain(
    JSON.stringify([header.club_id,'2027-01-01','2027-01-31']));
  expect(overviewData?.composition.categories.some(row => row.category === 'direitos_tv')).toBe(true);
  expect(overviewData?.composition.categories.some(row => row.category === 'patrocinio')).toBe(true);
  expect(BigInt(overviewData!.cashCents)-BigInt(overviewData!.openingCents))
    .toBe(BigInt(header.cash_delta_cents));
  const recovery = new PostgresSaveRecovery(admin);
  const copy = await recovery.copy(context.saveId, `qa-revenue-${randomUUID()}`);
  copyId = copy.id;
  expect(copy.usable, JSON.stringify(copy.diagnostics)).toBe(true);
  console.error('AI_REVENUE_FIRST_DAY ' + JSON.stringify({ before: before.worldDate,
    after: after.worldDate, rows: rows.rows[0], sampleClub: header.club_id,
    recoveryUsable: copy.usable }));
}, 180_000);

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterAll, expect, it, vi } from 'vitest';
import { createPostgresPool } from '../../src/modules/save-context/infrastructure/postgres/database-pool.js';
import { verifyDatabaseIdentity } from '../../src/modules/save-context/infrastructure/postgres/migration-runner.js';
import { readTestDatabaseSettings } from '../../src/shared/config/database-config.js';
import { createBackendComposition } from '../../src/shared/composition.js';
import { nextCivilDay } from '../../src/modules/world-time/domain/calendar.js';
import { PostgresWorldTimeStore } from '../../src/modules/world-time/infrastructure/postgres/postgres-world-time-store.js';
import { ImportCatalog } from '../../src/modules/catalog/application/use-cases/import-catalog.js';
import { validateCatalog } from '../../src/modules/catalog/domain/validate-catalog.js';
import { PostgresCatalogStore } from '../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js';
import { PostgresIdentityReconciliationStore } from '../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js';
import { PostgresWorldBasePreparation } from '../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js';

const isGitHubActions = process.env.GITHUB_ACTIONS === 'true';
const expectedQaPort = Number(process.env.WORLD_TIME_EXPECTED_PORT ?? (isGitHubActions ? '5432' : '5433'));
const qaCluster = process.env.WORLD_TIME_EXPECTED_CLUSTER ??
  (isGitHubActions ? null : '7723584197814071980');
const settings = readTestDatabaseSettings();
const url = new URL(settings.migratorUrl);
const runtimeUrl = new URL(settings.runtimeUrl);
if (url.hostname !== '127.0.0.1' || Number(url.port) !== expectedQaPort ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_migrator' ||
    runtimeUrl.hostname !== '127.0.0.1' || Number(runtimeUrl.port) !== expectedQaPort ||
    runtimeUrl.pathname !== '/gestor_futebol_test' || runtimeUrl.username !== 'futebas_app')
  throw new Error(`C5 small-day probe requires isolated QA port ${expectedQaPort}`);
const admin = createPostgresPool(settings.migratorUrl, 2);
const composition = createBackendComposition('test');
let accountId: string | null = null;
let catalogVersion: string | null = null;

afterAll(async () => {
  try {
    if (accountId) {
      await verifyDatabaseIdentity(admin, 'test', 'futebas_migrator');
      await admin.query('DELETE FROM accounts WHERE id=$1', [accountId]);
      const post = await admin.query<{ accounts: number; saves: number; copies: number }>(
        `SELECT (SELECT count(*)::int FROM accounts) accounts,
          (SELECT count(*)::int FROM saves) saves,
          (SELECT count(*)::int FROM save_recovery_copies) copies`);
      expect(post.rows[0]).toEqual({ accounts: 0, saves: 0, copies: 0 });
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

it('commits one normal C5 world day with its finance rows and clean rollback boundary', async () => {
  await verifyDatabaseIdentity(admin, 'test', 'futebas_migrator');
  const identity = await admin.query<{ port: number; cluster: string; owner: string; marker: string }>(
    `SELECT inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
       pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
       FROM pg_database WHERE datname=current_database()`);
  expect(identity.rows[0]).toMatchObject({ port: expectedQaPort,
    owner: 'futebas_migrator', marker: 'futebas:task-004:test' });
  if (qaCluster) expect(identity.rows[0]?.cluster).toBe(qaCluster);
  const baseline = await admin.query<{ accounts: number; saves: number; copies: number }>(
    `SELECT (SELECT count(*)::int FROM accounts) accounts,
      (SELECT count(*)::int FROM saves) saves,
      (SELECT count(*)::int FROM save_recovery_copies) copies`);
  expect(baseline.rows[0]).toEqual({ accounts: 0, saves: 0, copies: 0 });
  const migrations = await admin.query<{ count: number }>(
    `SELECT count(*)::int count FROM schema_migrations WHERE version IN
       ('0036_finance_validation_efficiency','0037_restore_obligation_creation_revalidation',
        '0038_finance_validation_direct_queue','0039_finance_validation_set_based_tx_coverage',
        '0040_finance_validation_set_difference','0041_ai_payroll_groups',
        '0042_ai_payroll_header_lookup','0043_ai_catalog_revenue_groups',
        '0044_guard_ai_payroll_detail_cardinality','0045_ai_revenue_header_lookup',
        '0046_ai_payroll_detail_integrity_without_fk','0047_batch_ai_group_integrity',
        '0048_finance_cash_balance_lookup','0049_ai_group_validation_set_aggregate',
        '0050_ai_payroll_aggregate_details')`);
  expect(migrations.rows[0]?.count).toBe(15);
  const source = JSON.parse((await readFile(resolve('backend/tests/fixtures/catalog/catalog-small-v1.json')))
    .toString('utf8')) as { _fixture: Record<string, unknown>; paises: Array<{
      divisoes: Array<{ clubes: Array<{ financeiro: Record<string, unknown> }> }> }>;
    formato: string };
  source._fixture = { ...source._fixture, variant: `c5-small-${randomUUID()}` };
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
    sourceSha256: catalogVersion, sourceFile: 'integration-test/c5-small-day.json',
    sourceBytes: catalogBytes.byteLength, format: validated.document.formato
  }, validated.document, false);
  await new PostgresIdentityReconciliationStore(admin).initializeAssignments(catalogVersion);
  await new PostgresWorldBasePreparation(admin).prepare(catalogVersion);
  const catalog = await admin.query<{ source_sha256: string; clubs: number; players: number }>(
    `SELECT DISTINCT c.source_sha256,
       (SELECT count(*)::int FROM catalog_clubs other WHERE other.source_sha256=c.source_sha256) clubs,
       (SELECT count(*)::int FROM catalog_players p WHERE p.source_sha256=c.source_sha256) players
       FROM catalog_clubs c WHERE c.source_sha256=$1 AND c.id='fixture-club-northvale'
       ORDER BY clubs LIMIT 1`, [catalogVersion]);
  const fixture = catalog.rows[0];
  expect(fixture).toBeDefined();
  const login = `c5_small_${randomUUID().replaceAll('-', '')}`;
  await composition.authApplication.createInitialAccount(login, `${randomBytes(24).toString('base64url')}A7!`);
  accountId = (await admin.query<{ account_id: string }>(
    'SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0]?.account_id ?? null;
  expect(accountId).not.toBeNull();
  const created = await composition.savesApplication.create(accountId!, randomUUID(), {
    managerName: 'QA C5 small day', catalogVersion: fixture!.source_sha256,
    clubId: 'fixture-club-northvale', slotNumber: 1
  });
  const context = { accountId: accountId!, saveId: created.save.id };
  for (let step = 0; step < 80; step += 1) {
    if ((await composition.savesApplication.get(context))?.status === 'ready') break;
    await composition.worldInitializationWorker.runStep({ saveId: context.saveId });
  }
  expect((await composition.savesApplication.get(context))?.status).toBe('ready');
  const before = await composition.worldAdvance.state(context);
  expect(before.nextCommitment).not.toBeNull();
  const projectedBefore = await composition.financeApplication.overview(context, 'fixture-club-northvale');
  const revenueBefore = projectedBefore?.agenda?.filter(row => row.state === 'projected' &&
    row.date.slice(0, 7) === before.worldDate.slice(0, 7) &&
    (row.category === 'direitos_tv' || row.category === 'patrocinio')) ?? [];
  expect(revenueBefore).toHaveLength(3);
  expect(revenueBefore.reduce((sum, row) => sum + BigInt(row.cents), 0n)).toBe(1_700_000n);
  expect(await new PostgresWorldTimeStore(admin).hasCurrentDayFinanceWork(context, before.worldDate)).toBe(false);
  const ordinaryDay = nextCivilDay(before.worldDate);
  const ordinaryRequest = await composition.worldAdvance.request(context, randomUUID(),
    BigInt(before.revision), before.worldDate);
  expect(ordinaryRequest.job?.targetDate).toBe(ordinaryDay);
  for (let index = 0; index < 4; index += 1) {
    await composition.worldAdvance.runStep(context.saveId);
    if ((await composition.worldAdvance.state(context)).worldDate === ordinaryDay) break;
  }
  const ordinary = await composition.worldAdvance.state(context);
  expect(ordinary.worldDate).toBe(ordinaryDay);
  const unmaterialized = await admin.query<{ obligations: number; groups: number }>(
    `SELECT (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) obligations,
      (SELECT count(*)::int FROM save_finance_ai_revenue_groups WHERE account_id=$1 AND save_id=$2) groups`,
    [context.accountId, context.saveId]);
  expect(unmaterialized.rows[0]).toEqual({ obligations: 0, groups: 0 });
  const ordinaryOverview = await composition.financeApplication.overview(context, 'fixture-club-northvale');
  expect(ordinaryOverview?.agenda?.filter(row => row.state === 'projected' &&
    row.date.slice(0, 7) === before.worldDate.slice(0, 7) &&
    (row.category === 'direitos_tv' || row.category === 'patrocinio')).map(row => row.cents))
    .toEqual(revenueBefore.map(row => row.cents));
  const dueDate = nextCivilDay(ordinary.worldDate);
  const createdObligation = await composition.financeApplication.createObligation(context, randomUUID(),
    BigInt(ordinary.revision), { direction: 'payable', clubId: 'fixture-club-northvale',
      counterpartyType: 'person', counterpartyId: null, counterpartyName: 'QA C5',
      beneficiaryId: 'c5-small-payment', beneficiaryName: 'QA C5', category: 'QA C5',
      sourceType: 'task024.c5-small-day', sourceId: randomUUID(), installmentNumber: 1,
      amountCents: '1', dueDate, currency: 'BRL' });
  const requested = await composition.worldAdvance.request(context, randomUUID(), BigInt(createdObligation.revision), ordinary.worldDate);
  expect(requested.job).not.toBeNull();
  expect(requested.job?.targetDate).toBe(dueDate);
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    let marker = '';
    for (let index = 0; index < 4; index += 1) {
      await composition.worldAdvance.runStep(context.saveId);
      marker = info.mock.calls.map(call => call.join(' ')).find(line => line.startsWith('FUTEBAS_C5_DAY_COMMIT ')) ?? '';
      if (marker) break;
    }
    expect(marker).toMatch(/^FUTEBAS_C5_DAY_COMMIT /);
    const after = await composition.worldAdvance.state(context);
    expect(after.worldDate).toBe(dueDate);
    expect(BigInt(after.revision) > BigInt(before.revision)).toBe(true);
    const materializedOverview = await composition.financeApplication.overview(context, 'fixture-club-northvale');
    const materializedRevenue = materializedOverview?.agenda?.filter(row =>
      row.date.slice(0, 7) === before.worldDate.slice(0, 7) &&
      (row.category === 'direitos_tv' || row.category === 'patrocinio')) ?? [];
    // The ordinary January 3 payment cannot pull month-end catalog income forward.
    expect(materializedRevenue.filter(row => row.state === 'projected')).toHaveLength(3);
    expect(materializedRevenue.filter(row => row.state === 'scheduled')).toHaveLength(0);
    expect(materializedRevenue.reduce((sum, row) => sum + BigInt(row.cents), 0n)).toBe(1_700_000n);
    const audit = await admin.query<{ receipts: number; events: number; outbox: number;
      obligations: number; entries: number; balance: string }>(
      `SELECT
         (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type LIKE 'finance.%') receipts,
         (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2 AND event_type LIKE 'finance.%') events,
         (SELECT count(*)::int FROM event_outbox ob JOIN events ev ON ev.event_id=ob.event_id
           WHERE ev.account_id=$1 AND ev.save_id=$2 AND ev.event_type LIKE 'finance.%') outbox,
         (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) obligations,
         (SELECT count(*)::int FROM save_finance_entries WHERE account_id=$1 AND save_id=$2) entries,
         (SELECT coalesce(sum(amount_cents),0)::text FROM save_finance_entries
           WHERE account_id=$1 AND save_id=$2) balance`, [context.accountId, context.saveId]);
    expect(audit.rows[0]?.receipts).toBeGreaterThan(0);
    expect(audit.rows[0]?.events).toBeGreaterThan(0);
    expect(audit.rows[0]?.outbox).toBe(audit.rows[0]?.events);
    expect(audit.rows[0]?.balance).toBe('0');
    const payment = await admin.query<{ state: string; transaction_id: string | null;
      game_date: string | null; amount_cents: string | null }>(
      `SELECT o.state,o.settlement_transaction_id transaction_id,t.game_date::text,
         t.amount_cents::text FROM save_finance_obligations o
         LEFT JOIN save_finance_transactions t ON t.account_id=o.account_id AND t.save_id=o.save_id
           AND t.transaction_id=o.settlement_transaction_id
         WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=$3`,
      [context.accountId, context.saveId, createdObligation.obligation.obligationId]);
    expect(payment.rows[0]).toMatchObject({ state: 'settled', game_date: dueDate, amount_cents: '1' });
    const unaffordable = await composition.financeApplication.createObligation(context, randomUUID(),
      BigInt(after.revision), { direction: 'payable', clubId: 'fixture-club-northvale',
        counterpartyType: 'person', counterpartyId: null, counterpartyName: 'QA C5',
        beneficiaryId: 'c5-unaffordable', beneficiaryName: 'QA C5', category: 'QA C5',
        sourceType: 'task024.c5-alert-gate', sourceId: randomUUID(), installmentNumber: 1,
        amountCents: '999999999999', dueDate: after.worldDate, currency: 'BRL' });
    expect(unaffordable.obligation.state).toBe('due');
    expect((await composition.financeObligationWorker.runStep({ saveId: context.saveId })).claimed).toBe(true);
    const alert = await admin.query<{ game_date: string }>(
      `SELECT game_date::text FROM save_finance_obligation_alerts
         WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND state='open'`,
      [context.accountId, context.saveId, 'fixture-club-northvale']);
    expect(alert.rows).toEqual([{ game_date: after.worldDate }]);
    expect(await new PostgresWorldTimeStore(admin).hasCurrentDayFinanceWork(context, after.worldDate)).toBe(false);
    console.error('C5_SMALL_DAY_PROOF ' + JSON.stringify({ before: before.worldDate,
      after: after.worldDate, revisionBefore: before.revision, revisionAfter: after.revision,
      marker, audit: audit.rows[0] }));
  } finally { info.mockRestore(); }
  const catalogAfter = await admin.query<{ clubs: number; players: number }>(
    `SELECT (SELECT count(*)::int FROM catalog_clubs WHERE source_sha256=$1) clubs,
       (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players`,
    [fixture!.source_sha256]);
  expect(catalogAfter.rows[0]).toEqual({ clubs: fixture!.clubs, players: fixture!.players });
}, 180_000);

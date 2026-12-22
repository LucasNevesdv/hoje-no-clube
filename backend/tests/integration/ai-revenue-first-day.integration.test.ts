import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import { createPostgresPool } from '../../src/modules/save-context/infrastructure/postgres/database-pool.js';
import { verifyDatabaseIdentity } from '../../src/modules/save-context/infrastructure/postgres/migration-runner.js';
import { PostgresSaveRecovery } from '../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js';
import { readTestDatabaseSettings } from '../../src/shared/config/database-config.js';
import { createBackendComposition } from '../../src/shared/composition.js';
import { nextCivilDay } from '../../src/modules/world-time/domain/calendar.js';

const selectedClubId = 'fixture-club-northvale';
const isGitHubActions = process.env.GITHUB_ACTIONS === 'true';
const expectedQaPort = Number(process.env.WORLD_TIME_EXPECTED_PORT ?? (isGitHubActions ? '5432' : '5433'));
const expectedQaCluster = process.env.WORLD_TIME_EXPECTED_CLUSTER ??
  (isGitHubActions ? null : '7719575185206327136');
const settings = readTestDatabaseSettings();
const url = new URL(settings.migratorUrl);
if (url.hostname !== '127.0.0.1' || Number(url.port) !== expectedQaPort ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_migrator')
  throw new Error(`AI revenue probe requires isolated QA port ${expectedQaPort}`);
const admin = createPostgresPool(settings.migratorUrl, 2);
const composition = createBackendComposition('test');
let accountId: string | null = null;
let saveId: string | null = null;
let copyId: string | null = null;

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
      const post = await admin.query<{ accounts: number; saves: number; copies: number }>(
        `SELECT (SELECT count(*)::int FROM accounts) accounts,
          (SELECT count(*)::int FROM saves) saves,
          (SELECT count(*)::int FROM save_recovery_copies) copies`);
      expect(post.rows[0]).toEqual({ accounts: 0, saves: 0, copies: 0 });
    }
  } finally {
    await composition.close();
    await admin.end();
  }
});

it('records one exact AI receivable per club, keeps controlled sources, and copies the detail', async () => {
  await verifyDatabaseIdentity(admin, 'test', 'futebas_migrator');
  const identity = await admin.query<{ port: number; cluster: string; owner: string; marker: string }>(
    `SELECT inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
       pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
       FROM pg_database WHERE datname=current_database()`);
  expect(identity.rows[0]).toMatchObject({ port: expectedQaPort,
    owner: 'futebas_migrator', marker: 'futebas:task-004:test' });
  if (expectedQaCluster) expect(identity.rows[0]?.cluster).toBe(expectedQaCluster);
  const pre = await admin.query<{ accounts: number; saves: number; copies: number; migrations: number }>(
    `SELECT (SELECT count(*)::int FROM accounts) accounts,
      (SELECT count(*)::int FROM saves) saves,
      (SELECT count(*)::int FROM save_recovery_copies) copies,
      (SELECT count(*)::int FROM schema_migrations) migrations`);
  expect(pre.rows[0]).toEqual({ accounts: 0, saves: 0, copies: 0, migrations: 50 });
  const catalog = await admin.query<{ source_sha256: string; players: number }>(
    `SELECT c.source_sha256,
       (SELECT count(*)::int FROM catalog_players p WHERE p.source_sha256=c.source_sha256) players
       FROM catalog_clubs c WHERE c.id=$1 ORDER BY c.source_order LIMIT 1`, [selectedClubId]);
  expect(catalog.rows[0]).toBeDefined();
  expect(catalog.rows[0]?.players).toBeGreaterThan(0);
  const login = `qa_revenue_${randomUUID().replaceAll('-', '')}`;
  await composition.authApplication.createInitialAccount(login, `${randomBytes(24).toString('base64url')}A7!`);
  accountId = (await admin.query<{ account_id: string }>(
    'SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0]?.account_id ?? null;
  expect(accountId).not.toBeNull();
  const created = await composition.savesApplication.create(accountId!, randomUUID(), {
    managerName: 'QA revenue first day', catalogVersion: catalog.rows[0]!.source_sha256,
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
  const requested = await composition.worldAdvance.request(context, randomUUID(), BigInt(shortDue.revision));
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
  const rows = await admin.query<{
    groups: number; details: number; parent_total: string; detail_total: string;
    controlled: number; ledger_total: string;
  }>(`SELECT
    (SELECT count(*)::int FROM save_finance_ai_revenue_groups WHERE account_id=$1 AND save_id=$2) groups,
    (SELECT count(*)::int FROM save_finance_ai_revenue_details WHERE account_id=$1 AND save_id=$2) details,
    (SELECT coalesce(sum(expected_amount_cents),0)::text FROM save_finance_ai_revenue_groups
      WHERE account_id=$1 AND save_id=$2) parent_total,
    (SELECT coalesce(sum(amount_cents),0)::text FROM save_finance_ai_revenue_details
      WHERE account_id=$1 AND save_id=$2) detail_total,
    (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
      AND club_id=$3 AND source_type IN ('tv.initial-catalog','sponsor.initial-catalog')) controlled,
    (SELECT coalesce(sum(amount_cents),0)::text FROM save_finance_entries
      WHERE account_id=$1 AND save_id=$2) ledger_total`,
  [context.accountId, context.saveId, selectedClubId]);
  expect(rows.rows[0]).toMatchObject({ groups: 3325, details: 9975, controlled: 3, ledger_total: '0' });
  expect(rows.rows[0]?.parent_total).toBe(rows.rows[0]?.detail_total);
  const group = await admin.query<{ group_obligation_id: string; club_id: string; expected_amount_cents: string }>(
    `SELECT group_obligation_id,club_id,expected_amount_cents::text
     FROM save_finance_ai_revenue_groups WHERE account_id=$1 AND save_id=$2
     ORDER BY club_id LIMIT 1`, [context.accountId, context.saveId]);
  const header = group.rows[0]!;
  const page1 = await composition.financeApplication.aiRevenueDetails(
    context, header.club_id, header.group_obligation_id, 1, 2);
  const page2 = await composition.financeApplication.aiRevenueDetails(
    context, header.club_id, header.group_obligation_id, 2, 2);
  expect(page1?.total).toBe(3);
  expect(page1?.details).toHaveLength(2);
  expect(page2?.details).toHaveLength(1);
  expect([...page1!.details, ...page2!.details].reduce((sum, row) => sum + BigInt(row.amountCents), 0n).toString())
    .toBe(header.expected_amount_cents);
  const recovery = new PostgresSaveRecovery(admin);
  const copy = await recovery.copy(context.saveId, `qa-revenue-${randomUUID()}`);
  copyId = copy.id;
  expect(copy.usable, JSON.stringify(copy.diagnostics)).toBe(true);
  console.error('AI_REVENUE_FIRST_DAY ' + JSON.stringify({ before: before.worldDate,
    after: after.worldDate, rows: rows.rows[0], sampleGroup: header.group_obligation_id,
    detailPageCounts: [page1?.details.length, page2?.details.length], recoveryUsable: copy.usable }));
}, 180_000);

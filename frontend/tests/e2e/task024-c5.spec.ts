import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Pool } from 'pg';
import { createPostgresPool } from '../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js';
import { readTestDatabaseSettings } from '../../../backend/src/shared/config/database-config.js';
import { verifyDatabaseIdentity } from '../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js';
import { createAuthApplication } from '../../../backend/src/modules/auth/application/index.js';
import { PostgresAuthStore } from '../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js';
import { createNodeAuthCrypto, nodePasswordHasher } from '../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js';
import { redirectLegacyApiRequestsForPage } from './test-urls.js';

const officialQaCluster = '7719575185206327136';
const evidence = resolve('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/e2-normal-flow');
let admin: Pool;
let accountId: string | null = null;
let loginAttemptHash: string | null = null;

test.beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  const target = new URL(settings.migratorUrl);
  if (target.hostname !== '127.0.0.1' || target.port !== '5433' ||
      target.pathname !== '/gestor_futebol_test' || target.username !== 'futebas_migrator') {
    throw new Error('C5 E2E requires isolated QA 5433');
  }
  admin = createPostgresPool(settings.migratorUrl, 2);
  await verifyDatabaseIdentity(admin, 'test', 'futebas_migrator');
  const { rows: [id] } = await admin.query(`SELECT inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (id.port !== 5433 || id.cluster !== officialQaCluster ||
      id.owner !== 'futebas_migrator' || id.marker !== 'futebas:task-004:test') {
    throw new Error('C5 E2E QA identity mismatch');
  }
  await mkdir(evidence, { recursive: true });
});

test.afterAll(async () => {
  try {
    if (accountId) {
      await verifyDatabaseIdentity(admin, 'test', 'futebas_migrator');
      await expect.poll(async () => (await admin.query<{active:number}>(`
        SELECT count(*)::int active FROM save_world_advance_jobs
        WHERE account_id=$1 AND status IN ('accepted','running','recoverable')`,
      [accountId])).rows[0]?.active ?? 0, { timeout: 60_000, intervals: [250, 500, 1_000] }).toBe(0);
      if (loginAttemptHash) await admin.query('DELETE FROM auth_login_attempts WHERE key_hash=$1', [loginAttemptHash]);
      await admin.query('DELETE FROM accounts WHERE id=$1', [accountId]);
    }
  } finally {
    await admin?.end();
  }
});

test('TASK-024 C5: Continuar real grava pagamentos e extrato reconciliado', async ({ page }) => {
  test.setTimeout(180_000);
  await redirectLegacyApiRequestsForPage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const settings = readTestDatabaseSettings();
  const login = `c5_e2e_${randomUUID().replaceAll('-', '')}`;
  const password = `${randomBytes(24).toString('base64url')}A7!`;
  loginAttemptHash = createNodeAuthCrypto(settings.runtimeUrl).hashAttemptKey(login, '127.0.0.1');
  const auth = createAuthApplication(new PostgresAuthStore(admin), nodePasswordHasher,
    createNodeAuthCrypto(settings.runtimeUrl),
    { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 });
  await auth.createInitialAccount(login, password);
  accountId = (await admin.query<{account_id:string}>(
    'SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0]?.account_id ?? null;
  expect(accountId).not.toBeNull();

  await page.goto('/login');
  await page.getByLabel('Login').fill(login);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Meus jogos' })).toBeVisible();
  await page.locator('.slot-empty').filter({ hasText: 'Vaga 1' }).getByRole('button', { name: 'Novo jogo' }).click();
  await page.getByLabel('Nome do gestor').fill('QA C5');
  await page.getByRole('combobox', { name: 'País', exact: true }).fill('Testland');
  await page.getByRole('option', { name: 'Testland', exact: true }).click();
  await page.getByRole('combobox', { name: 'Divisão', exact: true }).fill('Annual Test League');
  await page.getByRole('option', { name: 'Annual Test League', exact: true }).click();
  await page.getByLabel('Buscar clube').fill('Northvale');
  await page.getByRole('button', { name: /Northvale FC/ }).click();
  await page.getByRole('button', { name: 'Iniciar jogo' }).click();
  await expect(page).toHaveURL(/\/career\/[0-9a-f-]+$/, { timeout: 60_000 });
  const saveId = page.url().split('/').at(-1)!;
  const before = (await admin.query<{world_date:string,revision:string}>(
    'SELECT world_date::text,revision::text FROM saves WHERE account_id=$1 AND id=$2',
    [accountId, saveId])).rows[0]!;
  let currentDate = before.world_date;
  const lastJanuaryDay = '2027-01-31';
  while (currentDate < lastJanuaryDay) {
    const expectedDate = new Date(`${currentDate}T00:00:00.000Z`);
    expectedDate.setUTCDate(expectedDate.getUTCDate() + 1);
    const nextDate = expectedDate.toISOString().slice(0, 10);
    const advance = page.getByRole('button', { name: 'Avançar um dia', exact: true });
    await expect(advance).toBeEnabled();
    await advance.click();
    await expect.poll(async () => (await admin.query<{world_date:string,status:string}>(`
      SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
        SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
        ORDER BY created_at DESC LIMIT 1
      ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0],
    { timeout: 120_000, intervals: [250, 500, 1_000] }).toEqual({ world_date: nextDate, status: 'completed' });
    currentDate = nextDate;
  }
  const after = (await admin.query<{world_date:string,revision:string}>(
    'SELECT world_date::text,revision::text FROM saves WHERE account_id=$1 AND id=$2',
    [accountId, saveId])).rows[0]!;
  expect(after.world_date).toBe(lastJanuaryDay);
  expect(BigInt(after.revision) > BigInt(before.revision)).toBe(true);

  const { rows: [ledger] } = await admin.query<{payments:number,entries:number,balance:string}>(`
    SELECT count(DISTINCT t.transaction_id)::int payments,count(e.entry_number)::int entries,
      coalesce(sum(e.amount_cents),0)::text balance
    FROM save_finance_transactions t JOIN save_finance_entries e
      ON e.account_id=t.account_id AND e.save_id=t.save_id AND e.transaction_id=t.transaction_id
    WHERE t.account_id=$1 AND t.save_id=$2 AND t.source_type='finance.obligation-settlement'`,
  [accountId, saveId]);
  expect(ledger.payments).toBeGreaterThan(0);
  expect(ledger.entries).toBe(ledger.payments * 2);
  expect(ledger.balance).toBe('0');
  const { rows: [origin] } = await admin.query<{beneficiary_name:string,amount_cents:string,entry_cents:string}>(`
    SELECT o.beneficiary_name,o.amount_cents::text,e.amount_cents::text entry_cents
    FROM save_finance_obligations o JOIN save_finance_entries e
      ON e.account_id=o.account_id AND e.save_id=o.save_id
      AND e.transaction_id=o.settlement_transaction_id AND e.club_id=o.club_id AND e.account_code='cash'
    WHERE o.account_id=$1 AND o.save_id=$2 AND o.club_id='fixture-club-northvale'
      AND o.state='settled' AND o.category='salario_jogadores'
    ORDER BY o.beneficiary_sort_key,o.obligation_id LIMIT 1`, [accountId, saveId]);
  expect(origin).toBeDefined();
  const { rows: [audit] } = await admin.query<{receipts:number,events:number,outbox:number}>(`
    SELECT (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type LIKE 'finance.%') receipts,
      (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2 AND event_type LIKE 'finance.%') events,
      (SELECT count(*)::int FROM event_outbox ob JOIN events ev ON ev.account_id=ob.account_id AND ev.save_id=ob.save_id AND ev.event_id=ob.event_id
        WHERE ev.account_id=$1 AND ev.save_id=$2 AND ev.event_type LIKE 'finance.%') outbox`, [accountId, saveId]);
  expect(audit.receipts).toBeGreaterThan(0);
  expect(audit.events).toBeGreaterThan(0);
  expect(audit.outbox).toBe(audit.events);

  await page.locator('[data-panel-id="finances"]').click();
  await expect(page.getByRole('heading', { name: 'Financeiro', exact: true })).toBeVisible();
  await expect(page.locator('.finance-ledger article').first()).toBeVisible();
  expect(origin.entry_cents).toBe(`-${origin.amount_cents}`);
  const amount = BigInt(origin.amount_cents);
  const displayed = `−R$\u00a0${new Intl.NumberFormat('pt-BR').format(amount / 100n)},${String(amount % 100n).padStart(2, '0')}`;
  await expect(page.locator('.finance-ledger')).toContainText(displayed);
  await expect(page.locator('.finance-ledger')).toContainText('Salários dos jogadores');
  await page.screenshot({ path: resolve(evidence, 'c5-extrato-desktop.png'), fullPage: true });
});

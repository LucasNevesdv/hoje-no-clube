import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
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
import { formatDivisionDisplayName } from '../../../backend/src/modules/catalog/domain/display-names.js';

const expectedQaPort = Number(process.env.WORLD_TIME_EXPECTED_PORT ?? '5433');
const expectedQaCluster = process.env.WORLD_TIME_EXPECTED_CLUSTER ?? '7719575185206327136';
const officialCatalogSha = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const calendarType = process.env.WORLD_TIME_CALENDAR_TYPE ?? 'annual';
if (calendarType !== 'annual' && calendarType !== 'crossed') throw new Error('WORLD_TIME_CALENDAR_TYPE must be annual or crossed');
const evidence = resolve('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/e2-normal-flow');
let admin: Pool;
let accountId: string | null = null;
let loginAttemptHash: string | null = null;

test.describe('TASK-024 official catalog browser flow', () => {
test.skip(process.env.E2E_USE_OFFICIAL_CATALOG !== '1', 'Requires E2E_USE_OFFICIAL_CATALOG=1; fixture mode is not official-catalog evidence.');

test.beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  const target = new URL(settings.migratorUrl);
  if (target.hostname !== '127.0.0.1' || Number(target.port) !== expectedQaPort ||
      target.pathname !== '/gestor_futebol_test' || target.username !== 'futebas_migrator') {
    throw new Error(`C5 E2E requires isolated QA on configured port ${expectedQaPort}`);
  }
  admin = createPostgresPool(settings.migratorUrl, 2);
  await verifyDatabaseIdentity(admin, 'test', 'futebas_migrator');
  const { rows: [id] } = await admin.query(`SELECT inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (Number(id.port) !== expectedQaPort || id.cluster !== expectedQaCluster ||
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

test('TASK-024 C5: official calendar click-to-usable-day timing', async ({ page, browser }) => {
  test.setTimeout(900_000);
  await redirectLegacyApiRequestsForPage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const runId = `${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}-${randomUUID().slice(0, 8)}`;
  const runEvidence = resolve(evidence, runId);
  await mkdir(runEvidence, { recursive: true });
  page.setDefaultTimeout(15_000);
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

  const { rows: [officialClubRow] } = await admin.query<{country_name:string;division_name:string;club_name:string;club_id:string;calendar_date:string;calendar_type:string}>(`
    WITH v AS (SELECT max(projection_version) projection_version FROM catalog_world_base_versions WHERE source_sha256=$1)
    SELECT country.name country_name,division.name division_name,club.name club_name,club.id club_id,
      calendar.world_date::text calendar_date,calendar.calendar_type
    FROM catalog_world_calendar_templates calendar
    JOIN v ON v.projection_version=calendar.projection_version
    JOIN catalog_divisions division ON division.source_sha256=calendar.source_sha256 AND division.id=calendar.division_id
    JOIN catalog_countries country ON country.source_sha256=division.source_sha256 AND country.id=division.country_id
    JOIN catalog_clubs club ON club.source_sha256=division.source_sha256 AND club.division_id=division.id
      AND club.country_id=division.country_id
    WHERE calendar.source_sha256=$1 AND calendar.calendar_type=$2 AND calendar.is_default
      AND calendar.temporal_state IN ('upcoming','in_progress')
      AND NOT EXISTS (SELECT 1 FROM catalog_world_match_templates m
        WHERE m.source_sha256=calendar.source_sha256 AND m.projection_version=calendar.projection_version
          AND m.world_date=calendar.world_date AND (m.home_club_id=club.id OR m.away_club_id=club.id)
          AND m.match_date>=calendar.world_date
          AND m.match_date<(date_trunc('month',calendar.world_date)+interval '2 months 3 days')::date)
    ORDER BY country.name,division.source_order,club.source_order,calendar.world_date LIMIT 1`, [officialCatalogSha, calendarType]);
  const officialClub = officialClubRow ? {
    ...officialClubRow,
    division_name: formatDivisionDisplayName(officialClubRow.division_name)
  } : undefined;
  expect(officialClub, `official ${calendarType} calendar/club must exist`).toBeDefined();
  if (!officialClub) throw new Error(`No official ${calendarType} calendar/club was found for the browser flow.`);

  const initialWorldTime: { method: string; url: string; requestStartedAtMs: number; responseAtMs?: number;
    responseMs?: number; status?: number; failedAtMs?: number; failure?: string | null }[] = [];
  const initialRequestAt = new WeakMap<import('@playwright/test').Request, number>();
  let captureInitialWorldTime = false;
  page.on('request', request => {
    const url = new URL(request.url());
    if (!captureInitialWorldTime || request.method() !== 'GET' || !/\/saves\/[^/]+\/world-time$/.test(url.pathname) || initialWorldTime.length > 0) return;
    const requestStartedAtMs = performance.now();
    initialRequestAt.set(request, requestStartedAtMs);
    initialWorldTime.push({ method: request.method(), url: url.pathname, requestStartedAtMs });
  });
  page.on('response', response => {
    const requestStartedAtMs = initialRequestAt.get(response.request());
    if (requestStartedAtMs === undefined) return;
    const record = initialWorldTime[0];
    if (!record) return;
    const responseAtMs = performance.now();
    Object.assign(record, { responseAtMs, responseMs: responseAtMs - requestStartedAtMs, status: response.status() });
  });
  page.on('requestfailed', request => {
    const requestStartedAtMs = initialRequestAt.get(request);
    if (requestStartedAtMs === undefined) return;
    const record = initialWorldTime[0];
    if (!record) return;
    Object.assign(record, { failedAtMs: performance.now(), failure: request.failure()?.errorText ?? null });
  });

  await page.goto('/login');
  await page.getByLabel('Login').fill(login);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Meus jogos' })).toBeVisible();
  await page.locator('.slot-empty').filter({ hasText: 'Vaga 1' }).getByRole('button', { name: 'Novo jogo' }).click();
  await page.getByLabel('Nome do gestor').fill('QA C5');
  await page.getByRole('combobox', { name: 'País', exact: true }).fill(officialClub.country_name);
  await page.getByRole('option', { name: officialClub.country_name, exact: true }).click();
  await page.getByRole('combobox', { name: 'Divisão', exact: true }).fill(officialClub.division_name);
  await page.getByRole('option', { name: officialClub.division_name, exact: true }).click();
  await page.getByLabel('Buscar clube').fill(officialClub.club_name);
  await page.getByRole('button', { name: officialClub.club_name, exact: true }).click();
  captureInitialWorldTime = true;
  let careerNavigationStartedAt: number | null = null;
  let careerRouteReadyAt: number | null = null;
  let saveId: string | null = null;
  let careerReadyToCalendarUiMs: number | null = null;
  let calendarReadinessError: string | null = null;
  try {
    careerNavigationStartedAt = performance.now();
    await page.getByRole('button', { name: 'Iniciar jogo' }).click();
    await expect(page).toHaveURL(/\/career\/[0-9a-f-]+$/, { timeout: 60_000 });
    careerRouteReadyAt = performance.now();
    saveId = page.url().split('/').at(-1)!;
    const deadline = performance.now() + 30_000;
    const remaining = () => Math.max(1, deadline - performance.now());
    await expect(page.getByRole('heading', { name: 'Calendário da carreira' })).toBeVisible({ timeout: remaining() });
    await expect(page.getByText(/^Próximo dia a processar:/)).toBeVisible({ timeout: remaining() });
    await expect(page.getByRole('button', { name: 'Avançar um dia', exact: true })).toBeEnabled({ timeout: remaining() });
    careerReadyToCalendarUiMs = performance.now() - careerRouteReadyAt;
  } catch (error) {
    calendarReadinessError = String(error);
  } finally {
    await writeFile(resolve(runEvidence, 'initial-calendar-readiness.json'), JSON.stringify({
      runId, calendar: calendarType, saveId, careerNavigationStartedAt,
      careerRouteReadyAt, careerReadyToCalendarUiMs, calendarReadinessError,
      initialWorldTimeRequest: initialWorldTime[0] ?? null,
      measuredAt: new Date().toISOString()
    }, null, 2));
  }
  if (calendarReadinessError) throw new Error(`Initial career calendar did not become usable: ${calendarReadinessError}`);
  if (process.env.E2E_C5_READINESS_ONLY === '1') return;
  if (!saveId) throw new Error('Career route did not provide a save ID after readiness succeeded.');
  const before = (await admin.query<{world_date:string,revision:string,club_id:string}>(
    'SELECT world_date::text,revision::text,club_id FROM saves WHERE account_id=$1 AND id=$2',
    [accountId, saveId])).rows[0]!;
  expect(before.world_date).toBe(officialClub.calendar_date);
  let currentDate = before.world_date;
  const monthEndDate = new Date(`${before.world_date.slice(0, 7)}-01T00:00:00.000Z`);
  monthEndDate.setUTCMonth(monthEndDate.getUTCMonth() + 1, 0);
  const monthEnd = monthEndDate.toISOString().slice(0, 10);
  const timings: Array<{ from: string; to: string; phase: string; status: string;
    clickToFirstDurableCompletedMs: number | null; clickToUsableUiMs: number; elapsedMs: number }> = [];
  const financeResponses: Array<Promise<{ path: string; query: string; status: number; bodyKeys: string[];
    financeKeys: string[]; entryCount: number | null }>> = [];
  const financeRequestFailures: Array<{ path: string; error: string | null }> = [];
  const pageErrors: string[] = [];
  const continueResponses: Array<Promise<Record<string, unknown>>> = [];
  const continueRequestFailures: Array<{ error: string | null }> = [];
  const continueRequests: Array<{ expectedRevision: string | null; idempotencyKey: string | null }> = [];
  const continueHttpTraces: Array<Promise<{
    expectedRevision: string | null;
    idempotencyKey: string | null;
    status: number;
    response: string;
  }>> = [];
  page.on('pageerror', error => pageErrors.push(error.message.slice(0, 500)));
  page.on('request', request => {
    const url = new URL(request.url());
    if (request.method() !== 'POST' || !/\/saves\/[^/]+\/world-time\/continue$/.test(url.pathname)) return;
    let expectedRevision: string | null = null;
    try {
      const body = JSON.parse(request.postData() ?? 'null') as { expectedRevision?: unknown } | null;
      if (typeof body?.expectedRevision === 'string') expectedRevision = body.expectedRevision;
    } catch { /* Keep null in diagnostics when the request body is malformed. */ }
    continueRequests.push({ expectedRevision, idempotencyKey: request.headers()['idempotency-key'] ?? null });
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.request().method() === 'POST' && /\/saves\/[^/]+\/world-time\/continue$/.test(url.pathname)) {
      continueResponses.push((async () => {
        try { return { status: response.status(), body: await response.text() }; }
        catch (error) { return { status: response.status(), bodyReadError: String(error) }; }
      })());
      continueHttpTraces.push((async () => {
        const request = response.request();
        let expectedRevision: string | null = null;
        try {
          const body = JSON.parse(request.postData() ?? 'null') as { expectedRevision?: unknown } | null;
          if (typeof body?.expectedRevision === 'string') expectedRevision = body.expectedRevision;
        } catch { /* Preserve a null revision in diagnostics when the request is malformed. */ }
        return {
          expectedRevision,
          idempotencyKey: request.headers()['idempotency-key'] ?? null,
          status: response.status(),
          response: await response.text().catch(error => `READ_ERROR: ${String(error)}`)
        };
      })());
    }
    if (/\/saves\/[^/]+\/finance\//.test(url.pathname)) financeResponses.push((async () => {
      let body: unknown;
      try { body = await response.json(); } catch { body = null; }
      const record = typeof body === 'object' && body !== null ? body as Record<string, unknown> : {};
      const finance = typeof record.finance === 'object' && record.finance !== null
        ? record.finance as Record<string, unknown> : {};
      return { path: url.pathname, query: url.search, status: response.status(), bodyKeys: Object.keys(record),
        financeKeys: Object.keys(finance), entryCount: Array.isArray(finance.entries) ? finance.entries.length : null };
    })());
  });
  page.on('requestfailed', request => {
    const pathname = new URL(request.url()).pathname;
    if (request.method() === 'POST' && /\/saves\/[^/]+\/world-time\/continue$/.test(pathname))
      continueRequestFailures.push({ error: request.failure()?.errorText ?? null });
    if (/\/saves\/[^/]+\/finance\//.test(pathname))
      financeRequestFailures.push({ path: pathname, error: request.failure()?.errorText ?? null });
  });
  const captureContinueFailure = async (from: string, to: string, assertion: unknown) => {
    const persisted = await admin.query(`
      SELECT s.world_date::text,s.revision::text,s.lifecycle_state,
        s.club_id,s.current_club_id,
        j.id::text AS job_id,j.status AS job_status,j.requested_revision::text,
        j.origin_date::text,j.target_date::text,j.cursor_date::text,
        j.processing_date::text,j.failure_code AS job_failure_code,j.steps,
        j.created_at::text AS job_created_at,j.updated_at::text AS job_updated_at
      FROM saves s LEFT JOIN LATERAL (
        SELECT * FROM save_world_advance_jobs
         WHERE account_id=s.account_id AND save_id=s.id
         ORDER BY created_at DESC,id DESC LIMIT 1
      ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId,saveId])
      .then(result => result.rows[0] ?? null)
      .catch(error => ({ queryError: String(error) }));
    const uiErrors = await page.getByRole('alert').allTextContents().catch(error => [`READ_ERROR: ${String(error)}`]);
    const uiStatuses = await page.getByRole('status').allTextContents().catch(error => [`READ_ERROR: ${String(error)}`]);
    await writeFile(resolve(runEvidence, 'continue-assertion-failure.json'), JSON.stringify({
      runId, at: new Date().toISOString(), from, to, assertion: String(assertion),
      continueRequests, continueResponses: await Promise.all(continueResponses), continueRequestFailures,
      uiErrors, uiStatuses, persisted
    }, null, 2));
  };
  const extractCheckpoint = async (step: string, extra: Record<string, unknown> = {}) => {
    const responses = await Promise.all(financeResponses);
    await writeFile(resolve(runEvidence, 'finance-extract-checkpoints.json'), JSON.stringify({
      runId, calendar: calendarType, step, at: new Date().toISOString(),
      financeResponses: responses, financeRequestFailures, pageErrors, ...extra
    }, null, 2));
  };
  const persistTiming = async (row: Omit<(typeof timings)[number], 'elapsedMs'>) => {
    const elapsedMs = row.clickToUsableUiMs;
    timings.push({ ...row, elapsedMs: Math.round(elapsedMs * 100) / 100 });
    await writeFile(resolve(runEvidence, 'per-day-click-to-ui.json'), JSON.stringify({
      runId, measuredAt: new Date().toISOString(), calendar: calendarType, saveId,
      source: 'official catalog via UI, Playwright browser + PostgreSQL QA', limitMs: 10_000, timings
    }, null, 2));
  };
  while (currentDate < monthEnd) {
    const expectedDate = new Date(`${currentDate}T00:00:00.000Z`);
    expectedDate.setUTCDate(expectedDate.getUTCDate() + 1);
    const nextDate = expectedDate.toISOString().slice(0, 10);
    const advance = page.getByRole('button', { name: 'Avançar um dia', exact: true });
    await expect(advance).toBeEnabled();
    const startedAt = performance.now();
    await advance.click();
    if (currentDate === before.world_date) {
      try {
        await expect(page.getByRole('progressbar', { name: /Processamento do dia/ })).toBeVisible();
        await page.screenshot({ path: resolve(runEvidence, 'progress-desktop.png'), fullPage: true });
      await expect(page.getByRole('status').filter({ hasText: /Avançando para/ })).toBeVisible();
      } catch (error) {
        await captureContinueFailure(currentDate,nextDate,error);
        throw error;
      }
    }
    let firstDurableCompletedAt: number | null = null;
    await expect.poll(async () => {
      const observed = (await admin.query<{world_date:string,status:string}>(`
      SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
        SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
        ORDER BY created_at DESC LIMIT 1
      ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
      if (observed?.world_date === nextDate && observed.status === 'completed' && firstDurableCompletedAt === null)
        firstDurableCompletedAt = performance.now();
      return observed;
    }, { timeout: 120_000, intervals: [250, 500, 1_000] }).toEqual({ world_date: nextDate, status: 'completed' });
    await expect(page.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
    const displayNext = new Date(`${nextDate}T00:00:00.000Z`);
    displayNext.setUTCDate(displayNext.getUTCDate() + 1);
    const nextDisplayedDate = `${String(displayNext.getUTCDate()).padStart(2, '0')}/${String(displayNext.getUTCMonth() + 1).padStart(2, '0')}/${displayNext.getUTCFullYear()}`;
    await expect(page.getByText(`Próximo dia a processar: ${nextDisplayedDate}`, { exact: true })).toBeVisible();
    await expect(page.locator('.finance-preview')).toContainText('Líquido do mês');
    const usableAt = performance.now();
    const elapsedMs = usableAt - startedAt;
    await persistTiming({ from: currentDate, to: nextDate, phase: nextDate === monthEnd ? 'month_end_1' : 'daily',
      status: 'completed_and_ui_refreshed',
      clickToFirstDurableCompletedMs: firstDurableCompletedAt === null ? null : firstDurableCompletedAt - startedAt,
      clickToUsableUiMs: elapsedMs });
    expect(elapsedMs, `advance ${currentDate}→${nextDate} exceeded 10 s to usable UI`).toBeLessThanOrEqual(10_000);
    currentDate = nextDate;
  }
  const rolloverStartedAt = performance.now();
  const rolloverDate = new Date(`${monthEnd}T00:00:00.000Z`);
  rolloverDate.setUTCDate(rolloverDate.getUTCDate() + 1);
  const firstDayNextMonth = rolloverDate.toISOString().slice(0, 10);
  await page.getByRole('button', { name: 'Avançar um dia', exact: true }).click();
  let firstRolloverDurableAt: number | null = null;
  await expect.poll(async () => {
    const observed = (await admin.query<{world_date:string,status:string}>(`
    SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
      SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
      ORDER BY created_at DESC LIMIT 1
    ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
    if (observed?.world_date === firstDayNextMonth && observed.status === 'completed' && firstRolloverDurableAt === null)
      firstRolloverDurableAt = performance.now();
    return observed;
  }, { timeout: 120_000, intervals: [250, 500, 1_000] }).toEqual({ world_date: firstDayNextMonth, status: 'completed' });
  await expect(page.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
  const afterRolloverDisplay = new Date(`${firstDayNextMonth}T00:00:00.000Z`);
  afterRolloverDisplay.setUTCDate(afterRolloverDisplay.getUTCDate() + 1);
  const nextDateText = `${String(afterRolloverDisplay.getUTCDate()).padStart(2, '0')}/${String(afterRolloverDisplay.getUTCMonth() + 1).padStart(2, '0')}/${afterRolloverDisplay.getUTCFullYear()}`;
  await expect(page.getByText(`Próximo dia a processar: ${nextDateText}`, { exact: true })).toBeVisible();
  await expect(page.locator('.finance-preview')).toContainText('Líquido do mês');
  const rolloverMs = performance.now() - rolloverStartedAt;
  await persistTiming({ from: monthEnd, to: firstDayNextMonth, phase: 'rollover_1', status: 'completed_and_ui_refreshed',
    clickToFirstDurableCompletedMs: firstRolloverDurableAt === null ? null : firstRolloverDurableAt - rolloverStartedAt,
    clickToUsableUiMs: rolloverMs });
  expect(rolloverMs, 'month rollover 31/01→01/02 exceeded 10 s to usable UI').toBeLessThanOrEqual(10_000);
  currentDate = firstDayNextMonth;
  const secondMonthEndValue = new Date(`${firstDayNextMonth.slice(0, 7)}-01T00:00:00.000Z`);
  secondMonthEndValue.setUTCMonth(secondMonthEndValue.getUTCMonth() + 1, 0);
  const secondMonthEnd = secondMonthEndValue.toISOString().slice(0, 10);
  while (currentDate < secondMonthEnd) {
    const expected = new Date(`${currentDate}T00:00:00.000Z`);
    expected.setUTCDate(expected.getUTCDate() + 1);
    const target = expected.toISOString().slice(0, 10);
    const startedAt = performance.now();
    await page.getByRole('button', { name: 'Avançar um dia', exact: true }).click();
    let firstDurableCompletedAt: number | null = null;
    await expect.poll(async () => {
      const observed = (await admin.query<{world_date:string,status:string}>(`
      SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
        SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
        ORDER BY created_at DESC LIMIT 1
      ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
      if (observed?.world_date === target && observed.status === 'completed' && firstDurableCompletedAt === null)
        firstDurableCompletedAt = performance.now();
      return observed;
    }, { timeout: 120_000, intervals: [250, 500, 1_000] }).toEqual({ world_date: target, status: 'completed' });
    await expect(page.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
    const displayDate = new Date(`${target}T00:00:00.000Z`);
    displayDate.setUTCDate(displayDate.getUTCDate() + 1);
    const displayed = `${String(displayDate.getUTCDate()).padStart(2, '0')}/${String(displayDate.getUTCMonth() + 1).padStart(2, '0')}/${displayDate.getUTCFullYear()}`;
    await expect(page.getByText(`Próximo dia a processar: ${displayed}`, { exact: true })).toBeVisible();
    await expect(page.locator('.finance-preview')).toContainText('Líquido do mês');
    const elapsedMs = performance.now() - startedAt;
    await persistTiming({ from: currentDate, to: target, phase: target === secondMonthEnd ? 'month_end_2' : 'daily',
      status: 'completed_and_ui_refreshed',
      clickToFirstDurableCompletedMs: firstDurableCompletedAt === null ? null : firstDurableCompletedAt - startedAt,
      clickToUsableUiMs: elapsedMs });
    expect(elapsedMs, `advance ${currentDate}→${target} exceeded 10 s to usable UI`).toBeLessThanOrEqual(10_000);
    currentDate = target;
  }
  const secondRolloverStartedAt = performance.now();
  const secondRolloverValue = new Date(`${secondMonthEnd}T00:00:00.000Z`);
  secondRolloverValue.setUTCDate(secondRolloverValue.getUTCDate() + 1);
  const secondRollover = secondRolloverValue.toISOString().slice(0, 10);
  let secondRolloverDurableAt: number | null = null;
  await page.getByRole('button', { name: 'Avançar um dia', exact: true }).click();
  await expect.poll(async () => {
    const observed = (await admin.query<{world_date:string,status:string}>(`
    SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
      SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
      ORDER BY created_at DESC LIMIT 1
    ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
    if (observed?.world_date === secondRollover && observed.status === 'completed' && secondRolloverDurableAt === null)
      secondRolloverDurableAt = performance.now();
    return observed;
  }, { timeout: 120_000, intervals: [250, 500, 1_000] }).toEqual({ world_date: secondRollover, status: 'completed' });
  await expect(page.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
  const nextAfterSecondRollover = new Date(`${secondRollover}T00:00:00.000Z`);
  nextAfterSecondRollover.setUTCDate(nextAfterSecondRollover.getUTCDate() + 1);
  const nextAfterSecondRolloverText = `${String(nextAfterSecondRollover.getUTCDate()).padStart(2, '0')}/${String(nextAfterSecondRollover.getUTCMonth() + 1).padStart(2, '0')}/${nextAfterSecondRollover.getUTCFullYear()}`;
  await expect(page.getByText(`Próximo dia a processar: ${nextAfterSecondRolloverText}`, { exact: true })).toBeVisible();
  await expect(page.locator('.finance-preview')).toContainText('Líquido do mês');
  const secondRolloverMs = performance.now() - secondRolloverStartedAt;
  await persistTiming({ from: secondMonthEnd, to: secondRollover, phase: 'rollover_2', status: 'completed_and_ui_refreshed',
    clickToFirstDurableCompletedMs: secondRolloverDurableAt === null ? null : secondRolloverDurableAt - secondRolloverStartedAt,
    clickToUsableUiMs: secondRolloverMs });
  expect(secondRolloverMs, `month rollover ${secondMonthEnd}→${secondRollover} exceeded 10 s to usable UI`).toBeLessThanOrEqual(10_000);
  const after = (await admin.query<{world_date:string,revision:string}>(
    'SELECT world_date::text,revision::text FROM saves WHERE account_id=$1 AND id=$2',
    [accountId, saveId])).rows[0]!;
  expect(after.world_date).toBe(secondRollover);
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
  const { rows: [origin] } = await admin.query<{beneficiary_name:string,amount_cents:string,entry_cents:string,due_date:string}>(`
    SELECT o.beneficiary_name,o.amount_cents::text,e.amount_cents::text entry_cents,o.due_date::text due_date
    FROM save_finance_obligations o JOIN save_finance_entries e
      ON e.account_id=o.account_id AND e.save_id=o.save_id
      AND e.transaction_id=o.settlement_transaction_id AND e.club_id=o.club_id AND e.account_code='cash'
    WHERE o.account_id=$1 AND o.save_id=$2 AND o.club_id=$3
      AND o.state='settled' AND o.category='salario_jogadores'
    ORDER BY o.due_date DESC,o.beneficiary_sort_key,o.obligation_id LIMIT 1`, [accountId, saveId, before.club_id]);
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
  await extractCheckpoint('finance-open');
  // The career is on the first day after two completed months. Show the civil
  // year so its newly settled payroll remains visible in the statement.
  await page.getByLabel('Período', { exact: true }).selectOption('year', { timeout: 15_000 });
  await extractCheckpoint('period-year-selected');
  try {
    await page.getByRole('navigation', { name: 'Paginação do extrato' }).locator('select')
      .selectOption('50', { timeout: 15_000 });
    await extractCheckpoint('page-size-selected');
    await expect(page.locator('.finance-ledger article').first()).toBeVisible({ timeout: 15_000 });
  } catch (error) {
    await extractCheckpoint('statement-render-failed', { error: String(error),
      financialHeadingCount: await page.getByRole('heading', { name: 'Financeiro', exact: true }).count(),
      statementNavigationCount: await page.getByRole('navigation', { name: 'Paginação do extrato' }).count(),
      alerts: await page.getByRole('alert').count(), statuses: await page.getByRole('status').count() });
    throw error;
  }
  await extractCheckpoint('statement-rendered', { visibleRows: await page.locator('.finance-ledger article').count() });
  expect(origin.entry_cents).toBe(`-${origin.amount_cents}`);
  const amount = BigInt(origin.amount_cents);
  const displayed = `−R$\u00a0${new Intl.NumberFormat('pt-BR').format(amount / 100n)},${String(amount % 100n).padStart(2, '0')}`;
  await expect(page.locator('.finance-ledger article').filter({ hasText: displayed }).first()).toBeVisible({ timeout: 15_000 });
  await extractCheckpoint('selected-payment-visible', { amountCents: origin.amount_cents, dueDate: origin.due_date });
  await expect(page.locator('.finance-ledger')).toContainText('Salários dos jogadores');
  await page.screenshot({ path: resolve(runEvidence, 'finance-desktop.png'), fullPage: true });
  const appOrigin = new URL(page.url()).origin;
  const storageState = await page.context().storageState();
  const phoneContext = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1,
    isMobile: true, hasTouch: true, storageState });
  try {
    const phone = await phoneContext.newPage();
    await redirectLegacyApiRequestsForPage(phone);
    await phone.goto(`${appOrigin}/career/${saveId}`);
    await expect(phone.getByRole('heading', { name: officialClub.club_name, exact: true })).toBeVisible();
    await phone.screenshot({ path: resolve(runEvidence, 'career-mobile-landscape-844x390.png'), fullPage: true });
    const mobileAdvance = phone.getByRole('button', { name: 'Avançar um dia', exact: true });
    await expect(mobileAdvance).toBeEnabled();
    const mobileStartedAt = performance.now();
    const mobileExpectedDateValue = new Date(`${secondRollover}T00:00:00.000Z`);
    mobileExpectedDateValue.setUTCDate(mobileExpectedDateValue.getUTCDate() + 1);
    const mobileExpectedDate = mobileExpectedDateValue.toISOString().slice(0, 10);
    await mobileAdvance.tap();
    await expect(phone.getByRole('progressbar', { name: /Processamento do dia/ })).toBeVisible();
    await expect(phone.getByRole('status').filter({ hasText: /Avançando para/ })).toBeVisible();
    await phone.screenshot({ path: resolve(runEvidence, 'progress-mobile-landscape-844x390.png'), fullPage: true });
    let mobileDurableAt: number | null = null;
    await expect.poll(async () => {
      const observed = (await admin.query<{world_date:string,status:string}>(`
      SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
        SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
        ORDER BY created_at DESC LIMIT 1
      ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
      if (observed?.world_date === mobileExpectedDate && observed.status === 'completed' && mobileDurableAt === null)
        mobileDurableAt = performance.now();
      return observed;
    }, { timeout: 120_000, intervals: [250, 500, 1_000] }).toEqual({ world_date: mobileExpectedDate, status: 'completed' });
    await expect(phone.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
    const followingDateValue = new Date(`${mobileExpectedDate}T00:00:00.000Z`);
    followingDateValue.setUTCDate(followingDateValue.getUTCDate() + 1);
    const followingDate = `${String(followingDateValue.getUTCDate()).padStart(2, '0')}/${String(followingDateValue.getUTCMonth() + 1).padStart(2, '0')}/${followingDateValue.getUTCFullYear()}`;
    await expect(phone.getByText(`Próximo dia a processar: ${followingDate}`, { exact: true })).toBeVisible();
    await expect(phone.locator('.finance-preview')).toContainText('Líquido do mês');
    const mobileElapsedMs = performance.now() - mobileStartedAt;
    await persistTiming({ from: secondRollover, to: mobileExpectedDate, phase: 'mobile_touch', status: 'completed_and_ui_refreshed',
      clickToFirstDurableCompletedMs: mobileDurableAt === null ? null : mobileDurableAt - mobileStartedAt,
      clickToUsableUiMs: mobileElapsedMs });
    expect(mobileElapsedMs, `mobile advance ${secondRollover}→${mobileExpectedDate} exceeded 10 s to usable UI`).toBeLessThanOrEqual(10_000);
    await phone.locator('[data-panel-id="finances"]').tap();
    await expect(phone.getByRole('heading', { name: 'Financeiro', exact: true })).toBeVisible();
    await phone.getByLabel('Período', { exact: true }).selectOption('year');
    await expect(phone.locator('.finance-ledger article').first()).toBeVisible();
    await phone.screenshot({ path: resolve(runEvidence, 'finance-mobile-landscape-844x390.png'), fullPage: true });
  } finally { await phoneContext.close(); }
  await writeFile(resolve(runEvidence, 'per-day-click-to-ui.json'), JSON.stringify({
    runId, measuredAt: new Date().toISOString(), calendar: calendarType, catalogSha: officialCatalogSha,
    startDate: before.world_date, monthEnd, rolloverDate: firstDayNextMonth, secondMonthEnd, secondRollover,
    source: 'official catalog via UI, Playwright browser + PostgreSQL QA', limitMs: 10_000, timings
  }, null, 2));
  await writeFile(resolve(runEvidence, 'continue-http-trace.json'), JSON.stringify({
    runId, calendar: calendarType, count: continueHttpTraces.length,
    requests: await Promise.all(continueHttpTraces)
  }, null, 2));
});
});

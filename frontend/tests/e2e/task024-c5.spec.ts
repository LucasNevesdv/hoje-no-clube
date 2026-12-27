import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { Pool } from 'pg';
import { createPostgresPool } from '../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js';
import { readMigratorDatabaseUrl, readRuntimeDatabaseUrl, readTestDatabaseSettings } from '../../../backend/src/shared/config/database-config.js';
import { verifyDatabaseIdentity } from '../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js';
import { createAuthApplication } from '../../../backend/src/modules/auth/application/index.js';
import { PostgresAuthStore } from '../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js';
import { createNodeAuthCrypto, nodePasswordHasher } from '../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js';
import { redirectLegacyApiRequestsForPage } from './test-urls.js';
import { task024LimitMs } from '../helpers/task024-c5-limits.js';
import { nextDay, observeDay } from '../helpers/task024-c5-day.js';
import { formatDivisionDisplayName } from '../../../backend/src/modules/catalog/domain/display-names.js';

const expectedQaPort = Number(process.env.WORLD_TIME_EXPECTED_PORT ?? '5433');
const expectedQaCluster = process.env.WORLD_TIME_EXPECTED_CLUSTER ?? '7723584197814071980';
const databaseTarget = process.env.TASK024_C5_DATABASE_TARGET === 'development' ? 'development' : 'test';
const expectedDatabase = databaseTarget === 'development' ? 'gestor_futebol_dev' : 'gestor_futebol_test';
const expectedDatabaseMarker = databaseTarget === 'development' ? 'futebas:task-004:development' : 'futebas:task-004:test';
function c5DatabaseSettings() {
  if (databaseTarget === 'development') {
    return { runtimeUrl: readRuntimeDatabaseUrl('development'), migratorUrl: readMigratorDatabaseUrl('development') };
  }
  return readTestDatabaseSettings();
}
const officialCatalogSha = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const candidateSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const calendarType = process.env.WORLD_TIME_CALENDAR_TYPE ?? 'annual';
if (calendarType !== 'annual' && calendarType !== 'crossed') throw new Error('WORLD_TIME_CALENDAR_TYPE must be annual or crossed');
function readPositiveLimit(name: string, fallback: number): number {
  const value = process.env[name];
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a finite positive number of milliseconds`);
  }
  return parsed;
}
const dailyLimitMs = readPositiveLimit('TASK024_C5_DAILY_LIMIT_MS', 1_500);
const boundaryLimitMs = readPositiveLimit('TASK024_C5_BOUNDARY_LIMIT_MS', 5_000);
const captureProgressScreenshots = process.env.E2E_C5_CAPTURE_PROGRESS === '1';
function limitForPhase(phase: string, closingEffects: number): number {
  return task024LimitMs(phase, closingEffects, dailyLimitMs, boundaryLimitMs);
}
const evidence = resolve(process.env.TASK024_C5_EVIDENCE_DIR ?? 'docs/entregas/evidencias/TASK-024/pc2-c5');
let admin: Pool;
let accountId: string | null = null;
let loginAttemptHash: string | null = null;
let runLogin: string | null = null;
let runEvidenceDirectory: string | null = null;
let failureNetwork: (() => unknown) | undefined;

test.describe('TASK-024 official catalog browser flow', () => {
test.skip(process.env.E2E_USE_OFFICIAL_CATALOG !== '1', 'Requires E2E_USE_OFFICIAL_CATALOG=1; fixture mode is not official-catalog evidence.');

test.beforeAll(async () => {
  if (process.env.E2E_C5_EXTERNAL_DEV === '1' && databaseTarget !== 'development') {
    throw new Error('External npm run dev C5 requires TASK024_C5_DATABASE_TARGET=development.');
  }
  const settings = c5DatabaseSettings();
  const target = new URL(settings.migratorUrl);
  const runtimeTarget = new URL(settings.runtimeUrl);
  if (target.hostname !== '127.0.0.1' || Number(target.port) !== expectedQaPort ||
      target.pathname !== `/${expectedDatabase}` || target.username !== 'futebas_migrator') {
    throw new Error(`C5 E2E requires isolated QA on configured port ${expectedQaPort}`);
  }
  if (runtimeTarget.hostname !== target.hostname || runtimeTarget.port !== target.port ||
      runtimeTarget.pathname !== target.pathname || runtimeTarget.username !== 'futebas_app') {
    throw new Error('C5 E2E runtime and migrator must target the same isolated QA database');
  }
  const runtime = createPostgresPool(settings.runtimeUrl, 2);
  try { await verifyDatabaseIdentity(runtime, databaseTarget, 'futebas_app'); }
  finally { await runtime.end(); }
  admin = createPostgresPool(settings.migratorUrl, 2);
  await verifyDatabaseIdentity(admin, databaseTarget, 'futebas_migrator');
  const { rows: [id] } = await admin.query(`SELECT inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (Number(id.port) !== expectedQaPort || id.cluster !== expectedQaCluster ||
      id.owner !== 'futebas_migrator' || id.marker !== expectedDatabaseMarker) {
    throw new Error('C5 E2E QA identity mismatch');
  }
  if (databaseTarget === 'development') {
    const before = await admin.query<{ accounts: number; saves: number; jobs: number }>(`
      SELECT (SELECT count(*)::int FROM accounts) accounts,
        (SELECT count(*)::int FROM saves) saves,
        (SELECT count(*)::int FROM save_world_advance_jobs) jobs`);
    expect(before.rows).toEqual([{ accounts: 0, saves: 0, jobs: 0 }]);
    const active = await admin.query<{ source_sha256: string }>(
      'SELECT source_sha256 FROM catalog_import_versions WHERE is_active AND status=\'complete\''
    );
    expect(active.rows).toEqual([{ source_sha256: officialCatalogSha }]);
  }
  await mkdir(evidence, { recursive: true });
});

test.afterEach(async () => {
  const info = test.info();
  if (info.status !== info.expectedStatus && runEvidenceDirectory) {
    await writeFile(resolve(runEvidenceDirectory, 'run-failure.json'), JSON.stringify({
      candidateSha, calendar: calendarType, status: info.status, at: new Date().toISOString(),
      network: failureNetwork?.() ?? []
    }, null, 2));
  }
});

test.afterAll(async () => {
  test.setTimeout(240_000);
  try {
    if (accountId) {
      await verifyDatabaseIdentity(admin, databaseTarget, 'futebas_migrator');
      await expect.poll(async () => (await admin.query<{active:number}>(`
        SELECT count(*)::int active FROM save_world_advance_jobs
        WHERE account_id=$1 AND status IN ('accepted','running','recoverable')`,
      [accountId])).rows[0]?.active ?? 0, { timeout: 180_000, intervals: [250, 500, 1_000] }).toBe(0);
      if (loginAttemptHash) await admin.query('DELETE FROM auth_login_attempts WHERE key_hash=$1', [loginAttemptHash]);
      let cleanupProof = {
        measuredAt: new Date().toISOString(), accountOwnedBeforeDelete: false, ownedRowsBeforeDelete: 0,
        deleteRows: 0, accountsAfterDelete: -1, savesAfterDelete: -1, jobsAfterDelete: -1, verified: false
      };
      try {
        const owned = await admin.query<{ count: number }>(`
          SELECT count(*)::int count FROM accounts a
          JOIN account_credentials c ON c.account_id=a.id
          WHERE a.id=$1 AND c.login_normalized=$2`, [accountId, runLogin]);
        cleanupProof = { ...cleanupProof, ownedRowsBeforeDelete: owned.rows[0]?.count ?? 0,
          accountOwnedBeforeDelete: (owned.rows[0]?.count ?? 0) === 1 };
        expect(cleanupProof.accountOwnedBeforeDelete, 'C5 teardown must own exactly its temporary account').toBe(true);
        const deleted = await admin.query<{ id: string }>('DELETE FROM accounts WHERE id=$1 RETURNING id', [accountId]);
        cleanupProof.deleteRows = deleted.rowCount ?? 0;
        expect(deleted.rows).toHaveLength(1);
        const after = await admin.query<{ accounts: number; saves: number; jobs: number }>(`
          SELECT (SELECT count(*)::int FROM accounts WHERE id=$1) accounts,
            (SELECT count(*)::int FROM saves WHERE account_id=$1) saves,
            (SELECT count(*)::int FROM save_world_advance_jobs WHERE account_id=$1) jobs`, [accountId]);
        cleanupProof = { ...cleanupProof, accountsAfterDelete: after.rows[0]?.accounts ?? -1,
          savesAfterDelete: after.rows[0]?.saves ?? -1, jobsAfterDelete: after.rows[0]?.jobs ?? -1 };
        cleanupProof.verified = cleanupProof.accountOwnedBeforeDelete && cleanupProof.deleteRows === 1 &&
          cleanupProof.accountsAfterDelete === 0 && cleanupProof.savesAfterDelete === 0 && cleanupProof.jobsAfterDelete === 0;
        expect(cleanupProof.verified, 'C5 teardown must prove account, saves, and jobs were removed').toBe(true);
      } finally {
        if (runEvidenceDirectory) {
          await writeFile(resolve(runEvidenceDirectory, 'cleanup-proof.json'), JSON.stringify(cleanupProof, null, 2));
        }
      }
    }
  } finally {
    await admin?.end();
  }
});

test('TASK-024 C5: official calendar click-to-usable-day timing', async ({ page, browser }) => {
  test.setTimeout(180_000);
  await redirectLegacyApiRequestsForPage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const runId = `${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}-${randomUUID().slice(0, 8)}`;
  const runEvidence = resolve(evidence, runId);
  runEvidenceDirectory = runEvidence;
  await mkdir(runEvidence, { recursive: true });
  page.setDefaultTimeout(15_000);
  const settings = c5DatabaseSettings();
  const login = `c5_e2e_${randomUUID().replaceAll('-', '')}`;
  runLogin = login;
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

  const loginRenderStartedAt = performance.now();
  const loginRenderTimeoutMs = 60_000;
  const loginRenderDeadline = loginRenderStartedAt + loginRenderTimeoutMs;
  const remainingLoginRenderMs = () => Math.max(1, loginRenderDeadline - performance.now());
  const webOrigin = process.env.E2E_WEB_BASE_URL ?? `http://127.0.0.1:${process.env.E2E_WEB_PORT ?? '5173'}`;
  const loginNetwork: Array<{ event: string; atMs: number; method?: string; url?: string; status?: number; failure?: string | null }> = [];
  page.on('request', request => {
    if (!request.url().startsWith(`${webOrigin}/`)) return;
    loginNetwork.push({ event: 'request', atMs: performance.now() - loginRenderStartedAt,
      method: request.method(), url: new URL(request.url()).pathname });
  });
  page.on('response', response => {
    if (!response.url().startsWith(`${webOrigin}/`)) return;
    loginNetwork.push({ event: 'response', atMs: performance.now() - loginRenderStartedAt,
      url: new URL(response.url()).pathname, status: response.status() });
  });
  page.on('requestfailed', request => {
    if (!request.url().startsWith(`${webOrigin}/`)) return;
    loginNetwork.push({ event: 'requestfailed', atMs: performance.now() - loginRenderStartedAt,
      method: request.method(), url: new URL(request.url()).pathname, failure: request.failure()?.errorText ?? null });
  });
  page.on('pageerror', error => loginNetwork.push({ event: 'pageerror', atMs: performance.now() - loginRenderStartedAt,
    failure: error.message }));
  page.on('console', message => {
    if (message.type() === 'error') loginNetwork.push({ event: 'console.error', atMs: performance.now() - loginRenderStartedAt,
      failure: message.text() });
  });
  let loginRenderError: string | null = null;
  let loginRenderMs: number | null = null;
  try {
    await page.goto('/login', { waitUntil: 'commit', timeout: loginRenderTimeoutMs });
    await expect(page.getByRole('heading', { name: 'Entrar no Gestor de Futebol', exact: true }))
      .toBeVisible({ timeout: remainingLoginRenderMs() });
    await expect(page.getByLabel('Login')).toBeVisible({ timeout: remainingLoginRenderMs() });
    await expect(page.getByLabel('Senha')).toBeVisible({ timeout: remainingLoginRenderMs() });
    loginRenderMs = performance.now() - loginRenderStartedAt;
  } catch (error) {
    loginRenderError = String(error);
    throw error;
  } finally {
    await writeFile(resolve(runEvidence, 'initial-login-render.json'), JSON.stringify({
      runId, calendar: calendarType, loginRenderMs: loginRenderMs ?? performance.now() - loginRenderStartedAt,
      error: loginRenderError, network: loginNetwork, measuredAt: new Date().toISOString()
    }, null, 2));
  }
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
  if (!accountId) throw new Error('C5 requires an owned temporary account.');
  const observedAccount = accountId;
  const observedSave = saveId;
  const before = (await admin.query<{world_date:string,revision:string,club_id:string}>(
    'SELECT world_date::text,revision::text,club_id FROM saves WHERE account_id=$1 AND id=$2',
    [accountId, saveId])).rows[0]!;
  expect(before.world_date).toBe(officialClub.calendar_date);
  let currentDate = before.world_date;
  const observer = await page.context().newPage();
  await redirectLegacyApiRequestsForPage(observer);
  await observer.goto(page.url());
  const displayedDate = (date: string) => new Intl.DateTimeFormat('pt-BR',
    { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00.000Z`));
  await expect(observer.locator('.career-essential-date dd')).toHaveText(displayedDate(currentDate));
  const firstObserverDay = new Date(`${currentDate}T00:00:00.000Z`);
  firstObserverDay.setUTCDate(firstObserverDay.getUTCDate() + 1);
  const firstObserverDate = firstObserverDay.toISOString().slice(0, 10);
  let holdObserverPoll = false;
  const observerPollGate: { release: (() => void) | null } = { release: null };
  await observer.route('**/world-time', async route => {
    if (holdObserverPoll && route.request().method() === 'GET')
      await new Promise<void>(resolve => { observerPollGate.release = resolve; });
    await route.continue();
  });
  const monthEndDate = new Date(`${before.world_date.slice(0, 7)}-01T00:00:00.000Z`);
  monthEndDate.setUTCMonth(monthEndDate.getUTCMonth() + 1, 0);
  const monthEnd = monthEndDate.toISOString().slice(0, 10);
  type Timing = Awaited<ReturnType<typeof observeDay>> & { from: string; to: string; phase: string;
    status: string; closingEffects: number; limitMs: number };
  const timings: Timing[] = [];
  const financeResponses: Array<Promise<{ path: string; query: string; status: number; bodyKeys: string[];
    financeKeys: string[]; entryCount: number | null }>> = [];
  const financeRequestFailures: Array<{ path: string; error: string | null }> = [];
  const pageErrors: string[] = [];
  const continueResponses: Array<Promise<Record<string, unknown>>> = [];
  const continueRequestFailures: Array<{ error: string | null }> = [];
  const continueRequests: Array<{ expectedRevision: string | null; expectedWorldDate: string | null; idempotencyKey: string | null }> = [];
  const continueHttpTraces: Array<Promise<{
    expectedRevision: string | null;
    expectedWorldDate: string | null;
    idempotencyKey: string | null;
    status: number;
    response: string;
  }>> = [];
  type NetworkTiming = { device: string; method: string; path: string; query: string; startedAtMs: number;
    status?: number; responseAtMs?: number; completedAtMs?: number; elapsedMs?: number; failure?: string };
  const networkTimings: NetworkTiming[] = [];
  failureNetwork = () => networkTimings;
  const tracePage = (target: Page, device: 'desktop' | 'touch') => {
    const requests = new WeakMap<object, NetworkTiming>();
    target.on('pageerror', error => pageErrors.push(error.message.slice(0, 500)));
    target.on('request', request => {
      const url = new URL(request.url());
      if (['GET', 'POST'].includes(request.method()) && /\/saves\/[^/]+/.test(url.pathname)) {
        const timing: NetworkTiming = { device, method: request.method(), path: url.pathname, query: url.search,
          startedAtMs: performance.timeOrigin + performance.now() };
        requests.set(request, timing);
        networkTimings.push(timing);
      }
      if (request.method() !== 'POST' || !/\/saves\/[^/]+\/world-time\/continue$/.test(url.pathname)) return;
      let expectedRevision: string | null = null;
      let expectedWorldDate: string | null = null;
      try {
        const body = JSON.parse(request.postData() ?? 'null') as { expectedRevision?: unknown; expectedWorldDate?: unknown } | null;
        if (typeof body?.expectedRevision === 'string') expectedRevision = body.expectedRevision;
        if (typeof body?.expectedWorldDate === 'string') expectedWorldDate = body.expectedWorldDate;
      } catch { /* Keep null in diagnostics when the request body is malformed. */ }
      continueRequests.push({ expectedRevision, expectedWorldDate, idempotencyKey: request.headers()['idempotency-key'] ?? null });
    });
    target.on('response', response => {
      const url = new URL(response.url());
      const timing = requests.get(response.request());
      if (timing) {
        timing.status = response.status();
        timing.responseAtMs = performance.timeOrigin + performance.now();
      }
      if (response.request().method() === 'POST' && /\/saves\/[^/]+\/world-time\/continue$/.test(url.pathname)) {
        continueResponses.push((async () => {
          try { return { status: response.status(), body: await response.text() }; }
          catch (error) { return { status: response.status(), bodyReadError: String(error) }; }
        })());
        continueHttpTraces.push((async () => {
          const request = response.request();
          let expectedRevision: string | null = null;
          let expectedWorldDate: string | null = null;
          try {
            const body = JSON.parse(request.postData() ?? 'null') as { expectedRevision?: unknown; expectedWorldDate?: unknown } | null;
            if (typeof body?.expectedRevision === 'string') expectedRevision = body.expectedRevision;
            if (typeof body?.expectedWorldDate === 'string') expectedWorldDate = body.expectedWorldDate;
          } catch { /* Preserve a null revision in diagnostics when the request is malformed. */ }
          return {
            expectedRevision,
            expectedWorldDate,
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
    target.on('requestfinished', request => {
      const timing = requests.get(request);
      if (timing) {
        timing.completedAtMs = performance.timeOrigin + performance.now();
        timing.elapsedMs = timing.completedAtMs - timing.startedAtMs;
      }
    });
    target.on('requestfailed', request => {
      const pathname = new URL(request.url()).pathname;
      const timing = requests.get(request);
      if (timing) {
        timing.completedAtMs = performance.timeOrigin + performance.now();
        timing.elapsedMs = timing.completedAtMs - timing.startedAtMs;
        timing.failure = request.failure()?.errorText ?? 'requestfailed';
      }
      if (request.method() === 'POST' && /\/saves\/[^/]+\/world-time\/continue$/.test(pathname))
        continueRequestFailures.push({ error: request.failure()?.errorText ?? null });
      if (/\/saves\/[^/]+\/finance\//.test(pathname))
        financeRequestFailures.push({ path: pathname, error: request.failure()?.errorText ?? null });
    });
  };
  tracePage(page, 'desktop');
  const captureContinueFailure = async (target: Page, from: string, to: string, assertion: unknown) => {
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
    const uiErrors = await target.getByRole('alert').allTextContents().catch(error => [`READ_ERROR: ${String(error)}`]);
    const uiStatuses = await target.getByRole('status').allTextContents().catch(error => [`READ_ERROR: ${String(error)}`]);
    const rendered = await target.evaluate(() => ({
      date: document.querySelector<HTMLElement>('.career-essential-date dd')?.innerText,
      headerCash: document.querySelector<HTMLElement>('.career-essential-cash dd')?.innerText,
      preview: document.querySelector<HTMLElement>('.finance-preview')?.innerText,
      previewState: { ...document.querySelector<HTMLElement>('.finance-preview')?.dataset },
      primaryDisabled: document.querySelector<HTMLButtonElement>('.career-world-time button.primary-button')?.disabled
    })).catch(() => null);
    await writeFile(resolve(runEvidence, 'continue-assertion-failure.json'), JSON.stringify({
      runId, candidateSha, calendar: calendarType, at: new Date().toISOString(), from, to, assertion: String(assertion),
      continueRequests, continueResponses: await Promise.all(continueResponses), continueRequestFailures,
      uiErrors, uiStatuses, rendered, persisted, networkTimings, timings
    }, null, 2));
    await writeFile(resolve(runEvidence, 'save-get-network-timings.json'), JSON.stringify(networkTimings, null, 2));
  };
  const extractCheckpoint = async (step: string, extra: Record<string, unknown> = {}) => {
    const responses = await Promise.all(financeResponses);
    await writeFile(resolve(runEvidence, 'finance-extract-checkpoints.json'), JSON.stringify({
      runId, calendar: calendarType, step, at: new Date().toISOString(),
      financeResponses: responses, financeRequestFailures, pageErrors, ...extra
    }, null, 2));
  };
  const persistTiming = async (row: Timing) => {
    timings.push(row);
    await writeFile(resolve(runEvidence, 'per-day-click-to-ui.json'), JSON.stringify({
      runId, candidateSha, measuredAt: new Date().toISOString(), calendar: calendarType, saveId,
      source: 'official catalog via UI, Playwright browser + PostgreSQL QA',
      limits: { dailyMs: dailyLimitMs, boundaryMs: boundaryLimitMs }, timings
    }, null, 2));
    await writeFile(resolve(runEvidence, 'save-get-network-timings.json'), JSON.stringify(networkTimings, null, 2));
  };
  const closingEffects = async (date: string): Promise<number> => (await admin.query<{count:number}>(
    `SELECT ((SELECT count(*) FROM save_finance_obligations o
       WHERE o.account_id=$1 AND o.save_id=$2 AND o.created_game_date=$3::date
         AND o.due_date=$3::date AND o.source_type IN (
           'salary.player','salary.staff','salary.ai-payroll-group',
           'tv.initial-catalog','sponsor.initial-catalog','revenue.ai-catalog-group'))
       +(SELECT count(*) FROM save_finance_ai_daily_postings p
         WHERE p.account_id=$1 AND p.save_id=$2 AND p.due_date=$3::date))::int count`,
    [accountId,saveId,date])).rows[0]?.count ?? 0;
  const measureDay = async (target: Page, from: string, phase: string, screenshot?: string) => {
    const to = nextDay(from);
    const input = phase === 'mobile_touch' ? 'touch' : 'click';
    try {
      const result = await observeDay(target, admin, observedAccount, observedSave, before.club_id, from, input,
        captureProgressScreenshots && screenshot ? resolve(runEvidence, screenshot) : undefined);
      const effects = phase.startsWith('month_end_') || phase.startsWith('rollover_') ? await closingEffects(to) : 0;
      const limitMs = limitForPhase(phase, effects);
      const row = { ...result, from, to, phase, closingEffects: effects, limitMs, status: 'completed_and_ui_refreshed' };
      await persistTiming(row);
      expect(row.elapsedMs, `advance ${from}→${to}: UI ${row.clickToUsableUiMs} ms, durable ${row.clickToFirstDurableCompletedMs} ms`)
        .toBeLessThanOrEqual(limitMs);
      return row;
    } catch (error) {
      await captureContinueFailure(target, from, to, error);
      throw error;
    }
  };
  while (currentDate < monthEnd) {
    const nextDate = nextDay(currentDate);
    const phase = nextDate === monthEnd ? 'month_end_1' : 'daily';
    await measureDay(page, currentDate, phase, currentDate === before.world_date ? 'progress-desktop.png' : undefined);
    if (currentDate === before.world_date) {
      await expect(observer.locator('.career-essential-date dd')).toHaveText(displayedDate(nextDate),
        { timeout: 10_000 });
      await expect(observer.locator('.finance-preview')).toContainText('Líquido do mês');
      holdObserverPoll = process.env.E2E_C5_FIRST_ADVANCE_ONLY !== '1';
    }
    if (currentDate === firstObserverDate) {
      holdObserverPoll = false;
      observerPollGate.release?.();
      await expect(observer.locator('.career-essential-date dd')).toHaveText(displayedDate(nextDate),
        { timeout: 10_000 });
      await expect(observer.locator('.finance-preview')).toContainText('Líquido do mês');
      await writeFile(resolve(runEvidence, 'observer-two-tabs.json'), JSON.stringify({
        from: before.world_date, to: nextDate, intermediateDate: firstObserverDate,
        observerDate: await observer.locator('.career-essential-date dd').textContent(),
        financeRefreshed: true,
        reloaded: false, completedToCompleted: true
      }, null, 2));
      await observer.close();
    }
    currentDate = nextDate;
    if (process.env.E2E_C5_FIRST_ADVANCE_ONLY === '1') {
      const aiRevenueDetailCounterAudit = await admin.query<{ groups: number; expected_details: string;
        persisted_details: string; mismatches: number }>(`WITH detail_totals AS (
          SELECT group_obligation_id,count(*)::bigint detail_count,sum(amount_cents)::numeric detail_amount
          FROM save_finance_ai_revenue_details WHERE account_id=$1 AND save_id=$2 GROUP BY group_obligation_id
        ) SELECT count(*)::int groups,coalesce(sum(g.expected_count),0)::text expected_details,
          coalesce(sum(coalesce(t.detail_count,0)),0)::text persisted_details,
          count(*) FILTER (WHERE g.inserted_detail_count IS DISTINCT FROM coalesce(t.detail_count,0)
            OR g.inserted_detail_amount_cents IS DISTINCT FROM coalesce(t.detail_amount,0))::int mismatches
          FROM save_finance_ai_revenue_groups g LEFT JOIN detail_totals t
            ON t.group_obligation_id=g.group_obligation_id
          WHERE g.account_id=$1 AND g.save_id=$2`, [accountId, saveId]);
      expect(aiRevenueDetailCounterAudit.rows[0]?.expected_details)
        .toBe(aiRevenueDetailCounterAudit.rows[0]?.persisted_details);
      expect(aiRevenueDetailCounterAudit.rows[0]?.mismatches).toBe(0);
      await expect(page.locator('.finance-preview')).toContainText(/Próximo vencimento/);
      await writeFile(resolve(runEvidence, 'ai-revenue-detail-counter-audit.json'), JSON.stringify({
        runId, calendar: calendarType, ...aiRevenueDetailCounterAudit.rows[0]
      }, null, 2));
      const firstRequests = await Promise.all(continueHttpTraces);
      await writeFile(resolve(runEvidence, 'continue-http-trace.json'), JSON.stringify({
        runId, calendar: calendarType, count: firstRequests.length, requests: firstRequests
      }, null, 2));
      expect(firstRequests).toHaveLength(1);
      expect(firstRequests[0]!.status).toBeGreaterThanOrEqual(200);
      expect(firstRequests[0]!.status).toBeLessThan(300);
      const mobileContext = await browser.newContext({
        viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true,
        locale: 'pt-BR', timezoneId: 'America/Sao_Paulo'
      });
      try {
        const mobile = await mobileContext.newPage();
        tracePage(mobile, 'touch');
        await redirectLegacyApiRequestsForPage(mobile);
        const appOrigin = new URL(page.url()).origin;
        await mobile.goto(`${appOrigin}/login`);
        await mobile.getByLabel('Login').fill(login);
        await mobile.getByLabel('Senha').fill(password);
        await mobile.getByRole('button', { name: 'Entrar' }).tap();
        await expect(mobile.getByRole('heading', { name: 'Meus jogos' })).toBeVisible();
        await mobile.goto(`${appOrigin}/career/${saveId}`);
        await expect(mobile.getByRole('heading', { name: officialClub.club_name, exact: true })).toBeVisible({ timeout: 20_000 });
        const touch = await measureDay(mobile, currentDate, 'mobile_touch', 'progress-mobile-landscape-844x390.png');
        await mobile.screenshot({ path: resolve(runEvidence, 'career-mobile-landscape-post-advance-844x390.png'), fullPage: true });
        await writeFile(resolve(runEvidence, 'mobile-landscape-interaction.json'), JSON.stringify({
          runId, candidateSha, ...touch, touch: true, expectedLimitMs: touch.limitMs
        }, null, 2));
      } finally {
        await mobileContext.close();
      }
      return;
    }
  }
  const firstDayNextMonth = nextDay(monthEnd);
  await measureDay(page, monthEnd, 'rollover_1');
  currentDate = firstDayNextMonth;
  const secondMonthEndValue = new Date(`${firstDayNextMonth.slice(0, 7)}-01T00:00:00.000Z`);
  secondMonthEndValue.setUTCMonth(secondMonthEndValue.getUTCMonth() + 1, 0);
  const secondMonthEnd = secondMonthEndValue.toISOString().slice(0, 10);
  while (currentDate < secondMonthEnd) {
    const target = nextDay(currentDate);
    await measureDay(page, currentDate, target === secondMonthEnd ? 'month_end_2' : 'daily');
    currentDate = target;
  }
  const secondRollover = nextDay(secondMonthEnd);
  await measureDay(page, secondMonthEnd, 'rollover_2');
  const after = (await admin.query<{world_date:string,revision:string}>(
    'SELECT world_date::text,revision::text FROM saves WHERE account_id=$1 AND id=$2',
    [accountId, saveId])).rows[0]!;
  expect(after.world_date).toBe(secondRollover);
  expect(BigInt(after.revision) > BigInt(before.revision)).toBe(true);

  const { rows: [ledger] } = await admin.query<{payments:number,entries:number,balance:string}>(`
    SELECT (SELECT count(*)::int FROM save_finance_transactions t
      WHERE t.account_id=$1 AND t.save_id=$2 AND t.source_type='finance.obligation-settlement') payments,
      (SELECT count(*)::int FROM save_finance_entries e
       WHERE e.account_id=$1 AND e.save_id=$2) entries,
      (SELECT coalesce(sum(e.amount_cents),0)::text FROM save_finance_entries e
       WHERE e.account_id=$1 AND e.save_id=$2) balance`,
  [accountId, saveId]);
  expect(ledger.payments).toBeGreaterThan(0);
  expect(ledger.entries).toBe(ledger.payments * 2);
  expect(ledger.balance).toBe('0');
  const aiSummary = await admin.query<{competence:string;clubs:number;tv:string;sponsor:string;
    playerSalary:string;staffSalary:string;paidSalary:string;cashDelta:string;details:number}>(`
    SELECT p.competence::text competence,count(DISTINCT p.club_id)::int clubs,
      sum(p.tv_cents)::text tv,sum(p.sponsor_cents)::text sponsor,
      sum(p.player_salary_cents)::text "playerSalary",
      sum(p.staff_salary_cents)::text "staffSalary",
      sum(p.paid_player_salary_cents+p.paid_staff_salary_cents)::text "paidSalary",
      sum(p.cash_delta_cents)::text "cashDelta",
      ((SELECT count(*) FROM save_finance_ai_payroll_details d
        WHERE d.account_id=$1 AND d.save_id=$2)+
       (SELECT count(*) FROM save_finance_ai_revenue_details d
        WHERE d.account_id=$1 AND d.save_id=$2))::int details
    FROM save_finance_ai_daily_postings p WHERE p.account_id=$1 AND p.save_id=$2
    GROUP BY p.competence ORDER BY p.competence`,[accountId,saveId]);
  expect(aiSummary.rows).toHaveLength(2);
  for (const month of aiSummary.rows) {
    expect(month.clubs).toBe(3325);
    expect(month.details).toBe(0);
    expect(BigInt(month.cashDelta)).toBe(BigInt(month.tv)+BigInt(month.sponsor)-BigInt(month.paidSalary));
  }
  await writeFile(resolve(runEvidence,'ai-summary-audit.json'),JSON.stringify(aiSummary.rows,null,2));
  const aiJournal = await admin.query<{expected:number;entries:number;groups:number;invalid:number;balance:string;
    physicalEntryRows:number;monthlyClubFacts:number;legacyFacts:number}>(`
    WITH expected AS (
      SELECT p.account_id,p.save_id,p.club_id,p.competence,p.due_date,
        'due'::text source_kind,p.posted_game_date payment_date,v.category,p.event_id,
        v.cash_cents,
        CASE WHEN v.cash_cents>0 THEN 'operational_revenue' ELSE 'operational_expense' END offset_code
      FROM save_finance_ai_daily_postings p
      CROSS JOIN LATERAL (VALUES
        ('direitos_tv'::text,p.tv_cents),('patrocinio'::text,p.sponsor_cents),
        ('salario_jogadores'::text,-p.paid_player_salary_cents),
        ('salario_funcionarios'::text,-p.paid_staff_salary_cents)
      ) v(category,cash_cents)
      WHERE p.account_id=$1 AND p.save_id=$2 AND v.cash_cents<>0
      UNION ALL
      SELECT l.account_id,l.save_id,l.club_id,l.competence,l.due_date,
        'late',l.payment_date,l.category,l.event_id,-l.amount_cents,'operational_expense'
      FROM save_finance_ai_late_settlements l WHERE l.account_id=$1 AND l.save_id=$2
    ), actual AS (
      SELECT j.account_id,j.save_id,j.club_id,j.competence,j.due_date,j.source_kind,
        j.payment_date,j.category,j.event_id,count(*) legs,sum(j.amount_cents) balance,
        max(j.amount_cents) FILTER(WHERE j.entry_number=1) cash_cents,
        max(j.account_code) FILTER(WHERE j.entry_number=1) cash_code,
        max(j.amount_cents) FILTER(WHERE j.entry_number=2) offset_cents,
        max(j.account_code) FILTER(WHERE j.entry_number=2) offset_code
      FROM save_finance_ai_effective_journal j WHERE j.account_id=$1 AND j.save_id=$2
      GROUP BY j.account_id,j.save_id,j.club_id,j.competence,j.due_date,
        j.source_kind,j.payment_date,j.category,j.event_id
    ) SELECT count(e.club_id)::int expected,coalesce(sum(a.legs),0)::int entries,
      count(a.club_id)::int groups,
      count(*) FILTER(WHERE e.club_id IS NULL OR a.club_id IS NULL OR a.legs<>2 OR
        a.balance<>0 OR a.cash_code IS DISTINCT FROM 'cash' OR
        a.cash_cents IS DISTINCT FROM e.cash_cents OR
        a.offset_code IS DISTINCT FROM e.offset_code OR
        a.offset_cents::numeric IS DISTINCT FROM -e.cash_cents::numeric)::int invalid,
      coalesce(sum(a.balance),0)::text balance,
      (SELECT count(*)::int FROM save_finance_ai_journal_entries WHERE account_id=$1 AND save_id=$2) "physicalEntryRows",
      (SELECT count(*)::int FROM save_finance_ai_daily_postings WHERE account_id=$1 AND save_id=$2) "monthlyClubFacts",
      (SELECT count(*)::int FROM save_finance_ai_daily_postings p WHERE p.account_id=$1 AND p.save_id=$2
        AND p.journal_version<>2) "legacyFacts"
    FROM expected e FULL JOIN actual a USING(account_id,save_id,club_id,competence,
      due_date,source_kind,payment_date,category,event_id)`,[accountId,saveId]);
  expect(aiJournal.rows[0]!.expected).toBeGreaterThan(0);
  expect(aiJournal.rows[0]).toMatchObject({groups:aiJournal.rows[0]!.expected,
    entries:2*aiJournal.rows[0]!.expected,invalid:0,balance:'0',physicalEntryRows:0,
    monthlyClubFacts:2*3325,legacyFacts:0});
  await writeFile(resolve(runEvidence,'ai-journal-audit.json'),JSON.stringify(aiJournal.rows[0],null,2));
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
  const mobileTraceEnabled = process.env.E2E_C5_MOBILE_TRACE === '1';
  const mobileStages: Array<{ stage: string; atMs: number; details?: unknown }> = [];
  const mobileStage = async (stage: string, details?: unknown) => {
    if (!mobileTraceEnabled) return;
    mobileStages.push({ stage, atMs: performance.now(), details });
    await writeFile(resolve(runEvidence, 'mobile-stages.json'), JSON.stringify(mobileStages, null, 2));
  };
  try {
    const phone = await phoneContext.newPage();
    tracePage(phone, 'touch');
    await redirectLegacyApiRequestsForPage(phone);
    await phone.goto(`${appOrigin}/career/${saveId}`);
    await mobileStage('navigated');
    await expect(phone.getByRole('heading', { name: officialClub.club_name, exact: true })).toBeVisible();
    await phone.screenshot({ path: resolve(runEvidence, 'career-mobile-landscape-844x390.png'), fullPage: true });
    await mobileStage('career-visible');
    await mobileStage('before-tap', { expectedDate: nextDay(secondRollover) });
    const touch = await measureDay(phone, secondRollover, 'mobile_touch', 'progress-mobile-landscape-844x390.png');
    await mobileStage('timing-persisted', { elapsedMs: touch.elapsedMs });
    await phone.locator('[data-panel-id="finances"]').tap();
    await mobileStage('finance-opened');
    await expect(phone.getByRole('heading', { name: 'Financeiro', exact: true })).toBeVisible();
    await phone.getByLabel('Período', { exact: true }).selectOption('year');
    await expect(phone.locator('.finance-ledger article').first()).toBeVisible();
    await phone.screenshot({ path: resolve(runEvidence, 'finance-mobile-landscape-844x390.png'), fullPage: true });
    await mobileStage('finance-captured');
  } finally { await phoneContext.close(); }
  await writeFile(resolve(runEvidence, 'per-day-click-to-ui.json'), JSON.stringify({
    runId, candidateSha, measuredAt: new Date().toISOString(), calendar: calendarType, catalogSha: officialCatalogSha,
    startDate: before.world_date, monthEnd, rolloverDate: firstDayNextMonth, secondMonthEnd, secondRollover,
    source: 'official catalog via UI, Playwright browser + PostgreSQL QA',
    limits: { dailyMs: dailyLimitMs, boundaryMs: boundaryLimitMs }, timings
  }, null, 2));
  await writeFile(resolve(runEvidence, 'continue-http-trace.json'), JSON.stringify({
    runId, calendar: calendarType, count: continueHttpTraces.length,
    requests: await Promise.all(continueHttpTraces)
  }, null, 2));
  if (process.env.E2E_C5_FINANCE_REFRESH_FAILURE === '1') {
    await page.goto(`${appOrigin}/career/${saveId}`);
    await expect(page.getByRole('button', { name: 'Avançar um dia', exact: true })).toBeEnabled();
    let blockFinance = false;
    let failedFinanceGets = 0;
    await page.route('**/finance/clubs/**/overview?*', async route => {
      if (blockFinance && route.request().method() === 'GET') {
        failedFinanceGets += 1;
        await route.abort('failed');
      } else await route.continue();
    });
    const nextValue = new Date(`${secondRollover}T00:00:00.000Z`);
    nextValue.setUTCDate(nextValue.getUTCDate() + 2);
    const expectedAfterFailure = nextValue.toISOString().slice(0, 10);
    blockFinance = true;
    await page.getByRole('button', { name: 'Avançar um dia', exact: true }).click();
    await expect.poll(async () => (await admin.query<{ world_date: string }>(
      'SELECT world_date::text world_date FROM saves WHERE account_id=$1 AND id=$2',
      [accountId, saveId])).rows[0]?.world_date, { timeout: 30_000 }).toBe(expectedAfterFailure);
    await expect.poll(() => failedFinanceGets, { timeout: 10_000 }).toBeGreaterThan(0);
    const refreshAlert = page.getByRole('alert').filter({ hasText: 'O dia foi confirmado, mas o financeiro não respondeu.' });
    try { await expect(refreshAlert).toBeVisible({ timeout: 10_000 }); }
    finally { await page.screenshot({ path: resolve(runEvidence, 'finance-refresh-error-desktop.png'), fullPage: true }); }
    await expect(page.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeHidden();
    blockFinance = false;
    await page.unroute('**/finance/clubs/**/overview?*');
    await page.getByRole('button', { name: 'Atualizar financeiro', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
    await page.screenshot({ path: resolve(runEvidence, 'finance-refresh-recovered-desktop.png'), fullPage: true });
    await writeFile(resolve(runEvidence, 'finance-refresh-failure.json'), JSON.stringify({
      expectedAfterFailure, failedFinanceGets, recovered: true
    }, null, 2));
  }
});
});

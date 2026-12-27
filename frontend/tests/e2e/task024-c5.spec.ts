import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Pool } from 'pg';
import { createPostgresPool } from '../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js';
import { readMigratorDatabaseUrl, readRuntimeDatabaseUrl, readTestDatabaseSettings } from '../../../backend/src/shared/config/database-config.js';
import { verifyDatabaseIdentity } from '../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js';
import { createAuthApplication } from '../../../backend/src/modules/auth/application/index.js';
import { PostgresAuthStore } from '../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js';
import { createNodeAuthCrypto, nodePasswordHasher } from '../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js';
import { redirectLegacyApiRequestsForPage } from './test-urls.js';
import { task024LimitMs } from '../helpers/task024-c5-limits.js';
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
const boundaryLimitMs = readPositiveLimit('TASK024_C5_BOUNDARY_LIMIT_MS', 10_000);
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
  type Timing = { from: string; to: string; phase: string; status: string;
    clickToFirstDurableCompletedMs: number | null; clickToUsableUiMs: number;
    clickAtMs?: number; usableAtMs?: number; closingEffects: number;
    elapsedMs: number; limitMs: number };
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
  const requestStartedAt = new WeakMap<object, number>();
  const networkTimings: Array<{ path: string; query: string; status: number; startedAtMs: number; completedAtMs: number; elapsedMs: number }> = [];
  page.on('pageerror', error => pageErrors.push(error.message.slice(0, 500)));
  page.on('request', request => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && /\/saves\/[^/]+/.test(url.pathname))
      requestStartedAt.set(request, performance.now());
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
  page.on('response', response => {
    const url = new URL(response.url());
    const startedAtMs = requestStartedAt.get(response.request());
    if (startedAtMs !== undefined) void response.finished().then(() => {
      const completedAtMs = performance.now();
      networkTimings.push({ path: url.pathname, query: url.search, status: response.status(),
        startedAtMs, completedAtMs, elapsedMs: completedAtMs - startedAtMs });
    }).catch(() => undefined);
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
    await writeFile(resolve(runEvidence, 'save-get-network-timings.json'), JSON.stringify(networkTimings, null, 2));
  };
  const extractCheckpoint = async (step: string, extra: Record<string, unknown> = {}) => {
    const responses = await Promise.all(financeResponses);
    await writeFile(resolve(runEvidence, 'finance-extract-checkpoints.json'), JSON.stringify({
      runId, calendar: calendarType, step, at: new Date().toISOString(),
      financeResponses: responses, financeRequestFailures, pageErrors, ...extra
    }, null, 2));
  };
  const persistTiming = async (row: Omit<Timing, 'elapsedMs' | 'limitMs'>) => {
    const elapsedMs = row.clickToUsableUiMs;
    timings.push({ ...row, limitMs: limitForPhase(row.phase, row.closingEffects),
      elapsedMs: Math.round(elapsedMs * 100) / 100 });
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
  let desktopProgressScreenshot: Promise<Buffer> | null = null;
  while (currentDate < monthEnd) {
    const expectedDate = new Date(`${currentDate}T00:00:00.000Z`);
    expectedDate.setUTCDate(expectedDate.getUTCDate() + 1);
    const nextDate = expectedDate.toISOString().slice(0, 10);
    const advance = page.getByRole('button', { name: 'Avançar um dia', exact: true });
    await expect(advance).toBeEnabled();
    const startedAt = performance.now();
    await advance.click();
    if (currentDate === before.world_date && captureProgressScreenshots &&
        await page.getByRole('progressbar', { name: /Processamento do dia/ }).isVisible())
      desktopProgressScreenshot = page.screenshot({ path: resolve(runEvidence, 'progress-desktop.png'), fullPage: true });
    const uiReady = (async () => {
      const displayNext = new Date(`${nextDate}T00:00:00.000Z`);
      displayNext.setUTCDate(displayNext.getUTCDate() + 1);
      const nextDisplayedDate = `${String(displayNext.getUTCDate()).padStart(2, '0')}/${String(displayNext.getUTCMonth() + 1).padStart(2, '0')}/${displayNext.getUTCFullYear()}`;
      // One browser observation captures the first usable frame. Three
      // sequential locator polls add their own latency to a short day.
      await page.waitForFunction(({ expectedNext, expectedGameDate }) => {
        const visible = (element: Element) => element.getClientRects().length > 0;
        const confirmed = [...document.querySelectorAll('[role="status"]')].some(element =>
          visible(element) && element.textContent?.includes('Avanço confirmado. Calendário e financeiro atualizados.'));
        const next = [...document.querySelectorAll('.career-world-time p')].some(element =>
          visible(element) && element.textContent === `Próximo dia a processar: ${expectedNext}`);
        const finance = document.querySelector<HTMLElement>('.finance-preview');
        const advance = document.querySelector<HTMLButtonElement>('.career-world-time button.primary-button');
        return confirmed && next && finance !== null && visible(finance) &&
          finance.dataset.gameDate === expectedGameDate && Boolean(finance.dataset.revision) &&
          Boolean(finance.dataset.cashCents) && Boolean(advance && !advance.disabled) &&
          finance.textContent?.includes('Líquido do mês');
      }, { expectedNext: nextDisplayedDate, expectedGameDate: nextDate }, { polling: 'raf', timeout: 120_000 });
      return performance.now();
    })();
    let firstDurableCompletedAt: number | null = null;
    const durableReady = expect.poll(async () => {
      const observed = (await admin.query<{world_date:string,status:string}>(`
      SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
        SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
        ORDER BY created_at DESC LIMIT 1
      ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
      if (observed?.world_date === nextDate && observed.status === 'completed' && firstDurableCompletedAt === null)
        firstDurableCompletedAt = performance.now();
      return observed;
    }, { timeout: 120_000, intervals: [25, 50, 100] }).toEqual({ world_date: nextDate, status: 'completed' });
    let usableAt: number;
    try { [, usableAt] = await Promise.all([durableReady, uiReady]); }
    catch (error) { await captureContinueFailure(currentDate, nextDate, error); throw error; }
    const completedAt = Math.max(usableAt, firstDurableCompletedAt ?? usableAt);
    const elapsedMs = completedAt - startedAt;
    if (desktopProgressScreenshot) { await desktopProgressScreenshot; desktopProgressScreenshot = null; }
    const phase = nextDate === monthEnd ? 'month_end_1' : 'daily';
    const effects = phase === 'daily' ? 0 : await closingEffects(nextDate);
    const limitMs = limitForPhase(phase, effects);
    await persistTiming({ from: currentDate, to: nextDate, phase, closingEffects: effects,
      status: 'completed_and_ui_refreshed',
      clickAtMs: startedAt, usableAtMs: completedAt,
      clickToFirstDurableCompletedMs: firstDurableCompletedAt === null ? null : firstDurableCompletedAt - startedAt,
      clickToUsableUiMs: elapsedMs });
    if (elapsedMs > limitMs) await captureContinueFailure(currentDate,nextDate,
      `click-to-usable ${elapsedMs}ms exceeds ${limitMs}ms; UI ${usableAt-startedAt}ms; DB ${firstDurableCompletedAt === null ? 'not observed' : firstDurableCompletedAt-startedAt+'ms'}`);
    expect(elapsedMs, `advance ${currentDate}→${nextDate} exceeded ${limitMs} ms to usable UI`).toBeLessThanOrEqual(limitMs);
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
        await redirectLegacyApiRequestsForPage(mobile);
        const appOrigin = new URL(page.url()).origin;
        await mobile.goto(`${appOrigin}/login`);
        await mobile.getByLabel('Login').fill(login);
        await mobile.getByLabel('Senha').fill(password);
        await mobile.getByRole('button', { name: 'Entrar' }).tap();
        await expect(mobile.getByRole('heading', { name: 'Meus jogos' })).toBeVisible();
        await mobile.goto(`${appOrigin}/career/${saveId}`);
        await expect(mobile.getByRole('heading', { name: officialClub.club_name, exact: true })).toBeVisible({ timeout: 20_000 });
        await expect(mobile.getByRole('button', { name: 'Avançar um dia', exact: true })).toBeEnabled();
        const mobileStartedAt = performance.now();
        const mobileExpectedDateValue = new Date(`${currentDate}T00:00:00.000Z`);
        mobileExpectedDateValue.setUTCDate(mobileExpectedDateValue.getUTCDate() + 1);
        const mobileExpectedDate = mobileExpectedDateValue.toISOString().slice(0, 10);
        await mobile.getByRole('button', { name: 'Avançar um dia', exact: true }).tap();
        const mobileProgressScreenshot = captureProgressScreenshots &&
          await mobile.getByRole('progressbar', { name: /Processamento do dia/ }).isVisible()
          ? mobile.screenshot({ path: resolve(runEvidence, 'progress-mobile-landscape-844x390.png'), fullPage: true }) : null;
        const uiReady = (async () => {
          await expect(mobile.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
          await expect(mobile.getByRole('button', { name: 'Avançar um dia', exact: true })).toBeEnabled();
          await expect(mobile.locator('.finance-preview')).toContainText('Líquido do mês');
          return performance.now();
        })();
        let mobileDurableAt: number | null = null;
        const mobileDurableReady = expect.poll(async () => {
          const observed = (await admin.query<{world_date:string,status:string}>(`
          SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
            SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
            ORDER BY created_at DESC LIMIT 1
          ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
          if (observed?.world_date === mobileExpectedDate && observed.status === 'completed' && mobileDurableAt === null)
            mobileDurableAt = performance.now();
          return observed;
        }, { timeout: 60_000, intervals: [100, 250, 500] }).toEqual({ world_date: mobileExpectedDate, status: 'completed' });
        const [, mobileUsableAt] = await Promise.all([mobileDurableReady, uiReady]);
        const mobileUsableMs = mobileUsableAt - mobileStartedAt;
        if (mobileProgressScreenshot) await mobileProgressScreenshot;
        await mobile.screenshot({ path: resolve(runEvidence, 'career-mobile-landscape-post-advance-844x390.png'), fullPage: true });
        await writeFile(resolve(runEvidence, 'mobile-landscape-interaction.json'), JSON.stringify({
          from: currentDate, to: mobileExpectedDate, touch: true,
          clickToFirstDurableCompletedMs: mobileDurableAt === null ? null : mobileDurableAt - mobileStartedAt,
          clickToUsableUiMs: mobileUsableMs, expectedLimitMs: dailyLimitMs,
          result: 'completed_and_ui_refreshed'
        }, null, 2));
        expect(mobileUsableMs, `mobile advance ${currentDate}→${mobileExpectedDate} exceeded ${dailyLimitMs} ms`).toBeLessThanOrEqual(dailyLimitMs);
      } finally {
        await mobileContext.close();
      }
      return;
    }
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
  await expect(page.locator('.finance-preview')).toHaveAttribute('data-game-date', firstDayNextMonth);
  await expect(page.locator('.career-world-time button.primary-button')).toBeEnabled();
  const rolloverMs = performance.now() - rolloverStartedAt;
  const firstRolloverEffects = await closingEffects(firstDayNextMonth);
  await persistTiming({ from: monthEnd, to: firstDayNextMonth, phase: 'rollover_1',
    closingEffects: firstRolloverEffects, status: 'completed_and_ui_refreshed',
    clickToFirstDurableCompletedMs: firstRolloverDurableAt === null ? null : firstRolloverDurableAt - rolloverStartedAt,
    clickToUsableUiMs: rolloverMs });
  expect(rolloverMs, `month rollover ${monthEnd}→${firstDayNextMonth} exceeded ${limitForPhase('rollover_1',firstRolloverEffects)} ms to usable UI`)
    .toBeLessThanOrEqual(limitForPhase('rollover_1',firstRolloverEffects));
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
    await expect(page.locator('.finance-preview')).toHaveAttribute('data-game-date', target);
    await expect(page.locator('.career-world-time button.primary-button')).toBeEnabled();
    const elapsedMs = performance.now() - startedAt;
    const phase = target === secondMonthEnd ? 'month_end_2' : 'daily';
    const effects = phase === 'daily' ? 0 : await closingEffects(target);
    const limitMs = limitForPhase(phase, effects);
    await persistTiming({ from: currentDate, to: target, phase, closingEffects: effects,
      status: 'completed_and_ui_refreshed',
      clickToFirstDurableCompletedMs: firstDurableCompletedAt === null ? null : firstDurableCompletedAt - startedAt,
      clickToUsableUiMs: elapsedMs });
    expect(elapsedMs, `advance ${currentDate}→${target} exceeded ${limitMs} ms to usable UI`).toBeLessThanOrEqual(limitMs);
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
  await expect(page.locator('.finance-preview')).toHaveAttribute('data-game-date', secondRollover);
  await expect(page.locator('.career-world-time button.primary-button')).toBeEnabled();
  const secondRolloverMs = performance.now() - secondRolloverStartedAt;
  const secondRolloverEffects = await closingEffects(secondRollover);
  await persistTiming({ from: secondMonthEnd, to: secondRollover, phase: 'rollover_2',
    closingEffects: secondRolloverEffects, status: 'completed_and_ui_refreshed',
    clickToFirstDurableCompletedMs: secondRolloverDurableAt === null ? null : secondRolloverDurableAt - secondRolloverStartedAt,
    clickToUsableUiMs: secondRolloverMs });
  expect(secondRolloverMs, `month rollover ${secondMonthEnd}→${secondRollover} exceeded ${limitForPhase('rollover_2',secondRolloverEffects)} ms to usable UI`)
    .toBeLessThanOrEqual(limitForPhase('rollover_2',secondRolloverEffects));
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
  const aiJournal = await admin.query<{expected:number;entries:number;groups:number;invalid:number;balance:string}>(`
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
      FROM save_finance_ai_journal_entries j WHERE j.account_id=$1 AND j.save_id=$2
      GROUP BY j.account_id,j.save_id,j.club_id,j.competence,j.due_date,
        j.source_kind,j.payment_date,j.category,j.event_id
    ) SELECT count(e.club_id)::int expected,coalesce(sum(a.legs),0)::int entries,
      count(a.club_id)::int groups,
      count(*) FILTER(WHERE e.club_id IS NULL OR a.club_id IS NULL OR a.legs<>2 OR
        a.balance<>0 OR a.cash_code IS DISTINCT FROM 'cash' OR
        a.cash_cents IS DISTINCT FROM e.cash_cents OR
        a.offset_code IS DISTINCT FROM e.offset_code OR
        a.offset_cents::numeric IS DISTINCT FROM -e.cash_cents::numeric)::int invalid,
      coalesce(sum(a.balance),0)::text balance
    FROM expected e FULL JOIN actual a USING(account_id,save_id,club_id,competence,
      due_date,source_kind,payment_date,category,event_id)`,[accountId,saveId]);
  expect(aiJournal.rows[0]!.expected).toBeGreaterThan(0);
  expect(aiJournal.rows[0]).toMatchObject({groups:aiJournal.rows[0]!.expected,
    entries:2*aiJournal.rows[0]!.expected,invalid:0,balance:'0'});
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
    await redirectLegacyApiRequestsForPage(phone);
    await phone.goto(`${appOrigin}/career/${saveId}`);
    await mobileStage('navigated');
    await expect(phone.getByRole('heading', { name: officialClub.club_name, exact: true })).toBeVisible();
    await phone.screenshot({ path: resolve(runEvidence, 'career-mobile-landscape-844x390.png'), fullPage: true });
    await mobileStage('career-visible');
    const mobileAdvance = phone.getByRole('button', { name: 'Avançar um dia', exact: true });
    await expect(mobileAdvance).toBeEnabled();
    const mobileStartedAt = performance.now();
    const mobileExpectedDateValue = new Date(`${secondRollover}T00:00:00.000Z`);
    mobileExpectedDateValue.setUTCDate(mobileExpectedDateValue.getUTCDate() + 1);
    const mobileExpectedDate = mobileExpectedDateValue.toISOString().slice(0, 10);
    await mobileStage('before-tap', { expectedDate: mobileExpectedDate });
    await mobileAdvance.tap();
    await mobileStage('after-tap');
    const mobileProgress = phone.getByRole('progressbar', { name: /Processamento do dia/ });
    const followingDateValue = new Date(`${mobileExpectedDate}T00:00:00.000Z`);
    followingDateValue.setUTCDate(followingDateValue.getUTCDate() + 1);
    const followingDate = `${String(followingDateValue.getUTCDate()).padStart(2, '0')}/${String(followingDateValue.getUTCMonth() + 1).padStart(2, '0')}/${followingDateValue.getUTCFullYear()}`;
    let mobileDurableAt: number | null = null;
    // Observe the committed date and usable screen concurrently. A fast day
    // may finish before the progress bar can be observed.
    try { await Promise.all([
      expect.poll(async () => {
        const observed = (await admin.query<{world_date:string,status:string}>(`
        SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
          SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
          ORDER BY created_at DESC LIMIT 1
        ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
        if (observed?.world_date === mobileExpectedDate && observed.status === 'completed' && mobileDurableAt === null)
          mobileDurableAt = performance.now();
        return observed;
      }, { timeout: 120_000, intervals: [250, 500, 1_000] }).toEqual({ world_date: mobileExpectedDate, status: 'completed' }),
      (async () => {
        await expect(phone.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
        await expect(phone.getByText(`Próximo dia a processar: ${followingDate}`, { exact: true })).toBeVisible();
        await expect(phone.locator('.finance-preview')).toContainText('Líquido do mês');
        await expect(phone.locator('.finance-preview')).toHaveAttribute('data-game-date', mobileExpectedDate);
        await expect(phone.locator('.career-world-time button.primary-button')).toBeEnabled();
      })()
    ]); }
    catch (cause) {
      const observed = (await admin.query<{ world_date: string; status: string | null }>(`
        SELECT s.world_date::text world_date,
          (SELECT status FROM save_world_advance_jobs j WHERE j.account_id=s.account_id AND j.save_id=s.id
           ORDER BY created_at DESC LIMIT 1) status
        FROM saves s WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
      await writeFile(resolve(runEvidence, 'mobile-progress-diagnostic.json'), JSON.stringify({
        expectedDate: mobileExpectedDate, observed,
        alerts: await phone.getByRole('alert').allTextContents(),
        statuses: await phone.getByRole('status').allTextContents(),
        button: await phone.locator('.career-world-time button.primary-button').allTextContents(),
        progress: await mobileProgress.getAttribute('aria-valuetext', { timeout: 250 }).catch(() => null)
      }, null, 2));
      await phone.screenshot({ path: resolve(runEvidence, 'mobile-progress-failed.png'), fullPage: true }).catch(() => undefined);
      throw cause;
    }
    const mobileElapsedMs = performance.now() - mobileStartedAt;
    await mobileStage('durable-and-ui-confirmed', { elapsedMs: mobileElapsedMs });
    if (captureProgressScreenshots && await mobileProgress.isVisible())
      await phone.screenshot({ path: resolve(runEvidence, 'progress-mobile-landscape-844x390.png'), fullPage: true });
    await persistTiming({ from: secondRollover, to: mobileExpectedDate, phase: 'mobile_touch',
      closingEffects: 0, status: 'completed_and_ui_refreshed',
      clickToFirstDurableCompletedMs: mobileDurableAt === null ? null : mobileDurableAt - mobileStartedAt,
      clickToUsableUiMs: mobileElapsedMs });
    await mobileStage('timing-persisted', { elapsedMs: mobileElapsedMs });
    expect(mobileElapsedMs, `mobile advance ${secondRollover}→${mobileExpectedDate} exceeded ${dailyLimitMs} ms to usable UI`).toBeLessThanOrEqual(dailyLimitMs);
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

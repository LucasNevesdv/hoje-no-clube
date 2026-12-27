import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import type { Pool } from "pg";
import { createPostgresPool } from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readTestDatabaseSettings } from "../../../backend/src/shared/config/database-config.js";
import { verifyDatabaseIdentity } from "../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { createAuthApplication } from "../../../backend/src/modules/auth/application/index.js";
import { PostgresAuthStore } from "../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js";
import { redirectLegacyApiRequestsForPage } from "./test-urls.js";
import { formatDivisionDisplayName } from "../../../backend/src/modules/catalog/domain/display-names.js";

const officialSha = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
const evidence = resolve(process.env.TASK024_RESILIENCE_EVIDENCE_DIR ??
  "docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-resilience-2026-12-22");
let admin: Pool;
let accountId: string | null = null;
let loginAttemptHash: string | null = null;
let login = "";
let password = "";
let injectedTrigger: string | null = null;
let injectedFunction: string | null = null;

test.beforeAll(async () => {
  const qaPort = Number(process.env.WORLD_TIME_EXPECTED_PORT);
  const qaCluster = process.env.WORLD_TIME_EXPECTED_CLUSTER;
  if (![5433, 5434].includes(qaPort) || !qaCluster || !/^\d{19}$/.test(qaCluster))
    throw new Error("QA recovery requires an explicit isolated port and cluster");
  const settings = readTestDatabaseSettings();
  const runtimeUrl = new URL(settings.runtimeUrl);
  const migratorUrl = new URL(settings.migratorUrl);
  if (runtimeUrl.hostname !== "127.0.0.1" || Number(runtimeUrl.port) !== qaPort ||
      runtimeUrl.pathname !== "/gestor_futebol_test" || runtimeUrl.username !== "futebas_app" ||
      migratorUrl.hostname !== "127.0.0.1" || Number(migratorUrl.port) !== qaPort ||
      migratorUrl.pathname !== "/gestor_futebol_test" || migratorUrl.username !== "futebas_migrator") {
    throw new Error("QA recovery database target mismatch");
  }
  admin = createPostgresPool(settings.migratorUrl, 2);
  await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
  const identity = (await admin.query("SELECT current_database() db,current_user role,inet_server_port() port,pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker,(SELECT system_identifier::text FROM pg_control_system()) cluster FROM pg_database WHERE datname=current_database()")).rows[0];
  if (identity.db !== "gestor_futebol_test" || identity.role !== "futebas_migrator" ||
      identity.port !== qaPort || identity.cluster !== qaCluster ||
      identity.owner !== "futebas_migrator" || identity.marker !== "futebas:task-004:test") {
    throw new Error("QA recovery identity mismatch");
  }
  const runtime = createPostgresPool(settings.runtimeUrl, 1);
  try {
    const row = (await runtime.query("SELECT current_user role,inet_server_port() port,current_database() db")).rows[0];
    if (row.role !== "futebas_app" || row.port !== qaPort || row.db !== "gestor_futebol_test") {
      throw new Error("E2E backend runtime is not futebas_app on isolated QA");
    }
  } finally { await runtime.end(); }
  login = "qa_double_click_" + randomUUID().replaceAll("-", "");
  password = randomBytes(24).toString("base64url") + "A7!";
  loginAttemptHash = createNodeAuthCrypto(settings.runtimeUrl).hashAttemptKey(login, "127.0.0.1");
  const auth = createAuthApplication(new PostgresAuthStore(admin), nodePasswordHasher,
    createNodeAuthCrypto(settings.runtimeUrl),
    { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 });
  await auth.createInitialAccount(login, password);
  accountId = (await admin.query("SELECT account_id FROM account_credentials WHERE login_normalized=$1", [login])).rows[0]?.account_id ?? null;
  if (!accountId) throw new Error("QA account creation failed");
});

test.afterAll(async () => {
  try {
    if (accountId && admin) {
      if (injectedTrigger) await admin.query(`DROP TRIGGER IF EXISTS ${injectedTrigger} ON events`);
      if (injectedFunction) await admin.query(`DROP FUNCTION IF EXISTS ${injectedFunction}()`);
      await expect.poll(async () => (await admin.query("SELECT count(*)::int active FROM save_world_advance_jobs WHERE account_id=$1 AND status IN ('accepted','running')", [accountId])).rows[0]?.active ?? 0,
        { timeout: 60_000, intervals: [250, 500, 1_000] }).toBe(0);
      if (loginAttemptHash) await admin.query("DELETE FROM auth_login_attempts WHERE key_hash=$1", [loginAttemptHash]);
      await admin.query("DELETE FROM accounts WHERE id=$1", [accountId]);
    }
  } finally { await admin?.end(); }
});

test.skip(process.env.TASK024_RESILIENCE_QA !== "1", "Dedicated recovery scenario requires an isolated QA cluster");
test("TASK-024 QA: two tabs, reload, reconnect and retry remain one civil day", async ({ page }) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  const runId = new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-") + "-" + randomUUID().slice(0, 8);
  const dir = resolve(evidence, runId);
  await mkdir(dir, { recursive: true });
  await redirectLegacyApiRequestsForPage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const selected = (await admin.query("WITH v AS (SELECT max(projection_version) projection_version FROM catalog_world_base_versions WHERE source_sha256=$1) SELECT country.name country,division.name division,club.name club,calendar.world_date::text date FROM catalog_world_calendar_templates calendar JOIN v ON v.projection_version=calendar.projection_version JOIN catalog_divisions division ON division.source_sha256=calendar.source_sha256 AND division.id=calendar.division_id JOIN catalog_countries country ON country.source_sha256=division.source_sha256 AND country.id=division.country_id JOIN catalog_clubs club ON club.source_sha256=division.source_sha256 AND club.division_id=division.id AND club.country_id=division.country_id WHERE calendar.source_sha256=$1 AND calendar.calendar_type='crossed' AND calendar.is_default AND calendar.temporal_state IN ('upcoming','in_progress') AND NOT EXISTS (SELECT 1 FROM catalog_world_match_templates m WHERE m.source_sha256=calendar.source_sha256 AND m.projection_version=calendar.projection_version AND m.world_date=calendar.world_date AND (m.home_club_id=club.id OR m.away_club_id=club.id) AND m.match_date>=calendar.world_date AND m.match_date<(date_trunc('month',calendar.world_date)+interval '2 months 3 days')::date) ORDER BY country.name,division.source_order,club.source_order,calendar.world_date LIMIT 1", [officialSha])).rows[0];
  if (!selected) throw new Error("No official crossed club selected");
  selected.division = formatDivisionDisplayName(selected.division);
  await page.goto("/login");
  await page.getByLabel("Login").fill(login);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();
  await page.locator(".slot-empty").filter({ hasText: "Vaga 1" }).getByRole("button", { name: "Novo jogo" }).click();
  await page.getByLabel("Nome do gestor").fill("QA double click");
  await page.getByRole("combobox", { name: "País", exact: true }).fill(selected.country);
  await page.getByRole("option", { name: selected.country, exact: true }).click();
  await page.getByRole("combobox", { name: "Divisão", exact: true }).fill(selected.division);
  await page.getByRole("option", { name: selected.division, exact: true }).click();
  await page.getByLabel("Buscar clube").fill(selected.club);
  await page.getByRole("button", { name: selected.club, exact: true }).click();
  await page.getByRole("button", { name: "Iniciar jogo" }).click();
  await expect(page).toHaveURL(/\/career\/[0-9a-f-]+$/);
  const saveId = page.url().split("/").at(-1)!;
  const before = (await admin.query("SELECT world_date::text world_date FROM saves WHERE account_id=$1 AND id=$2", [accountId, saveId])).rows[0].world_date as string;
  const jobsBefore = Number((await admin.query("SELECT count(*)::int n FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2", [accountId, saveId])).rows[0].n);
  const continueResponses: number[] = [];
  page.on("response", response => { if (new URL(response.url()).pathname.endsWith("/world-time/continue")) continueResponses.push(response.status()); });
  const button = page.getByRole("button", { name: "Avançar um dia", exact: true });
  await expect(button).toBeEnabled();
  await button.dblclick();
  const target = new Date(before + "T00:00:00.000Z"); target.setUTCDate(target.getUTCDate() + 1);
  const expected = target.toISOString().slice(0, 10);
  await expect.poll(async () => (await admin.query("SELECT world_date::text world_date FROM saves WHERE account_id=$1 AND id=$2", [accountId, saveId])).rows[0]?.world_date,
    { timeout: 60_000, intervals: [250, 500, 1_000] }).toBe(expected);
  const after = (await admin.query("SELECT world_date::text world_date FROM saves WHERE account_id=$1 AND id=$2", [accountId, saveId])).rows[0].world_date as string;
  const jobsAfter = Number((await admin.query("SELECT count(*)::int n FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2", [accountId, saveId])).rows[0].n);
  const outcome = { runId, runtimeRole: "futebas_app", database: "gestor_futebol_test", port: Number(process.env.WORLD_TIME_EXPECTED_PORT),
    scenario: "double-click", selectedClub: selected.club, before, expected, after, jobsBefore, jobsAfter,
    continueHttpStatuses: continueResponses, result: after === expected && jobsAfter === jobsBefore + 1 ? "CONFIRMADO" : "REPRODUZIDO" };
  await writeFile(resolve(dir, "double-click.json"), JSON.stringify(outcome, null, 2) + "\n");
  await page.screenshot({ path: resolve(dir, "double-click-result.png"), fullPage: true });
  expect(after).toBe(expected);
  expect(jobsAfter).toBe(jobsBefore + 1);

  const secondTab = await page.context().newPage();
  await secondTab.goto(`/career/${saveId}`);
  await secondTab.waitForLoadState("domcontentloaded");
  await expect(secondTab.getByRole("heading", { name: "Calendário da carreira", exact: true })).toBeVisible();
  const secondTabAdvance = secondTab.locator(".career-world-time button");
  await expect(secondTabAdvance).toBeEnabled({ timeout: 20_000 });
  const secondTabBase = after;
  const jobsBeforeTabs = jobsAfter;
  const pageAdvance = page.locator(".career-world-time button");
  await expect(pageAdvance).toBeEnabled({ timeout: 20_000 });
  const tabContinueRequests: string[] = [];
  for (const candidate of [page, secondTab]) candidate.on("request", request => {
    if (new URL(request.url()).pathname.endsWith("/world-time/continue")) tabContinueRequests.push(new URL(request.url()).pathname);
  });
  const nextButtons = [
    pageAdvance,
    secondTabAdvance
  ];
  await Promise.allSettled(nextButtons.map(button => button.click()));
  const afterTabs = new Date(`${secondTabBase}T00:00:00.000Z`);
  afterTabs.setUTCDate(afterTabs.getUTCDate() + 1);
  const afterTabsDate = afterTabs.toISOString().slice(0, 10);
  await expect.poll(async () => (await admin.query("SELECT world_date::text world_date FROM saves WHERE account_id=$1 AND id=$2", [accountId, saveId])).rows[0]?.world_date,
    { timeout: 60_000, intervals: [250, 500, 1_000] }).toBe(afterTabsDate);
  const jobsAfterTabs = Number((await admin.query("SELECT count(*)::int n FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2", [accountId, saveId])).rows[0].n);
  expect(tabContinueRequests.length).toBe(2);
  expect(jobsAfterTabs).toBe(jobsBeforeTabs + 1);
  await writeFile(resolve(dir, "two-tabs.json"), JSON.stringify({ before: secondTabBase, after: afterTabsDate,
    continueRequests: tabContinueRequests.length, jobsBefore: jobsBeforeTabs, jobsAfter: jobsAfterTabs,
    outcome: "CONFIRMADO: duas abas enviaram e criaram apenas um job de um dia" }, null, 2) + "\n");

  const delayedTrigger = `qa_t024_delay_${randomUUID().replaceAll("-", "")}`;
  const delayedFunction = `${delayedTrigger}_fn`;
  const saveLiteral = saveId.replaceAll("'", "''");
  injectedTrigger = delayedTrigger;
  injectedFunction = delayedFunction;
  await admin.query(`CREATE FUNCTION ${delayedFunction}() RETURNS trigger LANGUAGE plpgsql AS $qa$
    BEGIN IF NEW.save_id::text='${saveLiteral}' AND NEW.event_type='world.day-processing-started' THEN PERFORM pg_sleep(5); END IF; RETURN NEW; END $qa$`);
  await admin.query(`CREATE TRIGGER ${delayedTrigger} BEFORE INSERT ON events FOR EACH ROW EXECUTE FUNCTION ${delayedFunction}()`);
  const reloadBase = afterTabsDate;
  const jobsBeforeReload = jobsAfterTabs;
  await page.getByRole("button", { name: "Avançar um dia", exact: true }).click();
  await expect.poll(async () => (await admin.query("SELECT status FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2 ORDER BY created_at DESC LIMIT 1", [accountId, saveId])).rows[0]?.status,
    { timeout: 10_000, intervals: [100, 200, 500] }).toMatch(/accepted|running/);
  await page.reload();
  await expect(page.getByRole("progressbar", { name: /Processamento do dia/ })).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => (await admin.query("SELECT world_date::text world_date FROM saves WHERE account_id=$1 AND id=$2", [accountId, saveId])).rows[0]?.world_date,
    { timeout: 60_000, intervals: [250, 500, 1_000] }).toBe(afterCivilDay(reloadBase));
  await admin.query(`DROP TRIGGER IF EXISTS ${delayedTrigger} ON events`);
  await admin.query(`DROP FUNCTION IF EXISTS ${delayedFunction}()`);
  injectedTrigger = null;
  injectedFunction = null;
  const jobsAfterReload = Number((await admin.query("SELECT count(*)::int n FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2", [accountId, saveId])).rows[0].n);
  expect(jobsAfterReload).toBe(jobsBeforeReload + 1);
  await writeFile(resolve(dir, "reload-during-job.json"), JSON.stringify({ from: reloadBase, to: afterCivilDay(reloadBase),
    jobsBefore: jobsBeforeReload, jobsAfter: jobsAfterReload, outcome: "CONFIRMADO: reload retomou o job ativo e avançou uma data" }, null, 2) + "\n");

  const disconnectBase = afterCivilDay(reloadBase);
  const jobsBeforeDisconnect = jobsAfterReload;
  // The first tab created the preceding job; reconcile the observer tab before
  // intentionally dropping its next polling response.
  await secondTab.reload();
  await expect(secondTab.getByRole("heading", { name: "Calendário da carreira", exact: true })).toBeVisible();
  let blockedPolls = 0;
  let restorePolling = false;
  const recoveryKeys: string[] = [];
  secondTab.on("request", request => {
    if (new URL(request.url()).pathname.endsWith("/world-time/continue")) {
      recoveryKeys.push(request.headers()["idempotency-key"] ?? "");
    }
  });
  await secondTab.route("**/world-time", async route => {
    if (!restorePolling && route.request().method() === "GET" && new URL(route.request().url()).pathname.endsWith("/world-time")) {
      blockedPolls += 1;
      await route.abort("failed");
    } else await route.continue();
  });
  await expect(secondTabAdvance).toBeEnabled({ timeout: 20_000 });
  await secondTabAdvance.click();
  await expect(secondTab.getByRole("alert").filter({ hasText: "Sem conexão. Tente consultar novamente." })).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => (await admin.query("SELECT world_date::text world_date FROM saves WHERE account_id=$1 AND id=$2", [accountId, saveId])).rows[0]?.world_date,
    { timeout: 60_000, intervals: [250, 500, 1_000] }).toBe(afterCivilDay(disconnectBase));
  restorePolling = true;
  await secondTab.unroute("**/world-time");
  await expect(secondTab.getByRole("status").filter({ hasText: "Avanço confirmado. Calendário e financeiro atualizados." })).toBeVisible({ timeout: 15_000 });
  const jobsAfterDisconnect = Number((await admin.query("SELECT count(*)::int n FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2", [accountId, saveId])).rows[0].n);
  expect(blockedPolls).toBeGreaterThan(0);
  expect(jobsAfterDisconnect).toBe(jobsBeforeDisconnect + 1);
  const replay = secondTabAdvance;
  await expect(replay).toBeVisible({ timeout: 10_000 });
  await expect(replay).toBeEnabled({ timeout: 10_000 });
  await replay.click();
  await expect.poll(async () => (await admin.query("SELECT count(*)::int n FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2", [accountId, saveId])).rows[0].n)
    .toBe(jobsBeforeDisconnect + 1);
  expect(recoveryKeys.length).toBe(2);
  expect(recoveryKeys[0]).not.toBe("");
  expect(recoveryKeys[0]).toBe(recoveryKeys[1]);
  await writeFile(resolve(dir, "poll-reconnect.json"), JSON.stringify({ from: disconnectBase, to: afterCivilDay(disconnectBase),
    blockedPolls, jobsBefore: jobsBeforeDisconnect, jobsAfter: jobsAfterDisconnect,
    replayCount: recoveryKeys.length, replayedKeysMatch: recoveryKeys[0] === recoveryKeys[1],
    outcome: "CONFIRMADO: polling reconectou e a resposta perdida foi recuperada com a mesma chave/job" }, null, 2) + "\n");

  // The original continue response was intentionally lost. Reload to reconcile
  // this tab with the committed job before starting the independent retry case.
  await secondTab.reload();
  await expect(secondTab.getByRole("heading", { name: "Calendário da carreira", exact: true })).toBeVisible();
  await expect(secondTabAdvance).toBeEnabled({ timeout: 20_000 });
  const failureBase = afterCivilDay(disconnectBase);
  const jobsBeforeFailure = jobsAfterDisconnect;
  const failTrigger = `qa_t024_fail_${randomUUID().replaceAll("-", "")}`;
  const failFunction = `${failTrigger}_fn`;
  injectedTrigger = failTrigger;
  injectedFunction = failFunction;
  await admin.query(`CREATE FUNCTION ${failFunction}() RETURNS trigger LANGUAGE plpgsql AS $qa$
    BEGIN IF NEW.save_id::text='${saveLiteral}' AND NEW.event_type='world.day-processing-started' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='qa-task024-injected-failure'; END IF; RETURN NEW; END $qa$`);
  await admin.query(`CREATE TRIGGER ${failTrigger} BEFORE INSERT ON events FOR EACH ROW EXECUTE FUNCTION ${failFunction}()`);
  await expect(secondTabAdvance).toBeEnabled({ timeout: 20_000 });
  await secondTabAdvance.click();
  await expect(secondTab.getByRole("button", { name: "Tentar novamente", exact: true })).toBeVisible({ timeout: 20_000 });
  const failedState = (await admin.query("SELECT j.status,j.failure_code,s.world_date::text world_date FROM save_world_advance_jobs j JOIN saves s ON s.account_id=j.account_id AND s.id=j.save_id WHERE j.account_id=$1 AND j.save_id=$2 ORDER BY j.created_at DESC LIMIT 1", [accountId, saveId])).rows[0];
  expect(failedState).toMatchObject({ status: "recoverable", world_date: failureBase });
  await admin.query(`DROP TRIGGER IF EXISTS ${failTrigger} ON events`);
  await admin.query(`DROP FUNCTION IF EXISTS ${failFunction}()`);
  injectedTrigger = null;
  injectedFunction = null;
  await secondTab.getByRole("button", { name: "Tentar novamente", exact: true }).click();
  await expect.poll(async () => (await admin.query("SELECT world_date::text world_date FROM saves WHERE account_id=$1 AND id=$2", [accountId, saveId])).rows[0]?.world_date,
    { timeout: 60_000, intervals: [250, 500, 1_000] }).toBe(afterCivilDay(failureBase));
  const jobsAfterFailure = Number((await admin.query("SELECT count(*)::int n FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2", [accountId, saveId])).rows[0].n);
  expect(jobsAfterFailure).toBe(jobsBeforeFailure + 1);
  await writeFile(resolve(dir, "controlled-failure-retry.json"), JSON.stringify({ from: failureBase, to: afterCivilDay(failureBase),
    injectedCode: failedState.failure_code, statusBeforeRetry: failedState.status, jobsBefore: jobsBeforeFailure,
    jobsAfter: jobsAfterFailure, outcome: "CONFIRMADO: falha isolada virou recoverable; retry retomou o mesmo job" }, null, 2) + "\n");

  const persisted = async (target: string) => (await admin.query<{
    date: string; revision: string; jobs: number; job_id: string; job_status: string; advances: number; outbox: number
  }>(`SELECT s.world_date::text date,s.revision::text,
      (SELECT count(*)::int FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id) jobs,
      last_job.id job_id,last_job.status job_status,count(e.event_id)::int advances,count(o.event_id)::int outbox
    FROM saves s
    LEFT JOIN LATERAL (SELECT id,status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
      ORDER BY created_at DESC LIMIT 1) last_job ON true
    LEFT JOIN events e ON e.account_id=s.account_id AND e.save_id=s.id AND e.event_type='world.date-advanced'
      AND e.effective_game_date=$3 AND e.payload->>'jobId'=last_job.id::text
    LEFT JOIN event_outbox o ON o.account_id=e.account_id AND o.save_id=e.save_id AND o.event_id=e.event_id
    WHERE s.account_id=$1 AND s.id=$2 GROUP BY s.account_id,s.id,s.world_date,s.revision,last_job.id,last_job.status`,
    [accountId,saveId,target])).rows[0]!;
  const nextLabel = (date: string) => `Próximo dia a processar: ${afterCivilDay(date).split("-").reverse().join("/")}`;
  const base = afterCivilDay(failureBase);
  const conflictTarget = afterCivilDay(base);
  const advance = page.getByRole("button", { name: "Avançar um dia", exact: true });
  await Promise.all([page.reload(),secondTab.reload()]);
  await expect(page.getByText(nextLabel(base), { exact:true })).toBeVisible();
  await expect(secondTab.getByText(nextLabel(base), { exact:true })).toBeVisible();
  const beforeConflict = await persisted(conflictTarget);
  const held = await holdContinue(page,async () => {
    await advance.focus();
    await expect(advance).toBeFocused();
    await advance.press("Enter");
  });
  const stale = held.route.request();
  expect(stale.postDataJSON()).toEqual({ expectedRevision:beforeConflict.revision,expectedWorldDate:base });
  const beforeWinner = await persisted(conflictTarget);
  expect(beforeWinner).toEqual(beforeConflict);
  const [winning] = await Promise.all([
    secondTab.waitForResponse(response => response.url() === stale.url() && response.request().method() === "POST"),
    secondTab.getByRole("button",{name:"Avançar um dia",exact:true}).click()
  ]);
  expect(winning.request().postDataJSON()).toEqual(stale.postDataJSON());
  expect(winning.request().headers()["idempotency-key"] === stale.headers()["idempotency-key"]).toBe(false);
  expect(winning.status(),JSON.stringify({from:base,beforeWinner,response:await winning.json()})).toBe(202);
  const winnerId = (await winning.json()).job.id;
  await expect.poll(() => persisted(conflictTarget)).toMatchObject({date:conflictTarget,jobs:jobsAfterFailure+1,
    job_id:winnerId,job_status:"completed",advances:1,outbox:1});
  try { await held.route.continue(); } finally { await held.stop(); }
  const rejected = await stale.response();
  expect(rejected?.status()).toBe(409);
  expect(await rejected!.json()).toEqual({error:"career_changed"});
  await expect(page.getByRole("alert").filter({ hasText:"O calendário foi atualizado por outra operação." })).toBeVisible();
  await expect(page.getByText(nextLabel(conflictTarget),{exact:true})).toBeVisible();
  await expect(advance).toBeEnabled();
  const afterConflict = await persisted(conflictTarget);
  expect(afterConflict).toMatchObject({date:conflictTarget,jobs:jobsAfterFailure+1,job_id:winnerId,advances:1,outbox:1});
  await writeFile(resolve(dir,"stale-revision-409.json"),JSON.stringify({ activation:"Enter",staleDate:base,
    staleRevision:beforeConflict.revision,jobsBeforeWinner:beforeWinner.jobs,
    bothSubmittedSameDateAndRevision:true,http:409,error:"career_changed",after:afterConflict },null,2));

  const lostTarget = afterCivilDay(conflictTarget);
  const undelivered = await holdContinue(page,() => advance.click());
  const original = undelivered.route.request();
  const accepted = await undelivered.route.fetch(); // real authenticated POST, response withheld from the page
  expect(accepted.status()).toBe(202);
  const originalResult = await accepted.json();
  expect(originalResult.replayed).toBe(false);
  const jobId = originalResult.job.id;
  await expect.poll(() => persisted(lostTarget)).toMatchObject({date:lostTarget,jobs:afterConflict.jobs+1,
    job_id:jobId,job_status:"completed",advances:1,outbox:1});
  const committed = await persisted(lostTarget);
  try { await undelivered.route.abort("connectionreset"); } finally { await undelivered.stop(); }
  await accepted.dispose();
  const resume = page.getByRole("button",{name:"Retomar solicitação",exact:true});
  await expect(resume).toBeEnabled();
  const [replayResponse] = await Promise.all([
    page.waitForResponse(response => response.url() === original.url() && response.request().method() === "POST"),
    resume.click()
  ]);
  expect(replayResponse.status()).toBe(202);
  const replayKey = replayResponse.request().headers()["idempotency-key"];
  expect(replayKey).toBeTruthy();
  expect(replayKey).toBe(original.headers()["idempotency-key"]);
  expect(replayResponse.request().postDataJSON()).toEqual(original.postDataJSON());
  expect(await replayResponse.json()).toMatchObject({replayed:true,job:{id:jobId}});
  await page.reload();
  await expect(page.getByText(nextLabel(lostTarget),{exact:true})).toBeVisible();
  await expect(advance).toBeEnabled();
  expect(await persisted(lostTarget)).toEqual(committed);
  await writeFile(resolve(dir,"lost-post-after-commit.json"),JSON.stringify({from:conflictTarget,to:lostTarget,
    serverStatus:202,abortedAfterCommit:true,matchedReplayKey:true,replayStatus:replayResponse.status(),
    beforeAbort:committed,afterReload:await persisted(lostTarget) },null,2));
  await secondTab.close();
});

async function holdContinue(page: Page, submit: () => Promise<void>) {
  const pattern = "**/world-time/continue";
  let capture!: (route: Route) => void;
  const captured = new Promise<Route>(resolveRoute => { capture=resolveRoute; });
  const handler = (route: Route) => {
    if (route.request().method() === "POST") capture(route);
    else return route.continue();
  };
  await page.route(pattern,handler);
  const stop = () => page.unroute(pattern,handler);
  // Removing Chromium's last interceptor resumes paused network requests automatically.
  // The caller must continue or abort the captured request before removing the interceptor.
  try { await submit(); return { route:await captured,stop }; }
  catch (error) { await stop(); throw error; }
}

function afterCivilDay(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

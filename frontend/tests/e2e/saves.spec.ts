import { crestScenario } from "../manual/crest-scenario.js";
import { seedFinanceOverview } from "../../../backend/tests/fixtures/finance-overview.js";
import { portraitScenario } from "../manual/portrait-scenario.js";
import {lineupEditorScenario} from "../manual/lineup-editor-scenario.js";
import {tacticsScenario} from "../manual/tactics-scenario.js";
import { ImportCatalog } from "../../../backend/src/modules/catalog/application/use-cases/import-catalog.js";
import { PostgresCatalogStore } from "../../../backend/src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { validateCatalog } from "../../../backend/src/modules/catalog/domain/validate-catalog.js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";
import { expect, test, type Page } from "@playwright/test";
import { createAuthApplication } from "../../../backend/src/modules/auth/application/index.js";
import { createFinanceApplication } from "../../../backend/src/modules/finance/application/index.js";
import { PostgresFinanceStore } from "../../../backend/src/modules/finance/infrastructure/postgres/postgres-finance-store.js";
import { nodeIdGenerator, nodePayloadHasher } from "../../../backend/src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresTransaction } from "../../../backend/src/modules/save-context/infrastructure/postgres/postgres-transaction.js";
import { PostgresUnitOfWork } from "../../../backend/src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { PostgresAuthStore } from "../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js";
import { PostgresIdentityReconciliationStore } from "../../../backend/src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { createPostgresPool } from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readTestDatabaseSettings } from "../../../backend/src/shared/config/database-config.js";
import { runMigrations, verifyDatabaseIdentity } from "../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { PostgresWorldBasePreparation } from "../../../backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { API_BASE_URL, WEB_BASE_URL, redirectLegacyApiRequestsForPage } from "./test-urls.js";

test.beforeEach(async ({ page }) => redirectLegacyApiRequestsForPage(page));

interface TestAccount {
  accountId: string;
  login: string;
  password: string;
  attemptHash: string;
}

let migratorPool: Pool;
let runtimePool: Pool;
let accounts: TestAccount[] = [];
let accountCreator: ReturnType<typeof createAuthApplication>;
let identityStore: PostgresIdentityReconciliationStore;
let identityRemovedForHash: string | null = null;
let preparedBaseCorruptedForHash: string | null = null;
let cryptoServices: ReturnType<typeof createNodeAuthCrypto>;
let financeApplication: ReturnType<typeof createFinanceApplication>;

function e2eProgress(step: string, phase: "start" | "end" | "error", details: Record<string, unknown> = {}): void {
  if (process.env.E2E_DIAGNOSTICS !== "1") return;
  console.info(`FUTEBAS_E2E_PROGRESS ${JSON.stringify({
    at: new Date().toISOString(),
    test: test.info().titlePath.join(" › "),
    step,
    phase,
    ...details
  })}`);
}

async function measuredCleanupStep<T>(step: string, operation: () => Promise<T>): Promise<T> {
  const started = performance.now();
  e2eProgress(step, "start");
  try {
    const result = await operation();
    e2eProgress(step, "end", { durationMs: Math.round(performance.now() - started) });
    return result;
  } catch (error) {
    e2eProgress(step, "error", { durationMs: Math.round(performance.now() - started), errorType: error instanceof Error ? error.name : "unknown" });
    throw error;
  }
}

function password(): string {
  return `${randomBytes(24).toString("base64url")}A7!`;
}

async function createAccount(): Promise<TestAccount> {
  const login = `saves_e2e_${randomUUID().replaceAll("-", "")}`;
  const secret = password();
  await accountCreator.createInitialAccount(login, secret);
  const found = await migratorPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized = $1",
    [login.toLocaleLowerCase("en-US")]
  );
  const accountId = found.rows[0]?.account_id;
  if (!accountId) throw new Error("A conta temporária da prova do painel não foi criada.");
  const account = {
    accountId,
    login,
    password: secret,
    attemptHash: cryptoServices.hashAttemptKey(login.toLocaleLowerCase("en-US"), "127.0.0.1")
  };
  accounts.push(account);
  return account;
}

async function signIn(page: Page, account: TestAccount): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Login").fill(account.login);
  await page.getByLabel("Senha").fill(account.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();
}

async function chooseCatalogOption(page: Page, label: string, value: string): Promise<void> {
  await catalogPickerInput(page, label).fill(value);
  await page.getByRole("option", { name: value, exact: true }).click();
}

function catalogPickerInput(page: Page, label: string) {
  return page.getByRole("combobox", { name: label, exact: true });
}

async function chooseCatalogOptionByKeyboard(page: Page, label: string, value: string): Promise<void> {
  const input = catalogPickerInput(page, label);
  await input.fill(value);
  await input.press("Enter");
  await expect(input).toHaveValue(value);
}

async function openNewGame(page: Page, slotNumber = 1): Promise<void> {
  await page.locator(".slot-empty").filter({ hasText: `Vaga ${slotNumber}` }).getByRole("button", { name: "Novo jogo" }).click();
}

async function startAnnualCareer(page: Page, managerName: string, slotNumber = 1): Promise<void> {
  await openNewGame(page, slotNumber);
  await page.getByLabel("Nome do gestor").fill(managerName);
  await page.getByLabel("Nome do gestor").focus();
  await page.keyboard.press("Tab");
  await expect(catalogPickerInput(page, "País")).toBeFocused();
  await chooseCatalogOption(page, "País", "Testland");
  await chooseCatalogOption(page, "Divisão", "Annual Test League");
  await page.getByLabel("Buscar clube").fill("Northvale");
  await expect(page.getByRole("button", { name: /Eastfield/ })).toHaveCount(0);
  const secondPage = await page.evaluate(async () => {
    const query = new URLSearchParams({ countryId: "fixture-country-testland", divisionId: "fixture-division-annual", page: "2", pageSize: "20" });
    const response = await fetch(`http://127.0.0.1:3000/catalog/selection/clubs?${query}`, { credentials: "include", cache: "no-store" });
    return await response.json() as { page: number; total: number; items: unknown[] };
  });
  expect(secondPage).toMatchObject({ page: 2, total: 2, items: [] });
  await page.getByRole("button", { name: /Northvale FC/ }).click();
  await expect(page.getByText(/janeiro de 2027/)).toBeVisible();
  await page.getByRole("button", { name: "Iniciar jogo" }).click();
  await expect(page).toHaveURL(/\/saves\/[0-9a-f-]+\/preparing$/i);
}

test.describe("painel de saves com API, worker e PostgreSQL reais", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(90_000);

  test.beforeAll(async () => {
    const settings = readTestDatabaseSettings();
    migratorPool = createPostgresPool(settings.migratorUrl, 2);
    runtimePool = createPostgresPool(settings.runtimeUrl, 4);
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
    await runMigrations(migratorPool, "test", `${process.cwd()}/backend/migrations`);
    const fixture = await migratorPool.query<{ source_sha256: string; players: number; ready: boolean }>(
      `SELECT version.source_sha256,base.player_count AS players,
              base.is_current AND base.player_count > 0 AND base.player_count =
                (SELECT count(*) FROM catalog_world_player_base player WHERE player.source_sha256 = base.source_sha256 AND player.projection_version = base.projection_version) AS ready
       FROM catalog_import_versions version JOIN catalog_world_base_versions base
         ON base.source_sha256 = version.source_sha256 AND base.is_current
       WHERE version.status = 'complete' AND version.is_active LIMIT 1`
    );
    if (!fixture.rows[0]?.ready || fixture.rows[0].players < 1) {
      throw new Error("O servidor E2E precisa importar a fixture e preparar a projeção do mundo antes de iniciar os testes.");
    }
    cryptoServices = createNodeAuthCrypto(settings.runtimeUrl);
    const financeUow = new PostgresUnitOfWork(runtimePool, client => Object.assign(new PostgresTransaction(client), {
      finance: new PostgresFinanceStore(client)
    }));
    financeApplication = createFinanceApplication(financeUow, { ids: nodeIdGenerator, payloadHasher: nodePayloadHasher });
    identityStore = new PostgresIdentityReconciliationStore(migratorPool);
    accountCreator = createAuthApplication(
      new PostgresAuthStore(migratorPool),
      nodePasswordHasher,
      cryptoServices,
      { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 }
    );
  });

  test("reconcilia o cabeçalho quando o primeiro polling já encontra o avanço concluído", async ({ page, context }) => {
    const account = await createAccount();
    await signIn(page, account);
    await startAnnualCareer(page, "QA calendário em duas abas");
    await expect(page).toHaveURL(/\/career\/[0-9a-f-]+$/i, { timeout: 30_000 });
    const careerUrl = page.url();
    const saveId = new URL(careerUrl).pathname.split("/").at(-1)!;
    const reopened = await context.newPage();
    await redirectLegacyApiRequestsForPage(reopened);
    let releaseCalendar!: () => void;
    const calendarBarrier = new Promise<void>(resolveBarrier => { releaseCalendar = resolveBarrier; });
    await reopened.route("**/world-time", async route => {
      await calendarBarrier;
      await route.continue();
    });
    try {
      await reopened.goto(careerUrl);
      const reopenedDate = reopened.locator(".career-essential-date dd");
      await expect(reopenedDate).toHaveText("1 de janeiro de 2027");
      await page.getByRole("button", { name: "Continuar", exact: true }).click();
      await expect(page.locator(".career-essential-date dd")).toHaveText("31 de janeiro de 2027", { timeout: 30_000 });
      releaseCalendar();
      await expect(reopened.getByText("Sua carreira foi atualizada.")).toBeVisible();
      await expect(reopenedDate).toHaveText("31 de janeiro de 2027");
      const result = await migratorPool.query(
        `SELECT (SELECT count(*)::int FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2) jobs,
                (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type='world.advance-request') receipts,
                world_date::text
           FROM saves WHERE account_id=$1 AND id=$2`,
        [account.accountId, saveId]
      );
      expect(result.rows[0]).toEqual({ jobs: 1, receipts: 1, world_date: "2027-01-31" });
    } finally {
      releaseCalendar();
      await reopened.close();
    }
  });

  test.beforeEach(async () => {
    e2eProgress("beforeEach:verify-database", "start");
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    accounts = [];
    e2eProgress("beforeEach:verify-database", "end");
  });

  test.afterEach(async () => {
    const cleanupStarted = performance.now();
    e2eProgress("afterEach:start", "start", { trackedAccounts: accounts.length });
    await measuredCleanupStep("afterEach:drop-fixture-trigger", () => migratorPool.query("DROP TRIGGER IF EXISTS task015_e2e_fail_initialization_after_create ON save_world_initializations").then(() => undefined));
    await measuredCleanupStep("afterEach:drop-fixture-function", () => migratorPool.query("DROP FUNCTION IF EXISTS task015_e2e_corrupt_prepared_base_after_create()").then(() => undefined));
    if (preparedBaseCorruptedForHash) {
      await measuredCleanupStep("afterEach:restore-world-base", () => migratorPool.query(
        `UPDATE catalog_world_base_versions base
         SET player_count = (SELECT count(*) FROM catalog_players player WHERE player.source_sha256 = base.source_sha256)
         WHERE base.source_sha256 = $1 AND base.player_count = 0`,
        [preparedBaseCorruptedForHash]
      ).then(() => undefined));
      preparedBaseCorruptedForHash = null;
    }
    if (identityRemovedForHash) {
      await measuredCleanupStep("afterEach:restore-identities", async () => {
        await identityStore.initializeAssignments(identityRemovedForHash!);
        await new PostgresWorldBasePreparation(migratorPool).prepare(identityRemovedForHash!);
      });
      identityRemovedForHash = null;
    }
    if (accounts.length) {
      await measuredCleanupStep("afterEach:verify-test-target", () => verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator"));
      await measuredCleanupStep("afterEach:wait-for-initialization-jobs", () => expect.poll(async () => {
        const result = await migratorPool.query<{ active_jobs: number }>(
          `SELECT count(*)::int AS active_jobs FROM save_world_initializations
           WHERE account_id = ANY($1::uuid[]) AND status IN ('pending', 'running')`,
          [accounts.map((item) => item.accountId)]
        );
        return result.rows[0]?.active_jobs ?? 0;
      }, { timeout: 60_000, intervals: [100, 250, 500, 1_000] }).toBe(0));
      if (process.env.E2E_RETAIN_TEST_ACCOUNTS === "1") {
        // This suite runs against a dedicated disposable database. Keep its synthetic accounts
        // until the whole run ends; cascading deletion of full official careers can dominate QA.
        accounts = [];
        e2eProgress("afterEach:end-retained", "end", { durationMs: Math.round(performance.now() - cleanupStarted) });
        return;
      }
      const accountIds = accounts.map((item) => item.accountId);
      const attemptHashes = accounts.map((item) => item.attemptHash);
      await measuredCleanupStep("afterEach:delete-login-attempts", () => migratorPool.query("DELETE FROM auth_login_attempts WHERE key_hash = ANY($1::text[])", [attemptHashes]).then(() => undefined));
      await measuredCleanupStep("afterEach:delete-account-cascade", () => migratorPool.query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [accountIds]).then(() => undefined));
      accounts = [];
    }
    e2eProgress("afterEach:end", "end", { durationMs: Math.round(performance.now() - cleanupStarted) });
  });

  test.afterAll(async () => {
    await Promise.all([migratorPool.end(), runtimePool.end()]);
  });

  test("cria no slot escolhido, mantém o nome do gestor e permite continuar, editar e excluir", async ({ page }) => {
    const account = await createAccount();
    await page.setViewportSize({ width: 320, height: 780 });
    await signIn(page, account);
    await expect(page.locator(".slot-empty")).toHaveCount(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);

    const evidenceDirectory = resolve(process.cwd(), "docs/entregas/evidencias");
    await mkdir(evidenceDirectory, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-saves-vazios-1440x900.png") });
    await openNewGame(page, 1);
    await expect(page.getByRole("heading", { name: "Novo jogo" })).toBeVisible();
    await expect(page.getByLabel("Nome do gestor")).toBeVisible();
    await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-nova-carreira-1440x900.png") });
    await page.goto("/saves");
    await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();

    const managerName = "Lucas";
    await startAnnualCareer(page, managerName, 4);
    await expect(page.getByText(`Gestor: ${managerName}`, { exact: true })).toBeVisible({ timeout: 30_000 });

    await page.goBack();
    await expect(page).toHaveURL(/\/saves\/new\?slot=4$/);
    await expect(page.getByRole("heading", { name: "Novo jogo" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Novo jogo" })).toBeVisible();
    await page.getByRole("button", { name: "Meus jogos" }).click();
    await expect(page).toHaveURL(/\/saves$/);

    const saves = await migratorPool.query<{ id: string; count: string }>(
      `SELECT s.id, s.manager_name, s.name, (SELECT count(*)::text FROM save_world_initializations j WHERE j.account_id = s.account_id AND j.save_id = s.id) AS count
       FROM saves s WHERE s.account_id = $1 AND s.lifecycle_state <> 'deleted'`,
      [account.accountId]
    );
    expect(saves.rows).toHaveLength(1);
    expect(saves.rows[0]).toMatchObject({ manager_name: managerName, name: managerName });
    const saveId = saves.rows[0]!.id;
    await expect.poll(async () => {
      const result = await migratorPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM save_world_initializations WHERE account_id = $1 AND save_id = $2",
        [account.accountId, saveId]
      );
      return result.rows[0]?.count;
    }, { timeout: 20_000 }).toBe("1");
    const afterWorkerClaim = await migratorPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM saves WHERE account_id = $1 AND lifecycle_state <> 'deleted'",
      [account.accountId]
    );
    expect(afterWorkerClaim.rows[0]?.count).toBe("1");
    await expect.poll(async () => {
      const result = await migratorPool.query<{ status: string }>("SELECT lifecycle_state AS status FROM saves WHERE id = $1", [saveId]);
      return result.rows[0]?.status;
    }, { timeout: 40_000 }).toBe("ready");

    const persisted = await migratorPool.query<{ world_date: string; club_id: string; status: string }>(
      "SELECT world_date::text AS world_date, club_id, lifecycle_state AS status FROM saves WHERE id = $1 AND account_id = $2",
      [saveId, account.accountId]
    );
    expect(persisted.rows[0]).toEqual({ world_date: "2027-01-01", club_id: "fixture-club-northvale", status: "ready" });
    await migratorPool.query(
      `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
       VALUES($1,$2,'fixture-club-northvale',$3::jsonb)
       ON CONFLICT(account_id,save_id,club_id) DO UPDATE SET field_overrides=EXCLUDED.field_overrides`,
      [account.accountId, saveId, JSON.stringify({ balanceCents: "100" })]
    );
    const financeRevision = await migratorPool.query<{ revision: string }>("SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2", [account.accountId, saveId]);
    const browserObligation = await financeApplication.createObligation({ accountId: account.accountId, saveId },
      `task021-e2e-obligation-${saveId}`, BigInt(financeRevision.rows[0]!.revision), {
        direction: "payable", clubId: "fixture-club-northvale", counterpartyType: "person", counterpartyId: null,
        counterpartyName: "Credor sintético", beneficiaryId: "browser-beneficiary",
        beneficiaryName: "Ana da fixture", category: "Folha", sourceType: "task021-browser-fixture",
        sourceId: `obligation-${saveId}`, installmentNumber: 1, amountCents: "101", dueDate: "2027-01-01", currency: "BRL"
      }, { type: "account", id: account.accountId });
    expect(browserObligation.obligation.amountCents).toBe("101");
    await expect.poll(async () => {
      const row = await migratorPool.query<{ state: string }>(
        "SELECT state FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_id=$3",
        [account.accountId, saveId, `obligation-${saveId}`]
      );
      return row.rows[0]?.state;
    }, { timeout: 15_000, intervals: [100, 250, 500, 1_000] }).toBe("overdue");
    const browserFinanceCheck = await page.evaluate(async ({ currentSaveId, apiBaseUrl }) => {
      const [saveResponse, ledgerResponse, invalidPageResponse, obligationsResponse] = await Promise.all([
        fetch(`${apiBaseUrl}/saves/${currentSaveId}`, { credentials: "include", cache: "no-store" }),
        fetch(`${apiBaseUrl}/saves/${currentSaveId}/finance/clubs/fixture-club-northvale?page=1&pageSize=10`, { credentials: "include", cache: "no-store" }),
        fetch(`${apiBaseUrl}/saves/${currentSaveId}/finance/clubs/fixture-club-northvale?page=0`, { credentials: "include", cache: "no-store" }),
        fetch(`${apiBaseUrl}/saves/${currentSaveId}/finance/clubs/fixture-club-northvale/obligations`, { credentials: "include", cache: "no-store" })
      ]);
      const saveBody = await saveResponse.json() as { save: { clubCashCents: string | null; revision: string } };
      const ledgerBody = await ledgerResponse.json() as { finance: { clubId: string; gameDate: string; balanceCents: string; openingBalanceCents: string; netCashMovementsCents: string; entriesTotal: string; reconciled: boolean } };
      const obligationBody = await obligationsResponse.json() as { financeObligations: { agenda: { total: number; overduePayablesCents: string; alert: { shortfallCents: string } | null }; cashAvailableCents: string; reservedCents: string } };
      const payRequest = () => fetch(`${apiBaseUrl}/saves/${currentSaveId}/finance/clubs/fixture-club-northvale/obligations/pay-category`, {
        method: "POST", credentials: "include", cache: "no-store",
        headers: { "content-type": "application/json", "idempotency-key": `task021-browser-pay-category-${currentSaveId}` },
        body: JSON.stringify({ expectedRevision: saveBody.save.revision, category: "Folha" })
      });
      const noFundsPaymentResponse = await payRequest();
      const replayedPaymentResponse = await payRequest();
      const noFundsPayment = await noFundsPaymentResponse.json() as { payment: { initialCashCents: string; finalCashCents: string; paid: unknown[]; firstUnpaid: { amountCents: string } } };
      return {
        saveStatus: saveResponse.status,
        ledgerStatus: ledgerResponse.status,
        invalidPageStatus: invalidPageResponse.status,
        obligationsStatus: obligationsResponse.status,
        obligations: obligationBody.financeObligations,
        noFundsPaymentStatus: noFundsPaymentResponse.status,
        noFundsReplayStatus: replayedPaymentResponse.status,
        replayHeader: replayedPaymentResponse.headers.get("idempotency-replayed"),
        noFundsPayment,
        saveCash: saveBody.save.clubCashCents,
        finance: ledgerBody.finance
      };
    }, { currentSaveId: saveId, apiBaseUrl: API_BASE_URL });
    expect(browserFinanceCheck).toMatchObject({
      saveStatus: 200,
      ledgerStatus: 200,
      invalidPageStatus: 400,
      obligationsStatus: 200,
      obligations: { agenda: { total: 1, overduePayablesCents: "101", alert: { shortfallCents: "1" } }, cashAvailableCents: "100", reservedCents: "0" },
      noFundsPaymentStatus: 200,
      noFundsReplayStatus: 200,
      replayHeader: "true",
      noFundsPayment: { payment: { initialCashCents: "100", finalCashCents: "100", paid: [], firstUnpaid: { amountCents: "101" } } },
      finance: { entriesTotal: "0", netCashMovementsCents: "0", reconciled: true }
    });
    expect(browserFinanceCheck.finance.balanceCents).toBe(browserFinanceCheck.saveCash);
    await expect(page.locator(".status-pill-ready")).toHaveText("Pronto", { timeout: 15_000 });
    await expect(page.locator(".save-card").filter({ hasText: "Northvale FC" }).getByRole("heading", { name: "Northvale FC · 2027" })).toBeVisible();
    await expect(page.locator(".save-card").filter({ hasText: "Northvale FC" }).getByRole("button", { name: "Continuar jogo" })).toBeVisible();
    await expect(page.locator(".slot-empty").filter({ hasText: "Vaga 1" }).getByRole("button", { name: "Novo jogo" })).toBeVisible();

    await openNewGame(page, 1);
    await expect(page.locator("#slot-choice option[value='4']"))
      .toHaveText("Vaga 4 · Northvale FC - ANO 2027");
    await expect(page.locator("#slot-choice option[value='4']")).toBeDisabled();
    for (const freeSlot of [1, 2, 3, 5]) {
      await expect(page.locator(`#slot-choice option[value='${freeSlot}']`))
        .toHaveText(`Vaga ${freeSlot} · Livre`);
      await expect(page.locator(`#slot-choice option[value='${freeSlot}']`)).toBeEnabled();
    }
    await chooseCatalogOption(page, "País", "Testland");
    await chooseCatalogOption(page, "Divisão", "Annual Test League");
    await expect(page.locator("#slot-choice option[value='4']"))
      .toHaveText("Vaga 4 · Northvale FC - ANO 2027");
    await page.locator(".back-link").click();
    await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();

    await page.getByRole("button", { name: "Continuar jogo" }).click();
    await expect(page).toHaveURL(new RegExp(`/career/${saveId}$`));
    await expect(page.locator(".career-save-name")).toHaveText(`Gestor: ${managerName}`);
    await expect(page.getByText("Northvale FC")).toBeVisible();
    await expect(page.getByText(/1 de janeiro de 2027/)).toBeVisible();
    await expect(page.locator('[data-panel-id="finances"]')).toContainText("Caixa atual");
    await expect(page.locator('[data-panel-id="finances"] .career-panel-cash strong')).toHaveText(/R\$/);
    const task021EvidenceDirectory = resolve(process.cwd(), "docs/entregas/evidencias/TASK-021");
    await mkdir(task021EvidenceDirectory, { recursive: true });
    await page.locator(".career-catalog").screenshot({ path: resolve(task021EvidenceDirectory, "central-finance-1440x900.png") });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.locator(".career-catalog").screenshot({ path: resolve(task021EvidenceDirectory, "central-finance-844x390.png") });
    await writeFile(resolve(task021EvidenceDirectory, "finance-browser.json"), JSON.stringify({
      browser: "Chromium via Playwright",
      viewport: { width: 1440, height: 900 },
      saveReadStatus: browserFinanceCheck.saveStatus,
      ledgerReadStatus: browserFinanceCheck.ledgerStatus,
      invalidPageStatus: browserFinanceCheck.invalidPageStatus,
      obligationsStatus: browserFinanceCheck.obligationsStatus,
      obligationCount: browserFinanceCheck.obligations.agenda.total,
      noFundsPaymentStatus: browserFinanceCheck.noFundsPaymentStatus,
      noFundsReplayStatus: browserFinanceCheck.noFundsReplayStatus,
      replayHeader: browserFinanceCheck.replayHeader,
      noFundsInitialCents: browserFinanceCheck.noFundsPayment.payment.initialCashCents,
      noFundsFinalCents: browserFinanceCheck.noFundsPayment.payment.finalCashCents,
      noFundsPaidCount: browserFinanceCheck.noFundsPayment.payment.paid.length,
      noFundsFirstUnpaidCents: browserFinanceCheck.noFundsPayment.payment.firstUnpaid.amountCents,
      homeCashCents: browserFinanceCheck.saveCash,
      ledger: {
        clubId: browserFinanceCheck.finance.clubId,
        gameDate: browserFinanceCheck.finance.gameDate,
        openingBalanceCents: browserFinanceCheck.finance.openingBalanceCents,
        netCashMovementsCents: browserFinanceCheck.finance.netCashMovementsCents,
        balanceCents: browserFinanceCheck.finance.balanceCents,
        entriesTotal: browserFinanceCheck.finance.entriesTotal,
        reconciled: browserFinanceCheck.finance.reconciled
      }
    }, null, 2) + "\n", "utf8");
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);

    await page.reload();
    await expect(page.locator(".career-save-name")).toHaveText(`Gestor: ${managerName}`);
    await page.getByRole("button", { name: "Meus jogos" }).click();
    const card = page.locator(".save-card").filter({ hasText: managerName });
    await card.getByRole("button", { name: "Editar gestor" }).click();
    await card.getByLabel("Nome do gestor").fill("Lucas atualizado");
    await card.getByRole("button", { name: "Salvar nome" }).click();
    const renamedCard = page.locator(".save-card").filter({ hasText: "Lucas atualizado" });
    await expect(renamedCard.getByText("Gestor: Lucas atualizado")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Gestor: Lucas atualizado")).toBeVisible();

    let deleteRequests = 0;
    page.on("request", (request) => {
      if (request.method() === "DELETE" && request.url().endsWith(`/saves/${saveId}`)) deleteRequests += 1;
    });
    await renamedCard.getByRole("button", { name: "Excluir" }).click();
    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation).toContainText("Northvale FC");
    await confirmation.getByRole("button", { name: "Cancelar" }).click();
    expect(deleteRequests).toBe(0);
    await expect(renamedCard).toBeVisible();
    await renamedCard.getByRole("button", { name: "Excluir" }).click();
    const deletion = page.waitForResponse((response) => response.request().method() === "DELETE" && response.url().endsWith(`/saves/${saveId}`));
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirmar exclusão" }).click();
    expect((await deletion).status()).toBe(200);
    await expect(page.locator(".slot-empty").filter({ hasText: "Vaga 4" })).toBeVisible();
    const deleted = await migratorPool.query<{ status: string; slots: string }>(
      `SELECT lifecycle_state AS status,
         (SELECT count(*)::text FROM account_save_slots WHERE account_id = s.account_id AND save_id = s.id) AS slots
       FROM saves s WHERE s.account_id = $1 AND s.id = $2`,
      [account.accountId, saveId]
    );
    expect(deleted.rows[0]).toEqual({ status: "deleted", slots: "0" });
  });

  test("ocupa a quinta vaga, apresenta o limite no painel e mantém a recusa do servidor", async ({ page }) => {
    const account = await createAccount();
    await signIn(page, account);
    await page.route(`${API_BASE_URL}/saves`, (route, request) => request.method() === "GET" ? route.abort("failed") : route.continue());
    await page.reload();
    await expect(page.getByRole("alert")).toContainText("Não foi possível conectar ao serviço.");
    await expect(page.getByText("Você ainda não tem carreiras.")).toHaveCount(0);
    await page.unroute(`${API_BASE_URL}/saves`);
    await page.getByRole("button", { name: "Tentar novamente" }).click();
    await expect(page.getByText("0 de 5 vagas em uso")).toBeVisible();

    const created = await page.evaluate(async () => {
      const catalogResponse = await fetch("http://127.0.0.1:3000/catalog/selection/countries", { credentials: "include", cache: "no-store" });
      const catalog = await catalogResponse.json() as { catalogVersion: string };
      const results = await Promise.all(Array.from({ length: 5 }, (_, index) => fetch("http://127.0.0.1:3000/saves", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Idempotency-Key": `ui-slot-${index}-${crypto.randomUUID()}` },
        body: JSON.stringify({ name: `Carreira da vaga ${index + 1}`, catalogVersion: catalog.catalogVersion, clubId: "fixture-club-northvale" })
      })));
      return results.map((response) => response.status);
    });
    expect(created).toEqual([201, 201, 201, 201, 201]);
    await page.reload();
    await expect(page.getByText("5 de 5 vagas em uso")).toBeVisible();
    await expect(page.locator(".save-card")).toHaveCount(5);
    expect(await page.locator(".save-card .slot-number").allTextContents()).toEqual(["Vaga 1", "Vaga 2", "Vaga 3", "Vaga 4", "Vaga 5"]);
    await expect(page.getByText(/Você já está usando as cinco vagas/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Novo jogo", exact: true })).toHaveCount(0);

    const slotRows = await migratorPool.query<{ slot_number: number }>(
      "SELECT slot_number FROM account_save_slots WHERE account_id = $1 ORDER BY slot_number",
      [account.accountId]
    );
    expect(slotRows.rows.map((row) => row.slot_number)).toEqual([1, 2, 3, 4, 5]);
    const sixthStatus = await page.evaluate(async () => {
      const catalogResponse = await fetch("http://127.0.0.1:3000/catalog/selection/countries", { credentials: "include", cache: "no-store" });
      const catalog = await catalogResponse.json() as { catalogVersion: string };
      const response = await fetch("http://127.0.0.1:3000/saves", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Idempotency-Key": `sixth-${crypto.randomUUID()}` },
        body: JSON.stringify({ name: "Sexta carreira", catalogVersion: catalog.catalogVersion, clubId: "fixture-club-northvale" })
      });
      return { status: response.status, body: await response.json() };
    });
    expect(sixthStatus.status).toBe(409);
    expect(sixthStatus.body).toMatchObject({ error: "save_limit_reached" });
  });

  test("mostra falha recuperável, repete a inicialização e bloqueia formato incompatível e outra conta", async ({ page, browser }) => {
    test.setTimeout(180_000);
    const account = await createAccount();
    await signIn(page, account);
    const version = await migratorPool.query<{ source_sha256: string }>(
      "SELECT source_sha256 FROM catalog_import_versions WHERE status = 'complete' AND is_active"
    );
    const catalogVersion = version.rows[0]?.source_sha256;
    if (!catalogVersion) throw new Error("A fixture aprovada não está ativa no banco de teste.");

    identityRemovedForHash = catalogVersion;
    await migratorPool.query(
      "DELETE FROM identity_occurrence_assignments WHERE source_sha256 = $1 AND occurrence_id = 'fixture-player-homonym-a'",
      [catalogVersion]
    );
    const invalidatedBase = await migratorPool.query<{ projection_version: number; is_current: boolean }>(
      "SELECT projection_version, is_current FROM catalog_world_base_versions WHERE source_sha256 = $1 ORDER BY projection_version DESC LIMIT 1",
      [catalogVersion]
    );
    expect(invalidatedBase.rows[0]?.is_current).toBe(false);

    await openNewGame(page, 1);
    await page.getByLabel("Nome do gestor").fill("Lucas");
    await chooseCatalogOptionByKeyboard(page, "País", "Testland");
    await chooseCatalogOption(page, "Divisão", "Crossed Test League");
    await page.getByRole("button", { name: /Lakeside Rovers/ }).click();
    await expect(page.getByText(/julho de 2027/)).toBeVisible();
    const unavailableResponsePromise = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/saves");
    await page.getByRole("button", { name: "Iniciar jogo" }).click();
    const unavailableResponse = await unavailableResponsePromise;
    expect(unavailableResponse.status()).toBe(503);
    const unavailableBody = await unavailableResponse.json() as { error: string; message: string };
    expect(unavailableBody.error).toBe("catalog_world_base_not_ready");
    expect(unavailableBody.message).toContain("Nenhuma vaga foi ocupada");
    await expect(page.getByRole("alert")).toContainText("A base do mundo desta versão está indisponível");
    const originalViewport = page.viewportSize() ?? { width: 1440, height: 900 };
    const evidenceDirectory = resolve(process.cwd(), "docs/entregas/evidencias");
    await mkdir(evidenceDirectory, { recursive: true });
    await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-base-indisponivel-desktop-1440x900.png"), fullPage: true, scale: "css" });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-base-indisponivel-telefone-844x390.png"), fullPage: true, scale: "css" });
    const rejectedBeforeCreate = await migratorPool.query<{ saves: string; slots: string; jobs: string; is_current: boolean }>(
      `SELECT
         (SELECT count(*)::text FROM saves WHERE account_id = $2 AND lifecycle_state <> 'deleted') AS saves,
         (SELECT count(*)::text FROM account_save_slots WHERE account_id = $2) AS slots,
         (SELECT count(*)::text FROM save_world_initializations WHERE account_id = $2) AS jobs,
         (SELECT is_current FROM catalog_world_base_versions WHERE source_sha256 = $1 ORDER BY projection_version DESC LIMIT 1) AS is_current`,
      [catalogVersion, account.accountId]
    );
    expect(rejectedBeforeCreate.rows[0]).toEqual({ saves: "0", slots: "0", jobs: "0", is_current: false });

    await identityStore.initializeAssignments(catalogVersion);
    const preparedAfterRestore = await new PostgresWorldBasePreparation(migratorPool).prepare(catalogVersion);
    expect(preparedAfterRestore.reused).toBe(false);
    const currentBase = await migratorPool.query<{ projection_version: number; is_current: boolean }>(
      "SELECT projection_version, is_current FROM catalog_world_base_versions WHERE source_sha256 = $1 ORDER BY projection_version DESC LIMIT 1",
      [catalogVersion]
    );
    expect(currentBase.rows[0]).toMatchObject({ projection_version: preparedAfterRestore.projectionVersion, is_current: true });

    preparedBaseCorruptedForHash = catalogVersion;
    await migratorPool.query(
      `CREATE OR REPLACE FUNCTION task015_e2e_corrupt_prepared_base_after_create()
       RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
       BEGIN
         UPDATE catalog_world_base_versions
         SET player_count = 0
         WHERE source_sha256 = NEW.source_sha256
           AND projection_version = (SELECT world_base_version FROM saves WHERE account_id = NEW.account_id AND id = NEW.save_id);
         RETURN NULL;
       END; $$`
    );
    await migratorPool.query(
      `CREATE TRIGGER task015_e2e_fail_initialization_after_create
       AFTER INSERT ON save_world_initializations
       FOR EACH ROW WHEN (NEW.account_id = '${account.accountId}'::uuid)
       EXECUTE FUNCTION task015_e2e_corrupt_prepared_base_after_create()`
    );
    const createResponsePromise = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/saves");
    await page.getByRole("button", { name: "Tentar iniciar novamente" }).click();
    const createResponse = await createResponsePromise;
    expect(createResponse.status()).toBe(201);
    const createdSave = await createResponse.json() as { save: { id: string } };
    const saveId = createdSave.save.id;
    expect(saveId).toMatch(/^[0-9a-f-]{36}$/i);
    await expect.poll(async () => (await migratorPool.query<{ status: string }>(
      "SELECT lifecycle_state AS status FROM saves WHERE account_id = $1 AND id = $2", [account.accountId, saveId]
    )).rows[0]?.status, { timeout: 30_000 }).toBe("failed");
    await expect(page.getByText("Prepara\u00e7\u00e3o interrompida")).toBeVisible({ timeout: 10_000 });
    const failed = await migratorPool.query<{ status: string; slot: number | null; failure_code: string; random_seed: Buffer; job_status: string; stage: string; is_current: boolean; prepared_players: number }>(
      `SELECT s.lifecycle_state AS status, slots.slot_number AS slot, j.failure_code, j.random_seed,
         j.status AS job_status, j.stage,
         (SELECT is_current FROM catalog_world_base_versions WHERE source_sha256 = j.source_sha256 ORDER BY projection_version DESC LIMIT 1) AS is_current,
         (SELECT player_count FROM catalog_world_base_versions WHERE source_sha256 = j.source_sha256 AND projection_version = s.world_base_version) AS prepared_players
       FROM saves s JOIN save_world_initializations j ON j.account_id = s.account_id AND j.save_id = s.id
       LEFT JOIN account_save_slots slots ON slots.account_id = s.account_id AND slots.save_id = s.id
       WHERE s.account_id = $1 AND s.id = $2`,
      [account.accountId, saveId]
    );
    expect(failed.rows[0]).toMatchObject({ status: "failed", slot: null, failure_code: "WORLD_BASE_INCOMPLETE", job_status: "failed", stage: "world", is_current: true, prepared_players: 0 });
    const originalSeed = failed.rows[0]!.random_seed.toString("hex");
    await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-falha-worker-telefone-844x390.png"), fullPage: true, scale: "css" });

    await migratorPool.query("DROP TRIGGER IF EXISTS task015_e2e_fail_initialization_after_create ON save_world_initializations");
    await migratorPool.query("DROP FUNCTION IF EXISTS task015_e2e_corrupt_prepared_base_after_create()");
    const restoredPreparedPlayers = await migratorPool.query(
      `UPDATE catalog_world_base_versions base
       SET player_count = (SELECT count(*) FROM catalog_players player WHERE player.source_sha256 = base.source_sha256)
       WHERE base.source_sha256 = $1 AND base.projection_version = (SELECT world_base_version FROM saves WHERE account_id = $2 AND id = $3)`,
      [catalogVersion, account.accountId, saveId]
    );
    expect(restoredPreparedPlayers.rowCount).toBe(1);
    preparedBaseCorruptedForHash = null;
    identityRemovedForHash = null;
    await page.getByRole("button", { name: "Ver opções no painel" }).click();
    const attention = page.getByRole("region", { name: "Carreiras que precisam de atenção" });
    const failedCard = attention.locator(".save-card").filter({ hasText: "Gestor: Lucas" });
    await expect(failedCard).toBeVisible();
    await expect(failedCard.getByText(/Uma vaga está livre no painel/)).toBeVisible();
    await failedCard.getByRole("button", { name: "Tentar novamente" }).click();
    await expect(page).toHaveURL(new RegExp(`/career/${saveId}$`), { timeout: 40_000 });
    await expect(page.getByText(/1 de julho de 2027/)).toBeVisible();
    const completedJob = await migratorPool.query<{ status: string; random_seed: Buffer; slot_number: number }>(
      `SELECT j.status, j.random_seed, slots.slot_number
       FROM save_world_initializations j JOIN account_save_slots slots
         ON slots.account_id = j.account_id AND slots.save_id = j.save_id
       WHERE j.account_id = $1 AND j.save_id = $2`,
      [account.accountId, saveId]
    );
    expect(completedJob.rows[0]?.status).toBe("completed");
    expect(completedJob.rows[0]?.slot_number).toBe(1);
    expect(completedJob.rows[0]?.random_seed.toString("hex")).toBe(originalSeed);

    const filledSlots = await page.evaluate(async ({ catalogVersion }) => Promise.all([2, 3, 4, 5].map(async (slotNumber) => {
      const response = await fetch("http://127.0.0.1:3000/saves", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json", "Idempotency-Key": `task015-retry-slot-${slotNumber}-${crypto.randomUUID()}` },
        body: JSON.stringify({ managerName: `Outra carreira ${slotNumber}`, catalogVersion, clubId: "fixture-club-lakeside", slotNumber })
      });
      return response.status;
    })), { catalogVersion });
    expect(filledSlots).toEqual([201, 201, 201, 201]);
    const slots = await migratorPool.query<{ slot_number: number }>(
      "SELECT slot_number FROM account_save_slots WHERE account_id = $1 ORDER BY slot_number", [account.accountId]
    );
    expect(slots.rows.map((row) => row.slot_number)).toEqual([1, 2, 3, 4, 5]);
    const sixth = await page.evaluate(async ({ catalogVersion }) => {
      const response = await fetch("http://127.0.0.1:3000/saves", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json", "Idempotency-Key": `task015-sixth-${crypto.randomUUID()}` },
        body: JSON.stringify({ managerName: "Sexta carreira", catalogVersion, clubId: "fixture-club-lakeside" })
      });
      return { status: response.status, body: await response.json() as { error?: string } };
    }, { catalogVersion });
    expect(sixth).toEqual({ status: 409, body: { error: "save_limit_reached" } });
    const recoveredSave = await migratorPool.query<{ id: string; random_seed: Buffer }>(
      "SELECT s.id, j.random_seed FROM saves s JOIN save_world_initializations j ON j.account_id = s.account_id AND j.save_id = s.id WHERE s.account_id = $1 AND s.id = $2",
      [account.accountId, saveId]
    );
    expect(recoveredSave.rows[0]?.id).toBe(saveId);
    expect(recoveredSave.rows[0]?.random_seed.toString("hex")).toBe(originalSeed);
    await writeFile(resolve(evidenceDirectory, "TASK-015-base-indisponivel-backend.json"), JSON.stringify({
      measuredAt: "2026-12-11",
      database: "gestor_futebol_test",
      preCreation: {
        backendLog: {
          level: "warn",
          event: "Save creation rejected because the prepared world base is unavailable",
          exceptionName: "CatalogWorldBaseNotReadyError",
          exceptionCode: "CATALOG_WORLD_BASE_NOT_READY",
          message: "A preparação publicada desta versão do catálogo ainda não está disponível.",
          origin: "PostgresCatalogSaveReferenceStore.getWorldCreationContext"
        },
        httpStatus: unavailableResponse.status(),
        error: unavailableBody.error,
        userMessage: unavailableBody.message,
        catalogBaseCurrent: rejectedBeforeCreate.rows[0]?.is_current,
        saves: Number(rejectedBeforeCreate.rows[0]?.saves),
        slots: Number(rejectedBeforeCreate.rows[0]?.slots),
        jobs: Number(rejectedBeforeCreate.rows[0]?.jobs)
      },
      postCreationFailure: {
        saveId,
        lifecycleState: failed.rows[0]?.status,
        slotNumber: failed.rows[0]?.slot,
        failureCode: failed.rows[0]?.failure_code,
        jobStatus: failed.rows[0]?.job_status,
        stage: failed.rows[0]?.stage,
        catalogBaseCurrent: failed.rows[0]?.is_current,
        preparedPlayers: failed.rows[0]?.prepared_players,
        seedSha256: createHash("sha256").update(failed.rows[0]!.random_seed).digest("hex")
      },
      recovery: {
        sameSaveId: recoveredSave.rows[0]?.id === saveId,
        sameSeed: recoveredSave.rows[0]?.random_seed.toString("hex") === originalSeed,
        recoveredLifecycleState: completedJob.rows[0]?.status,
        recoveredSlotNumber: completedJob.rows[0]?.slot_number,
        occupiedSlotsAfterFourMoreCreations: slots.rows.map((row) => row.slot_number),
        createResponsesForSlots2to5: filledSlots,
        sixthCreation: sixth.status,
        sixthError: sixth.body.error
      }
    }, null, 2), "utf8");
    await page.setViewportSize(originalViewport);

    await migratorPool.query("UPDATE saves SET save_schema_version = 999 WHERE account_id = $1 AND id = $2", [account.accountId, saveId]);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Formato incompatível" })).toBeVisible();
    await page.getByRole("button", { name: "Voltar a Meus jogos" }).click();
    const incompatibleCard = page.locator(".save-card").filter({ hasText: "Gestor: Lucas" });
    await expect(incompatibleCard.getByText("Formato incompatível")).toBeVisible();
    await expect(incompatibleCard.getByRole("button", { name: "Continuar jogo" })).toHaveCount(0);

    const otherAccount = await createAccount();
    const context = await browser.newContext({ viewport: { width: 320, height: 780 } });
    try {
      const otherPage = await context.newPage();
      await signIn(otherPage, otherAccount);
      await otherPage.goto(`/career/${saveId}`);
      await expect(otherPage.getByRole("alert")).toContainText("Esta carreira não existe ou não pertence à sua conta.");
      await expect(otherPage.getByRole("heading", { name: "Lakeside Rovers" })).toHaveCount(0);
      expect(await otherPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    } finally {
      await context.close();
    }
  });

  test("abre a central com saldos por save, percorre os 13 painéis e registra as capturas responsivas", async ({ page }) => {
    test.setTimeout(150_000);
    const account = await createAccount();
    await signIn(page, account);

    await startAnnualCareer(page, "Northvale primeira carreira");
    const firstSaveId = page.url().match(/\/saves\/([0-9a-f-]+)\/preparing$/i)?.[1];
    expect(firstSaveId).toBeTruthy();
    await expect.poll(async () => {
      const result = await migratorPool.query<{ status: string }>("SELECT lifecycle_state AS status FROM saves WHERE account_id = $1 AND id = $2", [account.accountId, firstSaveId]);
      return result.rows[0]?.status;
    }, { timeout: 50_000 }).toBe("ready");
    await expect(page).toHaveURL(new RegExp(`/career/${firstSaveId}$`), { timeout: 15_000 });

    const secondCreation = await page.evaluate(async () => {
      const catalogResponse = await fetch("http://127.0.0.1:3000/catalog/selection/countries", { credentials: "include", cache: "no-store" });
      const catalog = await catalogResponse.json() as { catalogVersion: string };
      const response = await fetch("http://127.0.0.1:3000/saves", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Idempotency-Key": `career-home-${crypto.randomUUID()}` },
        body: JSON.stringify({ name: "Northvale segunda carreira", catalogVersion: catalog.catalogVersion, clubId: "fixture-club-northvale" })
      });
      return { status: response.status, body: await response.json() as { save?: { id?: string } } };
    });
    expect(secondCreation.status).toBe(201);
    const secondSaveId = secondCreation.body.save?.id;
    expect(secondSaveId).toBeTruthy();
    await expect.poll(async () => {
      const result = await migratorPool.query<{ status: string }>("SELECT lifecycle_state AS status FROM saves WHERE account_id = $1 AND id = $2", [account.accountId, secondSaveId]);
      return result.rows[0]?.status;
    }, { timeout: 70_000 }).toBe("ready");

    const firstCash = "123456789012345678";
    const secondCash = "0";
    for (const [saveId, cents] of [[firstSaveId!, firstCash], [secondSaveId!, secondCash]] as const) {
      const model = await migratorPool.query<{ world_model: number }>(
        "SELECT world_model FROM saves WHERE account_id = $1 AND id = $2",
        [account.accountId, saveId]
      );
      if (model.rows[0]?.world_model === 2) {
        await migratorPool.query(
          `INSERT INTO save_world_club_overrides(account_id, save_id, club_id, field_overrides)
           VALUES($1, $2, 'fixture-club-northvale', jsonb_build_object('balanceCents', $3::text))
           ON CONFLICT(account_id, save_id, club_id) DO UPDATE
           SET field_overrides = save_world_club_overrides.field_overrides || EXCLUDED.field_overrides,
               updated_at = clock_timestamp()`,
          [account.accountId, saveId, cents]
        );
      } else {
        const result = await migratorPool.query(
          `UPDATE save_world_clubs SET balance_cents = $3::bigint
           WHERE account_id = $1 AND save_id = $2 AND club_id = 'fixture-club-northvale'`,
          [account.accountId, saveId, cents]
        );
        expect(result.rowCount).toBe(1);
      }
    }
    const persistedSaves = await migratorPool.query<{ id: string; club_id: string; balance_cents: string }>(
      `SELECT s.id, s.club_id,
         CASE WHEN s.world_model = 2
           THEN COALESCE(club_override.field_overrides->>'balanceCents', base_club.balance_cents::text)
           ELSE world_club.balance_cents::text
         END AS balance_cents
       FROM saves s
       LEFT JOIN save_world_clubs world_club
         ON world_club.account_id = s.account_id AND world_club.save_id = s.id AND world_club.club_id = s.club_id
       LEFT JOIN save_worlds world ON world.account_id = s.account_id AND world.save_id = s.id
       LEFT JOIN catalog_world_club_base base_club
         ON base_club.source_sha256 = s.catalog_version_sha256
        AND base_club.projection_version = world.world_base_version
        AND base_club.club_id = s.club_id
       LEFT JOIN save_world_club_overrides club_override
         ON club_override.account_id = s.account_id AND club_override.save_id = s.id AND club_override.club_id = s.club_id
       WHERE s.account_id = $1 AND s.id = ANY($2::uuid[]) ORDER BY s.id`,
      [account.accountId, [firstSaveId, secondSaveId]]
    );
    expect(persistedSaves.rows).toHaveLength(2);
    expect(new Set(persistedSaves.rows.map((row) => row.club_id))).toEqual(new Set(["fixture-club-northvale"]));
    expect(new Set(persistedSaves.rows.map((row) => row.balance_cents))).toEqual(new Set([firstCash, secondCash]));

    await page.goto(`/career/${firstSaveId}`);
    await expect(page.getByRole("heading", { name: "Northvale FC", exact: true, level: 1 })).toBeVisible();
    await expect(page.locator(".career-essential-date dd")).toHaveText("1 de janeiro de 2027");
    await expect(page.locator(".career-essential-cash dd")).toHaveText("R$\u00a01.234.567.890.123.456,78");
    await expect(page.locator('[data-panel-id="finances"] .career-panel-cash strong')).toHaveText("R$\u00a01.234.567.890.123.456,78");
    const loadedFonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        headings: document.fonts.check('700 24px "Barlow Condensed"'),
        interface: document.fonts.check('400 16px "IBM Plex Sans"')
      };
    });
    expect(loadedFonts).toEqual({ headings: true, interface: true });
    await page.reload();
    await expect(page.locator(".career-essential-cash dd")).toHaveText("R$\u00a01.234.567.890.123.456,78");

    const officialPanelTitles = [
      "Próxima partida", "Calendário", "Elenco e táticas", "Transferências", "Funcionários",
      "Treinamento e evolução", "Redes sociais e notícias", "Estádio", "Categorias de base",
      "Financeiro", "Patrocínios", "Competições", "Estatísticas do clube"
    ];
    await expect(page.locator(".career-panel")).toHaveCount(13);
    for (const title of officialPanelTitles) {
      await expect(page.getByRole("heading", { name: title, exact: true })).toHaveCount(1);
    }
    await expect(page.locator('[data-panel-id="next-match"]')).toBeVisible();
    await expect(page.locator('[data-panel-id="club-statistics"]')).toBeVisible();
    await expect(page.locator(".career-panel[href]")).toHaveCount(2);
    await expect(page.locator('[data-panel-id="squad-tactics"]')).toHaveAttribute("href", `/career/${firstSaveId}/squad`);

    const evidenceDirectory = resolve(process.cwd(), "docs/entregas/evidencias");
    await mkdir(evidenceDirectory, { recursive: true });
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
      const overflow = await page.evaluate(() => ({
        extra: document.documentElement.scrollWidth - window.innerWidth,
        elements: Array.from(document.querySelectorAll<HTMLElement>("body *"))
          .map((element) => ({
            tag: element.tagName,
            className: typeof element.className === "string" ? element.className : "",
            text: (element.innerText ?? "").slice(0, 64),
            right: Math.round(element.getBoundingClientRect().right),
            width: Math.round(element.getBoundingClientRect().width),
            scrollWidth: element.scrollWidth,
            clientWidth: element.clientWidth
          }))
          .filter((element) => element.right > window.innerWidth + 2 || element.width > element.clientWidth + 2)
          .slice(0, 8)
      }));
      expect(overflow.extra, `rolagem horizontal em ${width}px: ${JSON.stringify(overflow.elements)}`).toBe(0);
      expect(await page.locator(".career-identity h1").evaluate((element) => element.scrollWidth <= element.clientWidth), `título do clube excede em ${width}px`).toBe(true);
      if (width === 320) await expect(page.getByRole("dialog")).toHaveCount(0);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-mobile-390-pagina-inteira.png"), fullPage: true, scale: "css" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-desktop-1440-primeira-dobra.png"), fullPage: false });
    await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-desktop-1440-pagina-inteira.png"), fullPage: true });

    const matchBox = await page.locator('[data-panel-id="next-match"]').boundingBox();
    const calendarBox = await page.locator('[data-panel-id="calendar"]').boundingBox();
    expect(matchBox).not.toBeNull();
    expect(calendarBox).not.toBeNull();
    expect(matchBox!.y).toBe(calendarBox!.y);
    expect(matchBox!.x).toBeLessThan(calendarBox!.x);

    const lastPanel = page.locator('[data-panel-id="club-statistics"]');
    await lastPanel.scrollIntoViewIfNeeded();
    const lastPanelBox = await lastPanel.boundingBox();
    expect(lastPanelBox).not.toBeNull();
    expect(lastPanelBox!.y).toBeGreaterThanOrEqual(0);
    expect(lastPanelBox!.y + lastPanelBox!.height).toBeLessThanOrEqual(900);

    await page.evaluate(() => window.scrollTo(0, 0));
    const matchPanel = page.locator('[data-panel-id="next-match"]');
    const matchPanelBox = await matchPanel.boundingBox();
    expect(matchPanelBox).not.toBeNull();
    expect(await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches)).toBe(true);
    await page.mouse.move(matchPanelBox!.x + matchPanelBox!.width * 0.18, matchPanelBox!.y + matchPanelBox!.height * 0.36);
    await expect.poll(() => matchPanel.evaluate((element) => element.style.getPropertyValue("--pointer-x"))).toBe("18%");
    const leftHover = await matchPanel.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-desktop-hover-esquerda.png") });
    const leftPointer = await matchPanel.evaluate((element) => ({ x: element.style.getPropertyValue("--pointer-x"), y: element.style.getPropertyValue("--pointer-y") }));
    await page.mouse.move(matchPanelBox!.x + matchPanelBox!.width * 0.82, matchPanelBox!.y + matchPanelBox!.height * 0.65);
    await expect.poll(() => matchPanel.evaluate((element) => element.style.getPropertyValue("--pointer-x"))).toBe("82%");
    const rightHover = await matchPanel.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-desktop-hover-direita.png") });
    const rightPointer = await matchPanel.evaluate((element) => ({ x: element.style.getPropertyValue("--pointer-x"), y: element.style.getPropertyValue("--pointer-y") }));
    expect(leftPointer).not.toEqual(rightPointer);
    expect(Buffer.compare(leftHover, rightHover)).not.toBe(0);
    await page.mouse.move(2, 2);
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await matchPanel.locator(".career-illustration").evaluate((element) => getComputedStyle(element).transitionDuration)).toBe("0s");
    await page.emulateMedia({ reducedMotion: "no-preference" });

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator("body").press("Tab");
    const savesButton = page.getByRole("button", { name: "Meus jogos" });
    await expect(savesButton).toBeFocused();
    expect(await savesButton.evaluate((element) => getComputedStyle(element).outlineWidth)).toBe("3px");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Sair" })).toBeFocused();

    await page.getByRole("button", { name: "Meus jogos" }).click();
    await expect(page).toHaveURL(/\/saves$/);
    const secondCard = page.locator(".save-card").filter({ hasText: "Northvale segunda carreira" });
    await expect(secondCard).toBeVisible();
    const secondDetailUrl = `${API_BASE_URL}/saves/${secondSaveId}`;
    await page.route(secondDetailUrl, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const response = await route.fetch();
      const payload = await response.json() as { save: Record<string, unknown> };
      await route.fulfill({ response, json: { ...payload, save: { ...payload.save, clubCashCents: null } } });
    });
    await secondCard.getByRole("button", { name: "Continuar jogo" }).click();
    await expect(page.getByText("Carregando o jogo…")).toBeVisible({ timeout: 1_000 });
    await expect(page).toHaveURL(new RegExp(`/career/${secondSaveId}$`));
    await expect(page.getByRole("heading", { name: "Northvale FC", exact: true, level: 1 })).toBeVisible();
    await expect(page.locator(".career-essential-cash dd")).toContainText("Saldo indisponível");
    await expect(page.getByRole("button", { name: "Atualizar dados da carreira" })).toBeVisible();
    await page.unroute(secondDetailUrl);

    let failBalanceRetryOnce = true;
    await page.route(secondDetailUrl, async (route) => {
      if (failBalanceRetryOnce) {
        failBalanceRetryOnce = false;
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "temporarily_unavailable" })
        });
        return;
      }
      await route.continue();
    });
    await page.getByRole("button", { name: "Atualizar dados da carreira" }).click();
    await expect(page.getByRole("alert")).toContainText("O serviço não conseguiu concluir esta solicitação.");
    await page.getByRole("button", { name: "Tentar novamente" }).click();
    await expect(page.locator(".career-essential-cash dd")).toHaveText("R$\u00a00,00");
    await page.unroute(secondDetailUrl);
    await expect(page.locator(".career-essential-date dd")).toHaveText("1 de janeiro de 2027");

    await page.reload();
    await expect(page.locator(".career-essential-cash dd")).toHaveText("R$\u00a00,00");
    await page.goBack();
    await expect(page).toHaveURL(/\/saves$/);
    await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/career/${firstSaveId}$`));
    await expect(page.locator(".career-essential-cash dd")).toHaveText("R$\u00a01.234.567.890.123.456,78");

    const negativeCash = "-999999999999999999";
    const secondModel = await migratorPool.query<{ world_model: number }>(
      "SELECT world_model FROM saves WHERE account_id = $1 AND id = $2",
      [account.accountId, secondSaveId]
    );
    if (secondModel.rows[0]?.world_model === 2) {
      await migratorPool.query(
        `UPDATE save_world_club_overrides
         SET field_overrides = field_overrides || jsonb_build_object('balanceCents', $3::text),
             updated_at = clock_timestamp()
         WHERE account_id = $1 AND save_id = $2 AND club_id = 'fixture-club-northvale'`,
        [account.accountId, secondSaveId, negativeCash]
      );
    } else {
      await migratorPool.query(
        `UPDATE save_world_clubs SET balance_cents = $3::bigint
         WHERE account_id = $1 AND save_id = $2 AND club_id = 'fixture-club-northvale'`,
        [account.accountId, secondSaveId, negativeCash]
      );
    }
    await page.goto(`/career/${secondSaveId}`);
    await expect(page.locator(".career-essential-cash")).toHaveClass(/career-essential-cash--negative/);
    await expect(page.locator(".career-essential-cash dd")).toHaveText("−R$\u00a09.999.999.999.999.999,99");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  });

  test("preserva o rascunho entre abas e só envia uma criação ao confirmar", async ({ page }) => {
    const account = await createAccount();
    await signIn(page, account);
    await openNewGame(page, 4);
    await page.getByLabel("Nome do gestor").fill("Lucas");
    await chooseCatalogOptionByKeyboard(page, "País", "Testland");
    await expect(catalogPickerInput(page, "País")).toHaveValue("Testland");

    let sessionChecks = 0;
    let createRequests = 0;
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (request.method() === "GET" && path === "/auth/session") sessionChecks += 1;
      if (request.method() === "POST" && path === "/saves") createRequests += 1;
    });
    const switchTabsAndRevalidate = async () => {
      const priorChecks = sessionChecks;
      const otherTab = await page.context().newPage();
      await otherTab.goto("about:blank");
      await otherTab.bringToFront();
      await page.bringToFront();
      await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true);
      // Headless Chromium activates the real second page but does not synthesize an OS focus event.
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect.poll(() => sessionChecks).toBe(priorChecks + 1);
      await otherTab.close();
    };

    await switchTabsAndRevalidate();
    await expect(page.getByLabel("Nome do gestor")).toHaveValue("Lucas");
    await expect(catalogPickerInput(page, "País")).toHaveValue("Testland");
    await chooseCatalogOptionByKeyboard(page, "Divisão", "Annual Test League");
    await expect(catalogPickerInput(page, "Divisão")).toHaveValue("Annual Test League");

    await switchTabsAndRevalidate();
    await expect(page.getByLabel("Nome do gestor")).toHaveValue("Lucas");
    await expect(catalogPickerInput(page, "País")).toHaveValue("Testland");
    await expect(catalogPickerInput(page, "Divisão")).toHaveValue("Annual Test League");
    expect(createRequests).toBe(0);

    await page.getByLabel("Buscar clube").fill("Northvale");
    await page.getByRole("button", { name: /Northvale FC/ }).click();
    await expect(page.getByText(/janeiro de 2027/)).toBeVisible();
    expect(createRequests).toBe(0);
    await page.getByRole("button", { name: "Iniciar jogo" }).click();
    await expect(page).toHaveURL(/\/saves\/[0-9a-f-]+\/preparing$/i);
    expect(createRequests).toBe(1);
    const saveId = page.url().match(/\/saves\/([0-9a-f-]+)\/preparing$/i)?.[1];
    expect(saveId).toBeTruthy();
    await expect.poll(async () => {
      const result = await migratorPool.query<{ slot_number: number }>(
        "SELECT slot_number FROM account_save_slots WHERE account_id = $1 AND save_id = $2",
        [account.accountId, saveId]
      );
      return result.rows[0]?.slot_number;
    }).toBe(4);
  });

  test("atualiza a vaga ocupada por outra aba e deixa escolher outra sem deslocar o jogo", async ({ page }) => {
    const account = await createAccount();
    await signIn(page, account);
    await openNewGame(page, 4);
    await page.getByLabel("Nome do gestor").fill("Lucas");
    await chooseCatalogOption(page, "País", "Testland");
    await chooseCatalogOption(page, "Divisão", "Annual Test League");
    await page.getByLabel("Buscar clube").fill("Northvale");
    await page.getByRole("button", { name: /Northvale FC/ }).click();
    await expect(page.getByText(/janeiro de 2027/)).toBeVisible();

    const secondTab = await page.context().newPage();
    await secondTab.goto("/");
    const occupiedSlot = await secondTab.evaluate(async () => {
      const catalogResponse = await fetch("http://127.0.0.1:3000/catalog/selection/countries", { credentials: "include", cache: "no-store" });
      const catalog = await catalogResponse.json() as { catalogVersion: string };
      const response = await fetch("http://127.0.0.1:3000/saves", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Idempotency-Key": `tab-b-${crypto.randomUUID()}` },
        body: JSON.stringify({ managerName: "Outra aba", catalogVersion: catalog.catalogVersion, clubId: "fixture-club-northvale", slotNumber: 4 })
      });
      return { status: response.status, body: await response.json() as { save?: { slotNumber?: number } } };
    });
    expect(occupiedSlot.status).toBe(201);
    expect(occupiedSlot.body.save?.slotNumber).toBe(4);
    await secondTab.close();

    const collisionResponse = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/saves");
    await page.getByRole("button", { name: "Iniciar jogo" }).click();
    expect((await collisionResponse).status()).toBe(409);
    await expect(page.getByText(/Essa vaga foi ocupada em outra aba/)).toBeVisible();
    await expect(page.locator("#slot-choice")).toHaveValue("4");
    await expect(page.locator("#slot-choice option[value='4']")).toBeDisabled();
    await page.locator("#slot-choice").selectOption("3");
    await expect(page.locator("#slot-choice")).toHaveValue("3");

    const alternativeResponse = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/saves");
    await page.getByRole("button", { name: "Iniciar jogo" }).click();
    const created = await alternativeResponse;
    expect(created.status()).toBe(201);
    const body = await created.json() as { save: { slotNumber: number } };
    expect(body.save.slotNumber).toBe(3);
    await expect(page).toHaveURL(/\/saves\/[0-9a-f-]+\/preparing$/i);
    const slots = await migratorPool.query<{ slot_number: number }>(
      "SELECT slot_number FROM account_save_slots WHERE account_id = $1 ORDER BY slot_number",
      [account.accountId]
    );
    expect(slots.rows.map(row => row.slot_number)).toEqual([3, 4]);
  });

  test("orienta telefone em retrato, preserva o formulário ao girar e cria por toque em paisagem", async ({ browser }) => {
    test.setTimeout(120_000);
    const account = await createAccount();
    const context = await browser.newContext({
      baseURL: WEB_BASE_URL,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo"
    });
    try {
      const page = await context.newPage();
      let createRequests = 0;
      page.on("request", (request) => {
        if (request.method() === "POST" && new URL(request.url()).pathname === "/saves") createRequests += 1;
      });
      await page.goto("/login");
      await expect(page.getByRole("dialog")).toContainText("Gire o celular para jogar");
      await expect(page.getByRole("dialog")).toBeFocused();
      expect(await page.locator(".orientation-content").getAttribute("inert")).not.toBeNull();
      expect(await page.evaluate(() => navigator.maxTouchPoints)).toBeGreaterThan(0);
      expect(await page.evaluate(() => matchMedia("(orientation: portrait)").matches)).toBe(true);
      const evidenceDirectory = resolve(process.cwd(), "docs/entregas/evidencias");
      await mkdir(evidenceDirectory, { recursive: true });
      await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-telefone-390x844-orientacao.png"), scale: "css" });
      await page.keyboard.press("Tab");
      expect(await page.locator(".orientation-content").evaluate((element) => element.contains(document.activeElement))).toBe(false);

      await page.setViewportSize({ width: 844, height: 390 });
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByLabel("Login")).toBeVisible();
      expect(await page.evaluate(() => matchMedia("(orientation: landscape)").matches)).toBe(true);
      await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-login-telefone-844x390.png"), scale: "css" });
      await signIn(page, account);
      await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-saves-telefone-844x390.png"), scale: "css" });

      await openNewGame(page, 1);
      await expect(page.getByLabel("Nome do gestor")).toBeVisible();
      await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-nova-carreira-telefone-844x390.png"), scale: "css" });
      const careerName = "Northvale — revisão de rotação no celular com nome extenso";
      await page.getByLabel("Nome do gestor").fill(careerName);
      await page.getByLabel("Nome do gestor").focus();
      await chooseCatalogOption(page, "País", "Testland");
      await expect(catalogPickerInput(page, "País")).toHaveValue("Testland");
      await expect(catalogPickerInput(page, "Divisão")).toBeEnabled();
      await chooseCatalogOption(page, "Divisão", "Annual Test League");
      await expect(catalogPickerInput(page, "Divisão")).toHaveValue("Annual Test League");
      await page.getByLabel("Nome do gestor").focus();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(page.getByRole("dialog")).toBeFocused();
      expect(await page.locator(".orientation-content").evaluate((element) => element.contains(document.activeElement))).toBe(false);
      expect(createRequests).toBe(0);
      await page.setViewportSize({ width: 844, height: 390 });
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.locator(".orientation-content")).not.toHaveAttribute("inert", "");
      await expect(page.getByLabel("Nome do gestor")).toBeVisible();
      await expect(page.getByLabel("Nome do gestor")).toHaveValue(careerName);
      await expect(page.getByLabel("Nome do gestor")).toBeFocused();
      await expect(catalogPickerInput(page, "País")).toHaveValue("Testland");
      await expect(catalogPickerInput(page, "Divisão")).toHaveValue("Annual Test League");
      expect(createRequests).toBe(0);

      await page.getByLabel("Buscar clube").fill("Northvale");
      const northvale = page.getByRole("button", { name: /Northvale FC/ });
      await expect(northvale).toBeVisible();
      await northvale.tap();
      await expect(page.getByText(/janeiro de 2027/)).toBeVisible();
      await page.getByRole("button", { name: "Iniciar jogo" }).tap();
      await expect(page).toHaveURL(/\/saves\/[0-9a-f-]+\/preparing$/i);
      expect(createRequests).toBe(1);
      const saveId = page.url().match(/\/saves\/([0-9a-f-]+)\/preparing$/i)?.[1];
      expect(saveId).toBeTruthy();
      await expect.poll(async () => {
        const result = await migratorPool.query<{ status: string }>("SELECT lifecycle_state AS status FROM saves WHERE account_id = $1 AND id = $2", [account.accountId, saveId]);
        return result.rows[0]?.status;
      }, { timeout: 70_000 }).toBe("ready");
      await expect(page).toHaveURL(new RegExp(`/career/${saveId}$`), { timeout: 20_000 });
      await expect(page.locator(".career-save-name")).toHaveText(`Gestor: ${careerName}`);
      await expect(page.locator('[data-panel-id="next-match"]')).toBeVisible();
      const firstPanel = await page.locator('[data-panel-id="next-match"]').boundingBox();
      expect(firstPanel).not.toBeNull();
      await page.screenshot({ path: resolve(evidenceDirectory, "TASK-024/landscape-after-844x390.png"), scale: "css" });
      expect(firstPanel!.y + firstPanel!.height).toBeLessThanOrEqual(390);

      const landscapeMeasurements: Array<{ viewport: { width: number; height: number }; overflow: number; touchPoints: number; coarse: boolean; firstPanelBottom: number }> = [];
      for (const viewport of [{ width: 844, height: 390 }, { width: 667, height: 375 }]) {
        await page.setViewportSize(viewport);
        if (viewport.width === 667) await page.screenshot({ path: resolve(evidenceDirectory, "TASK-024/landscape-after-667x375.png"), scale: "css" });
        const layout = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          touchPoints: navigator.maxTouchPoints,
          coarse: matchMedia("(pointer: coarse)").matches,
          firstPanelBottom: document.querySelector('[data-panel-id="next-match"]')?.getBoundingClientRect().bottom ?? Infinity
        }));
        landscapeMeasurements.push({ viewport, ...layout });
        expect(layout.overflow).toBe(0);
        expect(layout.touchPoints).toBeGreaterThan(0);
        expect(layout.coarse).toBe(true);
        expect(layout.firstPanelBottom).toBeLessThanOrEqual(viewport.height);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: resolve(evidenceDirectory, `TASK-015-revisao-telefone-${viewport.width}x${viewport.height}-primeira-dobra.png`), scale: "css" });
      }
      const continueButton = page.getByRole("button", { name: "Continuar", exact: true });
      await expect(continueButton).toBeEnabled();
      const continueBox = await continueButton.boundingBox();
      expect(continueBox).not.toBeNull();
      expect(continueBox!.width).toBeGreaterThanOrEqual(44);
      expect(continueBox!.height).toBeGreaterThanOrEqual(44);
      for (let tab = 0; tab < 6 && !(await continueButton.evaluate(element => element === document.activeElement)); tab += 1) {
        await page.keyboard.press("Tab");
      }
      await expect(continueButton).toBeFocused();
      await writeFile(resolve(evidenceDirectory, "TASK-024/landscape-layout.json"), JSON.stringify({
        measurements: landscapeMeasurements,
        continueHitbox: { width: continueBox!.width, height: continueBox!.height },
        continueKeyboardFocused: true
      }, null, 2));
      await page.setViewportSize({ width: 667, height: 375 });
      const model = await migratorPool.query<{ world_model: number }>(
        "SELECT world_model FROM saves WHERE account_id = $1 AND id = $2",
        [account.accountId, saveId]
      );
      if (model.rows[0]?.world_model === 2) {
        await migratorPool.query(
          `INSERT INTO save_world_club_overrides(account_id, save_id, club_id, field_overrides)
           VALUES($1, $2, 'fixture-club-northvale', jsonb_build_object('balanceCents', $3::text))
           ON CONFLICT(account_id, save_id, club_id) DO UPDATE
           SET field_overrides = save_world_club_overrides.field_overrides || EXCLUDED.field_overrides,
               updated_at = clock_timestamp()`,
          [account.accountId, saveId, "-999999999999999999"]
        );
      } else {
        await migratorPool.query(
          `UPDATE save_world_clubs SET balance_cents = $3::bigint
           WHERE account_id = $1 AND save_id = $2 AND club_id = 'fixture-club-northvale'`,
          [account.accountId, saveId, "-999999999999999999"]
        );
      }
      await page.reload();
      await expect(page.locator(".career-essential-cash")).toHaveClass(/career-essential-cash--negative/);
      await expect(page.locator(".career-essential-cash dd")).toHaveText("−R$\u00a09.999.999.999.999.999,99");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
      await page.screenshot({ path: resolve(evidenceDirectory, "TASK-015-revisao-telefone-667x375-saldo-negativo.png"), scale: "css" });
      await page.getByRole("button", { name: "Meus jogos" }).tap();
      await expect(page).toHaveURL(/\/saves$/);
    } finally {
      await context.close();
    }
  });
  test("TASK-017: elenco completo, ficha, filtros, isolamento e toque", async ({ page, browser }) => {
    page.setDefaultTimeout(10_000);
    const pageErrors: string[] = [];
    page.on("pageerror", error => { pageErrors.push(error.message); console.error("TASK-017 browser error:", error.message); });
    const document = JSON.parse(await readFile("backend/tests/fixtures/catalog/catalog-small-v1.json", "utf8"));
    const club = document.paises[0].divisoes[0].clubes[0];
    const keeper = club.jogadores[1];
    keeper.atributos = { gk_reflexos: 83, gk_manejo: 77, gk_elasticidade: 79, gk_posicionamento: 81, gk_reposicao: 68 };
    keeper.financeiro.salario_mensal = 4321.09;
    keeper.estado_inicial = { moral: 70, condicao_fisica: 64, lesionado: true };
    for (let n = 2; n < 50; n++) club.jogadores.push({ ...structuredClone(club.jogadores[0]), id: `squad-player-${n}`, nome: n === 2 ? "Alex Example" : `Profissional ${String(n).padStart(2,"0")}`, indice_origem: n, overall: 50 + n % 30 });
    club.jogadores[3].estado_inicial = {}; // Unknown condition remains explicit in TASK-018.1.
    document._fixture.variant = randomUUID();
    const bytes = Buffer.from(JSON.stringify(document)); const hash = createHash("sha256").update(bytes).digest("hex");
    const validated = validateCatalog(document);
    await new ImportCatalog(new PostgresCatalogStore(migratorPool,migratorPool,false)).execute({ sourceSha256: hash, sourceFile: "task017-variant.json", sourceBytes: bytes.length, format: validated.document.formato },validated.document,false);
    await identityStore.initializeAssignments(hash);
    await new PostgresWorldBasePreparation(migratorPool).prepare(hash);
    const account = await createAccount(); await signIn(page,account);
    const create = async (slot: number) => page.evaluate(async ({hash,slot}) => {
      const response = await fetch("http://127.0.0.1:3000/saves", { method:"POST", credentials:"include", headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()}, body:JSON.stringify({managerName:"Prova elenco",catalogVersion:hash,clubId:"fixture-club-northvale",slotNumber:slot}) });
      const result = await response.json(); if (!response.ok) throw new Error(JSON.stringify(result)); return result.save.id as string;
    },{hash,slot});
    const a = await create(1); const b = await create(2);
    await expect.poll(async () => (await migratorPool.query("SELECT count(*)::int AS n FROM saves WHERE id=ANY($1::uuid[]) AND lifecycle_state='ready'",[[a,b]])).rows[0].n).toBe(2);
    await migratorPool.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id) VALUES($1,$2,'squad-player-49',true,NULL)`,[account.accountId,b]);
    await migratorPool.query(`INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state) VALUES($1,$2,'squad-player-49','released')`,[account.accountId,b]);
    const evidence = resolve("docs/entregas/evidencias"); await mkdir(evidence,{recursive:true});
    await page.setViewportSize({width:1440,height:900}); await page.goto(`/career/${a}`);
    await expect(page.locator(".squad-preview")).toContainText("50 profissionais");
    const total = await page.evaluate(async id => (await (await fetch(`http://127.0.0.1:3000/saves/${id}/world/players?clubId=fixture-club-northvale&pageSize=1`,{credentials:"include"})).json()).total,a);
    expect(total).toBe(50);
    await portraitScenario(page, browser, a);
    await page.screenshot({path:resolve(evidence,"TASK-017-central-desktop.png"),fullPage:true});
    await page.locator('[data-panel-id="squad-tactics"]').click(); await expect(page.locator(".squad-row")).toHaveCount(50);
    await expect(page.locator(".squad-injured")).toContainText("Lesionado");
    await page.screenshot({path:resolve(evidence,"TASK-017-elenco-desktop.png")});
    await page.getByLabel("Buscar jogador").fill("Alex"); await expect(page.locator(".squad-row")).toHaveCount(2);
    await page.getByLabel("Posição",{exact:true}).selectOption("RB");
    await expect(page.locator(".squad-row")).toHaveCount(2); // Secondary position, both are CM.
    await page.getByLabel("Posição",{exact:true}).selectOption("");
    await page.locator(".squad-row").first().click(); await expect(page.locator(".player-quality strong")).toHaveText("60");
    await page.getByText("Voltar ao elenco",{exact:false}).click(); await page.locator(".squad-row").nth(1).click(); await expect(page.locator(".player-quality strong")).toHaveText("52");
    await page.getByText("Voltar ao elenco",{exact:false}).click(); await page.getByLabel("Buscar jogador").fill("");
    await page.getByLabel("Posição",{exact:true}).selectOption("GK"); await page.getByLabel("Ordenar por").selectOption("overall");
    await page.reload(); await expect(page.getByLabel("Posição",{exact:true})).toHaveValue("GK");
    await expect(page.locator(".squad-row")).toHaveCount(1);
    const tab = await page.context().newPage(); await tab.goto("about:blank"); await page.bringToFront(); await tab.close();
    expect(pageErrors).toEqual([]);
    await expect(page.getByLabel("Posição",{exact:true})).toHaveValue("GK");
    await expect(page.locator(".squad-row")).toHaveCount(1);
    await page.locator(".squad-row").focus(); await page.keyboard.press("Enter");
    await expect(page.getByRole("heading",{name:"Fundamentos do goleiro"})).toBeVisible(); await expect(page.getByText("Reflexos",{exact:true})).toBeVisible();
    await expect(page.locator(".player-salary")).toContainText("4.321,09");
    await expect(page.getByText("Não há registros individuais",{exact:false})).toBeVisible();
    await page.screenshot({path:resolve(evidence,"TASK-017-goleiro-desktop.png")});
    await page.goBack(); await expect(page.getByLabel("Ordenar por")).toHaveValue("overall");
    await expect(page.locator(".squad-row")).toBeFocused();
    await page.goForward(); await expect(page.locator(".player-hero h1")).toHaveText("Morgan Keeper");
    let finishRoster!: () => void;
    const rosterGate = new Promise<void>(resolve => { finishRoster = resolve; });
    let refreshedRoster = false;
    await page.route("**/world/roster?*",async route => {
      const response = await route.fetch();
      await rosterGate;
      await route.fulfill({response}); refreshedRoster = true;
    });
    await page.getByText("Voltar ao elenco",{exact:false}).click();
    await page.getByLabel("Buscar jogador").fill("Morgan");
    finishRoster(); await expect.poll(() => refreshedRoster).toBe(true);
    await expect(page.locator(".squad-row")).toHaveCount(1);
    await expect(page.getByLabel("Buscar jogador")).toBeFocused();
    await page.unroute("**/world/roster?*");
    await page.locator(".squad-row").click(); await expect(page.locator(".player-hero h1")).toHaveText("Morgan Keeper");
    await page.getByText("Voltar ao elenco",{exact:false}).click(); await page.getByLabel("Buscar jogador").fill("inexistente");
    await expect(page.getByText("Nenhum jogador corresponde aos filtros.")).toBeVisible(); await page.getByText("Limpar filtros").click();
    await page.getByLabel("Buscar jogador").fill("Morgan");
    await page.route("**/world/roster?*",route => route.abort()); await page.reload(); await expect(page.getByRole("button",{name:"Tentar novamente"})).toBeVisible();
    await expect(page.getByText("0 profissionais",{exact:true})).toHaveCount(0);
    await page.unroute("**/world/roster?*"); await page.getByRole("button",{name:"Tentar novamente"}).click(); await expect(page.getByLabel("Buscar jogador")).toHaveValue("Morgan"); await expect(page.locator(".squad-row")).toHaveCount(1);
    await page.goto(`/career/${b}`); await expect(page.locator(".squad-preview")).toContainText("49 profissionais");
    await page.locator('[data-panel-id="squad-tactics"]').click(); await expect(page.locator(".squad-row")).toHaveCount(49);
    await page.getByText("Central da carreira",{exact:false}).click();
    await expect(page.locator(".squad-preview")).toContainText("49 profissionais");
    // Hold an actual HTTP response from A, switch careers without reloading the document,
    // then deliver it late. A must never replace the roster from B.
    let releaseOld!: () => void;
    const oldGate = new Promise<void>(resolve => { releaseOld = resolve; });
    let oldFetched = false;
    let oldDelivered = false;
    await page.route(`**/saves/${a}/world/roster?*`,async route => {
      const response = await route.fetch(); oldFetched = true;
      await oldGate;
      await route.fulfill({response}).catch(() => {});
      oldDelivered = true;
    });
    await page.goto(`/career/${a}/squad`);
    await expect.poll(() => oldFetched).toBe(true);
    await expect(page.getByText("Carregando elenco…")).toBeVisible();
    await page.evaluate(id => { history.pushState({},"",`/career/${id}/squad`); dispatchEvent(new Event("futebas:navigate")); },b);
    await expect(page.locator(".squad-row")).toHaveCount(49);
    releaseOld(); await expect.poll(() => oldDelivered).toBe(true);
    await expect(page.locator(".squad-row")).toHaveCount(49);
    await page.unroute(`**/saves/${a}/world/roster?*`);
    await page.goto(`/career/${b}/squad/players/squad-player-49`); await expect(page.getByText("Este jogador não faz mais parte do seu clube.")).toBeVisible();
    const other = await createAccount(); const foreign = await browser.newContext(); const foreignPage = await foreign.newPage(); await signIn(foreignPage,other); await foreignPage.goto(`/career/${a}/squad/players/fixture-player-keeper`); await expect(foreignPage.getByText("Esta carreira não existe ou não pertence à sua conta.")).toBeVisible(); await foreign.close();
    const touch = await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true,storageState:await page.context().storageState()}); const phone = await touch.newPage();
    await phone.goto(`/career/${a}`); await expect(phone.locator(".squad-preview")).toContainText("50 profissionais"); await phone.screenshot({path:resolve(evidence,"TASK-017-central-telefone.png"),fullPage:true});
    await phone.locator('[data-panel-id="squad-tactics"]').tap(); await expect(phone.locator(".squad-row")).toHaveCount(50); await phone.screenshot({path:resolve(evidence,"TASK-017-elenco-telefone.png")});
    await phone.getByLabel("Posição",{exact:true}).selectOption("GK"); await phone.locator(".squad-row").tap(); await expect(phone.getByText("Reflexos",{exact:true})).toBeVisible(); await phone.screenshot({path:resolve(evidence,"TASK-017-goleiro-telefone.png"),fullPage:true});
    await phone.getByText("Voltar ao elenco",{exact:false}).tap(); await expect(phone.getByLabel("Posição",{exact:true})).toHaveValue("GK");
    expect(await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await phone.setViewportSize({width:390,height:844});
    await expect(phone.getByRole("heading",{name:"Gire o celular para jogar"})).toBeVisible();
    await touch.close();
    // A real empty roster is distinct from a failed request or a filter with no matches.
    await migratorPool.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id)
      SELECT $1,$2,id,true,NULL FROM catalog_players WHERE source_sha256=$3 AND club_id='fixture-club-northvale'
      ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET club_override_present=true,club_id=NULL`,[account.accountId,b,hash]);
    await page.goto(`/career/${b}/squad`);
    await expect(page.getByText("Este clube ainda não tem profissionais registrados.")).toBeVisible();
    await page.getByText("Central da carreira",{exact:false}).click();
    await expect(page.locator(".squad-preview")).toContainText("0 profissionais");
    expect(pageErrors).toEqual([]);
  });

  test("TASK-017.1: escudos oficiais por identidade em escolhas, saves e elenco", async ({page,browser}) => {
    // First run provisions the official catalog only in the test database.
    test.setTimeout(1_200_000);
    const account = await createAccount(); await signIn(page,account);
    await page.setViewportSize({width:1440,height:900});
    await crestScenario(page,browser,migratorPool,account.accountId);
    if (process.env.TASK0171_RESTART_PROOF === "keep") accounts = accounts.filter(a=>a.accountId!==account.accountId);
  });

  test("TASK-018: formação confirmada na prévia nos dois modelos, recarga e toque",async({page,browser})=>{
    test.setTimeout(90000);const account=await createAccount();await signIn(page,account);
    await page.setViewportSize({width:1440,height:900});await tacticsScenario(page,browser,migratorPool,account.accountId);
  });

  test("TASK-019: escalação pelos controles, arraste, toque, conflitos e dois modelos",async({page,browser})=>{
    test.setTimeout(480000);page.setDefaultTimeout(15000);const account=await createAccount();await signIn(page,account);
    await page.setViewportSize({width:1440,height:900});await lineupEditorScenario(page,browser,migratorPool,account.accountId);
  });

  test('TASK-023: financeiro pelo menu, parcelas, cenarios, tres simulacoes e retorno reconciliado',async({page,browser})=>{
    test.setTimeout(120000);page.setDefaultTimeout(12000);page.setDefaultNavigationTimeout(30000);const account=await createAccount();await signIn(page,account);
    await page.setViewportSize({width:1440,height:900});
    await startAnnualCareer(page,'Financeiro A');
    await expect(page).toHaveURL(/\/career\/[0-9a-f-]+$/);
    const id=page.url().split('/').at(-1)!;const context={accountId:account.accountId,saveId:id};const clubId='fixture-club-northvale';
    await seedFinanceOverview(migratorPool,financeApplication,context,clubId);
    const counts=async()=>(await migratorPool.query(`SELECT (SELECT count(*) FROM save_finance_transactions WHERE save_id=$1)::text AS ledger,
      (SELECT count(*) FROM save_finance_obligations WHERE save_id=$1)::text AS obligations,(SELECT count(*) FROM events WHERE save_id=$1)::text AS events,
      (SELECT count(*) FROM event_outbox WHERE save_id=$1)::text AS outbox,(SELECT count(*) FROM command_receipts WHERE save_id=$1)::text AS receipts`,[id])).rows;
    const before=await counts();const evidence='docs/entregas/evidencias/TASK-023';await mkdir(evidence,{recursive:true});
    await page.reload();const card=page.locator('[data-panel-id="finances"]');
    await expect(card).toContainText('1.250,00');await expect(card).toContainText('250,00');
    await card.screenshot({path:`${evidence}/card-desktop.png`});await card.click();
    await expect(page.getByRole('heading',{name:'Financeiro',exact:true})).toBeVisible();
    await expect(page.locator('.finance-summary')).toContainText('1.250,00');
    // The pinned Northvale fixture has two athletes earning 400000 cents monthly.
    // Open sale/work installments add 12000; salary obligations are projected even before worker materialization.
    const payroll=await migratorPool.query<{players:number;monthly:string}>(`SELECT count(*)::int AS players,
      sum((financial_data->>'salario_mensal')::bigint*100)::text AS monthly FROM catalog_players
      WHERE source_sha256=(SELECT catalog_version_sha256 FROM saves WHERE id=$1) AND club_id=$2`,[id,clubId]);
    expect(payroll.rows[0]).toEqual({players:2,monthly:'800000'});
    await expect(page.locator('.finance-projections article').nth(0).locator('strong').first()).toHaveText(/−R\$\s6\.630,00/);
    await expect(page.locator('.finance-projections article').nth(1).locator('strong').first()).toHaveText(/−R\$\s94\.630,00/);
    await expect(page.locator('.finance-projections')).toContainText('Histórico insuficiente');
    await expect(page.locator('.finance-ledger')).toContainText('Venda parcelada');
    await page.screenshot({path:`${evidence}/extrato-desktop.png`,fullPage:true});
    await page.getByLabel('Movimentos por página').selectOption('1');await expect(page.locator('.finance-ledger article')).toHaveCount(1);
    await page.getByRole('button',{name:'Próxima',exact:true}).click();await expect(page.getByRole('navigation',{name:'Paginação do extrato'})).toContainText('Página 2');
    await page.getByLabel('Período',{exact:true}).selectOption('year');await expect(page.getByRole('navigation',{name:'Paginação do extrato'})).toContainText('Página 1');
    await page.getByLabel('Período',{exact:true}).selectOption('month');
    await page.getByLabel('Movimentos por página').selectOption('25');
    for(const scenario of ['Conservador','Provável','Otimista'])for(const select of await page.getByLabel('Cenário',{exact:true}).all())await select.selectOption(scenario);
    for(const preset of ['Contratação','Obra','Financiamento']){
      await page.getByLabel('Tipo de simulação').selectOption(preset);
      await page.getByLabel(preset==='Financiamento'?'Crédito à vista (R$)':'Pagamento à vista (R$)',{exact:true}).fill('100');
      if(preset==='Contratação')await page.getByLabel('Folha mensal (R$)',{exact:true}).fill('10');
      await page.getByRole('button',{name:'Adicionar parcela',exact:true}).click();
      await page.getByLabel('Vencimento',{exact:true}).fill('2027-01-15');await page.getByLabel('Valor (R$)',{exact:true}).fill('20');
      await page.getByRole('button',{name:'Comparar simulação',exact:true}).click();
      await expect(page.locator('.finance-impact [role="status"]')).toContainText(preset==='Financiamento'?'1.350,00':'1.150,00');
      for(const summary of await page.getByText('Impacto nos três cenários',{exact:true}).all())await summary.click();
      await expect(page.locator('.finance-impact details[open]')).toHaveCount(2);
      for(const summary of await page.getByText('Impacto nos três cenários',{exact:true}).all())await summary.click();
      if(preset==='Contratação')await page.locator('.finance-impact').screenshot({path:`${evidence}/simulador-desktop.png`});
      await page.getByRole('button',{name:'Cancelar e limpar'}).click();await expect(page.locator('.finance-impact [role="status"]')).toHaveCount(0);
    }
    await page.getByRole('button',{name:'Adicionar parcela'}).click();await page.getByRole('button',{name:'Remover parcela 1'}).click();
    for(const width of [844,667]){
      await page.setViewportSize({width,height:width===844?390:375});
      await page.getByLabel('Tipo de simulação').selectOption('Obra');await page.getByLabel('Pagamento à vista (R$)').fill('2000');
      await page.getByRole('button',{name:'Comparar simulação'}).click();await expect(page.locator('.finance-risk').first()).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await page.screenshot({path:`${evidence}/financeiro-${width}.png`,fullPage:true});
      await page.getByRole('button',{name:'Cancelar e limpar'}).click();
    }
    await page.route('**/finance/clubs/*/overview?*',route=>route.fulfill({status:503,json:{error:'fixture_unavailable'}}));
    await page.getByRole('button',{name:'Atualizar financeiro'}).click();await expect(page.getByRole('alert')).toContainText('Não foi possível');
    await page.unroute('**/finance/clubs/*/overview?*');await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
    await expect(page.locator('.finance-summary')).toContainText('1.250,00');expect(await counts()).toEqual(before);
    await page.getByRole('link',{name:'Voltar à central'}).click();await expect(card).toContainText('1.250,00');
    await page.getByRole('button',{name:'Meus jogos',exact:true}).click();await startAnnualCareer(page,'Financeiro B',2);
    await expect(page).toHaveURL(/\/career\/[0-9a-f-]+$/);const second=page.url().split('/').at(-1)!;
    await page.locator('[data-panel-id="finances"]').click();await expect(page.locator('.finance-screen')).not.toContainText('1.250,00');
    let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});let fetched=false;
    await page.route(`**/saves/${id}/finance/clubs/*/overview?*`,async route=>{
      const response=await route.fetch();fetched=true;await gate;await route.fulfill({response}).catch(()=>{});
    });
    await page.evaluate(saveId=>{history.pushState({},'',`/career/${saveId}/finance`);dispatchEvent(new Event('futebas:navigate'));},id);
    await expect.poll(()=>fetched).toBe(true);
    await page.evaluate(saveId=>{history.pushState({},'',`/career/${saveId}/finance`);dispatchEvent(new Event('futebas:navigate'));},second);
    await expect(page.locator('.finance-summary')).toBeVisible();release();await page.unroute(`**/saves/${id}/finance/clubs/*/overview?*`);
    await expect(page.locator('.finance-summary')).not.toContainText('1.250,00');
    await page.goto(`/career/${id}/finance`);await expect(page.locator('.finance-summary')).toContainText('1.250,00');
    const phone=await browser.newContext({viewport:{width:667,height:375},isMobile:true,hasTouch:true,storageState:await page.context().storageState()});
    try{
      const touch=await phone.newPage();await touch.goto(`/career/${id}`);await touch.locator('[data-panel-id="finances"]').tap();
      await expect(touch.locator('.finance-summary')).toContainText('1.250,00');
      await touch.getByLabel('Pagamento à vista (R$)').fill('50');await touch.getByRole('button',{name:'Comparar simulação'}).tap();
      await expect(touch.locator('.finance-impact [role="status"]')).toContainText('1.200,00');
      await touch.getByRole('button',{name:'Cancelar e limpar'}).tap();
      await touch.getByRole('link',{name:'Voltar à central'}).tap();await expect(touch.locator('[data-panel-id="finances"]')).toContainText('1.250,00');
    }finally{await phone.close();}
    const back=page.getByRole('link',{name:'Voltar à central'});await back.focus();await expect(back).toBeFocused();
    await page.keyboard.press('Tab');await expect(page.getByLabel('Período',{exact:true})).toBeFocused();
    // Known settlement uses the existing command application; the browser then reopens the same module.
    await migratorPool.query("UPDATE saves SET world_date='2027-01-25' WHERE id=$1",[id]);
    const revision=BigInt((await migratorPool.query<{revision:string}>('SELECT revision::text FROM saves WHERE id=$1',[id])).rows[0]!.revision);
    await financeApplication.processDue(context,randomUUID(),revision);
    await page.getByRole('link',{name:'Voltar à central'}).click();await expect(card).toContainText('1.370,00');
    await card.click();await expect(page.locator('.finance-summary')).toContainText('1.370,00');await page.reload();await expect(page.locator('.finance-summary')).toContainText('1.370,00');
    await writeFile(`${evidence}/browser.json`,JSON.stringify({saves:[id,second],expectedCash:'125000',afterSettlement:'137000',viewports:[1440,844,667],presets:3,readOnlyBeforeAfter:before,passed:true},null,2));
  });
});

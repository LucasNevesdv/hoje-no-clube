import { randomBytes, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { expect, test, type Page } from "@playwright/test";
import { createAuthApplication } from "../../../backend/src/modules/auth/application/index.js";
import { PostgresAuthStore } from "../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js";
import { PostgresIdentityReconciliationStore } from "../../../backend/src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { createPostgresPool } from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readTestDatabaseSettings } from "../../../backend/src/shared/config/database-config.js";
import { runMigrations, verifyDatabaseIdentity } from "../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js";

interface TestAccount {
  accountId: string;
  login: string;
  password: string;
  attemptHash: string;
}

let migratorPool: Pool;
let accounts: TestAccount[] = [];
let accountCreator: ReturnType<typeof createAuthApplication>;
let identityStore: PostgresIdentityReconciliationStore;
let identityRemovedForHash: string | null = null;
let cryptoServices: ReturnType<typeof createNodeAuthCrypto>;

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
  await expect(page.getByRole("heading", { name: "Meus saves" })).toBeVisible();
}

async function startAnnualCareer(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "Novo jogo", exact: true }).first().click();
  await page.getByLabel("Nome da carreira").fill(name);
  await page.getByLabel("Nome da carreira").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("País")).toBeFocused();
  await page.getByLabel("País").selectOption({ label: "Testland" });
  await page.getByLabel("Divisão").selectOption({ label: "Annual Test League" });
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
  await page.getByRole("button", { name: "Confirmar e criar carreira" }).click();
  await expect(page).toHaveURL(/\/saves\/[0-9a-f-]+\/preparing$/i);
}

test.describe("painel de saves com API, worker e PostgreSQL reais", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(90_000);

  test.beforeAll(async () => {
    const settings = readTestDatabaseSettings();
    migratorPool = createPostgresPool(settings.migratorUrl, 2);
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    await runMigrations(migratorPool, "test", `${process.cwd()}/backend/migrations`);
    cryptoServices = createNodeAuthCrypto(settings.runtimeUrl);
    identityStore = new PostgresIdentityReconciliationStore(migratorPool);
    accountCreator = createAuthApplication(
      new PostgresAuthStore(migratorPool),
      nodePasswordHasher,
      cryptoServices,
      { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 }
    );
  });

  test.beforeEach(async () => {
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    accounts = [];
  });

  test.afterEach(async () => {
    if (identityRemovedForHash) {
      await identityStore.initializeAssignments(identityRemovedForHash);
      identityRemovedForHash = null;
    }
    if (accounts.length) {
      await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
      await migratorPool.query("DELETE FROM auth_login_attempts WHERE key_hash = ANY($1::text[])", [accounts.map((item) => item.attemptHash)]);
      await migratorPool.query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [accounts.map((item) => item.accountId)]);
      accounts = [];
    }
  });

  test.afterAll(async () => {
    await migratorPool.end();
  });

  test("cria pela interface, volta e atualiza sem duplicar, carrega a data persistida e permite renomear/excluir", async ({ page }) => {
    const account = await createAccount();
    await page.setViewportSize({ width: 320, height: 780 });
    await signIn(page, account);
    await expect(page.locator(".slot-empty")).toHaveCount(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);

    const careerName = "Northvale primeira carreira";
    await startAnnualCareer(page, careerName);
    await expect(page.getByRole("heading", { name: careerName })).toBeVisible();
    await expect(page.getByText(/A etapa é atualizada pelo worker/)).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/saves\/new$/);
    await expect(page.getByRole("heading", { name: "Novo jogo" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Novo jogo" })).toBeVisible();
    await page.getByRole("button", { name: "Meus saves" }).click();
    await expect(page).toHaveURL(/\/saves$/);

    const saves = await migratorPool.query<{ id: string; count: string }>(
      `SELECT s.id, (SELECT count(*)::text FROM save_world_initializations j WHERE j.account_id = s.account_id AND j.save_id = s.id) AS count
       FROM saves s WHERE s.account_id = $1 AND s.lifecycle_state <> 'deleted'`,
      [account.accountId]
    );
    expect(saves.rows).toHaveLength(1);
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
    await expect(page.locator(".status-pill-ready")).toHaveText("Pronta", { timeout: 15_000 });
    await page.getByRole("button", { name: "Carregar" }).click();
    await expect(page).toHaveURL(new RegExp(`/career/${saveId}$`));
    await expect(page.getByRole("heading", { name: careerName })).toBeVisible();
    await expect(page.getByText("Northvale FC")).toBeVisible();
    await expect(page.getByText(/1 de janeiro de 2027/)).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);

    await page.reload();
    await expect(page.getByRole("heading", { name: careerName })).toBeVisible();
    await page.getByRole("button", { name: "Voltar a Meus saves" }).click();
    const card = page.locator(".save-card").filter({ hasText: careerName });
    await card.getByRole("button", { name: "Renomear" }).click();
    await card.getByLabel("Novo nome da carreira").fill("Northvale carreira renomeada");
    await card.getByRole("button", { name: "Salvar nome" }).click();
    const renamedCard = page.locator(".save-card").filter({ hasText: "Northvale carreira renomeada" });
    await expect(renamedCard.getByRole("heading", { name: "Northvale carreira renomeada" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Northvale carreira renomeada" })).toBeVisible();

    let deleteRequests = 0;
    page.on("request", (request) => {
      if (request.method() === "DELETE" && request.url().endsWith(`/saves/${saveId}`)) deleteRequests += 1;
    });
    await renamedCard.getByRole("button", { name: "Excluir" }).click();
    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation).toContainText("Northvale carreira renomeada");
    await confirmation.getByRole("button", { name: "Cancelar" }).click();
    expect(deleteRequests).toBe(0);
    await expect(renamedCard).toBeVisible();
    await renamedCard.getByRole("button", { name: "Excluir" }).click();
    const deletion = page.waitForResponse((response) => response.request().method() === "DELETE" && response.url().endsWith(`/saves/${saveId}`));
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirmar exclusão" }).click();
    expect((await deletion).status()).toBe(200);
    await expect(page.locator(".slot-empty").filter({ hasText: "Vaga 1" })).toBeVisible();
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
    await page.route("http://127.0.0.1:3000/saves", (route, request) => request.method() === "GET" ? route.abort("failed") : route.continue());
    await page.reload();
    await expect(page.getByRole("alert")).toContainText("Não foi possível conectar ao serviço.");
    await expect(page.getByText("Você ainda não tem carreiras.")).toHaveCount(0);
    await page.unroute("http://127.0.0.1:3000/saves");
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
    await expect(page.getByRole("button", { name: "Novo jogo", exact: true }).first()).toBeDisabled();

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
    const account = await createAccount();
    await signIn(page, account);
    const version = await migratorPool.query<{ source_sha256: string }>(
      "SELECT source_sha256 FROM catalog_import_versions WHERE status = 'complete' AND is_active"
    );
    const catalogVersion = version.rows[0]?.source_sha256;
    if (!catalogVersion) throw new Error("A fixture aprovada não está ativa no banco de teste.");

    await migratorPool.query(
      "DELETE FROM identity_occurrence_assignments WHERE source_sha256 = $1 AND occurrence_id = 'fixture-player-homonym-a'",
      [catalogVersion]
    );
    identityRemovedForHash = catalogVersion;
    await page.getByRole("button", { name: "Novo jogo", exact: true }).first().click();
    await page.getByLabel("Nome da carreira").fill("Carreira que pode ser retomada");
    await page.getByLabel("País").selectOption({ label: "Testland" });
    await page.getByLabel("Divisão").selectOption({ label: "Crossed Test League" });
    await page.getByRole("button", { name: /Lakeside Rovers/ }).click();
    await expect(page.getByText(/julho de 2027/)).toBeVisible();
    await page.getByRole("button", { name: "Confirmar e criar carreira" }).click();
    await expect(page.getByText("Preparação interrompida")).toBeVisible({ timeout: 30_000 });
    const saveId = page.url().match(/\/saves\/([0-9a-f-]+)\/preparing$/i)?.[1];
    expect(saveId).toBeTruthy();
    const failed = await migratorPool.query<{ status: string; slot: number | null; failure_code: string; random_seed: Buffer }>(
      `SELECT s.lifecycle_state AS status, slots.slot_number AS slot, j.failure_code, j.random_seed
       FROM saves s JOIN save_world_initializations j ON j.account_id = s.account_id AND j.save_id = s.id
       LEFT JOIN account_save_slots slots ON slots.account_id = s.account_id AND slots.save_id = s.id
       WHERE s.account_id = $1 AND s.id = $2`,
      [account.accountId, saveId]
    );
    expect(failed.rows[0]?.status).toBe("failed");
    expect(failed.rows[0]?.slot).toBeNull();
    expect(failed.rows[0]?.failure_code).toBe("IDENTITY_ASSIGNMENT_MISSING");
    const originalSeed = failed.rows[0]!.random_seed.toString("hex");

    await identityStore.initializeAssignments(catalogVersion);
    identityRemovedForHash = null;
    await page.getByRole("button", { name: "Ver opções no painel" }).click();
    const attention = page.getByRole("region", { name: "Carreiras que precisam de atenção" });
    const failedCard = attention.locator(".save-card").filter({ hasText: "Carreira que pode ser retomada" });
    await expect(failedCard).toBeVisible();
    await expect(failedCard.getByText(/A vaga foi liberada/)).toBeVisible();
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

    await migratorPool.query("UPDATE saves SET save_schema_version = 999 WHERE account_id = $1 AND id = $2", [account.accountId, saveId]);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Formato incompatível" })).toBeVisible();
    await page.getByRole("button", { name: "Voltar a Meus saves" }).click();
    const incompatibleCard = page.locator(".save-card").filter({ hasText: "Carreira que pode ser retomada" });
    await expect(incompatibleCard.getByText("Formato incompatível")).toBeVisible();
    await expect(incompatibleCard.getByRole("button", { name: "Carregar" })).toHaveCount(0);

    const otherAccount = await createAccount();
    const context = await browser.newContext({ viewport: { width: 320, height: 780 } });
    try {
      const otherPage = await context.newPage();
      await signIn(otherPage, otherAccount);
      await otherPage.goto(`/career/${saveId}`);
      await expect(otherPage.getByRole("alert")).toContainText("Esta carreira não existe ou não pertence à sua conta.");
      await expect(otherPage.getByRole("heading", { name: "Carreira que pode ser retomada" })).toHaveCount(0);
      expect(await otherPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    } finally {
      await context.close();
    }
  });
});

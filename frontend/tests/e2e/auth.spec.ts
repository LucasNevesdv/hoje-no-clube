import { randomBytes, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { expect } from "@playwright/test";
import { test } from "./api-http-monitor.js";
import { createAuthApplication } from "../../../backend/src/modules/auth/application/index.js";
import { PostgresAuthStore } from "../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js";
import { createPostgresPool } from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readTestDatabaseSettings } from "../../../backend/src/shared/config/database-config.js";
import { runMigrations, verifyDatabaseIdentity } from "../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { redirectLegacyApiRequestsForPage } from "./test-urls.js";

test.beforeEach(async ({ page }) => redirectLegacyApiRequestsForPage(page));

let migratorPool: Pool;
let testAccount: { accountId: string; login: string; password: string } | undefined;
let attemptKeyHash: string;
let cryptoServices: ReturnType<typeof createNodeAuthCrypto>;
let testSettings: ReturnType<typeof readTestDatabaseSettings>;

function randomPassword(): string {
  return `${randomBytes(24).toString("base64url")}A7!`;
}

function currentAccount(): { accountId: string; login: string; password: string } {
  if (!testAccount) {
    throw new Error("A fixture temporária de login não está disponível.");
  }
  return testAccount;
}

test.beforeAll(async () => {
  testSettings = readTestDatabaseSettings();
  migratorPool = createPostgresPool(testSettings.migratorUrl, 1);
  await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
  await runMigrations(migratorPool, "test", `${process.cwd()}/backend/migrations`);
  cryptoServices = createNodeAuthCrypto(testSettings.runtimeUrl);
});

test.beforeEach(async () => {
  await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
  const login = `e2e_${randomUUID().replaceAll("-", "")}`;
  const password = randomPassword();
  const application = createAuthApplication(
    new PostgresAuthStore(migratorPool),
    nodePasswordHasher,
    cryptoServices,
    { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 }
  );
  await application.createInitialAccount(login, password);
  const result = await migratorPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized = $1",
    [login]
  );
  const accountId = result.rows[0]?.account_id;
  if (!accountId) {
    throw new Error("A fixture temporária de login não foi criada.");
  }
  testAccount = { accountId, login, password };
  attemptKeyHash = cryptoServices.hashAttemptKey(login.toLocaleLowerCase("en-US"), "127.0.0.1");
});

test.afterEach(async () => {
  if (!testAccount || !attemptKeyHash) {
    return;
  }
  await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
  await migratorPool.query("DELETE FROM auth_login_attempts WHERE key_hash = $1", [attemptKeyHash]);
  await migratorPool.query("DELETE FROM accounts WHERE id = $1", [testAccount.accountId]);
  testAccount = undefined;
  attemptKeyHash = "";
});

test.afterAll(async () => {
  await migratorPool.end();
});

test("protege a rota direta, entra pelo teclado, mantém sessão ao atualizar, sai e bloqueia Voltar", async ({ page }) => {
  const account = currentAccount();
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/saves", { waitUntil: "commit" });
  await expect(page.getByRole("heading", { name: "Entrar no Gestor de Futebol" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toHaveCount(0);
  await expect(page).toHaveURL(/\/login$/);

  const loginField = page.getByRole("textbox", { name: "Login" });
  await page.keyboard.press("Tab");
  await expect(loginField).toBeFocused();
  expect(await loginField.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
  await page.keyboard.type(account.login);
  await page.keyboard.press("Tab");
  await page.keyboard.type(account.password);

  await page.route("**/auth/login", async (route) => {
    const response = await route.fetch();
    await page.waitForTimeout(350);
    await route.fulfill({ response });
  });
  await page.keyboard.press("Enter");
  const submit = page.getByRole("button", { name: "Entrando…" });
  await expect(submit).toBeDisabled();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();
  await page.unroute("**/auth/login");

  const sessions = await migratorPool.query<{ count: string }>(
    "SELECT count(*)::text FROM auth_sessions WHERE account_id = $1 AND revoked_at IS NULL",
    [account.accountId]
  );
  expect(sessions.rows[0]?.count).toBe("1");
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  expect(await page.evaluate(() => document.cookie)).not.toContain("futebas_session");
  const sessionCookie = (await page.context().cookies()).find((cookie) => cookie.name === "futebas_session");
  expect(sessionCookie?.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();

  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page.getByRole("heading", { name: "Entrar no Gestor de Futebol" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText("Você saiu com segurança.");
  const revokedSessions = await migratorPool.query<{ count: string }>(
    "SELECT count(*)::text FROM auth_sessions WHERE account_id = $1 AND revoked_at IS NOT NULL",
    [account.accountId]
  );
  expect(revokedSessions.rows[0]?.count).toBe("1");
  await page.context().addCookies([sessionCookie!]);
  const replayStatus = await page.evaluate(async () => {
    const response = await fetch("http://127.0.0.1:3000/auth/session", {
      credentials: "include",
      cache: "no-store"
    });
    return response.status;
  });
  expect(replayStatus).toBe(401);
  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Entrar no Gestor de Futebol" })).toBeVisible();
});

test("mostra credenciais inválidas e indisponibilidade da API com mensagens distintas", async ({ page }) => {
  const account = currentAccount();
  await page.goto("/");
  await expect(page.getByLabel("Login")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Login").fill(account.login);
  await page.getByLabel("Senha").fill(randomPassword());
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert")).toHaveText("Login ou senha inválidos.");

  await page.route("**/auth/login", (route) => route.abort("failed"));
  await page.getByLabel("Senha").fill(account.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Não foi possível conectar ao serviço. Confira a conexão e tente novamente."
  );
});

test("informa quando o servidor limita tentativas de login", async ({ page }) => {
  const account = currentAccount();
  await page.goto("/login");
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    await page.getByLabel("Login").fill(account.login);
    await page.getByLabel("Senha").fill(randomPassword());
    await page.getByRole("button", { name: "Entrar" }).click();
    if (attempt < 8) {
      await expect(page.getByRole("alert")).toHaveText("Login ou senha inválidos.");
    }
  }
  await expect(page.getByRole("alert")).toHaveText(
    "Muitas tentativas. Aguarde alguns minutos antes de tentar novamente."
  );
});

test("remove a área protegida quando a sessão expira no PostgreSQL", async ({ page }) => {
  const account = currentAccount();
  await page.goto("/login");
  await page.getByLabel("Login").fill(account.login);
  await page.getByLabel("Senha").fill(account.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();

  await migratorPool.query(
    "UPDATE auth_sessions SET created_at = clock_timestamp() - interval '2 minutes', expires_at = clock_timestamp() - interval '1 second' WHERE account_id = $1 AND revoked_at IS NULL",
    [account.accountId]
  );
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("heading", { name: "Entrar no Gestor de Futebol" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText("Sua sessão expirou. Entre novamente.");
  const sessionRecheck = page.waitForResponse(response => response.url().endsWith("/auth/session"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await sessionRecheck;
  await expect(page.getByRole("alert")).toHaveText("Sua sessão expirou. Entre novamente.");
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toHaveCount(0);
});

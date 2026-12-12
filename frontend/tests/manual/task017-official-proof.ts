// Run with npm run dev already serving the development database.
// Only the uniquely named disposable account below is written or removed.
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import { createAuthApplication } from "../../../backend/src/modules/auth/application/index.js";
import { PostgresAuthStore } from "../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js";
import { createPostgresPool } from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readMigratorDatabaseUrl, readRuntimeDatabaseUrl } from "../../../backend/src/shared/config/database-config.js";
import type { SquadPlayer, PlayerProfile } from "../../src/features/squad/squad-api.js";

const pool = createPostgresPool(readMigratorDatabaseUrl("development"), 1);
const crypto = createNodeAuthCrypto(readRuntimeDatabaseUrl());
const auth = createAuthApplication(new PostgresAuthStore(pool), nodePasswordHasher, crypto,
  { sessionTtlSeconds: 3600, loginWindowSeconds: 900, loginMaxFailures: 8 });
const login = `task017_proof_${randomUUID().replaceAll("-", "")}`;
const password = `${randomBytes(24).toString("base64url")}A7!`;
const browser = await chromium.launch();
let accountId: string | undefined;
let result: Record<string, unknown> | undefined;
const evidence = resolve("docs/entregas/evidencias");
const personalFingerprint = async () => (await pool.query(
  `SELECT id, md5(row_to_json(s)::text) AS fingerprint FROM saves s
   WHERE manager_name = 'teste' AND club_id = 'c_958561530db5b3b2' ORDER BY id`
)).rows;
try {
  await verifyDatabaseIdentity(pool, "development", "futebas_migrator");
  const before = await personalFingerprint();
  const catalogVersion = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
  const clubId = "c_958561530db5b3b2";
  await auth.createInitialAccount(login, password);
  accountId = (await pool.query("SELECT account_id FROM account_credentials WHERE login_normalized=$1", [login])).rows[0].account_id;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR" });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:5173/login");
  await page.getByLabel("Login").fill(login);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();
  const started = performance.now();
  const saveId = await page.evaluate(async body => {
    const response = await fetch("http://127.0.0.1:3000/saves", {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/json", "Idempotency-Key": globalThis.crypto.randomUUID() },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error(`Create failed: ${response.status}`);
    return (await response.json()).save.id as string;
  }, { managerName: "Conferência TASK-017", catalogVersion, clubId, slotNumber: 1 });
  await page.goto(`http://127.0.0.1:5173/saves/${saveId}/preparing`);
  await expect(page).toHaveURL(new RegExp(`/career/${saveId}$`), { timeout: 30000 });
  await expect(page.locator(".career-panel")).toHaveCount(13);
  const createToCentralMs = Math.round(performance.now() - started);
  const roster = await page.evaluate(async id => {
    const response = await fetch(`http://127.0.0.1:3000/saves/${id}/world/roster?clubId=c_958561530db5b3b2`, { credentials: "include" });
    if (!response.ok) throw new Error(`Roster failed: ${response.status}`);
    return await response.json() as { players: SquadPlayer[] };
  }, saveId);
  const keeper = roster.players.find(p => p.primaryPosition === "GK" && p.attributes?.gk_reflexos !== undefined);
  if (!keeper) throw new Error("Official goalkeeper with recognized attributes missing");
  await mkdir(evidence, { recursive: true });
  await expect(page.locator(".squad-preview")).toContainText(`${roster.players.length} profissionais`);
  await page.screenshot({ path: resolve(evidence, "TASK-017-oficial-central-desktop.png"), fullPage: true });
  const rosterStarted = performance.now();
  await page.locator('[data-panel-id="squad-tactics"]').click();
  await expect(page.locator(".squad-row")).toHaveCount(roster.players.length);
  const rosterMs = Math.round(performance.now() - rosterStarted);
  await page.screenshot({ path: resolve(evidence, "TASK-017-oficial-elenco-desktop.png") });
  await page.locator(`[id="player-${keeper.occurrenceId}"]`).click();
  await expect(page.locator(".player-hero h1")).toHaveText(keeper.name);
  await expect(page.getByText("Reflexos", { exact: true })).toBeVisible();
  await page.screenshot({ path: resolve(evidence, "TASK-017-oficial-goleiro-desktop.png"), fullPage: true });
  await page.locator(".player-more-attributes summary").click();
  await expect(page.getByText("Passe curto", { exact: true })).toBeVisible();
  const profile = await page.evaluate(async ({ saveId, id }) => (await (await fetch(
    `http://127.0.0.1:3000/saves/${saveId}/world/players/${encodeURIComponent(id)}`, { credentials: "include" }
  )).json()) as PlayerProfile, { saveId, id: keeper.occurrenceId });
  await page.goto("http://127.0.0.1:5173/saves");
  const continued = performance.now();
  await page.getByRole("button", { name: "Continuar jogo" }).click();
  await expect(page.locator(".career-panel")).toHaveCount(13);
  const continueToCentralMs = Math.round(performance.now() - continued);
  const phoneContext = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, locale: "pt-BR", storageState: await context.storageState() });
  const phone = await phoneContext.newPage();
  await phone.goto(`http://127.0.0.1:5173/career/${saveId}`);
  await expect(phone.locator(".squad-preview")).toContainText(`${roster.players.length} profissionais`);
  await phone.screenshot({ path: resolve(evidence, "TASK-017-oficial-central-telefone.png"), fullPage: true });
  await phone.locator('[data-panel-id="squad-tactics"]').tap();
  await expect(phone.locator(".squad-row")).toHaveCount(roster.players.length);
  await phone.screenshot({ path: resolve(evidence, "TASK-017-oficial-elenco-telefone.png") });
  expect(await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await phone.getByLabel("Posição", { exact: true }).selectOption("GK");
  await phone.locator(`[id="player-${keeper.occurrenceId}"]`).tap();
  await expect(phone.locator(".player-hero h1")).toHaveText(keeper.name);
  await phone.screenshot({ path: resolve(evidence, "TASK-017-oficial-goleiro-telefone.png"), fullPage: true });
  await phone.locator(".player-more-attributes summary").tap();
  await expect(phone.getByText("Passe curto", { exact: true })).toBeVisible();
  await phone.getByText("Voltar ao elenco", { exact: false }).tap();
  await expect(phone.getByLabel("Posição", { exact: true })).toHaveValue("GK");
  const after = await personalFingerprint();
  expect(after).toEqual(before);
  result = { catalogVersion, saveId, clubId, professionals: roster.players.length,
    createToCentralMs, continueToCentralMs, rosterMs,
    goalkeeper: { id: keeper.occurrenceId, name: keeper.name, age: profile.ageYears,
      overall: profile.overall, attributes: profile.attributes, salaryCents: profile.contract?.monthlySalaryCents },
    personalSaveUnchanged: before.length > 0 && JSON.stringify(before) === JSON.stringify(after),
    personalSaveFingerprints: before, disposableAccountRemoved: false };
} finally {
  await browser.close();
  if (accountId) {
    const jobs = await pool.query("SELECT 1 FROM save_world_initializations WHERE account_id=$1 AND status IN ('running','pending')", [accountId]);
    if (jobs.rowCount) {
      console.error("Disposable account retained: worker still running");
      process.exitCode = 1;
    } else {
      await pool.query("DELETE FROM auth_login_attempts WHERE key_hash=$1", [crypto.hashAttemptKey(login, "127.0.0.1")]);
      await pool.query("DELETE FROM accounts WHERE id=$1", [accountId]);
      if (result) result.disposableAccountRemoved = true;
    }
  }
  await pool.end();
}
if (result) {
  await writeFile(resolve(evidence, "TASK-017-oficial.json"), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result));
}

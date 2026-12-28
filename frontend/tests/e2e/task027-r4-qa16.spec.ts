import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, type Page } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { createAuthApplication } from "../../../backend/src/modules/auth/application/index.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js";
import { PostgresAuthStore } from "../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { readCatalogJson } from "../../../backend/src/modules/catalog/infrastructure/json/read-catalog-json.js";
import { createPostgresPool } from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../../../backend/src/shared/config/database-config.js";
import type { CalendarInput } from "../../../backend/src/modules/competition-catalog/domain/calendar/model.js";
import type { FinanceOverview } from "../../../backend/src/modules/finance/domain/overview.js";
import { createBackendComposition } from "../../../backend/src/shared/composition.js";
import { seedFinanceOverview } from "../../../backend/tests/fixtures/finance-overview.js";
import type { SaveView } from "../../src/api/saves-api.js";
import { test } from "./api-http-monitor.js";
import { API_BASE_URL, WEB_BASE_URL } from "./test-urls.js";

interface Account { id: string; login: string; password: string }
const clubId = "fixture-club-northvale";
const keeperId = "fixture-player-keeper";
const midfielderId = "fixture-player-homonym-a";
let pool: Pool;
let catalogHash: string;
let accountCreator: ReturnType<typeof createAuthApplication>;
let accountIds: string[] = [];

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  pool = createPostgresPool(settings.migratorUrl, 2);
  await verifyDatabaseIdentity(pool, "test", "futebas_migrator");
  const fixture = await readCatalogJson("backend/tests/fixtures/catalog/catalog-small-v1.json");
  const active = await pool.query<{ source_sha256: string }>(
    `SELECT v.source_sha256 FROM catalog_import_versions v
     JOIN catalog_world_base_versions b ON b.source_sha256 = v.source_sha256 AND b.is_current
     WHERE v.status = 'complete' AND v.is_active AND b.player_count > 0`
  );
  if (active.rows.length !== 1 || active.rows[0]!.source_sha256 !== fixture.sourceSha256) {
    throw new Error("QA R4 exige a fixture pequena preparada pelo servidor E2E.");
  }
  catalogHash = fixture.sourceSha256;
  accountCreator = createAuthApplication(new PostgresAuthStore(pool), nodePasswordHasher,
    createNodeAuthCrypto(settings.runtimeUrl), {
      sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8
    });
});

test.afterEach(async () => {
  if (!accountIds.length) return;
  const ids = accountIds;
  accountIds = [];
  await verifyDatabaseIdentity(pool, "test", "futebas_migrator");
  await expect.poll(async () => (await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM save_world_initializations
     WHERE account_id = ANY($1::uuid[]) AND status IN ('pending','running')`, [ids]
  )).rows[0]!.count, { timeout: 40_000 }).toBe(0);
  await pool.query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [ids]);
});
test.afterAll(async () => pool?.end());

async function newAccount(): Promise<Account> {
  const login = "r4_qa_" + randomUUID().replaceAll("-", "");
  const password = randomBytes(24).toString("base64url") + "Z9!";
  await accountCreator.createInitialAccount(login, password);
  const result = await pool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized = $1", [login]
  );
  const id = result.rows[0]!.account_id;
  accountIds.push(id);
  return { id, login, password };
}

async function signIn(page: Page, account?: Account): Promise<Account> {
  const identity = account ?? await newAccount();
  await page.goto("/login");
  await page.getByLabel("Login", { exact: true }).fill(identity.login);
  await page.getByLabel("Senha", { exact: true }).fill(identity.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();
  return identity;
}

function picker(page: Page, label: string) {
  return page.getByRole("combobox", { name: label, exact: true });
}

async function choose(page: Page, label: string, option: string) {
  await picker(page, label).fill(option);
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function openNew(page: Page, slot = 1) {
  await page.locator(".slot-empty").filter({ hasText: "Vaga " + slot }).getByRole("button", { name: "Novo jogo" }).click();
  await expect(page.getByRole("heading", { name: "Novo jogo" })).toBeVisible();
}

async function fillClub(page: Page) {
  await choose(page, "País", "Testland");
  await choose(page, "Divisão", "Annual Test League");
  await page.getByLabel("Buscar clube", { exact: true }).fill("Northvale");
  await page.getByRole("button", { name: /Northvale FC/ }).click();
  await expect(page.getByText(/janeiro de 2027/)).toBeVisible();
}

async function makeCareer(page: Page, account: Account, name = "QA R4", slot = 1) {
  await openNew(page, slot);
  await page.getByLabel("Nome do gestor").fill(name);
  await fillClub(page);
  await page.getByRole("button", { name: "Iniciar jogo", exact: true }).click();
  await expect(page).toHaveURL(/\/saves\/[0-9a-f-]+\/preparing$/i);
  const saveId = new URL(page.url()).pathname.split("/").at(-2)!;
  await expect.poll(async () => (await pool.query<{ lifecycle_state: string }>(
    "SELECT lifecycle_state FROM saves WHERE account_id = $1 AND id = $2", [account.id, saveId]
  )).rows[0]?.lifecycle_state, { timeout: 35_000 }).toBe("ready");
  await page.goto("/saves");
  await page.locator(".save-card").filter({ hasText: name }).getByRole("button", { name: "Continuar jogo" }).click();
  await expect(page).toHaveURL("/career/" + saveId);
  return saveId;
}

async function openSquad(page: Page) {
  await page.locator('[data-panel-id="squad-tactics"]').click();
  await expect(page.getByRole("heading", { name: "Elenco profissional", exact: true })).toBeVisible();
  await expect(page.locator(".squad-row")).toHaveCount(2);
}

test("QA-15 mantém a opção ativa visível no seletor longo sem mover a página", async ({ page, browser }) => {
  const prefix = "fixture-r4-" + randomUUID() + "-";
  const ids = Array.from({ length: 32 }, (_, index) => prefix + index);
  await pool.query(
    `INSERT INTO catalog_countries(source_sha256,id,name,source_season,source_file,economic_parameters,extra_fields)
     SELECT $1, candidate.id, candidate.name, '2027', 'synthetic-r4-only', '{}'::jsonb, '{}'::jsonb
     FROM unnest($2::text[], $3::text[]) AS candidate(id,name)`,
    [catalogHash, ids, ids.map((_, index) => "ZZ QA País " + String(index).padStart(2, "0"))]
  );
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    const account = await signIn(page);
    await openNew(page);
    const input = picker(page, "País");
    await input.focus();
    const options = page.getByRole("listbox", { name: "País", exact: true });
    await expect(options.getByRole("option")).toHaveCount(33);
    const pageY = await page.evaluate(() => window.scrollY);
    async function assertActiveVisible() {
      await expect.poll(async () => input.evaluate((control) => {
        const active = document.getElementById(control.getAttribute("aria-activedescendant") ?? "");
        const list = document.getElementById(control.getAttribute("aria-controls") ?? "");
        if (!active || !list) return false;
        const item = active.getBoundingClientRect(), container = list.getBoundingClientRect();
        return item.top >= container.top - 1 && item.bottom <= container.bottom + 1;
      }), { timeout: 1_500 }).toBe(true);
    }
    await input.press("End");
    await expect(input).toHaveAttribute("aria-activedescendant", "country-choice-options-" + ids.at(-1));
    await assertActiveVisible();
    await input.press("ArrowUp");
    await assertActiveVisible();
    await expect(input).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(pageY);
    await input.press("Enter");
    await expect(input).toHaveValue("ZZ QA País 30");
    await input.press("ArrowDown");
    await input.press("Home");
    await assertActiveVisible();
    await input.press("Escape");
    await expect(options).toBeHidden();
    await expect(input).toHaveValue("ZZ QA País 30");
    await choose(page, "País", "Testland");

    const phone = await browser.newContext({ baseURL: WEB_BASE_URL, viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
    try {
      const mobile = await phone.newPage();
      await signIn(mobile, account);
      await openNew(mobile);
      await picker(mobile, "País").tap();
      await mobile.getByRole("option", { name: "Testland", exact: true }).tap();
      await expect(picker(mobile, "País")).toHaveValue("Testland");
      await mobile.screenshot({ path: test.info().outputPath("qa-15-pais-paisagem.png") });
    } finally { await phone.close(); }
    await page.screenshot({ path: test.info().outputPath("qa-15-pais-desktop.png") });
  } finally {
    await pool.query("DELETE FROM catalog_countries WHERE source_sha256 = $1 AND id = ANY($2::text[])", [catalogHash, ids]);
  }
});

test("QA-21 preserva a escolha ao confirmar o mesmo país e limpa dependências ao trocá-lo", async ({ page }) => {
  const alternateId = "fixture-r4-" + randomUUID();
  const alternateName = "ZZ QA País alternativo";
  await pool.query(
    `INSERT INTO catalog_countries(source_sha256,id,name,source_season,source_file,economic_parameters,extra_fields)
     VALUES ($1, $2, $3, '2027', 'synthetic-r4-only', '{}'::jsonb, '{}'::jsonb)`,
    [catalogHash, alternateId, alternateName]
  );
  try {
    await signIn(page);
    await openNew(page, 2);
    const manager = page.getByLabel("Nome do gestor");
    const slot = page.getByLabel("Vaga do jogo");
    const clubSearch = page.getByLabel("Buscar clube");
    const club = page.getByRole("button", { name: /Northvale FC/ });
    const country = picker(page, "País");
    const division = picker(page, "Divisão");
    await manager.fill("João QA");
    await fillClub(page);
    await country.focus();
    await expect(country).toHaveAttribute("aria-expanded", "true");
    await country.press("Enter");
    await expect(country).toHaveValue("Testland");
    const secondTab = await page.context().newPage();
    await secondTab.goto("/saves");
    await page.bringToFront();
    await secondTab.close();
    await expect(division).toHaveValue("Annual Test League");
    await expect(club).toHaveAttribute("aria-pressed", "true");
    await expect(clubSearch).toHaveValue("Northvale");
    await expect(manager).toHaveValue("João QA");
    await expect(slot).toHaveValue("2");

    await choose(page, "País", alternateName);
    await expect(country).toHaveValue(alternateName);
    await expect(division).toHaveValue("");
    await expect(club).toBeHidden();
    await expect(clubSearch).toHaveValue("");
    await expect(clubSearch).toBeDisabled();
    await expect(manager).toHaveValue("João QA");
    await expect(slot).toHaveValue("2");
  } finally {
    await pool.query("DELETE FROM catalog_countries WHERE source_sha256=$1 AND id=$2", [catalogHash, alternateId]);
  }
});

test("QA-22 explica nome em branco e não envia criação inválida por Enter", async ({ page }) => {
  const account = await signIn(page);
  await openNew(page);
  await fillClub(page);
  const manager = page.getByLabel("Nome do gestor");
  const attempts: string[] = [];
  page.on("request", request => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/saves") attempts.push(request.method());
  });
  await manager.press("Enter");
  expect(attempts).toEqual([]);
  await expect.soft(page.getByRole("alert").filter({ hasText: /nome do gestor/i })).toBeVisible({ timeout: 1_800 });
  await manager.fill("   ");
  await manager.press("Enter");
  expect(attempts).toEqual([]);
  await expect.soft(manager).toHaveAttribute("aria-describedby", /.+/, { timeout: 1_800 });
  await expect(manager).toBeFocused();
  await expect(page.getByRole("button", { name: /Northvale FC/ })).toHaveAttribute("aria-pressed", "true");
  const count = await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM saves WHERE account_id = $1", [account.id]);
  expect(count.rows[0]!.count).toBe(0);
});

test("QA-23 impede foco no fundo, cancela com Escape e confirma só a exclusão sintética", async ({ page }) => {
  const account = await signIn(page);
  const saveId = await makeCareer(page, account, "QA diálogo");
  await page.goto("/saves");
  const card = page.locator(".save-card").filter({ hasText: "QA diálogo" });
  const trigger = card.getByRole("button", { name: "Excluir", exact: true });
  await trigger.click();
  const dialog = page.getByRole("alertdialog");
  const cancel = dialog.getByRole("button", { name: "Cancelar", exact: true });
  const confirm = dialog.getByRole("button", { name: "Confirmar exclusão", exact: true });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect.soft(confirm).toBeFocused({ timeout: 1_800 });
  await confirm.focus();
  await page.keyboard.press("Tab");
  await expect.soft(cancel).toBeFocused({ timeout: 1_800 });
  await page.keyboard.press("Escape");
  await expect.soft(dialog).toBeHidden({ timeout: 1_800 });
  if (await cancel.isVisible()) await cancel.click();
  await expect.soft(trigger).toBeFocused({ timeout: 1_800 });
  const before = await pool.query<{ state: string }>("SELECT lifecycle_state AS state FROM saves WHERE account_id=$1 AND id=$2", [account.id, saveId]);
  expect(before.rows[0]!.state).toBe("ready");
  await trigger.click();
  await page.screenshot({ path: test.info().outputPath("qa-23-exclusao-desktop.png") });
  const response = page.waitForResponse(r => r.request().method() === "DELETE" && new URL(r.url()).pathname === "/saves/" + saveId);
  await confirm.focus();
  await page.keyboard.press("Enter");
  expect((await response).status()).toBe(200);
  await expect(page.locator(".slot-empty").filter({ hasText: "Vaga 1" })).toBeVisible();
  const after = await pool.query<{ state: string }>("SELECT lifecycle_state AS state FROM saves WHERE account_id=$1 AND id=$2", [account.id, saveId]);
  expect(after.rows[0]!.state).toBe("deleted");
});

test("QA-16 reconhece acentos compostos e decompostos preservando homônimos por ID", async ({ page }) => {
  const account = await signIn(page);
  const saveId = await makeCareer(page, account);
  const syntheticNames = ["José João", "Jose\u0301 Joa\u0303o"];
  const ids = [keeperId, midfielderId];
  const names = (await pool.query<{ id: string; name: string }>(
    "SELECT id,name FROM catalog_players WHERE source_sha256=$1 AND id=ANY($2::text[])", [catalogHash, ids]
  )).rows;
  expect(names).toHaveLength(2);
  try {
    await pool.query(
      `UPDATE catalog_players AS player SET name=variant.name FROM unnest($2::text[], $3::text[]) AS variant(id,name)
       WHERE player.source_sha256=$1 AND player.id=variant.id`, [catalogHash, ids, syntheticNames]);
    await openSquad(page);
    const filter = page.getByLabel("Buscar jogador");
    for (const query of ["jose", "joao", "JOSE", "JOA\u0303O"]) {
      await filter.fill(query);
      await expect.soft(page.locator(".squad-row")).toHaveCount(2, { timeout: 1_800 });
    }
    await filter.fill("");
    expect((await page.locator(".squad-name strong").allTextContents()).sort()).toEqual([...syntheticNames].sort());
    for (const id of ids) {
      await page.locator("#player-" + id).click();
      await expect(page.locator(".player-hero h1")).toBeVisible();
      await expect(page).toHaveURL(new RegExp("/players/" + id + "$"));
      await page.goBack();
      await expect(page.locator("#player-" + id)).toBeFocused();
    }
    const playersUrl = API_BASE_URL + "/saves/" + saveId + "/world/players?clubId=" + clubId + "&name=jose&pageSize=1";
    const pages = await page.evaluate(async url => Promise.all([1, 2].map(async pageNumber => {
      const paginated = new URL(url);
      paginated.searchParams.set("page", String(pageNumber));
      const response = await fetch(paginated, { credentials: "include" });
      return { status: response.status, payload: await response.json() as { total: number; items: Array<{ occurrenceId: string }> } };
    })), playersUrl);
    expect(pages.map(result => [result.status, result.payload.total, result.payload.items.length]))
      .toEqual([[200, 2, 1], [200, 2, 1]]);
    expect(pages.flatMap(result => result.payload.items.map(item => item.occurrenceId)).sort()).toEqual([...ids].sort());
  } finally {
    await pool.query(
      `UPDATE catalog_players AS player SET name=original.name FROM unnest($2::text[], $3::text[]) AS original(id,name)
       WHERE player.source_sha256=$1 AND player.id=original.id`, [catalogHash, names.map(row => row.id), names.map(row => row.name)]);
  }
});

test("QA-17 não adiciona entrada por letra e restaura a consulta e o foco ao voltar", async ({ page }) => {
  const account = await signIn(page);
  await makeCareer(page, account);
  await openSquad(page);
  const filter = page.getByLabel("Buscar jogador");
  const before = await page.evaluate(() => history.length);
  await filter.pressSequentially("Morgan");
  const after = await page.evaluate(() => history.length);
  expect.soft(after - before).toBeLessThanOrEqual(1);
  await page.getByLabel("Posição", { exact: true }).selectOption("GK");
  await page.getByLabel("Ordenar por").selectOption("overall");
  await page.locator(".squad-row").click();
  await expect(page.locator(".player-hero h1")).toHaveText("Morgan Keeper");
  const profileUrl = page.url();
  await page.goBack();
  await expect(filter).toHaveValue("Morgan");
  await expect(page.getByLabel("Posição", { exact: true })).toHaveValue("GK");
  await expect(page.getByLabel("Ordenar por")).toHaveValue("overall");
  await expect(page.locator("#player-" + keeperId)).toBeFocused();
  await page.goForward();
  await expect(page).toHaveURL(profileUrl);
  await page.reload();
  await expect(page.locator(".player-hero h1")).toHaveText("Morgan Keeper");
});

test("QA-18 exibe salário mensal e centavos na ficha desktop e em paisagem", async ({ page, browser }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const account = await signIn(page);
  const original = (await pool.query<{ financial_data: object }>(
    "SELECT financial_data FROM catalog_players WHERE source_sha256=$1 AND id=$2", [catalogHash, keeperId]
  )).rows[0]!.financial_data;
  try {
    await pool.query(
      `UPDATE catalog_players SET financial_data = jsonb_set(financial_data, '{salario_mensal}', '4321.09'::jsonb)
       WHERE source_sha256=$1 AND id=$2`, [catalogHash, keeperId]);
    const saveId = await makeCareer(page, account);
    await openSquad(page);
    await page.locator("#player-" + keeperId).click();
    const salary = /R\$\s*4\.321,09\s+por mês/;
    await expect(page.locator(".player-salary")).toHaveText(salary);
    await page.screenshot({ path: test.info().outputPath("qa-18-salario-desktop.png") });
    const phone = await browser.newContext({ baseURL: WEB_BASE_URL, viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
    try {
      const mobile = await phone.newPage();
      await signIn(mobile, account);
      await mobile.goto("/career/" + saveId);
      await mobile.locator('[data-panel-id="squad-tactics"]').tap();
      await mobile.locator("#player-" + keeperId).tap();
      await expect(mobile.locator(".player-salary")).toHaveText(salary);
      await mobile.locator(".player-salary").scrollIntoViewIfNeeded();
      await mobile.screenshot({ path: test.info().outputPath("qa-18-salario-paisagem.png") });
    } finally { await phone.close(); }

    await pool.query(
      `UPDATE catalog_players SET financial_data = jsonb_set(financial_data, '{salario_mensal}', '0'::jsonb)
       WHERE source_sha256=$1 AND id=$2`, [catalogHash, keeperId]);
    await page.reload();
    await expect(page.locator(".player-salary")).toHaveText(/R\$\s*0,00\s+por mês/);
  } finally {
    await pool.query("UPDATE catalog_players SET financial_data=$3::jsonb WHERE source_sha256=$1 AND id=$2",
      [catalogHash, keeperId, JSON.stringify(original)]);
  }
});

test("QA-19 mostra prazos civis na ficha usando a data mundial do save", async ({ page }) => {
  const account = await signIn(page);
  const saveId = await makeCareer(page, account);
  await openSquad(page);
  await page.locator("#player-" + keeperId).click();
  await expect(page.locator(".player-hero h1")).toHaveText("Morgan Keeper");
  const world = await pool.query<{ world_date: string }>(
    "SELECT world_date::text AS world_date FROM saves WHERE id=$1 AND account_id=$2", [saveId, account.id]);
  expect(world.rows[0]!.world_date).toBe("2027-01-01");
  const cases = [
    ["2028-01-01", "1 ano restante"], ["2027-12-01", "11 meses restantes"],
    ["2027-10-01", "9 meses restantes"], ["2027-07-01", "6 meses restantes"],
    ["2027-02-01", "1 mês restante"], ["2027-01-15", "14 dias restantes"],
    ["2027-01-01", "Contrato vencido"]
  ];
  for (const [endsOn, expected] of cases) {
    await pool.query(
      `INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
       VALUES($1,$2,$3,jsonb_build_object('contractData',jsonb_build_object('startsOn','2026-12-01','endsOn',$4::text)))
       ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=EXCLUDED.state_overrides`,
      [account.id, saveId, keeperId, endsOn]);
    await page.reload();
    await expect(page.getByText(expected!, { exact: true })).toBeVisible();
  }
});

test("P03 reabre pelo painel e consulta a agenda sem reenviar o pedido de remarcação", async ({ page, browser }) => {
  const account = await signIn(page);
  const saveId = await makeCareer(page, account, "QA R4 reabertura");
  const scope = { accountId: account.id, saveId };
  const editionId = "qa-r4-league", matchId = "qa-r4-league-game";
  const input: CalendarInput = {
    scope, catalogVersion: catalogHash, worldDate: "2027-01-01",
    venues: [{ id: "qa-r4-northvale", physicalId: "qa-r4-field" }],
    policy: { source: "synthetic", version: "1", restDays: 0, allowPartial: true, searchBudget: 300 },
    fixtures: [{
      editionId, matchId, competitionId: editionId, phaseId: "league", groupId: "main", round: 1, leg: 1,
      homeClubId: clubId, awayClubId: "fixture-club-eastfield", venueId: "qa-r4-northvale", status: "scheduled",
      plannedDate: "2027-08-10", window: { startDate: "2027-08-10", endDate: "2027-08-15" }
    }]
  };
  const bootstrap = `
import { createBackendComposition } from './backend/src/shared/composition.ts';
const composition = createBackendComposition('test');
const scheduler = composition.competitionCalendarScheduler;
const scope = ${JSON.stringify(scope)};
try {
  await composition.verifyRuntimeDatabase();
`;
  async function runChild(code: string) {
    const { stdout } = await promisify(execFile)(process.execPath,
      ["--import", "tsx", "--input-type=module", "--eval", bootstrap + code + "\n} finally { await composition.close(); }"],
      { windowsHide: true, timeout: 15_000 });
    return JSON.parse(stdout.trim()) as { pid: number; revision: number; status?: string; date: string; reason: string };
  }
  const writer = await runChild(`
const p = await scheduler.publish(scope,{key:'p03-create',expectedRevision:0,input:${JSON.stringify(input)}});
if(p.status!=='published') throw new Error('P03 initial calendar not published');
const changed = await scheduler.reschedule(scope,${JSON.stringify({
    key: "p03-rain", expectedRevision: 1, match: { editionId, matchId }, date: "2027-08-11", reason: "chuva"
  })});
console.log(JSON.stringify({pid:process.pid,revision:changed.revision,status:changed.status,
  date:changed.plan.scheduled[0]?.date,reason:changed.changes[0]?.reason}));
`);
  expect(writer).toMatchObject({ revision: 2, status: "published", date: "2027-08-11", reason: "chuva" });

  const restarted = await browser.newContext({ baseURL: WEB_BASE_URL, viewport: { width: 1440, height: 900 } });
  try {
    const reopened = await restarted.newPage();
    await signIn(reopened, account);
    await reopened.locator(".save-card").filter({ hasText: "QA R4 reabertura" })
      .getByRole("button", { name: "Continuar jogo" }).click();
    await expect(reopened).toHaveURL("/career/" + saveId);
    await expect(reopened.locator(".squad-preview")).toContainText("2 profissionais");
    const reader = await runChild(`
const state = await scheduler.snapshot(scope);
const next = await scheduler.next(scope,${JSON.stringify(clubId)});
console.log(JSON.stringify({pid:process.pid,revision:state?.revision,date:next?.date,reason:state?.history.at(-1)?.reason}));
`);
    expect(reader.pid).not.toBe(writer.pid);
    expect(reader).toMatchObject({ revision: 2, date: "2027-08-11", reason: "chuva" });
    await reopened.screenshot({ path: test.info().outputPath("p03-carreira-reaberta-desktop.png") });
  } finally { await restarted.close(); }
});

test("F06 mantém a prévia do save B quando a resposta real do save A chega atrasada", async ({ page }) => {
  const account = await signIn(page);
  const first = await makeCareer(page, account, "QA caixa A");
  await page.getByRole("button", { name: "Meus jogos", exact: true }).click();
  const second = await makeCareer(page, account, "QA caixa B", 2);
  // Leave before advancing so this opening cannot prefetch the confirmed February summary.
  await page.getByRole("button", { name: "Meus jogos", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();
  const scope = { accountId: account.id, saveId: second };
  const start = "2027-01-01", target = "2027-02-01";
  const composition = createBackendComposition("test");
  let committedRevision: string;
  try {
    await composition.verifyRuntimeDatabase();
    await seedFinanceOverview(pool, composition.financeApplication, { accountId: account.id, saveId: first }, clubId);
    const override = await pool.query(
      `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
       VALUES($1,$2,$3,'{"balanceCents":"0"}'::jsonb)`, [scope.accountId, scope.saveId, clubId]);
    expect(override.rowCount).toBe(1);
    const initial = await composition.worldAdvance.state(scope);
    expect(initial.worldDate).toBe(start);
    const requested = await composition.worldAdvance.requestUntilForTest(scope, randomUUID(), BigInt(initial.revision), target, start);
    expect(requested.job).toMatchObject({ saveId: second, originDate: start, targetDate: target });
    for (let attempt = 0; attempt < 62; attempt++) {
      // Run the normal worker step for this fixture without the E2E service's pacing between days.
      const step = await composition.worldAdvance.runStep(second);
      const status = step.claimed ? step.status : (await composition.worldAdvance.state(scope)).job?.status;
      if (status === "completed") break;
      expect(["accepted", "running"]).toContain(status);
    }
    await expect.poll(() => composition.worldAdvance.state(scope)).toMatchObject({ worldDate: target,
      job: { id: requested.job!.id, status: "completed", steps: 31, failureCode: null } });
    const committed = await composition.worldAdvance.state(scope);
    committedRevision = committed.revision;
    expect(await composition.financeApplication.overview(scope, clubId, "month", "summary"))
      .toMatchObject({ saveId: second, clubId, gameDate: target, revision: committedRevision, summary: { cashCents: "0" } });
  } finally { await composition.close(); }
  const apiOrigin = new URL(API_BASE_URL).origin;
  const monthlySummary = (url: URL, saveId: string) => url.origin === apiOrigin &&
    url.pathname === `/saves/${saveId}/finance/clubs/${clubId}/overview` &&
    url.searchParams.get("period") === "month" && url.searchParams.get("view") === "summary";
  const readSave = (saveId: string) => page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === "GET" && url.origin === apiOrigin && url.pathname === `/saves/${saveId}`;
  }, { timeout: 5_000 });
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  let firstOverview: FinanceOverview | undefined;
  let completed = false;
  const delayed = (url: URL) => monthlySummary(url, first);
  await page.route(delayed, async route => {
    try {
      const request = route.request();
      const actual = await route.fetch();
      expect(actual.status()).toBe(200);
      firstOverview = (await actual.json() as { finance: FinanceOverview }).finance;
      await hold;
      try { await route.fulfill({ response: actual }); }
      catch (error) {
        // A cancellation must belong to this intercepted request. A route error alone is not proof.
        const cancelled = request.failure()?.errorText === "net::ERR_ABORTED";
        if (!cancelled || !(error instanceof Error) || !/route is already handled|invalid interception/i.test(error.message)) throw error;
      }
    } finally { completed = true; }
  }, { times: 1 });
  try {
    const firstResponse = readSave(first);
    await page.locator(".save-card").filter({ hasText: "QA caixa A" }).getByRole("button", { name: "Continuar jogo" }).click();
    const firstHttp = await firstResponse;
    expect(firstHttp.status()).toBe(200);
    const firstSave = (await firstHttp.json() as { save: SaveView }).save;
    expect(firstSave).toMatchObject({ id: first, worldDate: start, clubCashCents: "125000" });
    await expect.poll(() => firstOverview).toMatchObject({ saveId: first, clubId, gameDate: start,
      revision: firstSave.revision, summary: { cashCents: "125000" } });
    await page.getByRole("button", { name: "Meus jogos", exact: true }).click();
    const secondResponse = readSave(second);
    const secondFinance = page.waitForResponse(response => response.request().method() === "GET" && monthlySummary(new URL(response.url()), second),
      { timeout: 5_000 });
    await page.locator(".save-card").filter({ hasText: "QA caixa B" }).getByRole("button", { name: "Continuar jogo" }).click();
    await expect(page).toHaveURL("/career/" + second);
    const [secondHttp, financeHttp] = await Promise.all([secondResponse, secondFinance]);
    expect(secondHttp.status()).toBe(200);
    expect(financeHttp.status()).toBe(200);
    expect((await secondHttp.json() as { save: SaveView }).save).toMatchObject({ id: second, worldDate: target,
      revision: committedRevision, clubCashCents: "0" });
    expect((await financeHttp.json() as { finance: FinanceOverview }).finance).toMatchObject({ saveId: second, clubId, gameDate: target,
      revision: committedRevision, summary: { cashCents: "0" } });
    const preview = page.locator(".finance-preview");
    await expect(preview).toHaveAttribute("data-game-date", target);
    await expect(preview).toHaveAttribute("data-revision", committedRevision);
    await expect(preview).toHaveAttribute("data-cash-cents", "0");
    release();
    await expect.poll(() => completed).toBe(true);
    await expect(preview).toHaveAttribute("data-cash-cents", "0");
    await expect(preview).toHaveAttribute("data-game-date", target);
    await expect(preview).toHaveAttribute("data-revision", committedRevision);
    await page.locator('[data-panel-id="finances"]').click();
    await expect(page.getByRole("region", { name: "Resumo financeiro" })).toContainText(/R\$\s*0,00/);
    const period = page.getByLabel("Período", { exact: true });
    await period.selectOption("year");
    await expect(page.getByRole("region", { name: "Resumo financeiro" })).not.toContainText("1.250,00");
  } finally {
    release();
  }
});

for (const anotherRevision of [false, true]) test(anotherRevision
  ? "F06 rejeita outra revisão nova na releitura e mantém o limite de uma tentativa"
  : "F06 reconcilia uma revisão financeira nova com uma única releitura da carreira", async ({ page }) => {
  const account = await signIn(page);
  const saveId = await makeCareer(page, account, "QA revisão financeira concorrente");
  await expect(page.locator(".finance-preview")).toHaveAttribute("data-game-date", "2027-01-01");
  await page.getByRole("button", { name: "Meus jogos", exact: true }).click();
  const composition = createBackendComposition("test");
  const scope = { accountId: account.id, saveId };
  const saveUrl = API_BASE_URL + "/saves/" + saveId;
  const summary = (url: URL) => url.origin === new URL(API_BASE_URL).origin &&
    url.pathname === `/saves/${saveId}/finance/clubs/${clubId}/overview` &&
    url.searchParams.get("period") === "month" && url.searchParams.get("view") === "summary";
  const requests: Array<"career" | "summary"> = [];
  try {
    await composition.verifyRuntimeDatabase();
    page.on("request", request => {
      if (request.method() !== "GET") return;
      if (request.url() === saveUrl) requests.push("career");
      if (summary(new URL(request.url()))) requests.push("summary");
    });
    let reads = 0;
    let reconciledDetail: SaveView | undefined;
    await page.route(saveUrl, async route => {
      const read = ++reads;
      let response = await route.fetch();
      expect(response.status()).toBe(200);
      const { save } = await response.json() as { save: SaveView };
      if (read === 1 || anotherRevision) {
        await composition.financeApplication.createObligation(scope, randomUUID(), BigInt(save.revision), {
          direction: "payable", clubId, counterpartyType: "organization", counterpartyId: null,
          counterpartyName: "QA revisão concorrente", beneficiaryId: "qa-r4-f06-revision", beneficiaryName: "QA revisão concorrente",
          category: "Obra", sourceType: "qa-r4-f06-revision", sourceId: `real-obligation-${read}`, installmentNumber: 1,
          amountCents: "100", dueDate: "2027-01-25", currency: "BRL"
        });
      }
      if (read === 2) {
        if (anotherRevision) response = await route.fetch();
        expect(response.status()).toBe(200);
        reconciledDetail = (await response.json() as { save: SaveView }).save;
      }
      // The browser receives the real detail that was read before the obligation committed.
      await route.fulfill({ response });
    }, { times: 2 });
    const initialResponse = page.waitForResponse(response => response.request().method() === "GET" && response.url() === saveUrl);
    const financeResponse = page.waitForResponse(response => response.request().method() === "GET" && summary(new URL(response.url())));
    await page.locator(".save-card").filter({ hasText: "QA revisão financeira concorrente" })
      .getByRole("button", { name: "Continuar jogo" }).click();
    const [initial, newer] = await Promise.all([initialResponse, financeResponse]);
    expect(newer.status()).toBe(200);
    const { save } = await initial.json() as { save: SaveView };
    const { finance } = await newer.json() as { finance: FinanceOverview };
    expect(save).toMatchObject({ id: saveId, worldDate: "2027-01-01", club: { id: clubId } });
    expect(finance).toMatchObject({ saveId, clubId, gameDate: save.worldDate,
      revision: (BigInt(save.revision) + 1n).toString(), summary: { cashCents: save.clubCashCents } });
    const preview = page.locator(".finance-preview");
    if (anotherRevision) {
      await expect(preview).toContainText("Movimento e vencimentos indisponíveis");
      await expect(preview).not.toHaveAttribute("data-revision");
    } else {
      await expect(preview).toHaveAttribute("data-revision", finance.revision);
      await expect(preview).toHaveAttribute("data-game-date", save.worldDate!);
      await expect(preview).toHaveAttribute("data-cash-cents", finance.summary.cashCents);
    }
    expect(reconciledDetail).toMatchObject({ id: saveId, worldDate: save.worldDate, clubCashCents: save.clubCashCents,
      revision: (BigInt(finance.revision) + (anotherRevision ? 1n : 0n)).toString() });
    const commitments = await pool.query(`SELECT amount_cents::text,state FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 AND source_type='qa-r4-f06-revision' ORDER BY source_id`, [scope.accountId, scope.saveId]);
    expect(commitments.rows).toEqual(Array(anotherRevision ? 2 : 1).fill({ amount_cents: "100", state: "scheduled" }));
    expect(requests.filter(request => request === "career")).toHaveLength(2);
    // StrictMode may abort an initial summary. No summary is requested after the reconciliation read.
    expect(requests.at(-1)).toBe("career");
  } finally { await composition.close(); }
});

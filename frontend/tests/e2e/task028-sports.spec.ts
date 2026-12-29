import { expect, type Page } from "@playwright/test";
import { createHash, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import type { EditionResponse, MatchResponse } from "../../../backend/src/modules/competition-catalog/application/sports-reader.js";
import { PostgresSaveRecovery } from "../../../backend/src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import {
  annualDivision, annualEdition, annualFixtureMatches, finalLegId, foreignCountry,
  globalCupId, globalCupName, mainCupId, mainCupName, managerClub, missingCupId, missingCupName, opponents, pendingMatch,
  rainMatch, secondaryCupId, secondaryCupName, SportsQaFixture, standingsFromScores, teamNames,
  type SportsQaAccount, type SportsQaCareer
} from "../manual/task028-sports-fixture.js";
import { test } from "./api-http-monitor.js";
import { API_BASE_URL, WEB_BASE_URL } from "./test-urls.js";

interface Context {
  saveId: string;
  worldDate: string;
  saveRevision: string;
  calendarRevision: number;
  catalogVersion: string;
  snapshot: string;
}
interface SportsMatch {
  editionId: string;
  id: string;
  competitionId: string;
  competitionName: string;
  phaseId: string;
  groupId?: string;
  round: number;
  date: string | null;
  previousDate: string | null;
  reason: string | null;
  status: string;
  rescheduled: boolean;
  home: { id: string; name: string } | null;
  away: { id: string; name: string } | null;
  result: { homeGoals: number; awayGoals: number; penalties?: { homeGoals: number; awayGoals: number } } | null;
}
interface CalendarPage {
  context: Context;
  items: SportsMatch[];
  pending: SportsMatch[];
  pendingTotal: number;
  competitions: { id: string; name: string }[];
  total: number;
  page: number;
  pageSize: number;
}
type Standing = ReturnType<typeof standingsFromScores>[number];
interface Summary {
  context: Context;
  club: { id: string; name: string };
  nextMatch: SportsMatch | null;
  overdueMatch: SportsMatch | null;
  pendingMatch: SportsMatch | null;
  preview: { kind: string; rows?: Standing[] };
}
interface CompetitionItem {
  competitionId: string;
  editionId: string | null;
  id?: string;
  name: string;
  available?: boolean;
}
interface CompetitionPage {
  items: CompetitionItem[];
  context: Context;
  total: number;
}
interface LeagueResponse {
  tables: { editionId: string; phaseId: string; groupId: string; rows: Standing[] }[];
}

let qa: SportsQaFixture;
let owner: SportsQaAccount;
let intruder: SportsQaAccount;
let a: SportsQaCareer;
let b: SportsQaCareer;
let c: SportsQaCareer;
let last: SportsQaCareer;
let aOracle: Awaited<ReturnType<SportsQaFixture["seedLeague"]>>;
let bOracle: Awaited<ReturnType<SportsQaFixture["seedLeague"]>>;
let lastOracle: Awaited<ReturnType<SportsQaFixture["seedLeague"]>>;

test.use({ viewport: { width: 1440, height: 900 } });

async function awaitReady(career: SportsQaCareer) {
  await expect.poll(async () => (await qa.pool.query<{ lifecycle_state: string }>(
    "SELECT lifecycle_state FROM saves WHERE account_id=$1 AND id=$2",
    [career.accountId, career.saveId]
  )).rows[0]?.lifecycle_state, { timeout: 35_000 }).toBe("ready");
}

test.beforeAll(async () => {
  test.setTimeout(65_000);
  qa = await SportsQaFixture.prepare();
  [owner, intruder] = await Promise.all([qa.createAccount(), qa.createAccount()]);
  a = await qa.createCareer(owner, "QA 028 Agenda A", 1);
  b = await qa.createCareer(owner, "QA 028 Agenda B", 2);
  c = await qa.createCareer(owner, "QA 028 Temporada cruzada", 3, "alignment-1-0");
  last = await qa.createCareer(owner, "QA 028 Último colocado", 4);
  await Promise.all([a, b, c, last].map(awaitReady));
  await qa.inCareer(b, client => client.query(
    "INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,$4::jsonb)",
    [b.accountId, b.saveId, managerClub, JSON.stringify({ balanceCents: "0" })]));
  for (const [career, date] of [[a, "2027-01-04"], [b, "2027-01-05"], [last, "2027-01-04"]] as const) {
    const job = await qa.advance(career, date);
    expect(job).toBeTruthy();
    await expect.poll(() => qa.composition.worldAdvance.state(career)).toMatchObject({
      worldDate: date, job: { id: job, status: "completed" }
    });
  }
  aOracle = await qa.seedLeague(a, "middle");
  bOracle = await qa.seedLeague(b, "first");
  lastOracle = await qa.seedLeague(last, "last");
  await qa.inCareer(b, async client => {
    const differentOpponent = annualFixtureMatches.find(match => match.round === 5 && match.away === managerClub)!;
    await client.query(
      "UPDATE save_world_matches SET match_date='2027-07-01' WHERE account_id=$1 AND save_id=$2 AND edition_id=$3 AND match_id=$4",
      [b.accountId, b.saveId, annualEdition, differentOpponent.id]);
  });
  const publication = await qa.publishCalendar(a, "2027-01-04", true);
  expect(publication).toMatchObject({ status: "published", revision: 1 });
  const rain = await qa.reschedule(a, 1, rainMatch, "2027-08-11", "chuva");
  expect(rain).toMatchObject({ status: "published", revision: 2 });
  const pending = await qa.reschedule(a, 2, pendingMatch, null, "campo indisponível");
  expect(pending).toMatchObject({ status: "published", revision: 3 });
});

test.afterAll(async () => qa?.close());

async function openSecondaryFinal(page: Page) {
  await signIn(page);
  await openCareer(page, a);
  await panel(page, "competitions").getByRole("heading", { name: "Competições", exact: true }).click();
  await page.getByRole("button", { name: "Continentais", exact: true }).click();
  await page.getByRole("link", { name: new RegExp(secondaryCupName) }).click();
  await expect(page.getByRole("heading", { name: secondaryCupName, exact: true })).toBeVisible();
  const final = page.locator(".sports-fixture a").first();
  await expect(final).toContainText("Final");
  return final;
}

test("TASK-028 R3-02 final secundária de jogo único na lista e na ficha", async ({ page }) => {
  const final = await openSecondaryFinal(page);
  const listLabel = await final.locator(".sports-match-context small").innerText();
  await final.click();
  const detail = page.locator(".sports-scoreboard header p");
  await expect(detail).toContainText("Final");
  const detailLabel = await detail.innerText();
  expect([listLabel, detailLabel]).toEqual(["Final · Rodada 1 · Jogo único", "Final · Rodada 1 · Jogo único"]);
  await expect(detail).toBeInViewport({ ratio: 1 });
  await capture(page, "r04-final-secundaria.png");
});

test("TASK-028 R3-03 nome da copa na ficha mantém alcance, edição e fase no diretório", async ({ page }) => {
  const final = await openSecondaryFinal(page);
  await final.click();
  const edition = new URL(page.url()).pathname.split("/competitions/")[1]!.split("/")[0]!;
  const directory = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === "/saves/" + a.saveId + "/world/competitions" && response.ok();
  });
  await page.getByRole("link", { name: secondaryCupName, exact: true }).click();
  const request = new URL((await directory).url());
  await expect(page.getByRole("heading", { name: secondaryCupName, exact: true })).toBeVisible();
  const params = new URL(page.url()).searchParams;
  expect({
    scope: params.get("scope"), region: params.get("region"), edition: params.get("edition"),
    tab: params.get("tab"), phase: params.get("phaseId"), directory: request.searchParams.get("scope"),
    selected: await page.getByRole("button", { name: "Continentais", exact: true }).getAttribute("aria-pressed")
  }).toEqual({ scope: "continental", region: "Confederação QA", edition, tab: "results", phase: "final", directory: "continental", selected: "true" });
  await expect(page.locator(".sports-directory a[aria-current='page']")).toContainText(secondaryCupName);
  await page.evaluate(() => scrollTo(0, 0));
  await expect(page.getByRole("heading", { name: secondaryCupName, exact: true })).toBeInViewport({ ratio: 1 });
  await capture(page, "r05-diretorio-continental.png");
});

test("TASK-028 R01 muda mês e ano pelos controles e restaura as pendências no histórico", async ({ page }) => {
  const career = await qa.createCareer(owner, "QA janela no navegador", 5);
  await awaitReady(career);
  expect(await qa.publishCalendar(career, "2027-01-01", false, { startDate: "2027-08-10", endDate: "2027-08-12" }))
    .toMatchObject({ revision: 1 });
  expect(await qa.reschedule(career, 1, rainMatch, "2027-08-11", "chuva")).toMatchObject({ revision: 2 });
  expect(await qa.reschedule(career, 2, rainMatch, null, "vistoria")).toMatchObject({ revision: 3 });
  await signIn(page);
  await openCareer(page, career);
  await panel(page, "calendar").getByRole("heading", { name: "Calendário", exact: true }).click();
  const months = page.getByRole("group", { name: "Meses do calendário" });
  const undated = page.locator(".sports-undated");
  const option = page.getByRole("combobox", { name: "Competição", exact: true }).locator("option");
  async function check(month: number, year: number, expected: number) {
    const api = await read<CalendarPage>(page, career, "calendar?year=" + year + "&month=" + month);
    expect(api.pendingTotal).toBe(expected);
    await expect(undated.locator(".sports-fixture a")).toHaveCount(expected);
    if (expected) await expect(undated.locator(".sports-fixture a")).toHaveAttribute("id", "sports-match-" + api.pending[0]!.id);
    else await expect(undated).toContainText("Nenhuma pendência sem data.");
    await expect(option).toHaveText(["Todas as competições", ...api.competitions.map(row => row.name)]);
  }
  await months.getByRole("button", { name: "agosto", exact: true }).click();
  await check(8, 2027, 1);
  await capture(page, "r01-agosto-pendente.png");
  await months.getByRole("button", { name: "setembro", exact: true }).click();
  await check(9, 2027, 0);
  await capture(page, "r01-setembro-sem-pendencia.png");
  await page.goBack();
  await check(8, 2027, 1);
  await page.goForward();
  await check(9, 2027, 0);
  const nextYear = page.getByRole("button", { name: "Próximo ano" });
  await nextYear.click();
  await months.getByRole("button", { name: "janeiro", exact: true }).click();
  await check(1, 2028, 0);
  for (let year = 2029; year <= 2040; year++) {
    await nextYear.click();
    await expect(page.locator(".sports-period strong")).toHaveText(String(year));
  }
  await months.getByRole("button", { name: "agosto", exact: true }).click();
  await check(8, 2040, 0);
});

test("TASK-028 R04 R05 calendário de grupos, mata-mata com mandos invertidos e campeonato estrangeiro", async ({ page }) => {
  await signIn(page);
  await openCareer(page, a);
  await panel(page, "calendar").getByRole("heading", { name: "Calendário", exact: true }).click();
  await page.getByRole("button", { name: "janeiro", exact: true }).click();
  await page.getByRole("combobox", { name: "Competição", exact: true }).selectOption(opaque(mainCupId));
  const group = page.locator(".sports-fixture a").filter({ hasText: "Fase de grupos" }).first();
  await expect(group.locator(".sports-match-context small")).toHaveText("Fase de grupos · Rodada 1");
  await group.click();
  await expect(page.locator(".sports-scoreboard header p")).toHaveText("Fase de grupos · Rodada 1");
  await page.getByRole("link", { name: mainCupName, exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.get("scope") === "continental" && url.searchParams.get("groupId") === "main"
    && url.searchParams.get("phaseId") === "groups" && url.searchParams.get("region") === "Confederação QA");
  await expect(page.getByRole("button", { name: "Continentais", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("combobox", { name: /^Fase/ }).selectOption("final");
  await page.getByRole("combobox", { name: /^Rodada/ }).selectOption("1");
  const labels = page.locator(".sports-fixtures .sports-match-context small");
  await expect(labels).toHaveText(["Final · Rodada 1 · Ida", "Final · Rodada 1 · Volta"]);
  await page.locator(".sports-fixture a").last().click();
  const board = page.locator(".sports-scoreboard");
  await expect(board).toContainText("Final · Rodada 1 · Volta");
  await expect(board).toContainText("Pênaltis 5 × 4");
  await expect(page.locator(".sports-round")).toContainText("2 × 2");
  await expect(page.locator(".sports-round .sports-match-context small")).toHaveText("Final · Rodada 1 · Ida");
  await capture(page, "r04-ida-volta.png");
  await page.getByRole("link", { name: mainCupName, exact: true }).click();
  await page.getByRole("button", { name: "Nacionais", exact: true }).click();
  await expect(page).toHaveURL(url => !url.searchParams.has("edition"));
  const country = page.getByRole("combobox", { name: "País" });
  await country.click();
  await page.getByRole("option", { name: /Atlântida/ }).click();
  await page.getByRole("link", { name: /Liga Cruzada QA/ }).last().click();
  await page.getByRole("button", { name: "Fases e resultados" }).click();
  await page.locator(".sports-fixture a").first().click();
  await page.getByRole("link", { name: "Liga Cruzada QA", exact: true }).click();
  const assertForeign = async () => {
    await expect(page).toHaveURL(url => url.searchParams.get("scope") === "national" && url.searchParams.get("countryId") === foreignCountry
      && url.searchParams.get("phaseId") === "league" && url.searchParams.get("groupId") === "all" && !url.searchParams.has("region"));
    await expect(page.getByRole("button", { name: "Nacionais", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".sports-directory a[aria-current='page']")).toContainText("Liga Cruzada QA");
    await expect(page.getByRole("heading", { name: "Liga Cruzada QA", exact: true })).toBeVisible();
  };
  await assertForeign();
  await page.reload();
  await assertForeign();
});

test("TASK-028 R05 edição publicada sem alcance e fase sem regra conservam apenas os fatos conhecidos", async ({ page }) => {
  const account = await qa.createAccount();
  const career = await qa.createCareer(account, "QA alcance desconhecido", 1);
  await awaitReady(career);
  expect(await qa.composition.competitionCalendarScheduler.publish(career, { key: randomUUID(), expectedRevision: 0, input: {
    scope: career, catalogVersion: qa.catalogVersion, worldDate: "2027-01-01",
    fixtures: [{ editionId: "qa028-no-scope", matchId: "sem-formato", competitionId: "qa028-no-metadata", phaseId: "sem-regra",
      round: 3, leg: 3, homeClubId: managerClub, awayClubId: opponents[0], venueId: "qa", window: null,
      plannedDate: null, status: "postponed" }],
    venues: [{ id: "qa", physicalId: "qa" }],
    policy: { version: "1", source: "qa-r3", restDays: 0, searchBudget: 300, allowPartial: true }
  } })).toMatchObject({ revision: 1 });
  await signIn(page, account);
  await openCareer(page, career);
  await panel(page, "calendar").getByRole("heading", { name: "Calendário", exact: true }).click();
  const match = page.locator(".sports-undated .sports-fixture a");
  await expect(match.locator(".sports-match-context small")).toHaveText("Rodada 3");
  await match.click();
  await expect(page.locator(".sports-scoreboard header p")).toHaveText("Rodada 3");
  await page.locator(".sports-scoreboard header a").click();
  await expect(page.getByText("Alcance não informado para esta edição.")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Alcance" }).locator("[aria-pressed=true]")).toHaveCount(0);
  await expect(page).toHaveURL(url => !url.searchParams.has("scope") && url.searchParams.get("edition") === opaque("qa028-no-scope"));
  await expect(page.getByRole("heading", { name: "Competição da agenda" })).toBeVisible();
});

test("TASK-028 R06 diretório continental atrasado da carreira A chega depois do nacional da B", async ({ page }) => {
  await signIn(page);
  await openCareer(page, a);
  await panel(page, "competitions").click();
  let deliver!: () => void;
  const held = new Promise<void>(resolve => { deliver = resolve; });
  let captured: CompetitionPage | undefined;
  let delivered = false;
  const endpoint = new URL(worldUrl(a, "competitions")).pathname;
  await page.route(url => url.pathname === endpoint && url.searchParams.get("scope") === "continental", async route => {
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    captured = await response.json() as CompetitionPage;
    await held;
    try { await route.fulfill({ response }); }
    catch (error) { if (!/abort|already handled|invalid interception/i.test(String(error))) throw error; }
    finally { delivered = true; }
  }, { times: 1 });
  try {
    await page.getByRole("button", { name: "Continentais", exact: true }).click();
    await expect.poll(() => captured?.context.saveId).toBe(a.saveId);
    expect(captured!.items.some(row => row.name === secondaryCupName)).toBe(true);
    await page.getByRole("link", { name: /Central da carreira/ }).click();
    await page.getByRole("button", { name: "Meus jogos" }).click();
    await openCareer(page, b);
    await panel(page, "competitions").click();
    const heading = page.getByRole("heading", { name: "Liga Anual QA", exact: true });
    const directory = page.getByRole("region", { name: "Torneios e edições" });
    await expect(heading).toBeVisible();
    await expect(directory.getByRole("link", { name: /Liga Anual QA/ })).toBeVisible();
    deliver();
    await expect.poll(() => delivered).toBe(true);
    await expect(page).toHaveURL(url => url.pathname === careerUrl(b, "competitions") && url.searchParams.get("scope") === "national");
    await expect(page.getByRole("button", { name: "Nacionais" })).toHaveAttribute("aria-pressed", "true");
    await expect(directory).not.toContainText(secondaryCupName);
    await expect(heading).toBeVisible();
  } finally { deliver(); }
});

test.describe("TASK-028 R05 R06 telefone emulado", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  test("torneio intercontinental pela ficha, retorno, giro e abertura de links antigos", async ({ page }) => {
    await signIn(page);
    await openCareer(page, a);
    await panel(page, "competitions").tap();
    await page.getByRole("button", { name: "Intercontinentais" }).tap();
    const search = page.getByRole("searchbox", { name: "Buscar competição" });
    await search.fill("Intercontinental");
    await expect(page).toHaveURL(url => url.searchParams.get("q") === "Intercontinental");
    await page.getByRole("link", { name: new RegExp(globalCupName) }).tap();
    const editionUrl = new URL(page.url());
    const edition = editionUrl.searchParams.get("edition");
    const match = page.locator(".sports-fixture a").first();
    await expect(match).toContainText("Jogo único");
    await expect(match).toContainText("Neutro");
    await match.tap();
    await expect(page.locator(".sports-scoreboard")).toContainText("Campo neutro");
    await expect(page.locator(".sports-scoreboard header p")).toHaveText("Final · Rodada 1 · Jogo único");
    const matchUrl = new URL(page.url());
    await page.getByRole("link", { name: "← Voltar" }).tap();
    await expect(page).toHaveURL(editionUrl.href);
    await expect(match).toBeFocused();
    await expect(search).toHaveValue("Intercontinental");
    await match.tap();
    const directories: URL[] = [];
    page.on("response", response => {
      const url = new URL(response.url());
      if (response.ok() && url.pathname === "/saves/" + a.saveId + "/world/competitions") directories.push(url);
    });
    await page.getByRole("link", { name: globalCupName, exact: true }).tap();
    async function assertEdition() {
      await expect(page).toHaveURL(url => url.searchParams.get("scope") === "intercontinental" && !url.searchParams.has("region")
        && !url.searchParams.has("countryId") && url.searchParams.get("edition") === edition && url.searchParams.get("phaseId") === "final");
      await expect(page.getByRole("button", { name: "Intercontinentais" })).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".sports-directory a[aria-current='page']")).toContainText(globalCupName);
      await expect(page.getByRole("heading", { name: globalCupName, exact: true })).toBeVisible();
      await expect.poll(() => directories.at(-1)?.searchParams.get("scope")).toBe("intercontinental");
    }
    await assertEdition();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByText("Gire o celular para jogar", { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 740, height: 360 });
    await assertEdition();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const label = page.getByRole("heading", { name: globalCupName, exact: true });
    await label.scrollIntoViewIfNeeded();
    await capture(page, "r06-intercontinental-740x360.png");
    await page.setViewportSize({ width: 844, height: 390 });
    const button = page.getByRole("button", { name: "Intercontinentais" });
    await button.scrollIntoViewIfNeeded();
    await capture(page, "r06-intercontinental-844x390.png");
    const canonical = new URL(page.url());
    for (const conflicting of [false, true]) {
      const legacy = new URL(canonical.href);
      legacy.searchParams.delete("scope");
      if (conflicting) {
        legacy.searchParams.set("scope", "national");
        legacy.searchParams.set("countryId", foreignCountry);
      }
      const length = await page.evaluate(() => history.length);
      directories.length = 0;
      await page.goto(legacy.href);
      await assertEdition();
      expect(await page.evaluate(() => history.length)).toBe(length + 1);
      await page.reload();
      await assertEdition();
      expect(await page.evaluate(() => history.length)).toBe(length + 1);
    }
    matchUrl.searchParams.set("from", careerUrl(b, "calendar"));
    await page.goto(matchUrl.href);
    await expect(page.locator(".sports-scoreboard header p")).toContainText("Jogo único");
    await page.getByRole("link", { name: "← Voltar" }).tap();
    await assertEdition();
    expect(new URL(page.url()).pathname).toBe(careerUrl(a, "competitions"));
  });
});

async function signIn(page: Page, account = owner) {
  await page.goto("/");
  await page.getByLabel("Login").fill(account.login);
  await page.getByLabel("Senha").fill(account.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();
}

async function openCareer(page: Page, career: SportsQaCareer) {
  await page.locator(".save-card").filter({ hasText: career.managerName })
    .getByRole("button", { name: "Continuar jogo", exact: true }).click();
  await expect(page).toHaveURL("/career/" + career.saveId);
}

async function read<T>(page: Page, career: SportsQaCareer, tail: string): Promise<T> {
  const response = await page.request.get(worldUrl(career, tail));
  expect(response.status(), tail).toBe(200);
  return response.json() as Promise<T>;
}

function worldUrl(career: SportsQaCareer, tail: string) {
  return new URL("/saves/" + career.saveId + "/world/" + tail, API_BASE_URL).toString();
}

function careerUrl(career: SportsQaCareer, tail = "") {
  return "/career/" + career.saveId + (tail === "" ? "" : "/" + tail);
}

function panel(page: Page, kind: "calendar" | "competitions") {
  return page.locator('[data-panel-id="' + kind + '"]');
}

function identityOf(match: SportsMatch) {
  return JSON.stringify([match.editionId, match.id]);
}

function dateWindow(matches: SportsMatch[], from: string, until: string) {
  for (const match of matches) expect(match.date !== null && match.date >= from && match.date < until).toBe(true);
}

function findCompetition(items: CompetitionItem[], competitionId: string) {
  return items.find(item => item.competitionId === opaque(competitionId));
}

function opaque(id: string) {
  return createHash("sha256").update(id).digest("hex");
}

function shortDate(date: string) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" })
    .format(new Date(date + "T00:00:00Z"));
}

async function capture(page: Page, filename: string) {
  await page.screenshot({ path: test.info().outputPath(filename), mask: [page.locator(".career-login")], maskColor: "#172129" });
}

test("TASK-028 C01 vincula as prévias da central à mesma agenda e aos clubes da tabela", async ({ page }) => {
  await signIn(page);
  await openCareer(page, a);
  const summary = await read<Summary>(page, a, "sports-summary");
  expect(summary.context).toMatchObject({ saveId: a.saveId, worldDate: "2027-01-04", calendarRevision: 3 });
  expect(summary.club).toMatchObject({ id: managerClub, name: teamNames[managerClub] });
  expect(summary.nextMatch).toMatchObject({ date: "2027-08-11", home: { id: rainMatch.home }, away: { id: rainMatch.away } });
  const next = summary.nextMatch!;
  await expect(panel(page, "calendar")).toContainText(teamNames[rainMatch.away]!);
  await expect(panel(page, "competitions")).toContainText(teamNames[managerClub]!);
  await expect(panel(page, "competitions").locator('[data-own="true"]')).toContainText("2º");
  await expect(panel(page, "calendar").locator(".sports-preview-match")).toBeInViewport({ ratio: 1 });
  await expect(panel(page, "competitions").locator('[data-own="true"]')).toBeInViewport({ ratio: 1 });
  await capture(page, "c01-central-desktop.png");
  await panel(page, "calendar").getByRole("heading", { name: "Calendário", exact: true }).click();
  await expect(page).toHaveURL(new RegExp("/career/" + a.saveId + "/calendar(?:\\?|$)"));
  const agenda = await read<CalendarPage>(page, a, "calendar?year=2027&month=8&clubId=" + managerClub);
  expect(agenda.items.find(match => identityOf(match) === identityOf(next))).toMatchObject({
    date: "2027-08-11", previousDate: "2027-08-10", reason: "chuva", rescheduled: true
  });
  await page.screenshot({ path: test.info().outputPath("c01-calendario-desktop.png") });
  await page.goBack();
  await expect(page).toHaveURL(careerUrl(a));
  await panel(page, "competitions").getByRole("heading", { name: "Competições", exact: true }).click();
  await expect(page).toHaveURL(new RegExp("/career/" + a.saveId + "/competitions(?:\\?|$)"));
  await expect(page.getByRole("table").locator('tr[data-own="true"]')).toContainText(teamNames[managerClub]!);
  await page.goBack();
  for (const [career, position] of [[b, 1], [last, 4]] as const) {
    await page.getByRole("button", { name: "Meus jogos", exact: true }).click();
    await openCareer(page, career);
    await expect(panel(page, "competitions").locator('[data-own="true"]')).toContainText(position + "º");
  }
});

test("TASK-028 C02 C17 mantém a mesma edição cruzada em dezembro e janeiro", async ({ page }) => {
  await signIn(page);
  const annual = await read<Summary>(page, a, "sports-summary");
  const cross = await read<Summary>(page, c, "sports-summary");
  expect(annual.context.worldDate).toBe("2027-01-04");
  expect(cross.context.worldDate).toBe("2027-07-01");
  const all = await read<CalendarPage>(page, c, "calendar?year=2027&pageSize=20");
  const december = await read<CalendarPage>(page, c, "calendar?year=2027&month=12&pageSize=20");
  const january = await read<CalendarPage>(page, c, "calendar?year=2028&month=1&pageSize=20");
  dateWindow(december.items, "2027-12-01", "2028-01-01");
  dateWindow(january.items, "2028-01-01", "2028-02-01");
  const lastDay = december.items.filter(row => row.date === "2027-12-31");
  const firstDay = january.items.filter(row => row.date === "2028-01-01");
  expect(lastDay.length).toBeGreaterThan(0);
  expect(firstDay.length).toBeGreaterThan(0);
  expect(new Set([...lastDay, ...firstDay].map(row => row.editionId)).size).toBe(1);
  expect(new Set([...lastDay, ...firstDay].map(identityOf)).size).toBe(lastDay.length + firstDay.length);
  expect(all.items).toEqual(expect.arrayContaining(lastDay));
  const empty = await read<CalendarPage>(page, c, "calendar?year=2028&month=12&competitionId=" + opaque("does-not-exist"));
  expect(empty).toMatchObject({ context: { saveId: c.saveId }, items: [], total: 0 });
  await page.goto(careerUrl(c, "calendar?year=2028&month=12&competitionId=" + opaque("does-not-exist")));
  await expect(page.getByText("Não há jogos neste período com os filtros selecionados.")).toBeVisible();
  await capture(page, "c17-calendario-vazio-desktop.png");
});

test("TASK-028 C03 C04 reabre a remarcação e resolve uma pendência sem duplicar o jogo", async ({ page, browser }) => {
  await signIn(page);
  await openCareer(page, a);
  await panel(page, "calendar").getByRole("heading", { name: "Calendário", exact: true }).click();
  const first = await read<CalendarPage>(page, a, "calendar?year=2027&pageSize=50&clubId=" + managerClub);
  const postponed = first.pending.find(match => match.competitionId === opaque("annual") && match.status === "postponed");
  expect(postponed).toMatchObject({ date: null, reason: "campo indisponível" });
  expect(first.items.some(match => identityOf(match) === identityOf(postponed!))).toBe(false);
  const other = await read<CalendarPage>(page, b, "calendar?year=2027&month=8&pageSize=50&clubId=" + managerClub);
  expect(other.items).toEqual(expect.arrayContaining([expect.objectContaining({
    date: "2027-08-10", home: expect.objectContaining({ id: rainMatch.home }), away: expect.objectContaining({ id: rainMatch.away })
  })]));
  let revision = first.context.calendarRevision;
  const rainSuspended = await qa.reschedule(a, revision, rainMatch, null, "vistoria do gramado");
  expect(rainSuspended).toMatchObject({ status: "published", revision: ++revision });
  const context = await browser.newContext({ baseURL: WEB_BASE_URL, viewport: { width: 1440, height: 900 } });
  try {
    const reopened = await context.newPage();
    await signIn(reopened);
    await openCareer(reopened, a);
    const waiting = await read<CalendarPage>(reopened, a, "calendar?year=2027&pageSize=50&clubId=" + managerClub);
    expect(waiting.pending.map(identityOf)).toContain(identityOf(postponed!));
    const moved = await qa.reschedule(a, revision, pendingMatch, "2027-09-13", "campo liberado");
    expect(moved).toMatchObject({ status: "published", revision: ++revision });
    const data = await read<CalendarPage>(reopened, a, "calendar?year=2027&pageSize=50&clubId=" + managerClub);
    const matches = data.items.filter(match => identityOf(match) === identityOf(postponed!));
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ date: "2027-09-13", reason: "campo liberado" });
    expect(data.pending.some(match => identityOf(match) === identityOf(postponed!))).toBe(false);
    const summary = await read<Summary>(reopened, a, "sports-summary");
    expect(summary.nextMatch).toMatchObject({ id: postponed!.id, date: "2027-09-13" });
    await panel(reopened, "calendar").getByRole("heading", { name: "Calendário", exact: true }).click();
    await expect(reopened).toHaveURL(new RegExp("/career/" + a.saveId + "/calendar(?:\\?|$)"));
  } finally {
    await context.close();
    const restored = await qa.reschedule(a, revision, pendingMatch, null, "campo indisponível");
    expect(restored).toMatchObject({ status: "published", revision: ++revision });
    const rainRestored = await qa.reschedule(a, revision, rainMatch, "2027-08-11", "chuva");
    expect(rainRestored).toMatchObject({ status: "published", revision: revision + 1 });
  }
});

test("TASK-028 C05 C06 distingue zero válido e reconstitui a classificação de todos os clubes", async ({ page }) => {
  await signIn(page);
  for (const [career, oracle, position] of [[a, aOracle, 2], [b, bOracle, 1], [last, lastOracle, 4]] as const) {
    const standings = await read<LeagueResponse>(page, career, "standings?divisionId=" + annualDivision);
    const table = standings.tables.find(query => query.editionId === annualEdition && query.groupId === "all");
    expect(table?.rows).toEqual(oracle.expectedTable);
    expect(table?.rows.find(row => row.clubId === managerClub)?.position).toBe(position);
    const goals = table!.rows.reduce((sum, row) => sum + row.goalsFor, 0);
    expect(goals).toBe(table!.rows.reduce((sum, row) => sum + row.goalsAgainst, 0));
  }
  const calendar = await read<CalendarPage>(page, a, "calendar?year=2027&clubId=" + managerClub + "&pageSize=50");
  expect(calendar.items).toEqual(expect.arrayContaining([
    expect.objectContaining({ status: "confirmed", result: { homeGoals: 0, awayGoals: 0 } }),
    expect.objectContaining({ status: "upcoming", result: null })
  ]));
  const counts = await qa.pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND edition_id=$3 AND state='confirmed'",
    [a.accountId, a.saveId, annualEdition]);
  expect(counts.rows[0]!.count).toBe(4);
  expect(aOracle.expectedTable.reduce((sum, row) => sum + row.goalsFor, 0)).toBe(7);
  const later = annualFixtureMatches.filter(match => match.round >= 5 && match.away === managerClub);
  const setDate = (index: number, date: string) => qa.inCareer(a, client => client.query(
    "UPDATE save_world_matches SET match_date=$5 WHERE account_id=$1 AND save_id=$2 AND edition_id=$3 AND match_id=$4",
    [a.accountId, a.saveId, annualEdition, later[index]!.id, date]));
  try {
    await setDate(0, "2027-01-04");
    await setDate(1, "2027-01-03");
    const summary = await read<Summary>(page, a, "sports-summary");
    expect(summary.nextMatch).toMatchObject({ date: "2027-01-04", status: "today", result: null });
    expect(summary.overdueMatch).toMatchObject({ date: "2027-01-03", status: "overdue", result: null });
    const atEnd = await read<CalendarPage>(page, a, "calendar?year=2028&month=12&clubId=" + managerClub);
    expect(atEnd).toMatchObject({ total: 0, items: [], pendingTotal: 0, pending: [] });
  } finally {
    await setDate(0, later[0]!.date);
    await setDate(1, later[1]!.date);
  }
});

test("TASK-028 C09 C10 abre copa externa confirmada e permite explorar alcances reais da fixture", async ({ page }) => {
  await signIn(page);
  const continental = await read<CompetitionPage>(page, a, "competitions?scope=continental&page=1&pageSize=10");
  expect(continental.context.saveId).toBe(a.saveId);
  expect(findCompetition(continental.items, mainCupId)).toBeTruthy();
  expect(findCompetition(continental.items, secondaryCupId)).toBeTruthy();
  const globalCups = await read<CompetitionPage>(page, a, "competitions?scope=intercontinental&page=1&pageSize=10");
  expect(findCompetition(globalCups.items, globalCupId)).toBeTruthy();
  const foreign = await read<CompetitionPage>(page, a, "competitions?scope=national&countryId=" + foreignCountry + "&page=1&pageSize=10");
  expect(findCompetition(foreign.items, "crossed")).toBeTruthy();
  expect(findCompetition(foreign.items, missingCupId)).toBeTruthy();
  const filtered = await read<CompetitionPage>(page, a, "competitions?" + new URLSearchParams({
    scope: "continental", region: "Confederação QA", q: "Secundária", pageSize: "1"
  }));
  expect(filtered).toMatchObject({ total: 1, items: [{ competitionId: opaque(secondaryCupId) }] });
  const first = await read<CompetitionPage>(page, a, "competitions?scope=continental&page=1&pageSize=1");
  const second = await read<CompetitionPage>(page, a, "competitions?scope=continental&page=2&pageSize=1");
  expect(first.total).toBeGreaterThanOrEqual(2);
  expect(first.items).toHaveLength(1);
  expect(second.items).toHaveLength(1);
  expect(first.items[0]!.competitionId).not.toBe(second.items[0]!.competitionId);
  const agenda = await read<CalendarPage>(page, a, "calendar?year=2027&competitionId=" + opaque(mainCupId) + "&pageSize=20");
  const final = agenda.items.find(match => match.result?.penalties?.homeGoals === 5);
  expect(final).toMatchObject({ status: "confirmed",
    result: { homeGoals: 1, awayGoals: 0, penalties: { homeGoals: 5, awayGoals: 4 } } });
  expect(agenda.items.find(match => match.phaseId === "final" && match.home?.id === managerClub)?.result?.penalties ?? null).toBeNull();
  expect(await qa.pool.query("SELECT 1 FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND match_id=$3",
    [a.accountId, a.saveId, finalLegId])).toMatchObject({ rowCount: 0 });
  const matchPath = "competitions/" + encodeURIComponent(final!.editionId) + "/matches/" + encodeURIComponent(final!.id);
  const detail = await read<MatchResponse>(page, a, matchPath);
  expect(detail).toMatchObject({ context: { saveId: a.saveId }, match: final });
  expect(detail.tie).toMatchObject({ aggregate: { firstGoals: 2, secondGoals: 2 }, pending: false, winner: { id: opponents[0] } });
  const cupPath = "competitions/" + final!.editionId;
  const groups = await read<EditionResponse>(page, a, cupPath + "?phaseId=groups&groupId=main&round=1");
  expect(groups.items.map(item => item.result)).toEqual([{ homeGoals: 2, awayGoals: 0 }, { homeGoals: 1, awayGoals: 0 }]);
  expect(groups.tables[0]?.rows.map(row => [row.club.id, row.points])).toEqual([
    [managerClub, 3], [opponents[0], 3], [opponents[1], 0], [opponents[2], 0]
  ]);
  const waiting = await read<EditionResponse>(page, a, cupPath + "?phaseId=supercup");
  expect(waiting.phases.find(phase => phase.id === "supercup")?.waitingFor).toEqual(["final"]);
  expect(waiting.items).toEqual([]);
  const extra = await read<EditionResponse>(page, a, cupPath + "?phaseId=final&round=2");
  expect(extra.items.find(match => match.leg === 2)?.result).toEqual({
    homeGoals: 1, awayGoals: 0, extraTime: { homeGoals: 1, awayGoals: 0 }
  });
  expect(extra.ties).toMatchObject([{ winner: { id: opponents[2] }, pending: false }]);
  await page.goto(careerUrl(a, matchPath));
  await expect(page.getByText(mainCupName, { exact: false }).first()).toBeVisible();
  await expect(page.getByText(/pênaltis/i).first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("c09-copa-detalhe-desktop.png") });
  await page.goto(careerUrl(a, "competitions?scope=continental&edition=" + final!.editionId + "&phaseId=final"));
  await expect(page.getByRole("heading", { name: mainCupName, exact: true })).toBeVisible();
  await expect(page.getByText(/Vencedor/).first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("c09-copa-desktop.png") });
  const partial = await read<EditionResponse>(page, a, cupPath + "?phaseId=partial&groupId=incomplete");
  const phaseFilter = page.getByRole("combobox", { name: /^Fase/ });
  const groupFilter = page.getByRole("combobox", { name: /^Grupo/ });
  await expect(phaseFilter).toBeVisible();
  await phaseFilter.selectOption("partial");
  await expect(groupFilter).toBeVisible();
  await groupFilter.selectOption("incomplete");
  const groupMatch = page.locator("#sports-match-" + partial.items[0]!.id);
  await expect(groupMatch).toContainText("1 × 0");
  await phaseFilter.selectOption("rules");
  await expect(groupMatch).toHaveCount(0);
  await phaseFilter.selectOption("partial");
  await groupFilter.selectOption("incomplete");
  await expect(groupMatch).toContainText("1 × 0");
  await page.getByRole("button", { name: "Classificação", exact: true }).click();
  await expect(page.getByRole("table").locator("tbody tr").first().locator(".club-crest"))
    .toHaveAttribute("data-club-id", opponents[0]);
  await page.getByRole("link", { name: new RegExp(secondaryCupName) }).click();
  await expect(page.getByRole("heading", { name: secondaryCupName, exact: true })).toBeVisible();
  await expect(page.locator("a[href*='/matches/']").first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("c10-secundaria-desktop.png") });
  await page.getByRole("searchbox", { name: "Buscar competição" }).fill("Nenhum Resultado QA 028");
  await expect(page.getByText(/Não há torneios cadastrados/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("c17-vazio-desktop.png") });
  await page.getByRole("button", { name: "Intercontinentais", exact: true }).click();
  await page.getByRole("searchbox", { name: "Buscar competição" }).fill("");
  await page.getByRole("link", { name: new RegExp(globalCupName) }).click();
  await expect(page.getByRole("heading", { name: globalCupName, exact: true })).toBeVisible();
  await expect(page.getByText("Neutro", { exact: true })).toBeVisible();
  await capture(page, "c10-intercontinental-desktop.png");
  await page.goto(careerUrl(a, "competitions?scope=national&countryId=" + foreignCountry));
  await expect(page.getByText("Liga Cruzada QA", { exact: true }).first()).toBeVisible();
  const unavailable = page.getByRole("region", { name: "Torneios e edições" }).getByRole("listitem").filter({ hasText: missingCupName });
  await expect(unavailable).toContainText("Esta edição ainda não tem calendário");
});

test("TASK-028 SOL-028-01 restaura a busca da edição ao voltar e avançar no histórico", async ({ page }) => {
  await signIn(page);
  const catalog = await read<CompetitionPage>(page, a, "competitions?scope=national");
  const edition = findCompetition(catalog.items, "annual")?.editionId;
  expect(edition).toBeTruthy();
  await page.goto(careerUrl(a, "competitions?edition=" + edition + "&tab=table"));
  await expect(page.getByRole("table")).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Buscar competição" });
  const directory = page.getByRole("region", { name: "Torneios e edições" });
  const league = directory.getByRole("link", { name: /Liga Anual QA/ });
  const empty = directory.getByText("Nenhuma competição corresponde aos filtros.");
  const requests: string[] = [];
  const competitions = new URL(worldUrl(a, "competitions"));
  page.on("request", request => {
    const url = new URL(request.url());
    const query = url.searchParams.get("q");
    if (request.method() === "GET" && url.origin === competitions.origin && url.pathname === competitions.pathname && query) {
      requests.push(query);
    }
  });

  const first = "Liga Anual";
  const second = "sol-segunda";
  const originalLength = await page.evaluate(() => history.length);
  await search.pressSequentially(first);
  await expect(page).toHaveURL(url => url.searchParams.get("q") === first && url.searchParams.get("tab") === "table");
  await expect(directory.getByRole("listitem")).toHaveCount(1);
  await expect(league).toBeVisible();
  await expect(search).toBeFocused();
  expect(await page.evaluate(() => history.length)).toBe(originalLength);

  await page.getByRole("button", { name: "Fases e resultados", exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.get("q") === first && url.searchParams.get("tab") === "results");
  await expect(page.locator("a[href*='/matches/']").first()).toBeVisible();
  await search.fill("");
  await search.pressSequentially(second);
  await expect(page).toHaveURL(url => url.searchParams.get("q") === second && url.searchParams.get("tab") === "results");
  await expect(empty).toBeVisible();
  await expect(search).toBeFocused();
  expect(await page.evaluate(() => history.length)).toBe(originalLength + 1);
  expect(requests).toEqual([first, second]);

  await page.goBack();
  await expect(page).toHaveURL(url => url.searchParams.get("q") === first && url.searchParams.get("tab") === "table");
  await expect(search).toHaveValue(first);
  await expect(league).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();

  await page.goForward();
  await expect(page).toHaveURL(url => url.searchParams.get("q") === second && url.searchParams.get("tab") === "results");
  await expect(search).toHaveValue(second);
  await expect(empty).toBeVisible();
  await expect(page.locator("a[href*='/matches/']").first()).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(originalLength + 1);

  await page.clock.install();
  await search.fill("sol-transitoria");
  await page.goBack();
  await page.clock.runFor(500);
  await expect(page).toHaveURL(url => url.searchParams.get("q") === first && url.searchParams.get("tab") === "table");
  await expect(search).toHaveValue(first);
  await expect(league).toBeVisible();
  expect(requests).not.toContain("sol-transitoria");
});

test("TASK-028 SOL-028-02 recupera página antiga de pendências mantendo os filtros da edição", async ({ page }) => {
  await signIn(page);
  const catalog = await read<CompetitionPage>(page, a, "competitions?scope=national");
  const edition = findCompetition(catalog.items, "annual")?.editionId;
  expect(edition).toBeTruthy();
  const filters = { phaseId: "league", groupId: "all", round: "4" };
  const valid = await read<EditionResponse>(page, a, `competitions/${edition}?` + new URLSearchParams(filters));
  expect(valid.pendingTotal).toBe(1);
  expect(valid.pending).toMatchObject([{ reason: "campo indisponível", status: "postponed", round: 4 }]);
  const previousLink = new URLSearchParams({ edition: edition!, tab: "results", ...filters, pendingPage: "2" });
  await page.goto(careerUrl(a, "competitions?" + previousLink));
  await expect(page.getByRole("heading", { name: "Pendências sem data", exact: true })).toBeVisible();
  await expect(page.getByText("Esta página não está disponível na seleção atual.")).toBeVisible();
  await expect(page.locator("#sports-match-" + valid.pending[0]!.id)).toHaveCount(0);
  await page.getByRole("button", { name: "Voltar à última página disponível", exact: true }).click();
  await expect(page).toHaveURL(url => {
    const params = url.searchParams;
    return params.get("edition") === edition && params.get("tab") === "results" && (params.get("pendingPage") ?? "1") === "1"
      && Object.entries(filters).every(([key,value]) => params.get(key) === value);
  });
  const match = page.locator("#sports-match-" + valid.pending[0]!.id);
  await expect(match).toBeVisible();
  await expect(match).toContainText("Adiado sem data");
});

test("TASK-028 C07 C08 C11 conserva a identidade da tabela, navegação, teclado e orientação", async ({ page, browser }) => {
  await signIn(page);
  await openCareer(page, b);
  const competitions = await read<CompetitionPage>(page, b, "competitions?scope=national&countryId=fixture-country-testland");
  const edition = findCompetition(competitions.items, "annual")?.editionId;
  expect(edition).toBeTruthy();
  const listing = careerUrl(b, "competitions?edition=" + encodeURIComponent(edition!));
  await page.goto(listing);
  await expect(page.getByRole("table").first()).toBeVisible();
  const rows = page.getByRole("table").first().locator("tbody tr");
  await expect(rows).toHaveCount(4);
  for (const [index, club] of bOracle.expectedTable.entries()) {
    const row = rows.nth(index);
    await expect(row).toContainText(teamNames[club.clubId]!);
    await expect(row.locator(".club-crest")).toHaveAttribute("data-club-id", club.clubId);
  }
  await expect(rows.locator(`.club-crest[data-club-id="${opponents[2]}"]`)).toHaveAttribute("data-crest-status", "unmapped");
  await page.screenshot({ path: test.info().outputPath("c08-tabela-desktop.png") });
  const results = page.getByText("Fases e resultados", { exact: true }).first();
  await expect(results).toBeVisible();
  await results.focus();
  await results.press("Enter");
  const match = page.locator("a[href*='/matches/']").last();
  await expect(match).toBeVisible();
  await match.scrollIntoViewIfNeeded();
  await match.focus();
  const selectedHref = await match.getAttribute("href");
  const sourceUrl = page.url();
  const priorScroll = await page.evaluate(() => scrollY);
  expect(priorScroll).toBeGreaterThan(0);
  await match.press("Enter");
  await expect(page).toHaveURL(new URL(selectedHref!, sourceUrl).href);
  await page.goBack();
  await expect(page).toHaveURL(sourceUrl);
  await expect(page.locator("a[href*='/matches/']").last()).toBeFocused();
  await expect.poll(() => page.evaluate(previous => Math.abs(scrollY - previous), priorScroll)).toBeLessThanOrEqual(3);
  await page.goForward();
  await expect(page).toHaveURL(new URL(selectedHref!, sourceUrl).href);
  await page.reload();
  await expect(page).toHaveURL(new URL(selectedHref!, sourceUrl).href);

  const phone = await browser.newContext({ baseURL: WEB_BASE_URL, viewport: { width: 844, height: 390 },
    isMobile: true, hasTouch: true });
  try {
    const mobile = await phone.newPage();
    await signIn(mobile);
    await openCareer(mobile, b);
    await expect(panel(mobile, "competitions")).toContainText(teamNames[managerClub]!);
    expect(await mobile.evaluate(() => scrollY)).toBe(0);
    await expect(mobile.getByRole("button", { name: "Avançar um dia", exact: true })).toBeInViewport({ ratio: 1 });
    await expect(panel(mobile, "calendar").locator(".sports-preview-match")).toBeInViewport({ ratio: 1 });
    await expect(panel(mobile, "competitions").locator(".sports-home-preview li").first()).toBeInViewport({ ratio: 1 });
    await capture(mobile, "c11-central-paisagem.png");
    await panel(mobile, "competitions").tap();
    await expect(mobile).toHaveURL(new RegExp("/competitions\\?.*edition=" + edition));
    await expect(mobile.getByRole("table").first()).toBeVisible();
    await mobile.screenshot({ path: test.info().outputPath("c08-tabela-paisagem.png") });
    const mobileTable = mobile.getByRole("table").first();
    await mobileTable.scrollIntoViewIfNeeded();
    await expect(mobileTable).toBeInViewport({ ratio: .8 });
    await capture(mobile, "c08-tabela-paisagem-linhas.png");
    await mobile.setViewportSize({ width: 740, height: 360 });
    await mobile.evaluate(() => scrollTo(0, 0));
    await expect(mobile.getByRole("table").first()).toBeVisible();
    expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const target = await mobile.getByRole("button", { name: "Classificação", exact: true }).boundingBox();
    expect(target?.height).toBeGreaterThanOrEqual(36);
    await mobile.screenshot({ path: test.info().outputPath("c11-tabela-paisagem-menor.png") });
    await mobile.setViewportSize({ width: 390, height: 844 });
    await expect(mobile.getByText("Gire o celular para jogar", { exact: true })).toBeVisible();
    await mobile.screenshot({ path: test.info().outputPath("c11-orientacao-retrato.png") });
    await mobile.setViewportSize({ width: 844, height: 390 });
    await expect(mobile.getByRole("table").first()).toBeVisible();
    const otherTab = await phone.newPage();
    await otherTab.goto("about:blank");
    await mobile.bringToFront();
    await otherTab.close();
    await expect(mobile.getByRole("table").first()).toBeVisible();
    expect(new URL(mobile.url()).searchParams.get("edition")).toBe(edition);
  } finally { await phone.close(); }
});

test("TASK-028 C12 descarta a prévia real retida da carreira A depois de abrir B", async ({ page }) => {
  await signIn(page);
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const fromA = worldUrl(a, "sports-summary");
  let captured: Summary | undefined;
  let released = false;
  await page.route(url => url.href === fromA, async route => {
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    captured = await response.json() as Summary;
    await hold;
    try { await route.fulfill({ response }); }
    catch (error) {
      if (!/closed|abort|already handled/i.test(String(error))) throw error;
    } finally { released = true; }
  }, { times: 1 });
  try {
    await openCareer(page, a);
    await expect.poll(() => captured?.context.saveId).toBe(a.saveId);
    await page.getByRole("button", { name: "Meus jogos", exact: true }).click();
    const summaryB = page.waitForResponse(response => response.url() === worldUrl(b, "sports-summary"));
    await openCareer(page, b);
    const reply = await summaryB;
    expect(reply.status()).toBe(200);
    const value = await reply.json() as Summary;
    expect(value.context).toMatchObject({ saveId: b.saveId, worldDate: "2027-01-05" });
    expect(value.nextMatch?.date).not.toBe(captured?.nextMatch?.date);
    expect(value.nextMatch?.home?.id).not.toBe(captured?.nextMatch?.home?.id);
    expect(value.preview).not.toEqual(captured?.preview);
    await expect(panel(page, "calendar")).toContainText(shortDate("2027-07-01"));
    await expect(panel(page, "calendar").locator(".club-crest")).toHaveAttribute("data-club-id", value.nextMatch!.home!.id);
    await expect(page.locator(".finance-preview")).toHaveAttribute("data-cash-cents", "0");
    release();
    await expect.poll(() => released).toBe(true);
    await expect(panel(page, "calendar")).toContainText(shortDate("2027-07-01"));
    await expect(panel(page, "calendar")).not.toContainText(shortDate("2027-08-11"));
  } finally { release(); }
});

test("TASK-028 C13 conta alheia, sessão expirada e filtros inválidos mantêm respostas controladas", async ({ page, browser }) => {
  await signIn(page);
  const agenda = await read<CalendarPage>(page, a, "calendar?year=2027&clubId=" + managerClub);
  const match = agenda.items[0]!;
  const suffix = "competitions/" + encodeURIComponent(match.editionId) + "/matches/" + encodeURIComponent(match.id);
  const badFilter = await page.request.get(worldUrl(a, "calendar?year=0&month=13&page=0"));
  expect([400, 422]).toContain(badFilter.status());
  const context = await browser.newContext({ baseURL: WEB_BASE_URL });
  try {
    const outsider = await context.newPage();
    await signIn(outsider, intruder);
    const absent = { ...a, saveId: randomUUID() };
    for (const path of ["sports-summary", "calendar?year=2027&page=2", "competitions?scope=continental&page=2", suffix]) {
      const [unknown, other] = await Promise.all([
        outsider.request.get(worldUrl(absent, path)), outsider.request.get(worldUrl(a, path))
      ]);
      expect(other.status()).toBe(unknown.status());
      expect(other.status()).toBe(404);
      expect(await other.json()).toEqual(await unknown.json());
    }
    expect(await qa.expireSessions(intruder)).toBeGreaterThan(0);
    expect((await outsider.request.get(worldUrl(a, "sports-summary"))).status()).toBe(401);
    await context.clearCookies();
    expect((await outsider.request.get(worldUrl(a, "sports-summary"))).status()).toBe(401);
  } finally { await context.close(); }
});

test("TASK-028 C14 sincroniza novamente o card depois de uma falha local sem esconder o restante", async ({ page, apiMonitor }) => {
  await signIn(page);
  const url = worldUrl(a, "sports-summary");
  await openCareer(page, a);
  await expect(panel(page, "calendar")).toContainText(teamNames[rainMatch.away]!);
  await expect(page.locator(".finance-preview")).toHaveAttribute("data-game-date", "2027-01-04");
  const worldBefore = await read<Summary>(page, a, "sports-summary");
  await page.route(candidate => candidate.href === url, route => route.fulfill({
    status: 503, headers: { "access-control-allow-origin": WEB_BASE_URL, "access-control-allow-credentials": "true" },
    json: { error: "sports_qa_once" }
  }), { times: 1 });
  const retry = page.getByRole("button", { name: "Atualizar dados esportivos", exact: true });
  const browserGets: string[] = [];
  page.on("request", request => { if (request.method() === "GET" && request.url() === url) browserGets.push(request.url()); });
  await apiMonitor.expectFailure({ page, method: "GET", pathname: new URL(url).pathname, status: 503, count: 1 }, async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(retry).toBeVisible();
  });
  await expect(page.getByRole("alert").filter({ hasText: "Não foi possível consultar os dados esportivos." })).toBeInViewport();
  await expect(retry).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Avançar um dia", exact: true })).toBeInViewport({ ratio: 1 });
  await capture(page, "c14-erro-recuperavel.png");
  const received = page.waitForResponse(response => response.url() === url && response.status() === 200);
  await retry.click();
  expect((await (await received).json() as Summary).context.saveId).toBe(a.saveId);
  await expect(panel(page, "calendar")).toContainText(teamNames[rainMatch.away]!);
  expect(browserGets).toHaveLength(2);
  await page.route(candidate => candidate.href === url, route => route.abort("internetdisconnected"), { times: 1 });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(panel(page, "calendar")).toContainText(teamNames[rainMatch.away]!);
  expect(browserGets).toHaveLength(4);
  const worldAfter = await read<Summary>(page, a, "sports-summary");
  expect(worldAfter.context).toEqual(worldBefore.context);
});

test("TASK-028 C15 consulta revisão zero e abre cópia válida sem gravar no save", async ({ page }) => {
  const replacement = new PostgresSaveRecovery(qa.pool);
  const destination = "qa028-" + randomUUID();
  const copied = await replacement.copy(c.saveId, destination);
  expect(copied.usable).toBe(true);
  try {
    const envelope = await replacement.loadCopy(destination);
    expect(envelope.save.id).toBe(c.saveId);
    const fingerprint = async () => (await qa.pool.query(
      "SELECT s.world_date::text,s.revision::text," +
      "(SELECT count(*)::int FROM save_calendar_publications p WHERE p.account_id=s.account_id AND p.save_id=s.id) AS publications," +
      "(SELECT count(*)::int FROM save_world_matches m WHERE m.account_id=s.account_id AND m.save_id=s.id) AS matches " +
      "FROM saves s WHERE account_id=$1 AND id=$2", [c.accountId, c.saveId])).rows[0];
    const before = await fingerprint();
    await signIn(page);
    const agenda = await read<CalendarPage>(page, c, "calendar?year=2027");
    expect(agenda.context.calendarRevision).toBe(0);
    expect(agenda.items.length).toBeGreaterThan(0);
    await read<Summary>(page, c, "sports-summary");
    expect(await fingerprint()).toEqual(before);
  } finally {
    await qa.inCareer(c, client => client.query(
      "DELETE FROM save_recovery_copies WHERE source_account_id=$1 AND source_save_id=$2 AND destination=$3",
      [c.accountId, c.saveId, destination]));
  }
});

test("TASK-028 C16 C18 atualiza a central depois do avanço independente da agenda", async ({ page }, info) => {
  await signIn(page);
  const summaryUrl = worldUrl(last, "sports-summary");
  const traffic: { method: string; route: string }[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/saves/" + last.saveId)) traffic.push({ method: request.method(), route: url.pathname });
  });
  const first = page.waitForResponse(response => response.url() === summaryUrl && response.status() === 200);
  const startOpen = performance.now();
  await openCareer(page, last);
  const before = await (await first).json() as Summary;
  const advance = page.getByRole("button", { name: "Avançar um dia", exact: true });
  const date = panel(page, "calendar").locator("time");
  const table = panel(page, "competitions").getByRole("list", { name: "Classificação resumida" });
  await expect(advance).toBeEnabled();
  const firstUsableMs = performance.now() - startOpen;
  await expect(date).toHaveAttribute("datetime", "2027-01-04");
  await expect(table.locator('[data-own="true"]')).toContainText("4º");
  await expect(page.locator(".finance-preview")).toHaveAttribute("data-game-date", "2027-01-04");
  const openMs = performance.now() - startOpen;
  expect(before.context.worldDate).toBe("2027-01-04");
  await page.getByRole("button", { name: "Meus jogos", exact: true }).click();
  const startReopen = performance.now();
  await openCareer(page, last);
  await expect(advance).toBeEnabled();
  const reopenedUsableMs = performance.now() - startReopen;
  await expect(date).toHaveAttribute("datetime", "2027-01-04");
  await expect(table.locator('[data-own="true"]')).toContainText("4º");
  await expect(page.locator(".finance-preview")).toHaveAttribute("data-game-date", "2027-01-04");
  const reopenedAllPreviewsMs = performance.now() - startReopen;
  const startAdvance = performance.now();
  await advance.click();
  await expect.poll(async () => (await qa.composition.worldAdvance.state(last)).worldDate, { timeout: 1500 }).toBe("2027-01-05");
  const commitMs = performance.now() - startAdvance;
  await expect(page.locator(".career-essential-date dd")).toHaveText("5 de janeiro de 2027");
  await expect(advance).toBeEnabled();
  const usableMs = performance.now() - startAdvance;
  await expect(date).toHaveAttribute("datetime", "2027-01-05");
  await expect(table.locator('[data-own="true"]')).toContainText("4º");
  await expect(page.locator(".finance-preview")).toHaveAttribute("data-game-date", "2027-01-05");
  const allPreviewsMs = performance.now() - startAdvance;
  const after = await read<Summary>(page, last, "sports-summary");
  expect(after.context.worldDate).toBe("2027-01-05");
  expect(BigInt(after.context.saveRevision)).toBeGreaterThan(BigInt(before.context.saveRevision));
  expect(traffic.filter(request => request.route.endsWith("sports-summary")).length).toBeLessThanOrEqual(5);
  expect(traffic.filter(request => /\/world\/(?:calendar|competitions)/.test(request.route))).toEqual([]);
  const result = info.outputPath("c18-tempos-e-http.json");
  await writeFile(result, JSON.stringify({ slots: "Testland sintético", firstUsableMs, firstAllPreviewsMs: openMs,
    reopenedUsableMs, reopenedAllPreviewsMs, commitObservedMs: commitMs, usableMs, allPreviewsMs,
    dates: [before.context.worldDate, after.context.worldDate],
    http: traffic.map(({ method, route }) => method + " " + route.replace(last.saveId, ":saveId")) }, null, 2));
  await info.attach("c18-tempos-e-http", { path: result, contentType: "application/json" });
});

test("TASK-028 C16 atualiza agenda na mesma data e mantém o avanço com a leitura financeira retida", async ({ page }) => {
  await signIn(page);
  await openCareer(page, last);
  const start = await read<Summary>(page, last, "sports-summary");
  const localClock = panel(page, "calendar").locator("time");
  await expect(localClock).toHaveAttribute("datetime", start.context.worldDate);
  const published = await qa.publishCalendar(last, start.context.worldDate);
  expect(published).toMatchObject({ status: "published", revision: 1 });
  const moved = await qa.reschedule(last, 1, rainMatch, "2027-08-11", "mudança no mesmo dia");
  expect(moved).toMatchObject({ status: "published", revision: 2 });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(panel(page, "calendar")).toHaveAttribute("data-calendar-revision", "2");
  await expect(panel(page, "competitions")).toHaveAttribute("data-calendar-revision", "2");
  await expect(localClock).toHaveAttribute("datetime", start.context.worldDate);
  await expect(panel(page, "calendar")).toContainText(shortDate("2027-08-11"));

  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  let capturedDate: string | undefined;
  let delivered = false;
  const finance = (url: URL) => url.pathname === `/saves/${last.saveId}/finance/clubs/${managerClub}/overview` &&
    url.searchParams.get("period") === "month" && url.searchParams.get("view") === "summary";
  await page.route(finance, async route => {
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    capturedDate = (await response.json() as { finance: { gameDate: string } }).finance.gameDate;
    await hold;
    try { await route.fulfill({ response }); }
    catch (error) {
      if (route.request().failure()?.errorText !== "net::ERR_ABORTED" || !/invalid interception|already handled/i.test(String(error))) throw error;
    } finally { delivered = true; }
  }, { times: 1 });
  try {
    const target = new Date(start.context.worldDate + "T00:00:00Z");
    target.setUTCDate(target.getUTCDate() + 1);
    const targetDate = target.toISOString().slice(0,10);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect.poll(() => capturedDate).toBe(start.context.worldDate);
    const advance = page.getByRole("button", { name: "Avançar um dia", exact: true });
    await expect(advance).toBeEnabled();
    await advance.click();
    await expect.poll(async () => (await qa.composition.worldAdvance.state(last)).worldDate, { timeout: 1500 }).toBe(targetDate);
    expect(delivered).toBe(false);
    await expect(localClock).toHaveAttribute("datetime", targetDate);
    await expect(panel(page, "competitions").getByRole("list", { name: "Classificação resumida" })).toBeVisible();
    release();
    await expect.poll(() => delivered).toBe(true);
    await expect(page.locator(".finance-preview")).toHaveAttribute("data-game-date", targetDate);
    await expect(localClock).toHaveAttribute("datetime", targetDate);
  } finally { release(); }
});

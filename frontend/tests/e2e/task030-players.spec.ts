import { expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { test } from "./api-http-monitor.js";
import { API_BASE_URL, WEB_BASE_URL } from "./test-urls.js";
import type { TacticsView, Lineup } from "../../src/api/tactics-api.js";
import { prepareTask030BrowserFixture, type Task030BrowserFixture } from "../../../backend/tests/qa/task030-browser-fixture.js";
import { managerClub, annualEdition, mainCupId, type SportsQaCareer } from "../manual/task028-sports-fixture.js";

let fixture: Task030BrowserFixture;
test.beforeAll(async () => { test.setTimeout(90_000); fixture = await prepareTask030BrowserFixture(); });
test.afterAll(async () => { await fixture?.qa.close(); });

async function tactics(page: Page, career: SportsQaCareer, matchId?: string): Promise<TacticsView> {
  const response = await page.request.get(`${API_BASE_URL}/saves/${career.saveId}/tactics${matchId ? "?matchId=" + encodeURIComponent(matchId) : "?base=true"}`);
  expect(response.status()).toBe(200); return response.json() as Promise<TacticsView>;
}
function draft(view: TacticsView): Lineup {
  const lineup = view.recommendation;
  const starters = lineup.starters.map(slot => {
    expect(slot.occurrenceId).toBeTruthy(); return { occurrenceId: slot.occurrenceId!, position: slot.position, x: slot.x, y: slot.y, ...(slot.roleId && { roleId: slot.roleId }) };
  });
  return { formation: lineup.formation, tactic: lineup.tactic, reserves: [...lineup.reserves], rosterOrder: view.players.map(player => player.occurrenceId), starters };
}
async function rejectRelated(page: Page, career: SportsQaCareer, view: TacticsView, playerId: string, target: "starter" | "reserve", matchId: string | null) {
  const lineup = draft(view);
  if (target === "starter") lineup.starters[1] = { ...lineup.starters[1]!, occurrenceId: playerId };
  else lineup.reserves = [playerId, ...lineup.reserves.filter(id => id !== playerId)].slice(0, 15);
  const response = await page.request.put(`${API_BASE_URL}/saves/${career.saveId}/tactics`, {
    headers: { "Idempotency-Key": randomUUID(), Origin: WEB_BASE_URL }, data: { expectedRevision: view.revision, lineup, matchId }
  });
  expect(response.status()).toBe(422);
  const rejected = await response.json() as { error: string; details: { occurrenceId: string; reasons: string[] }[] };
  expect(rejected.error).toBe("players_ineligible");
  expect(rejected.details.find(player => player.occurrenceId === playerId)?.reasons)
    .toEqual(expect.arrayContaining(view.players.find(player => player.occurrenceId === playerId)!.availability.reasons));
  return { target, playerId, matchId, status: response.status(), ...rejected };
}

for (const device of ["desktop", "paisagem"] as const) {
  test.describe(`TASK-030 jogadores · ${device}`, () => {
    test.use(device === "desktop" ? { viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false }
      : { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    for (const model of [1, 2] as const) test(`modelo ${model}: lesão, suspensão, copa e recuperação persistem`, async ({ page, apiMonitor }) => {
      test.setTimeout(90_000);
      const account = await fixture.qa.createAccount();
      const career = await fixture.create(account, model);
      await expect.poll(async () => (await fixture.ready(career))?.state, { timeout: 35_000 }).toBe("ready");
      expect((await fixture.ready(career))?.model).toBe(model === 1 ? "snapshot_v1" : "catalog_base_v2");
      // The shared028 history includes completed cup matches through03/01.
      // Advance normally first; publishing future confirmed results is invalid.
      await fixture.qa.advance(career, "2027-01-04");
      await expect.poll(async () => (await fixture.oracle(career)).world_date, { timeout: 35_000 }).toBe("2027-01-04");
      const seeded = await fixture.seed(career), initialOracle = await fixture.oracle(career);
      expect(initialOracle.batches).toBe(1);

      await page.goto("/");
      await page.getByLabel("Login").fill(account.login);
      await page.getByLabel("Senha").fill(account.password);
      await page.getByRole("button", { name: "Entrar", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();
      await page.locator(".save-card").filter({ hasText: career.managerName }).getByRole("button", { name: "Continuar jogo", exact: true }).click();
      await expect(page).toHaveURL("/career/" + career.saveId);
      const squadMenu = page.locator('[data-panel-id="squad-tactics"]');
      if (device === "paisagem") await squadMenu.tap(); else { await squadMenu.focus(); await page.keyboard.press("Enter"); }
      await expect(page.getByRole("heading", { name: "Elenco profissional" })).toBeVisible();
      await page.getByLabel("Buscar jogador").fill("sem-correspondencia-qa030");
      await expect(page.getByText("Nenhum jogador corresponde aos filtros.")).toBeVisible();
      await page.getByLabel("Buscar jogador").fill("");
      const missingRoster = page.locator(`[id="player-${seeded.unknownMissing.occurrenceId}"]`);
      await expect(missingRoster).toContainText("Condição não informada");
      await expect(missingRoster).not.toContainText("Condição física 100%");
      await missingRoster.scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`modelo-${model}-${device}-condicao-ausente.png`), mask: [page.locator(".career-login")] });
      await page.getByRole("link", { name: "Escalação", exact: true }).click();
      await expect(page.getByRole("region", { name: "Editor de escalação" })).toBeVisible();
      const base = await tactics(page, career);
      const league = base.matches.find(match => match.competitionId === "annual" && match.editionId === annualEdition);
      const cup = base.matches.find(match => match.competitionId === mainCupId);
      expect(league, "A fixture precisa de contexto real de liga").toBeTruthy();
      expect(cup, "A fixture precisa de contexto real de copa").toBeTruthy();
      await page.getByRole("combobox", { name: "Disponibilidade para partida" }).selectOption("");
      expect(base.players.find(player => player.occurrenceId === seeded.injured.occurrenceId)?.availability.reasons).toContain("injured");
      const unknownAvailability = base.players.find(player => player.occurrenceId === seeded.unknown.occurrenceId)!.availability;
      expect(unknownAvailability.status).toBe("eligibility_unknown");
      expect(unknownAvailability.reasons).toContain("health_condition_unknown");
      expect(unknownAvailability.reasons).not.toContain("not_contracted_to_club");
      const missingAvailability = base.players.find(player => player.occurrenceId === seeded.unknownMissing.occurrenceId)!.availability;
      expect(missingAvailability.reasons).not.toContain("not_contracted_to_club");
      await expect(page.locator(`.roster-injured article[data-player-id="${seeded.injured.occurrenceId}"]`)).toContainText("Indisponível");
      const rejectedCommands = [];
      for (const target of ["starter", "reserve"] as const) rejectedCommands.push(await rejectRelated(page, career, base, seeded.injured.occurrenceId, target, null));
      for (const target of ["starter", "reserve"] as const) rejectedCommands.push(await rejectRelated(page, career, base, seeded.unknown.occurrenceId, target, null));
      const unknownField = page.locator(".tactics-field .field-player-pending").filter({ hasText: seeded.unknown.name });
      await expect(unknownField).toContainText("Condição física desconhecida");
      await expect(unknownField).not.toContainText("Sem vínculo ativo");
      await expect(unknownField).not.toContainText("Atleta transferido");
      await unknownField.scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`modelo-${model}-${device}-disponibilidade-desconhecida.png`), mask: [page.locator(".career-login")] });
      await page.screenshot({ path: test.info().outputPath(`modelo-${model}-${device}-impedidos.png`), mask: [page.locator(".career-login")] });
      await page.getByRole("combobox", { name: "Disponibilidade para partida" }).selectOption(league!.matchId);
      const leagueView = await tactics(page, career, league!.matchId);
      // Injury recovers before this future league date; projections must use match time.
      expect(leagueView.players.find(player => player.occurrenceId === seeded.injured.occurrenceId)?.availability.reasons).not.toContain("injured");
      expect(leagueView.players.find(player => player.occurrenceId === seeded.suspended.occurrenceId)?.availability.reasons).toContain("suspended_in_competition");
      await expect(page.locator(`.roster-suspended article[data-player-id="${seeded.suspended.occurrenceId}"]`)).toContainText("Suspenso");
      for (const target of ["starter", "reserve"] as const) rejectedCommands.push(await rejectRelated(page, career, leagueView, seeded.suspended.occurrenceId, target, league!.matchId));
      expect(await fixture.oracle(career)).toEqual(initialOracle);

      await page.getByRole("combobox", { name: "Disponibilidade para partida" }).selectOption(cup!.matchId);
      const cupView = await tactics(page, career, cup!.matchId);
      expect(cupView.players.find(player => player.occurrenceId === seeded.suspended.occurrenceId)?.availability.reasons.some(reason => reason.startsWith("suspended_"))).toBe(false);
      expect(cupView.players.find(player => player.occurrenceId === seeded.injured.occurrenceId)?.availability.reasons).toContain("injured");
      await page.reload();
      expect(await fixture.oracle(career)).toEqual(initialOracle);
      await page.getByRole("link", { name: "Central da carreira", exact: true }).click();
      await page.getByRole("button", { name: "Meus jogos", exact: true }).click();
      await page.locator(".save-card").filter({ hasText: career.managerName }).getByRole("button", { name: "Continuar jogo", exact: true }).click();
      expect(await fixture.oracle(career)).toEqual(initialOracle);

      // Advance through the real worker; only the recovery consequence itself is a declared QA fixture.
      await fixture.postponeCup(career, seeded.fixture.date);
      await fixture.qa.advance(career, seeded.recoveryDate);
      await expect.poll(async () => (await fixture.oracle(career)).world_date, { timeout: 35_000 }).toBe(seeded.recoveryDate);
      await fixture.recoverFixture(career, seeded.injured.personId, seeded.fixture);
      await page.reload(); await page.locator('[data-panel-id="squad-tactics"]').click();
      await page.getByRole("link", { name: "Escalação", exact: true }).click();
      const recovered = await tactics(page, career);
      expect(recovered.players.find(player => player.occurrenceId === seeded.injured.occurrenceId)?.availability.reasons).not.toContain("injured");
      await expect(page.locator(`.roster-injured article[data-player-id="${seeded.injured.occurrenceId}"]`)).toHaveCount(0);
      const recoveredOracle = await fixture.oracle(career);
      expect(recoveredOracle.health.find((state: { personId: string }) => state.personId === seeded.injured.personId).injury).toBeNull();
      const secondTab = await page.context().newPage();
      try { await secondTab.goto(page.url()); await expect(secondTab.getByRole("heading", { name: "Escalação", exact: true })).toBeVisible(); }
      finally { await secondTab.close(); }
      expect(await fixture.oracle(career)).toEqual(recoveredOracle);
      if (device === "paisagem") {
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.getByText("Gire o celular para jogar", { exact: true })).toBeVisible();
        await page.setViewportSize({ width: 844, height: 390 });
      }
      await page.screenshot({ path: test.info().outputPath(`modelo-${model}-${device}-recuperado.png`), mask: [page.locator(".career-login")] });
      const selected = (view: TacticsView) => view.players.filter(player => [seeded.injured.occurrenceId, seeded.suspended.occurrenceId, seeded.unknown.occurrenceId, seeded.unknownMissing.occurrenceId].includes(player.occurrenceId));
      const proof = { model, device, viewport: page.viewportSize(), hasTouch: device === "paisagem", isMobile: device === "paisagem", chromium: page.context().browser()?.version(), clubId: managerClub,
        fixture: "Synthetic health/discipline via030store; real auth,calendar,worker,API,PostgreSQL; not official032publication", initialOracle, recoveredOracle,
        httpContexts: { base: selected(base), league: { context: leagueView.context, players: selected(leagueView) }, cup: { context: cupView.context, players: selected(cupView) }, recovered: selected(recovered) }, rejectedCommands,
        httpMonitor: JSON.parse(apiMonitor.summary()) as unknown };
      const proofPath = test.info().outputPath("oraculos-030.json");
      await writeFile(proofPath, JSON.stringify(proof, null, 2) + "\n");
      await test.info().attach("oraculos-030", { contentType: "application/json", path: proofPath });
    });
  });
}

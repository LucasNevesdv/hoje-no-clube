import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";
import { fromLeague } from "../../src/modules/competition-catalog/application/calendar-sources.js";
import type { CalendarFixture, CalendarInput, CalendarPlan } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { LeagueEngine } from "../../src/modules/competition-catalog/domain/league/league-engine.js";
import type { AlignmentDefinition } from "../../src/modules/world-initialization/domain/pre-entry-sport.js";
import { createWorkerSchedulingServices } from "../../src/shared/composition.js";

const scope = { accountId: "r3-owner", saveId: "r3-save" };
const worker = () => createWorkerSchedulingServices().competitionCalendarScheduler;
const dates = { game: "2027-08-10", later: "2027-08-11", control: "2027-08-12" };
const venueRows = [
  { id: "X", physicalId: "X" }, { id: "X-alias", physicalId: "X" },
  { id: "Y", physicalId: "Y" }, { id: "Z", physicalId: "Z" }
];
const policy: CalendarInput["policy"] = {
  version: "r3-policy", source: "QA", restDays: 0, allowPartial: true, searchBudget: 10000
};
const context = { scope, policy, catalogVersion: "r3-catalog", worldDate: "2027-08-08", venues: venueRows };

function game(editionId: string, venueId: string, date = dates.game, matchId = "game"): CalendarFixture {
  return {
    editionId, matchId, competitionId: editionId, phaseId: "series", round: 1, leg: 1,
    homeClubId: editionId + "-home", awayClubId: editionId + "-away",
    plannedDate: date, status: "scheduled", venueId, window: { startDate: date, endDate: date }
  };
}

function command(key: string, expectedRevision: number, fixtures: CalendarFixture[], overrides: Partial<CalendarInput> = {}) {
  return { key, expectedRevision, input: { ...context, fixtures, ...overrides } };
}

const keyOf = (row: { editionId: string; matchId: string }) => JSON.stringify([row.editionId, row.matchId]);
const scheduleKeys = (plan: CalendarPlan) => plan.scheduled.map(row => keyOf(row.fixture)).sort();
const issueKeys = (plan: CalendarPlan) => plan.diagnostics.map(row => row.matchKeys);
const orders = [
  [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]
] as const;
const venueIds = ["X", "Y", "Z"] as const;
const editions = ["A", "B", "C"] as const;

describe("controles independentes da R3", () => {
  it.each([
    { fixed: false, ranked: false },
    { fixed: false, ranked: true },
    { fixed: true, ranked: false },
    { fixed: true, ranked: true }
  ])("reconcilia 288 permutações com fixed=$fixed e prioridade=$ranked", async ({ fixed, ranked }) => {
    const opts = { policy: ranked ? { ...policy, priorities: { A: 3, B: 2, C: 1 } } : policy };
    const control = game("D", "X", dates.control);
    let checked = 0;
    const mismatches: string[] = [];
    for (const order of orders) {
      for (let mask = 0; mask < 8; mask++) {
        const initial = editions.map((id, index) => ({
          ...game(id, (mask & (1 << index)) === 0 ? "X" : "Y"), fixed
        }));
        for (const allocation of orders) {
          const final = editions.map((id, index) => ({
            ...game(id, venueIds[allocation[index]!]!), fixed
          }));
          const current = worker();
          const before = await current.publish(scope, command("initial", 0, [...order.map(index => initial[index]!), control], opts));
          const endInput = [...order.map(index => final[index]!), control];
          const updated = await current.publish(scope, command("update", 1, endInput, opts));
          const fresh = await worker().publish(scope, command("fresh", 0, endInput, opts));
          const expected = [...final, control].map(fixture => ({
            fixture, date: fixture.plannedDate, physicalVenueId: fixture.venueId
          }));
          if (before.status !== "published" || before.plan.pending.length === 0 ||
              updated.status !== "published" || updated.plan.pending.length > 0 || updated.plan.diagnostics.length > 0 ||
              !isDeepStrictEqual(updated.plan.scheduled, fresh.plan.scheduled) ||
              !isDeepStrictEqual(updated.plan.scheduled, expected)) {
            mismatches.push(JSON.stringify({
              order, mask, allocation, before: before.status, after: updated.status,
              actual: scheduleKeys(updated.plan), pending: updated.plan.pending.map(row => keyOf(row.fixture)),
              diagnostics: updated.plan.diagnostics.map(row => row.code)
            }));
          }
          checked++;
        }
      }
    }
    expect(checked).toBe(288);
    expect(mismatches.length, JSON.stringify(mismatches.slice(0, 3))).toBe(0);
  });

  it.each(["A", "B"] as const)("preserva o conflito independente e o replay ao mover %s de X e trazê-lo de volta", async movedId => {
    const a = game("A", "X");
    const b = game("B", "X");
    const c = game("C", "Z");
    const d = game("D", "Z");
    const opts = { policy: { ...policy, priorities: { A: 2, B: 1, C: 2, D: 1 } } };
    const first = command("initial-pairs", 0, [a, b, c, d], opts);
    const second = command("move", 1, [a, b, c, d].map(row =>
      row.editionId === movedId ? { ...row, venueId: "Y" } : row), opts);
    const third = command("return", 2, [a, b, c, d], opts);
    const current = worker();
    const baseline = await current.publish(scope, first);
    expect(baseline.plan.pending.map(row => keyOf(row.fixture))).toEqual([keyOf(b), keyOf(d)]);
    expect(issueKeys(baseline.plan)).toEqual([[keyOf(a), keyOf(b)], [keyOf(c), keyOf(d)]]);
    expect(await current.next(scope, b.homeClubId)).toBeNull();

    const resolved = await current.publish(scope, second);
    expect(resolved.revision).toBe(2);
    expect(resolved.plan.pending.map(row => keyOf(row.fixture))).toEqual([keyOf(d)]);
    expect(resolved.plan.diagnostics).toEqual(baseline.plan.diagnostics.filter(row => row.matchKeys.includes(keyOf(c))));
    expect(await current.query(scope, { editionId: "B", clubId: b.homeClubId })).toMatchObject({
      revision: 2, scheduled: [{ date: dates.game, fixture: { editionId: "B", matchId: "game" } }], pending: []
    });
    expect(await current.next(scope, b.homeClubId)).toMatchObject({ date: dates.game });
    expect(await current.publish(scope, first)).toEqual(baseline);
    const resolvedSnapshot = await current.snapshot(scope);
    expect(await current.publish(scope, second)).toEqual(resolved);
    await expect(current.publish(scope, { ...third, expectedRevision: 1 })).rejects.toThrow("CALENDAR_STALE_REVISION");
    expect(await current.snapshot(scope)).toEqual(resolvedSnapshot);

    const reintroduced = await current.publish(scope, third);
    expect(reintroduced.revision).toBe(3);
    expect(reintroduced.plan).toEqual(baseline.plan);
    expect(await current.next(scope, b.homeClubId)).toBeNull();
    expect(await current.query(scope, { editionId: "B" })).toMatchObject({
      revision: 3, scheduled: [], pending: [{ fixture: b }]
    });
    expect((await current.snapshot(scope))?.history.filter(change => change.match.editionId === "B")
      .map(change => [change.revision, change.previousDate, change.proposedDate]))
      .toEqual([[1, dates.game, null], [2, null, dates.game], [3, dates.game, null]]);
    expect(await current.publish(scope, second)).toEqual(resolved);
    expect((await current.snapshot(scope))?.revision).toBe(3);
  });

  it("mudar apenas o alias mantém o bloqueio físico e mudar somente a janela libera o outro jogo", async () => {
    const a = game("A", "X");
    const b = game("B", "X");
    const control = game("C", "Z", dates.control);
    const current = worker();
    const original = await current.publish(scope, command("overlap", 0, [a, b, control]));
    expect(scheduleKeys(original.plan)).toEqual([keyOf(control)]);
    expect(issueKeys(original.plan)).toEqual([[keyOf(a), keyOf(b)]]);
    const alias = { ...b, venueId: "X-alias" };
    const blocked = await current.publish(scope, command("same-stadium", 1, [a, alias, control]));
    expect(scheduleKeys(blocked.plan)).toEqual([keyOf(control)]);
    expect(blocked.plan.diagnostics).toEqual(original.plan.diagnostics);
    const newWindow = { ...alias, window: { startDate: dates.later, endDate: dates.later } };
    const change = command("later-window", 2, [a, newWindow, control]);
    const separated = await current.publish(scope, change);
    expect(separated.plan.pending).toEqual([]);
    expect(separated.plan.diagnostics).toEqual([]);
    expect(separated.plan.scheduled.map(({ date, fixture, physicalVenueId }) =>
      [date, fixture.editionId, fixture.plannedDate, physicalVenueId])).toEqual([
      [dates.game, "A", dates.game, "X"], [dates.later, "B", dates.game, "X"],
      [dates.control, "C", dates.control, "Z"]
    ]);
    expect(separated.plan).toEqual((await worker().publish(scope, { ...change, expectedRevision: 0 })).plan);
  });

  it("atualiza uma partida independente mantendo o conflito fixo anterior e o replay", async () => {
    const a = { ...game("A", "X"), fixed: true };
    const b = { ...game("B", "X"), fixed: true };
    const control = game("D", "Z", dates.control);
    const current = worker();
    const first = command("initial", 0, [a, b, control]);
    const original = await current.publish(scope, first);
    expect(original.status).toBe("published");
    expect(original.plan.pending.map(row => keyOf(row.fixture))).toEqual([keyOf(a), keyOf(b)]);
    const newControl = { ...control, venueId: "Y" };
    const updated = await current.publish(scope, command("control-venue", 1, [a, b, newControl]));
    expect(updated.status).toBe("published");
    expect(updated.revision).toBe(2);
    expect(updated.plan.scheduled).toEqual([{ date: dates.control, fixture: newControl, physicalVenueId: "Y" }]);
    expect(updated.plan.pending).toEqual(original.plan.pending);
    expect(updated.plan.diagnostics).toEqual(original.plan.diagnostics);
    expect(await current.publish(scope, first)).toEqual(original);
  });

  it("consulta filtros civis isolados, contíguos e sobrepostos preservando a revisão e validando antes de intersectar", async () => {
    const december = game("DEC", "X", "2027-12-31");
    const january = game("JAN", "X", "2028-01-01");
    const wide = {
      ...game("WIDE", "Y"), status: "postponed" as const,
      window: { startDate: "2027-12-31", endDate: "2028-02-29" }
    };
    const unknown = { ...game("UNKNOWN", "Z"), status: "postponed" as const, window: null, plannedDate: null };
    const phases = [{ editionId: "WIDE", phaseId: "final", predecessorPhaseIds: ["semifinal"] }];
    const current = worker();
    const snapshot = await current.publish(scope, command("filters", 0, [january, wide, unknown, december], { waitingPhases: phases }));
    const across = { startDate: "2027-12-31", endDate: "2028-01-02" };

    for (const [year, editionId] of [[2027, "DEC"], [2028, "JAN"]] as const) {
      const annual = await current.query(scope, { year });
      expect(annual?.scheduled.map(row => row.fixture.editionId)).toEqual([editionId]);
      expect(annual?.pending.map(row => row.fixture.editionId)).toEqual(["UNKNOWN", "WIDE"]);
      const intersection = await current.query(scope, { year, period: across });
      expect(intersection).toEqual(annual);
    }
    const crossYear = await current.query(scope, { period: across });
    expect(crossYear?.scheduled.map(row => row.fixture.editionId)).toEqual(["DEC", "JAN"]);
    expect(crossYear?.waitingPhases).toEqual(phases);
    expect(await current.query(scope, { year: 2028, period: across, editionId: "WIDE", clubId: wide.homeClubId })).toMatchObject({
      revision: 1, scheduled: [], pending: [{ fixture: wide }], waitingPhases: []
    });
    expect(await current.query(scope, { period: across, editionId: "WIDE", clubId: january.homeClubId })).toMatchObject({ pending: [] });
    expect(await current.query(scope, { editionId: "WIDE", period: { startDate: "2028-02-29", endDate: "2028-03-01" } }))
      .toMatchObject({ pending: [{ fixture: wide }], waitingPhases: phases });
    expect(await current.query(scope, { editionId: "WIDE", period: { startDate: "2028-03-01", endDate: "2028-03-02" } }))
      .toMatchObject({ pending: [] });
    const empty = { revision: 1, scheduled: [], pending: [], waitingPhases: [] };
    expect(await current.query(scope, { year: 2027, period: { startDate: "2028-01-01", endDate: "2028-01-02" } })).toEqual(empty);
    expect(await current.query(scope, { year: 2028, period: { startDate: "2027-12-31", endDate: "2028-01-01" } })).toEqual(empty);
    expect(await current.query(scope, { year: 2027, period: { startDate: "2028-02-01", endDate: "2028-03-01" } })).toEqual(empty);
    await expect(current.query(scope, { year: 2027, period: { startDate: "2028-02-30", endDate: "2028-03-01" } }))
      .rejects.toThrow("CALENDAR_INVALID_PERIOD");
    await expect(current.query(scope, { year: 2027, period: { startDate: "2028-01-02", endDate: "2028-01-02" } }))
      .rejects.toThrow("CALENDAR_INVALID_PERIOD");
    await expect(current.query(scope, { year: 2028, period: { startDate: "2028-02-02", endDate: "2028-02-01" } }))
      .rejects.toThrow("CALENDAR_INVALID_PERIOD");
    await expect(current.query(scope, { year: 2027.5, period: across })).rejects.toThrow("CALENDAR_INVALID_YEAR");
    expect(await current.snapshot(scope)).toEqual({ revision: 1, plan: snapshot.plan, history: snapshot.changes });
  });
});

function median(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  return Number(sorted[Math.floor(sorted.length / 2)]!.toFixed(2));
}

it("reconcilia a fonte versionada por tupla e mede publicação e reagendamento com motores já carregados", async () => {
  const source: { editions: Array<{ definition: AlignmentDefinition }> } =
    JSON.parse(readFileSync("data/catalog/alignments/official-2027-v1.json", "utf8"));
  const definitions = source.editions.map(entry => entry.definition);
  const official = definitions.flatMap(entry => entry.datedMatches!);
  const changed = official.find(row => row.editionId.startsWith("br-") && row.date === "2027-01-27")!;
  expect(new Set(official.map(row => row.id)).size).toBe(992);
  const targetDate = "2027-01-28";
  const officialTuples = (change: boolean) => official.map(row => JSON.stringify([
    row.editionId, row.phaseId, row.id, row.home, row.away, change && row.id === changed.id ? targetDate : row.date
  ])).sort();
  const actualTuples = (plan: CalendarPlan) => plan.scheduled.map(({ fixture, date }) =>
    JSON.stringify([fixture.editionId, fixture.phaseId, fixture.matchId, fixture.homeClubId, fixture.awayClubId, date])).sort();

  const fixtures = definitions.flatMap(({ edition, datedMatches }) => {
    const engine = new LeagueEngine({
      ...scope, editionId: edition.id, rulesVersion: "r3-reference", phases: edition.phases,
      transitions: edition.transitions, fixtures: datedMatches,
      knownClubs: new Set(datedMatches!.flatMap(row => [row.home, row.away]))
    });
    return fromLeague(engine, {
      scope, edition, rulesVersion: "r3-reference",
      placement: row => ({
        venueId: "synthetic-" + row.homeClubId, fixed: row.matchId !== changed.id,
        ...(row.matchId === changed.id ? { candidateDates: [changed.date, targetDate] } : {})
      })
    }).fixtures;
  });
  const ids = [...new Set(fixtures.map(row => row.venueId!))];
  const initial = command("992", 0, fixtures, {
    worldDate: "2026-08-01", catalogVersion: "official-2027-v1", policy: { ...policy, restDays: 2 },
    venues: ids.map(id => ({ id, physicalId: id }))
  });
  const initialMs: number[] = [];
  const rescheduleMs: number[] = [];
  for (let sample = 0; sample < 5; sample++) {
    const current = worker();
    const start = performance.now();
    const published = await current.publish(scope, initial);
    initialMs.push(performance.now() - start);
    expect(published.status).toBe("published");
    expect(published.plan.pending).toEqual([]);
    expect(actualTuples(published.plan)).toEqual(officialTuples(false));
    const byYear = await Promise.all([2026, 2027, 2028].map(year => current.query(scope, { year })));
    expect(byYear.map(view => view?.scheduled.length)).toEqual([126, 695, 171]);

    const startChange = performance.now();
    const result = await current.reschedule(scope, {
      key: "one-change", expectedRevision: 1, match: { editionId: changed.editionId, matchId: changed.id },
      date: targetDate, reason: "reagendamento controlado"
    });
    rescheduleMs.push(performance.now() - startChange);
    expect(result.status).toBe("published");
    expect(result.plan.pending).toEqual([]);
    expect(actualTuples(result.plan)).toEqual(officialTuples(true));
    expect(result.changes).toHaveLength(1);
  }
  console.info(JSON.stringify({
    sample: "992-reference", rows: 992, samples: 5, initialMedianMs: median(initialMs),
    rescheduleMedianMs: median(rescheduleMs), includesInMemoryPublication: true
  }));
});

it("mede 96 conflitos fixos independentes e preserva os outros 95 ao liberar um", async () => {
  const count = 96;
  const venues = Array.from({ length: count }, (_, i) => ({ id: "V" + i, physicalId: "V" + i }));
  const pairs = venues.flatMap(({ id }, i) => [
    { ...game("A" + i, id), fixed: true }, { ...game("B" + i, id), fixed: true }
  ]);
  const control = game("CONTROL", "X", dates.control);
  const setup = { venues: [...venues, ...venueRows] };
  const first = command("96-pairs", 0, [...pairs, control], setup);
  const edited = pairs.map(row => row.editionId === "B0" ? { ...row, venueId: "Y" } : row);
  const second = command("resolve-one-pair", 1, [...edited, control], setup);
  const initialMs: number[] = [];
  const refreshMs: number[] = [];
  const observed: Array<{ scheduled: string[]; pending: number; diagnostics: number; keepsUnrelatedConflicts: boolean }> = [];
  const resolvedKeys = new Set(pairs.slice(0, 2).map(keyOf));
  for (let sample = 0; sample < 5; sample++) {
    const current = worker();
    const start = performance.now();
    const initial = await current.publish(scope, first);
    initialMs.push(performance.now() - start);
    expect(initial.status).toBe("published");
    expect(initial.plan.pending).toHaveLength(192);
    expect(initial.plan.diagnostics).toHaveLength(96);
    const updateStart = performance.now();
    const result = await current.publish(scope, second);
    refreshMs.push(performance.now() - updateStart);
    expect(result.status).toBe("published");
    const remainingPending = initial.plan.pending.filter(row => !resolvedKeys.has(keyOf(row.fixture)));
    const remainingIssues = initial.plan.diagnostics.filter(row => !row.matchKeys.some(key => resolvedKeys.has(key)));
    observed.push({
      scheduled: result.plan.scheduled.map(row => row.fixture.editionId),
      pending: result.plan.pending.length,
      diagnostics: result.plan.diagnostics.length,
      keepsUnrelatedConflicts: isDeepStrictEqual(result.plan.diagnostics, remainingIssues) &&
        isDeepStrictEqual(result.plan.pending, remainingPending)
    });
  }
  console.info(JSON.stringify({
    sample: "96-fixed-conflicts", rows: 193, samples: 5, initialMedianMs: median(initialMs),
    refreshMedianMs: median(refreshMs), observed: observed[0], includesInMemoryPublication: true
  }));
  expect(observed).toEqual(Array.from({ length: 5 }, () => ({
    scheduled: ["A0", "B0", "CONTROL"], pending: 190, diagnostics: 95, keepsUnrelatedConflicts: true
  })));
});

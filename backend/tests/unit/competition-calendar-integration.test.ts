import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromCupCompetition, fromLeague } from "../../src/modules/competition-catalog/application/calendar-sources.js";
import { CupCompetitionEngine } from "../../src/modules/competition-catalog/domain/cup/competition-engine.js";
import { CupEngine, type CupMatch } from "../../src/modules/competition-catalog/domain/cup/cup-engine.js";
import { calendarMatchKey, type CalendarInput } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { planCompetitionCalendar } from "../../src/modules/competition-catalog/domain/calendar/planner.js";
import { LeagueEngine, type LeagueConfig } from "../../src/modules/competition-catalog/domain/league/league-engine.js";
import type { CompetitionEdition, CompetitionPhase, EvidenceClaim } from "../../src/modules/competition-catalog/domain/model.js";
import { type AlignmentDefinition } from "../../src/modules/world-initialization/domain/pre-entry-sport.js";
import { resolveSelectedWorldDate } from "../../src/modules/world-initialization/domain/world-calendar.js";
import { createWorkerSchedulingServices } from "../../src/shared/composition.js";
import type { CalendarSportingSource } from "../../src/workers/scheduler/competition-calendar.js";

const scope = { accountId: "fixture-owner", saveId: "fixture-save" };
const approved = <T>(value: T): EvidenceClaim<T> => ({
  status: "approved", value, decisionRef: "task-027-test", rationale: "synthetic fixture and policy"
});
const policy: CalendarInput["policy"] = {
  version: "fixture-v1", source: "synthetic test policy", restDays: 0, allowPartial: true, searchBudget: 10_000
};
const fromFile = (): { editions: Array<{ definition: AlignmentDefinition }> } =>
  JSON.parse(readFileSync("data/catalog/alignments/official-2027-v1.json", "utf8"));

function makeEdition(id: string, phases: CompetitionPhase[], startDate: string, endDate: string,
  transitions: CompetitionEdition["transitions"] = []): CompetitionEdition {
  const startYear = Number(startDate.slice(0, 4)), endYear = Number(endDate.slice(0, 4));
  return {
    id, competitionId: id + "-competition", seasonLabel: startYear === endYear ? String(startYear) : startYear + "/" + endYear,
    format: phases.some(phase => phase.format === "knockout")
      ? phases.length > 1 ? "mixed" : "knockout" : "round_robin",
    phases, transitions,
    calendar: {
      kind: startYear === endYear ? "annual" : "cross_year", startYear, endYear,
      officialStart: approved(startDate), officialEnd: approved(endDate),
      // A distinct market interval must never constrain sporting placement.
      transferWindows: approved([{ name: "mercado", startDate: "2027-01-01", endDate: "2027-01-10" }]),
      phasePeriods: approved(phases.map(phase => ({ phaseId: phase.id, period: { startDate, endDate } })))
    },
    participantRoutes: [], qualifications: [], promotionRelegation: [],
    discipline: { yellowCardsForSuspension: 3, redCardSuspensionMatches: 1,
      secondYellowDismissalSuspensionMatches: 1, suspensionCompetitionScope: "same_competition",
      secondYellowDismissalCountsTowardAggregate: false, secondYellowDismissalPreservesPriorBalance: true,
      directRedPreservesPriorYellowBalance: true, resetYellowCountWhenThresholdReached: true,
      resetAtEditionStart: true, resetAtPhaseChange: false, approvedBy: "D01" },
    substitutions: { status: "unknown", reason: "synthetic fixture" }, sources: []
  };
}

function leagueFixture(editionId: string, home: string, away: string, date: string, endDate = "2027-12-31") {
  const phase: CompetitionPhase = {
    id: "season", name: "Fixture league", format: "round_robin",
    groups: [{ id: "table", name: "League table", participantClubIds: [home, away] }],
    roundRobin: { legsPerPairing: 1, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0, tiebreakers: ["wins"] }
  };
  const edition = makeEdition(editionId, [phase], "2027-01-01", endDate);
  const engine = new LeagueEngine({ ...scope, editionId, rulesVersion: "sport-v1", phases: [phase],
    knownClubs: new Set([home, away]),
    fixtures: [{ id: "published-fixture", editionId, phaseId: phase.id, groupId: "table", round: 1, date, home, away }] });
  return { engine, edition };
}

const knockout = (legsPerTie: 1 | 2): CompetitionPhase => ({
  id: "cup", name: "Synthetic cup", format: "knockout", groups: [],
  knockout: { legsPerTie, extraTime: approved(false), penalties: approved(false), awayGoals: approved(false) }
});
const stadiumFor = (homeClubId: string) => "synthetic-venue-" + homeClubId;
const venuesOf = (fixtures: CalendarInput["fixtures"]) =>
  [...new Set(fixtures.map(row => row.venueId!))].map(id => ({ id, physicalId: "physical-" + id }));
const placement = (match: { homeClubId: string }) => ({ venueId: stadiumFor(match.homeClubId) });
const fixedPlacement = (match: { homeClubId: string }) => ({ ...placement(match), fixed: true });

it("uses an explicit priority to preserve the preferred date when both games can still be placed", () => {
  const inputs = [
    leagueFixture("a-lower", "A", "B", "2027-08-10"),
    leagueFixture("z-higher", "C", "D", "2027-08-10")
  ];
  const fixtures = inputs.flatMap(({ engine, edition }) => fromLeague(engine, { scope, edition,
    placement: () => ({ venueId: "shared", candidateDates: ["2027-08-10", "2027-08-11"] })
  }).fixtures);
  const plan = planCompetitionCalendar({ scope, catalogVersion: "fixture", worldDate: "2027-08-08", fixtures,
    policy: { ...policy, priorities: { "z-higher-competition": 7, "a-lower-competition": 4 } },
    venues: [{ id: "shared", physicalId: "shared-stadium" }] });
  expect(plan.pending).toEqual([]);
  expect(plan.scheduled.map(row => [row.fixture.editionId, row.date])).toEqual([
    ["z-higher", "2027-08-10"], ["a-lower", "2027-08-11"]
  ]);
});

function cupReceipt(match: CupMatch, date: string) {
  return {
    accountId: match.accountId, saveId: match.saveId, competitionId: match.competitionId, editionId: match.editionId,
    rulesVersion: match.rulesVersion, id: "result:" + match.id, phaseId: match.phaseId, tieId: match.tieId,
    matchId: match.id, leg: match.leg, homeClubId: match.homeClubId, awayClubId: match.awayClubId,
    date, regulation: { homeGoals: 2, awayGoals: 1 }
  };
}

describe("competition calendar: real sporting sources through the worker", () => {
  it("combines annual league, cross-year league and synthetic continental cup, and releases the return leg only after the actual result", async () => {
    const yearly = leagueFixture("annual", "A", "B", "2027-08-10");
    const crossed = leagueFixture("cross-year", "C", "D", "2028-02-29", "2028-06-01");
    const phase = knockout(2);
    const edition = makeEdition("synthetic-continental", [phase], "2027-08-10", "2027-08-18");
    const cup = new CupEngine({ scope: { ...scope, editionId: edition.id, competitionId: edition.competitionId, rulesVersion: "sport-v1" },
      phase, entrantClubIds: ["E", "A"], knownClubIds: new Set(["E", "A"]), seed: "fixture",
      drawSource: () => ["E", "A"], returnLegHomePolicy: "reverse",
      fixtureSchedule: request => request.leg === 1 ? "2027-08-10" : "2027-08-13" });
    const sources: CalendarSportingSource[] = [
      { kind: "league", engine: yearly.engine, configuration: { edition: yearly.edition, placement: fixedPlacement } },
      { kind: "league", engine: crossed.engine, configuration: { edition: crossed.edition, placement: fixedPlacement } },
      { kind: "cup", engine: cup, configuration: { edition, placement } }
    ];
    const venues = ["A", "C", "E"].map(id => ({ id: stadiumFor(id), physicalId: "physical-" + stadiumFor(id) }));
    const input = { catalogVersion: "fixture", worldDate: "2027-08-08", policy, venues };
    const { competitionCalendarScheduler: schedule } = createWorkerSchedulingServices();
    const first = await schedule.handleSportingChange(scope, { key: "source-1", expectedRevision: 0, input, sources });
    const [legOne, legTwo] = cup.matches();
    expect(first.status).toBe("published");
    expect(first.plan.scheduled.find(row => row.fixture.matchId === legOne.id)).toMatchObject({
      date: "2027-08-11", fixture: { homeClubId: "E", awayClubId: "A", result: null }
    });
    expect(first.plan.pending).toContainEqual(expect.objectContaining({
      fixture: expect.objectContaining({ matchId: legTwo.id, homeClubId: "A", awayClubId: "E" }),
      diagnostic: expect.objectContaining({ code: "DEPENDENCY_PENDING" })
    }));
    expect((await schedule.query(scope, { year: 2027, clubId: "A" }))?.scheduled.map(row => row.fixture.editionId))
      .toEqual(["annual", "synthetic-continental"]);
    expect((await schedule.query(scope, { year: 2028, editionId: "cross-year" }))?.scheduled[0]?.date).toBe("2028-02-29");

    const postponed = await schedule.reschedule(scope, { key: "rain", expectedRevision: 1,
      match: { editionId: edition.id, matchId: legOne.id }, date: null, reason: "rain" });
    expect(postponed.plan.pending.map(row => [row.fixture.matchId, row.diagnostic.code])).toEqual([
      [legOne.id, "POSTPONED"], [legTwo.id, "DEPENDENCY_PENDING"]
    ]);
    expect(cup.champion()).toBeNull();

    const receipt = cupReceipt(legOne, "2027-08-16");
    cup.applyResult(receipt);
    expect(cup.applyResult(receipt)).toEqual([]);
    yearly.engine.applyResult({ ...scope, editionId: yearly.edition.id, fixtureId: "published-fixture", id: "annual-played",
      phaseId: "season", groupId: "table", status: "confirmed", date: "2027-08-10", home: "A", away: "B",
      homeGoals: 1, awayGoals: 0 });
    const refreshed = await schedule.handleSportingChange(scope, {
      key: "source-2", expectedRevision: 2, input: { ...input, worldDate: "2027-08-16" }, sources
    });
    expect(refreshed.status).toBe("published");
    expect(refreshed.plan.scheduled.filter(row => row.fixture.editionId === edition.id).map(row =>
      [row.fixture.matchId, row.fixture.plannedDate, row.date, row.fixture.result]))
      .toEqual([[legOne.id, "2027-08-10", "2027-08-16", { homeGoals: 2, awayGoals: 1 }],
        [legTwo.id, "2027-08-13", "2027-08-17", null]]);
    expect((await schedule.query(scope, { editionId: "cross-year" }))?.scheduled[0]?.date).toBe("2028-02-29");
    expect(cup.champion()).toBeNull();
    expect(cup.events().some(event => event.type === "cup.edition-completed")).toBe(false);
  });

  it("keeps a composed phase without fixtures until its two groups complete, using the actual league result dates", async () => {
    const groups: CompetitionPhase = {
      id: "groups", name: "Groups", format: "round_robin",
      groups: [
        { id: "G2", name: "Group 2", participantClubIds: ["C", "D"] },
        { id: "G1", name: "Group 1", participantClubIds: ["A", "B"] }
      ],
      roundRobin: { legsPerPairing: 1, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0, tiebreakers: ["wins"] }
    };
    const final = knockout(1);
    const edition = makeEdition("compound", [final, groups], "2027-08-10", "2027-08-19",
      [{ fromPhaseId: groups.id, toPhaseId: final.id, advancingEntrants: 2,
        selection: { kind: "group_winners", includeRunnersUp: false } }]);
    const entrantClubIds = ["A", "B", "C", "D"];
    const cup = new CupCompetitionEngine({ scope: { ...scope, editionId: edition.id, competitionId: edition.competitionId,
      rulesVersion: "sport-v1" }, edition, knownClubIds: new Set(entrantClubIds), seed: "fixture",
      participants: { status: "resolved", entrantClubIds, routeClubIds: [] },
      drawSources: { [final.id]: request => request.entrantClubIds } });
    const { competitionCalendarScheduler: schedule } = createWorkerSchedulingServices();
    const venues = entrantClubIds.map(id => ({ id: stadiumFor(id), physicalId: "physical-" + stadiumFor(id) }));
    const input = { policy, catalogVersion: "fixture", worldDate: "2027-08-08", venues };
    const sources: CalendarSportingSource[] = [{ kind: "cup_competition", engine: cup, configuration: { edition, placement } }];
    const first = await schedule.handleSportingChange(scope, { key: "initial", expectedRevision: 0, input, sources });
    expect(first.status).toBe("published");
    expect(first.plan.waitingPhases).toEqual([{ editionId: edition.id, phaseId: final.id, predecessorPhaseIds: [groups.id] }]);
    expect(first.plan.scheduled.every(entry => entry.fixture.phaseId === groups.id)).toBe(true);
    for (const [groupId, date] of [["G2", "2027-08-12"], ["G1", "2027-08-10"]] as const) {
      const [match] = cup.leagueMatches(groups.id, groupId);
      cup.applyLeagueResult({ ...scope, id: groupId, editionId: edition.id, fixtureId: match.id, status: "confirmed",
        date, groupId, phaseId: groups.id, home: match.home, away: match.away, homeGoals: 1, awayGoals: 0 });
      if (groupId === "G2") expect(fromCupCompetition(cup, { scope, edition, placement }).waitingPhases).toHaveLength(1);
    }
    const finished = await schedule.handleSportingChange(scope, {
      key: "open-final", expectedRevision: 1, input: { ...input, worldDate: "2027-08-12" }, sources
    });
    expect(finished.status).toBe("published");
    expect(finished.plan.waitingPhases).toEqual([]);
    expect(finished.plan.scheduled.filter(row => row.fixture.phaseId === final.id)).toEqual([
      expect.objectContaining({ date: "2027-08-13", fixture: expect.objectContaining({ status: "scheduled", notBefore: "2027-08-12" }) })
    ]);
    expect(finished.plan.scheduled.filter(row => row.fixture.status === "confirmed").map(row => row.date))
      .toEqual(["2027-08-10", "2027-08-12"]);
  });

  it("keeps the latest semifinal effective date as the next round floor in a composed cup", async () => {
    const phase = knockout(1);
    const edition = makeEdition("compound-knockout", [phase], "2027-08-10", "2027-08-19");
    const entrantClubIds = ["A", "B", "C", "D"];
    const cup = new CupCompetitionEngine({ scope: { ...scope, editionId: edition.id, competitionId: edition.competitionId,
      rulesVersion: "sport-v1" }, edition, knownClubIds: new Set(entrantClubIds), seed: "fixture",
      participants: { status: "resolved", entrantClubIds, routeClubIds: [] },
      drawSources: { [phase.id]: request => request.entrantClubIds } });
    const [first, second] = cup.cupMatches(phase.id);
    cup.applyCupResult(cupReceipt(first, "2027-08-16"));
    cup.applyCupResult(cupReceipt(second, "2027-08-15"));
    const [final] = cup.cupMatches(phase.id).filter(match => match.round === 2);
    expect(final.plannedDate).toBeNull();

    const { competitionCalendarScheduler: schedule } = createWorkerSchedulingServices();
    const result = await schedule.handleSportingChange(scope, { key: "knockout-final", expectedRevision: 0, input: {
      policy, catalogVersion: "fixture", worldDate: "2027-08-16",
      venues: entrantClubIds.map(id => ({ id: stadiumFor(id), physicalId: "physical-" + stadiumFor(id) }))
    }, sources: [{ kind: "cup_competition", engine: cup, configuration: { edition, placement } }] });
    expect(result.status).toBe("published");
    expect(await schedule.next(scope, final.homeClubId)).toMatchObject({
      date: "2027-08-17", fixture: { matchId: final.id, notBefore: "2027-08-16" }
    });
  });

  it("projects sporting results by effective day and preserves the entry dates selected by production code", async () => {
    expect(resolveSelectedWorldDate({ competitionSeason: "2027" })).toBe("2027-01-01");
    expect(resolveSelectedWorldDate({ competitionSeason: "2026/27", extraFields: { calendar_start_month: 7 } }))
      .toBe("2027-07-01");
    const { engine, edition } = leagueFixture("entry", "A", "B", "2027-03-10");
    engine.applyResult({ ...scope, editionId: edition.id, fixtureId: "published-fixture", id: "played",
      phaseId: "season", groupId: "table", status: "confirmed", date: "2027-03-11", home: "A", away: "B",
      homeGoals: 2, awayGoals: 1 });
    const { fixtures } = fromLeague(engine, { scope, edition, placement });
    const { competitionCalendarScheduler: calendar } = createWorkerSchedulingServices();
    await calendar.publish(scope, { key: "import", expectedRevision: 0, input: {
      scope, policy, catalogVersion: "fixture", worldDate: "2027-07-01", fixtures, venues: venuesOf(fixtures)
    } });
    expect((await calendar.query(scope, { period: { startDate: "2027-03-11", endDate: "2027-03-12" } }))?.scheduled[0])
      .toMatchObject({ date: "2027-03-11", fixture: {
        status: "confirmed", plannedDate: "2027-03-10", effectiveDate: "2027-03-11",
        result: { homeGoals: 2, awayGoals: 1 }
      } });
    expect(await calendar.next(scope, "A")).toBeNull();
  });
});

it("reconciles the 992 published tuples and profiles a one-fixture change on the same worker", async () => {
  const entries = fromFile().editions.map(entry => entry.definition);
  const expected = entries.flatMap(entry => entry.datedMatches!);
  const movable = expected.find(row => row.editionId.startsWith("br-") && row.date === "2027-01-27")!;
  const fixtures = entries.flatMap(({ edition, datedMatches }) => {
    const config: LeagueConfig = { ...scope, editionId: edition.id, rulesVersion: "catalog-fixture",
      phases: edition.phases, transitions: edition.transitions, fixtures: datedMatches,
      knownClubs: new Set(datedMatches!.flatMap(match => [match.home, match.away])) };
    return fromLeague(new LeagueEngine(config), {
      scope, edition, rulesVersion: config.rulesVersion, placement: match => ({
        ...placement(match),
        fixed: match.matchId !== movable.id,
        ...(match.matchId === movable.id ? { candidateDates: ["2027-01-27", "2027-01-28"] } : {})
      })
    }).fixtures;
  });
  const { competitionCalendarScheduler: calendar } = createWorkerSchedulingServices();
  const journeyStart = performance.now();
  const placed = await calendar.publish(scope, { key: "initial-992", expectedRevision: 0, input: {
    scope, catalogVersion: "official-2027-v1", worldDate: "2026-08-01", fixtures,
    policy: { ...policy, restDays: 2, searchBudget: 3_000 }, venues: venuesOf(fixtures)
  } });
  const initialMs = performance.now() - journeyStart;
  expect(placed.status).toBe("published");
  expect(placed.plan.pending).toEqual([]);
  const actual = placed.plan.scheduled.map(({ fixture, date }) =>
    JSON.stringify([fixture.editionId, fixture.phaseId, fixture.matchId, fixture.homeClubId, fixture.awayClubId, date])).sort();
  expect(actual).toEqual(expected.map(match =>
    JSON.stringify([match.editionId, match.phaseId, match.id, match.home, match.away, match.date])).sort());
  expect(new Set(placed.plan.scheduled.map(({ fixture }) => fixture.matchId)).size).toBe(992);
  const byYear = await Promise.all([2026, 2027, 2028].map(year => calendar.query(scope, { year })));
  expect(byYear.map(view => view?.scheduled.length)).toEqual([126, 695, 171]);
  expect((await calendar.query(scope, { editionId: entries[0]!.edition.id }))?.scheduled.length).toBe(306);
  const before = new Map(placed.plan.scheduled.map(entry => [calendarMatchKey(entry.fixture), entry.date]));
  const startChange = performance.now();
  const moved = await calendar.reschedule(scope, { key: "small-reschedule", expectedRevision: 1,
    match: { editionId: movable.editionId, matchId: movable.id }, date: "2027-01-28", reason: "controlled test change" });
  const rescheduleMs = performance.now() - startChange;
  expect(moved.status).toBe("published");
  expect(moved.plan.scheduled).toHaveLength(992);
  expect(moved.plan.scheduled.filter(entry => entry.date !== before.get(calendarMatchKey(entry.fixture))).map(entry =>
    [entry.fixture.matchId, entry.fixture.plannedDate, entry.date]))
    .toEqual([[movable.id, "2027-01-27", "2027-01-28"]]);
  expect(moved.changes).toHaveLength(1);
  console.info(JSON.stringify({ calendarFixtureCount: 992, initialPublicationMs: initialMs, singleRescheduleMs: rescheduleMs,
    coldScope: true, includesCAS: true, syntheticVenuesAndRest: true }));
});

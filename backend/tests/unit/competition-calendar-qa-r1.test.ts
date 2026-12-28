import { expect, it } from "vitest";
import { fromCup } from "../../src/modules/competition-catalog/application/calendar-sources.js";
import { calendarMatchKey, type CalendarFixture, type CalendarInput } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { planCompetitionCalendar } from "../../src/modules/competition-catalog/domain/calendar/planner.js";
import { CupEngine, type CupMatch } from "../../src/modules/competition-catalog/domain/cup/cup-engine.js";
import { LeagueEngine } from "../../src/modules/competition-catalog/domain/league/league-engine.js";
import type { CompetitionEdition, EvidenceClaim } from "../../src/modules/competition-catalog/domain/model.js";
import { createWorkerSchedulingServices } from "../../src/shared/composition.js";
import { createCompetitionCalendarScheduler } from "../../src/workers/scheduler/competition-calendar.js";

const scope = { accountId: "qa-r1-account", saveId: "qa-r1-save" };
const policy: CalendarInput["policy"] = {
  version: "qa-r1-v1", source: "política sintética do QA", restDays: 0, allowPartial: true, searchBudget: 10_000
};

function calendar(worldDate: string, fixtures: CalendarInput["fixtures"]): CalendarInput {
  return {
    scope, catalogVersion: "qa-r1", worldDate, policy, fixtures,
    venues: [...new Set(fixtures.map(row => row.venueId!))].map(id => ({ id, physicalId: id }))
  };
}

function fixture(matchId: string, homeClubId: string, days: string[], fixed = false): CalendarFixture {
  return {
    editionId: "qa-r1-cross-year", competitionId: "qa-r1-league", matchId, phaseId: "league",
    round: 1, leg: 1, homeClubId, awayClubId: `${matchId}-visitor`, venueId: `${matchId}-venue`,
    window: { startDate: days[0]!, endDate: days.at(-1)! }, candidateDates: days,
    plannedDate: days[0]!, status: "scheduled", fixed
  };
}

const approved = <T>(value: T): EvidenceClaim<T> => ({
  status: "approved", value, decisionRef: "qa-r1", rationale: "fixture explícito de QA"
});

function directCup(minimumResultDate?: string) {
  const phase: CompetitionEdition["phases"][number] = {
    id: "knockout", name: "Copa sintética", format: "knockout", groups: [],
    knockout: { legsPerTie: 1, extraTime: approved(false), penalties: approved(false), awayGoals: approved(false) }
  };
  const period = { startDate: "2027-12-01", endDate: "2027-12-31" };
  const edition: CompetitionEdition = {
    id: "qa-r1-cup-2027", competitionId: "qa-r1-cup", seasonLabel: "2027", format: "knockout",
    phases: [phase], transitions: [], participantRoutes: [], qualifications: [], promotionRelegation: [],
    calendar: {
      kind: "annual", startYear: 2027, endYear: 2027, officialStart: approved(period.startDate),
      officialEnd: approved(period.endDate), phasePeriods: approved([{ phaseId: phase.id, period }]),
      transferWindows: approved([])
    },
    discipline: { yellowCardsForSuspension: 3, redCardSuspensionMatches: 1,
      secondYellowDismissalSuspensionMatches: 1, suspensionCompetitionScope: "same_competition",
      secondYellowDismissalCountsTowardAggregate: false, secondYellowDismissalPreservesPriorBalance: true,
      directRedPreservesPriorYellowBalance: true, resetYellowCountWhenThresholdReached: true,
      resetAtEditionStart: true, resetAtPhaseChange: false, approvedBy: "D01" },
    substitutions: { status: "unknown", reason: "fixture explícito de QA" }, sources: []
  };
  const clubs = ["A", "B", "C", "D"];
  const engine = new CupEngine({
    scope: { ...scope, editionId: edition.id, competitionId: edition.competitionId, rulesVersion: "qa-r1-cup-rules" },
    phase, entrantClubIds: clubs, knownClubIds: new Set(clubs), seed: "qa-r1", drawSource: () => clubs, minimumResultDate
  });
  return {
    engine, edition, fromSport: () => fromCup(engine,
      { scope, edition, placement: row => ({ venueId: `arena-${row.homeClubId}` }) })
  };
}

function scopedLeague(template: CompetitionEdition, provenance: typeof scope, date: string) {
  const home = "league-home", away = "league-away";
  const phase: CompetitionEdition["phases"][number] = {
    id: "league", name: "Liga sintética", format: "round_robin",
    groups: [{ id: "table", name: "Tabela", participantClubIds: [home, away] }],
    roundRobin: { legsPerPairing: 1, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0, tiebreakers: ["wins"] }
  };
  const edition: CompetitionEdition = {
    ...template, id: "qa-r1-composed-league", competitionId: "qa-r1-composed-competition", format: "round_robin",
    calendar: { ...template.calendar, phasePeriods: approved([{ phaseId: phase.id,
      period: { startDate: "2027-12-01", endDate: "2027-12-31" } }]) }, phases: [phase]
  };
  const engine = new LeagueEngine({
    ...provenance, editionId: edition.id, phases: edition.phases, knownClubs: new Set([home, away]),
    rulesVersion: "qa-r1-league-rules",
    fixtures: [{ id: "league-match", editionId: edition.id, phaseId: phase.id, groupId: "table", round: 1, date, home, away }]
  });
  return { kind: "league" as const, engine, configuration: { edition,
    placement: () => ({ venueId: "league-venue", fixed: true }) } };
}

function result(match: CupMatch, date: string) {
  return {
    ...scope, competitionId: match.competitionId, editionId: match.editionId, rulesVersion: match.rulesVersion,
    id: `result-${match.id}`, phaseId: match.phaseId, tieId: match.tieId, matchId: match.id, leg: match.leg,
    homeClubId: match.homeClubId, awayClubId: match.awayClubId, date, regulation: { homeGoals: 2, awayGoals: 1 }
  };
}

it("QA-027-06 — does not publish a retained unplayed fixture before the new world date", async () => {
  const worker = createCompetitionCalendarScheduler();
  const old = fixture("OLD", "shared-club", ["2027-12-30", "2028-01-01", "2028-01-02", "2028-01-03"]);
  const good = fixture("GOOD", "independent-club", ["2028-01-04"]);
  const first = await worker.publish(scope, {
    key: "before-year-boundary", expectedRevision: 0, input: calendar("2027-12-01", [old, good])
  });
  expect(first.status).toBe("published");
  expect(first.plan.scheduled.map(row => [row.fixture.matchId, row.date])).toEqual([
    ["OLD", "2027-12-30"], ["GOOD", "2028-01-04"]
  ]);
  const before = await worker.snapshot(scope);
  const fixed = [fixture("X", "shared-club", ["2028-01-02"], true), fixture("Y", "shared-club", ["2028-01-02"], true)];
  const proposal = await worker.publish(scope, {
    key: "world-past-old-fixture", expectedRevision: first.revision,
    input: calendar("2028-01-01", [old, good, ...fixed])
  });
  const observed = proposal.plan.scheduled.map(row => [row.fixture.matchId, row.date, row.retained ?? false]);
  expect(proposal.status, `publicação civil observada: ${JSON.stringify(observed)}`).toBe("rejected");
  expect(proposal.revision).toBe(first.revision);
  expect(proposal.plan.diagnostics).toContainEqual(expect.objectContaining({ code: "FIXED_CONFLICT" }));
  expect(proposal.plan.diagnostics).toContainEqual(expect.objectContaining({
    code: "INVALID_INPUT", detail: "retained-appointment-precedes-world-date-or-sporting-floor",
    matchKeys: [calendarMatchKey(old)]
  }));
  expect(await worker.snapshot(scope)).toEqual(before);
});

it("QA-027-07A — exports the direct cup round floor with no provider and chooses no date before it", () => {
  const { engine, fromSport } = directCup();
  const semifinalists = engine.matches();
  expect(semifinalists).toHaveLength(2);
  expect(fromSport().fixtures.every(row => row.round === 1)).toBe(true);
  engine.applyResult(result(semifinalists[0]!, "2027-12-20"));
  expect(fromSport().fixtures).toHaveLength(2);
  engine.applyResult(result(semifinalists[1]!, "2027-12-18"));
  const final = engine.matches().find(match => match.round === 2)!;
  expect(final).toMatchObject({ status: "scheduled", plannedDate: null, effectiveDate: null });
  const before = engine.events();
  expect(() => engine.applyResult(result(final, "2027-12-19"))).toThrow("CUP_RESULT_BEFORE_PHASE_MINIMUM_DATE");
  expect(engine.events()).toEqual(before);
  const finalFixture = fromSport().fixtures.find(row => row.matchId === final.id)!;
  const isolated = planCompetitionCalendar(calendar("2027-12-01", [finalFixture]));
  const assigned = isolated.scheduled.find(row => row.fixture.matchId === final.id);
  expect({ floor: finalFixture.notBefore ?? null, assigned: assigned?.date ?? null }).toEqual({
    floor: "2027-12-20", assigned: "2027-12-20"
  });

  const initialRound = directCup("2027-12-09");
  const opener = initialRound.engine.matches()[0]!;
  expect(() => initialRound.engine.applyResult(result(opener, "2027-12-08")))
    .toThrow("CUP_RESULT_BEFORE_PHASE_MINIMUM_DATE");
  const firstRound = initialRound.fromSport().fixtures;
  expect(planCompetitionCalendar(calendar("2027-12-01", firstRound)).scheduled.map(row => [row.fixture.notBefore, row.date]))
    .toEqual([["2027-12-09", "2027-12-09"], ["2027-12-09", "2027-12-09"]]);
});

it("QA-027-07B — rejects later sporting results in an older calendar snapshot without rewriting it", async () => {
  const { engine, fromSport } = directCup();
  const worker = createCompetitionCalendarScheduler();
  const first = await worker.publish(scope, {
    key: "world-december-first", expectedRevision: 0, input: calendar("2027-12-01", fromSport().fixtures)
  });
  expect(first.status).toBe("published");
  const before = await worker.snapshot(scope);
  for (const match of engine.matches()) engine.applyResult(result(match, "2027-12-20"));
  const fresh = fromSport().fixtures;
  const proposal = await worker.publish(scope, {
    key: "future-results", expectedRevision: first.revision, input: calendar("2027-12-01", fresh)
  });
  const observed = proposal.plan.scheduled.map(row => [row.fixture.round, row.fixture.status, row.date]);
  expect(proposal.status, `publicação civil observada: ${JSON.stringify(observed)}`).toBe("rejected");
  expect(proposal.revision).toBe(first.revision);
  const diagnostics = proposal.plan.diagnostics.filter(issue =>
    issue.code === "INVALID_INPUT" && issue.detail === "effective-date-after-world-date");
  expect(diagnostics.flatMap(issue => issue.matchKeys).sort()).toEqual(fresh.filter(row => row.status === "confirmed")
    .map(calendarMatchKey).sort());
  expect(await worker.snapshot(scope)).toEqual(before);

  const consistent = await worker.publish(scope, {
    key: "results-with-matching-world", expectedRevision: first.revision, input: calendar("2027-12-20", fresh)
  });
  expect(consistent.status).toBe("published");
  expect(consistent.plan.scheduled.map(row => [row.fixture.round, row.fixture.status, row.date])).toEqual([
    [1, "confirmed", "2027-12-20"], [1, "confirmed", "2027-12-20"], [2, "scheduled", "2027-12-21"]
  ]);
});

it("CAL-18 — the sporting change handler publishes two real motors together and rejects a foreign source atomically", async () => {
  const { competitionCalendarScheduler: worker } = createWorkerSchedulingServices();
  const cup = directCup();
  const league = scopedLeague(cup.edition, scope, "2027-12-05");
  const foreign = scopedLeague(cup.edition, { ...scope, saveId: "foreign-composed-save" }, "2027-12-07");
  const cupSource = { kind: "cup" as const, engine: cup.engine,
    configuration: { edition: cup.edition, placement: () => ({ venueId: "cup-venue" }) } };
  const input = {
    catalogVersion: "qa-composed-sports", worldDate: "2027-12-01", policy,
    venues: ["league-venue", "cup-venue"].map(id => ({ id, physicalId: id }))
  };
  const sourceBefore = { cup: cup.engine.events(), league: league.engine.matches("league", "table") };
  const first = await worker.handleSportingChange(scope, {
    key: "sporting-change", expectedRevision: 0, input, sources: [league, cupSource]
  });
  expect(first.status).toBe("published");
  const queried = await worker.query(scope, { year: 2027 });
  expect(queried?.revision).toBe(1);
  expect(queried?.scheduled.filter(row => row.fixture.editionId === cup.edition.id).map(row => row.fixture.matchId).sort())
    .toEqual(cup.engine.matches().map(row => row.id).sort());
  expect(queried?.scheduled.find(row => row.fixture.matchId === "league-match")).toMatchObject({
    date: "2027-12-05", fixture: { homeClubId: "league-home", awayClubId: "league-away", result: null }
  });
  const before = await worker.snapshot(scope);
  const second = { key: "next-sporting-change", expectedRevision: first.revision, input: { ...input, worldDate: "2027-12-02" } };
  await expect(worker.handleSportingChange(scope, { ...second, sources: [cupSource, foreign] }))
    .rejects.toThrow("CALENDAR_SPORTING_SOURCE_SCOPE_MISMATCH");
  expect(await worker.snapshot(scope)).toEqual(before);
  expect(await worker.query({ ...scope, saveId: "foreign-composed-save" })).toBeNull();
  const retried = await worker.handleSportingChange(scope, { ...second, sources: [cupSource, league] });
  expect(retried).toMatchObject({ status: "published", revision: 2 });
  expect(await worker.query(scope, { editionId: league.configuration.edition.id })).toMatchObject({
    revision: 2, scheduled: [expect.objectContaining({ date: "2027-12-05" })]
  });
  expect(cup.engine.events()).toEqual(sourceBefore.cup);
  expect(league.engine.matches("league", "table")).toEqual(sourceBefore.league);
});

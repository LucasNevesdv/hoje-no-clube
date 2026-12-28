import { describe, expect, it } from "vitest";
import type { CompetitionEdition, CompetitionPhase, EvidenceClaim } from "../../src/modules/competition-catalog/domain/model.js";
import { CupCompetitionEngine } from "../../src/modules/competition-catalog/domain/cup/competition-engine.js";
import type { CupMatchResult, CupFixtureScheduleRequest } from "../../src/modules/competition-catalog/domain/cup/cup-engine.js";
import type { CupDrawRequest } from "../../src/modules/competition-catalog/domain/cup/bracket.js";
import type { LeagueResult } from "../../src/modules/competition-catalog/domain/league/league-engine.js";

const claim = <T>(value: T): EvidenceClaim<T> => ({ status: "approved", value,
  decisionRef: "fixture-test-policy", rationale: "explicit test input" });

const groupPhase: CompetitionPhase = {
  id: "group-stage", name: "Grupos", format: "round_robin",
  groups: [
    { id: "group-a", name: "Grupo A", participantClubIds: ["A1", "A2", "A3"] },
    { id: "group-b", name: "Grupo B", participantClubIds: ["B1", "B2", "B3"] }
  ],
  roundRobin: { legsPerPairing: 1, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0,
    tiebreakers: ["goal_difference", "goals_for"] }
};
const cupPhase: CompetitionPhase = {
  id: "knockout-stage", name: "Semifinais e final", format: "knockout", groups: [],
  knockout: { legsPerTie: 1, extraTime: claim(false), penalties: claim(false), awayGoals: claim(false) }
};

function edition(phases: CompetitionPhase[] = [cupPhase, groupPhase]): CompetitionEdition {
  return {
    id: "cup-edition-2027", competitionId: "cup-x", seasonLabel: "2027",
    calendar: { kind: "annual", startYear: 2027, endYear: 2027,
      officialStart: { status: "unknown", reason: "test" }, officialEnd: { status: "unknown", reason: "test" },
      transferWindows: { status: "unknown", reason: "test" }, phasePeriods: { status: "unknown", reason: "test" } },
    participantRoutes: [], format: "mixed", phases,
    transitions: [{ fromPhaseId: "group-stage", toPhaseId: "knockout-stage", advancingEntrants: 4,
      selection: { kind: "group_winners", includeRunnersUp: true } }],
    qualifications: [], promotionRelegation: [],
    discipline: { yellowCardsForSuspension: 3, redCardSuspensionMatches: 1,
      secondYellowDismissalSuspensionMatches: 1, suspensionCompetitionScope: "same_competition",
      secondYellowDismissalCountsTowardAggregate: false, secondYellowDismissalPreservesPriorBalance: true,
      directRedPreservesPriorYellowBalance: true, resetYellowCountWhenThresholdReached: true,
      resetAtEditionStart: true, resetAtPhaseChange: false, approvedBy: "D01" },
    substitutions: { status: "unknown", reason: "test" }, sources: []
  };
}

const scope = { accountId: "account-1", saveId: "save-1", competitionId: "cup-x",
  editionId: "cup-edition-2027", rulesVersion: "rules-1" };
const entrants = ["A1", "A2", "A3", "B1", "B2", "B3"];
const config = () => ({ scope, edition: edition(), knownClubIds: new Set(entrants),
  participants: { status: "resolved" as const, entrantClubIds: entrants,
    routeClubIds: [{ routeId: "national", clubIds: entrants }] },
  seed: "seed-2027", drawSources: { "knockout-stage": (request: CupDrawRequest) => request.entrantClubIds },
  fixtureSchedule: (request: CupFixtureScheduleRequest) => request.phaseId !== "knockout-stage" ? null
    : request.round === 2 ? "2027-06-29" : request.position === 0 ? "2027-06-01" : "2027-06-02" });

function playGroupStage(engine: CupCompetitionEngine, reverseIndependentOrder = false): number {
  let played = 0;
  const rank = new Map([["A1", 1], ["A2", 2], ["A3", 3], ["B1", 1], ["B2", 2], ["B3", 3]]);
  const groupIds = reverseIndependentOrder ? ["group-b", "group-a"] : ["group-a", "group-b"];
  for (const groupId of groupIds) {
    const matches = engine.leagueMatches("group-stage", groupId);
    if (reverseIndependentOrder) matches.reverse();
    for (const match of matches) {
      const homeBetter = rank.get(match.home)! < rank.get(match.away)!;
      const result = {
        accountId: scope.accountId, saveId: scope.saveId, editionId: scope.editionId,
        rulesVersion: scope.rulesVersion, id: `league-result-${match.id}`, phaseId: match.phaseId,
        groupId: match.groupId, fixtureId: match.id, status: "confirmed" as const,
        date: `2027-05-${String(match.round).padStart(2, "0")}`, home: match.home, away: match.away,
        homeGoals: homeBetter ? 2 : 0, awayGoals: homeBetter ? 0 : 2
      };
      engine.applyLeagueResult(result);
      played++;
    }
  }
  return played;
}

function cupResult(match: ReturnType<CupCompetitionEngine["cupMatches"]>[number], id: string,
  date: string): CupMatchResult {
  return { accountId: match.accountId, saveId: match.saveId, competitionId: match.competitionId,
    editionId: match.editionId, rulesVersion: match.rulesVersion, phaseId: match.phaseId,
    tieId: match.tieId, matchId: match.id, leg: match.leg, homeClubId: match.homeClubId,
    awayClubId: match.awayClubId, id, date, regulation: { homeGoals: 1, awayGoals: 0 } };
}

function fourClubLeagueEngine(): CupCompetitionEngine {
  const clubs = ["A", "B", "C", "D"];
  const phase: CompetitionPhase = { ...groupPhase, id: "league-only", groups: [
    { id: "group-abcd", name: "Grupo único", participantClubIds: clubs }
  ] };
  const leagueEdition = edition([phase]);
  leagueEdition.transitions = [];
  return new CupCompetitionEngine({ ...config(), edition: leagueEdition,
    knownClubIds: new Set(clubs), participants: { status: "resolved", entrantClubIds: clubs,
      routeClubIds: [{ routeId: "test", clubIds: clubs }] }, fixtureSchedule: undefined });
}

function leagueResultFor(match: ReturnType<CupCompetitionEngine["leagueMatches"]>[number], id: string): LeagueResult {
  const rank = new Map([["A", 1], ["B", 2], ["C", 3], ["D", 4]]);
  const homeBetter = rank.get(match.home)! < rank.get(match.away)!;
  return { accountId: scope.accountId, saveId: scope.saveId, editionId: scope.editionId,
    id, phaseId: match.phaseId, groupId: match.groupId, fixtureId: match.id, status: "confirmed",
    date: `2027-05-${String(match.round).padStart(2, "0")}`, home: match.home, away: match.away,
    homeGoals: homeBetter ? 3 : 0, awayGoals: homeBetter ? 0 : 3,
    homeYellowCards: 1, awayYellowCards: 0, homeFairPlay: 2, awayFairPlay: 0 };
}

describe("CupCompetitionEngine composed phase graph", () => {
  it("treats reordered league receipt properties as the same replay, including after phase completion", () => {
    const engine = fourClubLeagueEngine();
    const receipts = engine.leagueMatches("league-only", "group-abcd")
      .map(match => leagueResultFor(match, `league-${match.id}`));
    const first = receipts[0]!;
    for (const receipt of receipts) engine.applyLeagueResult(receipt);
    expect(engine.status("league-only")).toBe("completed");

    // LeagueResult has flat typed score fields. Nested JSON metadata is outside the
    // contract, so its key order must not affect replay identity.
    const withNestedScoreMetadata = { ...first,
      score: { values: { home: first.homeGoals, away: first.awayGoals } } } as LeagueResult & {
        score: { values: Record<string, number> }
      };
    const reorderedNestedValues = Object.fromEntries(
      Object.entries(withNestedScoreMetadata.score.values).reverse());
    const reordered = { ...Object.fromEntries(Object.entries(withNestedScoreMetadata).reverse()),
      score: { values: reorderedNestedValues } } as unknown as LeagueResult;

    expect(engine.applyLeagueResult(reordered)).toEqual([]);
    expect(() => engine.applyLeagueResult({ ...reordered, homeGoals: first.homeGoals + 1 }))
      .toThrow("LEAGUE_EVENT_CONFLICT");
  });

  it("runs groups before the knockout even when phases are declared in reverse order", () => {
    const engine = new CupCompetitionEngine(config());
    expect(engine.activePhaseIds()).toEqual(["group-stage"]);
    expect(engine.status("knockout-stage")).toBe("waiting");
    expect(playGroupStage(engine)).toBe(6);
    expect(engine.status("group-stage")).toBe("completed");
    expect(engine.status("knockout-stage")).toBe("running");
    expect(engine.cupMatches("knockout-stage")).toHaveLength(2);
  });

  it("enforces the league completion date on knockout results and retries atomically", () => {
    const engine = new CupCompetitionEngine({ ...config(), fixtureSchedule: undefined });
    playGroupStage(engine);
    const opened = engine.events().filter(event => event.type === "competition.phase-opened" &&
      event.phaseId === "knockout-stage")[0];
    expect(opened?.type === "competition.phase-opened" ? opened.minimumDate : null).toBe("2027-05-03");
    const semifinal = engine.cupMatches("knockout-stage")[0]!;
    const before = engine.events();
    const early = cupResult(semifinal, "league-to-cup-retry", "2027-05-02");
    expect(() => engine.applyCupResult(early)).toThrow("CUP_RESULT_BEFORE_PHASE_MINIMUM_DATE");
    expect(engine.events()).toEqual(before);
    expect(engine.cupMatches("knockout-stage")[0]).toEqual(semifinal);
    const valid = { ...early, date: "2027-05-04" };
    expect(engine.applyCupResult(valid).some(event => event.type === "cup.match-result-confirmed")).toBe(true);
  });

  it("waits for both semifinals, emits one cup title, and never emits a league title", () => {
    const engine = new CupCompetitionEngine(config());
    const groupMatchCount = playGroupStage(engine);
    let cupMatchCount = 0;
    const firstSemifinal = engine.cupMatches("knockout-stage")[0]!;
    engine.applyCupResult(cupResult(firstSemifinal, "cup-result-s1", "2027-06-01"));
    cupMatchCount++;
    expect(engine.cupMatches("knockout-stage")).toHaveLength(1);
    expect(engine.cupChampion("knockout-stage")).toBeNull();

    const secondSemifinal = engine.cupMatches("knockout-stage")[0]!;
    engine.applyCupResult(cupResult(secondSemifinal, "cup-result-s2", "2027-06-02"));
    cupMatchCount++;
    expect(engine.cupMatches("knockout-stage")).toHaveLength(1);
    expect(engine.cupMatches("knockout-stage")[0]?.round).toBe(2);

    const final = engine.cupMatches("knockout-stage")[0]!;
    expect(final.plannedDate).toBe("2027-06-29");
    const result = cupResult(final, "cup-result-final", "2027-07-02");
    const emitted = engine.applyCupResult(result);
    cupMatchCount++;
    expect(engine.cupChampion("knockout-stage")).toBe(final.homeClubId);
    expect(groupMatchCount + cupMatchCount).toBe(9);
    expect(emitted.filter(event => event.type === "cup.edition-completed")).toHaveLength(1);
    const titleEvent = emitted.filter(event => event.type === "cup.edition-completed")[0];
    expect(titleEvent?.type === "cup.edition-completed" ? titleEvent.effectiveDate : null).toBe("2027-07-02");
    expect(engine.events().filter(event => event.type === "league.edition-completed")).toHaveLength(0);
    const beforeReplay = engine.events();
    expect(beforeReplay.filter(event => event.type === "cup.edition-completed")).toHaveLength(1);
    expect(beforeReplay.filter(event => event.type === "competition.phase-opened")).toHaveLength(2);
    expect(beforeReplay.filter(event => event.type === "competition.phase-completed")).toHaveLength(2);
    for (let index = 0; index < 100; index++) expect(engine.applyCupResult(result)).toEqual([]);
    expect(engine.events()).toEqual(beforeReplay);
  });

  it("keeps final standings and canonical events stable when independent results arrive reversed", () => {
    const forward = new CupCompetitionEngine(config());
    const reversed = new CupCompetitionEngine(config());
    playGroupStage(forward);
    playGroupStage(reversed, true);
    const forwardSemis = forward.cupMatches("knockout-stage");
    const reversedSemis = reversed.cupMatches("knockout-stage");
    for (const match of forwardSemis) {
      forward.applyCupResult(cupResult(match, `semi-${match.position}`, `2027-06-${String(10 + match.position).padStart(2, "0")}`));
    }
    for (const match of [...reversedSemis].reverse()) {
      reversed.applyCupResult(cupResult(match, `semi-${match.position}`, `2027-06-${String(10 + match.position).padStart(2, "0")}`));
    }
    const forwardFinal = forward.cupMatches("knockout-stage")[0]!;
    const reverseFinal = reversed.cupMatches("knockout-stage")[0]!;
    forward.applyCupResult(cupResult(forwardFinal, "order-independent-final", "2027-07-02"));
    reversed.applyCupResult(cupResult(reverseFinal, "order-independent-final", "2027-07-02"));
    expect(forward.leagueStandings("group-stage", "group-a")).toEqual(reversed.leagueStandings("group-stage", "group-a"));
    expect(forward.leagueStandings("group-stage", "group-b")).toEqual(reversed.leagueStandings("group-stage", "group-b"));
    expect(forward.status("group-stage")).toBe(reversed.status("group-stage"));
    expect(forward.status("knockout-stage")).toBe(reversed.status("knockout-stage"));
    expect(forward.cupChampion("knockout-stage")).toBe(reversed.cupChampion("knockout-stage"));
    expect(forward.events().map(event => JSON.stringify(event)).sort())
      .toEqual(reversed.events().map(event => JSON.stringify(event)).sort());
  });

  it("does not open a dependent phase if the predecessor returns duplicate entrants", () => {
    const broken = edition([groupPhase, { ...cupPhase, id: "knockout-stage" }]);
    broken.transitions = [{ fromPhaseId: "group-stage", toPhaseId: "knockout-stage", advancingEntrants: 4,
      selection: { kind: "group_winners", includeRunnersUp: false } }];
    const engine = new CupCompetitionEngine({ ...config(), edition: broken });
    expect(() => playGroupStage(engine)).toThrow("CUP_TRANSITION_PARTICIPANT_COUNT_MISMATCH");
    expect(engine.status("group-stage")).toBe("running");
    expect(engine.status("knockout-stage")).toBe("waiting");
  });

  it("resolves table positions and waits for every parallel predecessor before opening a later phase", () => {
    const phaseGroup: CompetitionPhase = { ...groupPhase, id: "league-root", groups: [
      { id: "all-clubs", name: "Classificação geral", participantClubIds: ["A", "B", "C", "D"] }
    ] };
    const pathA: CompetitionPhase = { ...cupPhase, id: "path-a" };
    const pathB: CompetitionPhase = { ...cupPhase, id: "path-b" };
    const final: CompetitionPhase = { ...cupPhase, id: "final" };
    const sourceEdition = edition([final, pathB, phaseGroup, pathA]);
    sourceEdition.phases[0] = { ...final };
    sourceEdition.transitions = [
      { fromPhaseId: "league-root", toPhaseId: "path-a", advancingEntrants: 2,
        selection: { kind: "table_positions", positions: [1, 2] } },
      { fromPhaseId: "league-root", toPhaseId: "path-b", advancingEntrants: 2,
        selection: { kind: "table_positions", positions: [3, 4] } },
      { fromPhaseId: "path-a", toPhaseId: "final", advancingEntrants: 1,
        selection: { kind: "phase_winners" } },
      { fromPhaseId: "path-b", toPhaseId: "final", advancingEntrants: 1,
        selection: { kind: "phase_winners" } }
    ];
    const allClubs = ["A", "B", "C", "D"];
    const engine = new CupCompetitionEngine({ ...config(), edition: sourceEdition,
      knownClubIds: new Set(allClubs), participants: { status: "resolved", entrantClubIds: allClubs,
        routeClubIds: [{ routeId: "test", clubIds: allClubs }] },
      drawSources: { "path-a": (request: CupDrawRequest) => request.entrantClubIds,
        "path-b": (request: CupDrawRequest) => request.entrantClubIds,
        final: (request: CupDrawRequest) => request.entrantClubIds } });
    const rank = new Map([["A", 1], ["B", 2], ["C", 3], ["D", 4]]);
    for (const match of engine.leagueMatches("league-root", "all-clubs")) {
      const homeBetter = rank.get(match.home)! < rank.get(match.away)!;
      engine.applyLeagueResult({ accountId: scope.accountId, saveId: scope.saveId, editionId: scope.editionId,
        id: `root-result-${match.id}`, phaseId: match.phaseId,
        groupId: match.groupId, fixtureId: match.id, status: "confirmed",
        date: `2027-05-${String(match.round).padStart(2, "0")}`, home: match.home, away: match.away,
        homeGoals: homeBetter ? 2 : 0, awayGoals: homeBetter ? 0 : 2 });
    }
    expect(engine.status("path-a")).toBe("running");
    expect(engine.status("path-b")).toBe("running");
    expect(engine.status("final")).toBe("waiting");
    const aMatch = engine.cupMatches("path-a")[0]!;
    engine.applyCupResult(cupResult(aMatch, "path-a-result", "2027-06-05"));
    expect(engine.status("final")).toBe("waiting");
    const bMatch = engine.cupMatches("path-b")[0]!;
    const opened = engine.applyCupResult(cupResult(bMatch, "path-b-result", "2027-06-06"));
    expect(engine.status("final")).toBe("running");
    const finalOpened = opened.filter(event => event.type === "competition.phase-opened" && event.phaseId === "final")[0];
    expect(finalOpened?.type === "competition.phase-opened" ? finalOpened.minimumDate : null).toBe("2027-06-06");
    const finalMatch = engine.cupMatches("final")[0]!;
    const before = engine.events();
    const early = cupResult(finalMatch, "multi-parent-final-retry", "2027-06-05");
    expect(() => engine.applyCupResult(early)).toThrow("CUP_RESULT_BEFORE_PHASE_MINIMUM_DATE");
    expect(engine.events()).toEqual(before);
    expect(engine.cupMatches("final")[0]).toEqual(finalMatch);
    const completed = engine.applyCupResult({ ...early, date: "2027-06-07" });
    expect(completed.filter(event => event.type === "cup.edition-completed")).toHaveLength(1);
    expect(completed.find(event => event.type === "cup.edition-completed")?.effectiveDate).toBe("2027-06-07");
  });

  it("routes both semifinalists from explicit phase_finishers without selecting a replacement", () => {
    const clubs = Array.from({ length: 8 }, (_, index) => `K${index + 1}`);
    const source: CompetitionPhase = { ...cupPhase, id: "source-cup" };
    const target: CompetitionPhase = { ...cupPhase, id: "next-cup" };
    const sourceEdition = edition([target, source]);
    sourceEdition.transitions = [{ fromPhaseId: "source-cup", toPhaseId: "next-cup", advancingEntrants: 2,
      selection: { kind: "phase_finishers", finishes: ["semifinalist", "semifinalist"] } }];
    const engine = new CupCompetitionEngine({ ...config(), edition: sourceEdition,
      knownClubIds: new Set(clubs), participants: { status: "resolved", entrantClubIds: clubs,
        routeClubIds: [{ routeId: "test", clubIds: clubs }] },
      fixtureSchedule: undefined,
      drawSources: { "source-cup": (request: CupDrawRequest) => request.entrantClubIds,
        "next-cup": (request: CupDrawRequest) => request.entrantClubIds } });
    let id = 0;
    while (!engine.cupChampion("source-cup")) {
      for (const match of engine.cupMatches("source-cup")) {
        engine.applyCupResult(cupResult(match, `source-result-${id++}`, `2027-06-${String(match.round).padStart(2, "0")}`));
      }
    }
    expect(engine.status("next-cup")).toBe("running");
    expect(engine.cupMatches("next-cup")).toHaveLength(1);
    const opened = engine.events().filter(event => event.type === "competition.phase-opened" && event.phaseId === "next-cup")[0];
    expect(opened?.type === "competition.phase-opened" ? opened.entrants : []).toHaveLength(2);
    expect(new Set(opened?.type === "competition.phase-opened" ? opened.entrants : []).size).toBe(2);
  });

  it("fails early when two terminal placement phases could both claim the edition title", () => {
    const medals: CompetitionPhase = { ...groupPhase, id: "placement-table", groups: [
      { id: "overall", name: "Tabela", participantClubIds: ["A", "B", "C", "D"] }
    ] };
    const gold: CompetitionPhase = { ...cupPhase, id: "gold-final" };
    const bronze: CompetitionPhase = { ...cupPhase, id: "bronze-final" };
    const medalEdition = edition([gold, bronze, medals]);
    medalEdition.transitions = [
      { fromPhaseId: "placement-table", toPhaseId: "gold-final", advancingEntrants: 2,
        selection: { kind: "table_positions", positions: [1, 2] } },
      { fromPhaseId: "placement-table", toPhaseId: "bronze-final", advancingEntrants: 2,
        selection: { kind: "table_positions", positions: [3, 4] } }
    ];
    expect(() => new CupCompetitionEngine({ ...config(), edition: medalEdition,
      knownClubIds: new Set(["A", "B", "C", "D"]), participants: { status: "resolved",
        entrantClubIds: ["A", "B", "C", "D"], routeClubIds: [{ routeId: "test", clubIds: ["A", "B", "C", "D"] }] },
      drawSources: { "gold-final": (request: CupDrawRequest) => request.entrantClubIds,
        "bronze-final": (request: CupDrawRequest) => request.entrantClubIds } }))
      .toThrow("CUP_TITLE_PHASE_AMBIGUOUS");
  });

  it("emits the edition title only from the explicitly declared gold final after bronze finishes", () => {
    const medals: CompetitionPhase = { ...groupPhase, id: "placement-table", groups: [
      { id: "overall", name: "Tabela", participantClubIds: ["A", "B", "C", "D"] }
    ] };
    const gold: CompetitionPhase = { ...cupPhase, id: "gold-final" };
    const bronze: CompetitionPhase = { ...cupPhase, id: "bronze-final" };
    const medalEdition = edition([bronze, medals, gold]);
    medalEdition.transitions = [
      { fromPhaseId: "placement-table", toPhaseId: "gold-final", advancingEntrants: 2,
        selection: { kind: "table_positions", positions: [1, 2] } },
      { fromPhaseId: "placement-table", toPhaseId: "bronze-final", advancingEntrants: 2,
        selection: { kind: "table_positions", positions: [3, 4] } }
    ];
    const clubs = ["A", "B", "C", "D"];
    const engine = new CupCompetitionEngine({ ...config(), edition: medalEdition, titlePhaseId: "gold-final",
      knownClubIds: new Set(clubs), participants: { status: "resolved", entrantClubIds: clubs,
        routeClubIds: [{ routeId: "test", clubIds: clubs }] }, fixtureSchedule: undefined,
      drawSources: { "gold-final": (request: CupDrawRequest) => request.entrantClubIds,
        "bronze-final": (request: CupDrawRequest) => request.entrantClubIds } });
    const rank = new Map([["A", 1], ["B", 2], ["C", 3], ["D", 4]]);
    for (const match of engine.leagueMatches("placement-table", "overall")) {
      const homeBetter = rank.get(match.home)! < rank.get(match.away)!;
      engine.applyLeagueResult({ accountId: scope.accountId, saveId: scope.saveId, editionId: scope.editionId,
        id: `medal-result-${match.id}`, phaseId: match.phaseId, groupId: match.groupId,
        fixtureId: match.id, status: "confirmed", date: `2027-05-${String(match.round).padStart(2, "0")}`,
        home: match.home, away: match.away, homeGoals: homeBetter ? 2 : 0, awayGoals: homeBetter ? 0 : 2 });
    }
    const bronzeMatch = engine.cupMatches("bronze-final")[0]!;
    engine.applyCupResult(cupResult(bronzeMatch, "bronze-receipt", "2027-06-10"));
    expect(engine.events().filter(event => event.type === "cup.edition-completed")).toHaveLength(0);
    const goldMatch = engine.cupMatches("gold-final")[0]!;
    const events = engine.applyCupResult(cupResult(goldMatch, "gold-receipt", "2027-06-11"));
    const title = events.filter(event => event.type === "cup.edition-completed")[0];
    expect(title?.type === "cup.edition-completed" ? title.phaseId : undefined).toBe("gold-final");
    expect(title?.type === "cup.edition-completed" ? title.championClubId : undefined).toBe("A");
  });

  it("reuses already materialized match dates when reopening the phase for receipt replay", () => {
    let calendarShifted = false;
    const clubs = ["A", "B", "C", "D"];
    const oneKnockout = edition([cupPhase]);
    oneKnockout.transitions = [];
    const engine = new CupCompetitionEngine({ ...config(), edition: oneKnockout,
      knownClubIds: new Set(clubs), participants: { status: "resolved", entrantClubIds: clubs,
        routeClubIds: [{ routeId: "test", clubIds: clubs }] },
      drawSources: { "knockout-stage": (request: CupDrawRequest) => request.entrantClubIds },
      fixtureSchedule: () => calendarShifted ? "2027-06-03" : "2027-06-01" });
    const first = engine.cupMatches("knockout-stage")[0]!;
    expect(first.plannedDate).toBe("2027-06-01");
    engine.applyCupResult(cupResult(first, "first-semi", "2027-06-01"));
    calendarShifted = true;
    const second = engine.cupMatches("knockout-stage")[0]!;
    expect(second.plannedDate).toBe("2027-06-01");
    expect(() => engine.applyCupResult(cupResult(second, "second-semi", "2027-06-02"))).not.toThrow();
  });
});

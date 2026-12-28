import { describe, expect, it } from "vitest";
import type { CompetitionEdition, CompetitionPhase, EvidenceClaim, ParticipantRoute } from "../../src/modules/competition-catalog/domain/model.js";
import { CupCompetitionEngine } from "../../src/modules/competition-catalog/domain/cup/competition-engine.js";
import type { CupMatchResult } from "../../src/modules/competition-catalog/domain/cup/cup-engine.js";
import { resolveCupParticipants, type CupQualificationFact } from "../../src/modules/competition-catalog/domain/cup/participants.js";

const scope = { accountId: "conta", saveId: "save", competitionId: "copa", editionId: "2027", rulesVersion: "v1" };
const yes: EvidenceClaim<boolean> = { status: "approved", value: true, decisionRef: "R4", rationale: "teste" };
const no: EvidenceClaim<boolean> = { ...yes, value: false };
const final: CompetitionPhase = { id: "final", name: "Final", format: "knockout", groups: [],
  knockout: { legsPerTie: 2, extraTime: yes, penalties: yes, awayGoals: yes } };
const edition: CompetitionEdition = {
  id: scope.editionId, competitionId: scope.competitionId, seasonLabel: "2027", format: "knockout",
  calendar: { kind: "annual", startYear: 2027, endYear: 2027, officialStart: { status: "unknown", reason: "teste" },
    officialEnd: { status: "unknown", reason: "teste" }, transferWindows: { status: "unknown", reason: "teste" },
    phasePeriods: { status: "unknown", reason: "teste" } },
  participantRoutes: [], phases: [final],
  transitions: [], qualifications: [], promotionRelegation: [], sources: [],
  discipline: { yellowCardsForSuspension: 3, redCardSuspensionMatches: 1, secondYellowDismissalSuspensionMatches: 1,
    suspensionCompetitionScope: "same_competition", secondYellowDismissalCountsTowardAggregate: false,
    secondYellowDismissalPreservesPriorBalance: true, directRedPreservesPriorYellowBalance: true,
    resetYellowCountWhenThresholdReached: true, resetAtEditionStart: true, resetAtPhaseChange: false, approvedBy: "D01" },
  substitutions: { status: "unknown", reason: "teste" }
};
const linkedEdition: CompetitionEdition = {
  ...edition,
  phases: [final, { id: "title", name: "Decisão do título", format: "knockout", groups: [],
    knockout: { legsPerTie: 1, extraTime: no, penalties: yes, awayGoals: no } }],
  transitions: [{ fromPhaseId: "final", toPhaseId: "title", advancingEntrants: 2,
    selection: { kind: "phase_finishers", finishes: ["winner", "finalist"] } }]
};
const catalogClubs = ["A", "B", "C"].map(id => ({ id, countryId: "br", sourceDivisionRecordIds: ["d"] }));
const origin = { sourceCompetitionId: "anterior", sourceEditionId: "2026", sourcePhaseId: "mata" };
const route: ParticipantRoute = { id: "semis", slots: 2, source: { kind: "phase_finishers", ...origin,
  finishes: ["semifinalist", "semifinalist"] } };
const facts: CupQualificationFact[] = ["A", "B"].map(clubId => ({ ...origin, clubId, routeId: route.id, finish: "semifinalist" }));
function start(stage?: boolean, fromRoute = false, competitionEdition = edition) {
  const participants = fromRoute ? resolveCupParticipants({ catalogClubs, routes: [route], qualificationFacts: facts })
    : { status: "resolved" as const, entrantClubIds: ["A", "B"], routeClubIds: [{ routeId: "manual", clubIds: ["A", "B"] }] };
  const engine = new CupCompetitionEngine({ scope, edition: competitionEdition, participants, knownClubIds: new Set(["A", "B", "C"]),
    seed: "seed", drawSources: { final: req => req.entrantClubIds, title: req => req.entrantClubIds },
    returnLegHomePolicies: { final: "reverse" },
    ...(stage === undefined ? {} : { awayGoalsAfterExtraTime: { final: stage } }) });
  function result(homeGoals: number, awayGoals: number): CupMatchResult {
    const m = engine.cupMatches("final")[0]!;
    return { ...scope, phaseId: "final", id: "jogo-" + m.leg, tieId: m.tieId, matchId: m.id, leg: m.leg,
      homeClubId: m.homeClubId, awayClubId: m.awayClubId, date: m.leg === 1 ? "2027-05-01" : "2027-05-08",
      regulation: { homeGoals, awayGoals } };
  }
  engine.applyCupResult(result(2, 1));
  return { engine, result };
}
const extraTime = { homeGoals: 0, awayGoals: 1 };
describe("TASK-026 · contrato entre classificação, disputa e premiação futura", () => {
  it("bloqueia a volta ambígua sem alterar o estado, inclusive após repetição sem prorrogação", () => {
    for (const competitionEdition of [edition, linkedEdition]) {
      const { engine, result } = start(undefined, false, competitionEdition);
      const second = result(1, 0);
      const before = { fixtures: engine.cupMatches("final"), events: engine.events() };
      for (const input of [{ ...second, extraTime }, second, { ...second, extraTime }]) {
        expect(() => engine.applyCupResult(input)).toThrow("CUP_AWAY_GOALS_STAGE_PENDING");
        expect(engine.status("final")).toBe("running");
        expect(engine.cupChampion("final")).toBeNull();
        expect(engine.activePhaseIds()).toEqual(["final"]);
        expect(engine.events()).toEqual(before.events);
        expect(engine.cupMatches("final")).toEqual(before.fixtures);
      }
      const valid = { ...second, regulation: { homeGoals: 0, awayGoals: 0 } };
      engine.applyCupResult(valid);
      expect(engine.cupChampion("final")).toBe("A");
      expect(engine.applyCupResult(valid)).toEqual([]);
      if (competitionEdition === linkedEdition) {
        expect(engine.activePhaseIds()).toEqual(["title"]);
        expect(engine.cupMatches("title")).toHaveLength(1);
        expect(engine.events().some(event => event.type === "cup.edition-completed")).toBe(false);
      } else {
        expect(engine.events().filter(event => event.type === "cup.edition-completed")).toHaveLength(1);
      }
    }
  });
  it("gol fora antecipado recusa prorrogação e aceita nova tentativa com o mesmo ID", () => {
    const { engine, result } = start(false);
    const second = result(1, 0);
    expect(() => engine.applyCupResult({ ...second, extraTime })).toThrow("CUP_UNAUTHORIZED_DECIDER");
    engine.applyCupResult(second);
    expect(engine.cupChampion("final")).toBe("B");
    expect(engine.applyCupResult(second)).toEqual([]);
    expect(engine.events().filter(e => e.type === "cup.edition-completed")).toHaveLength(1);
  });
  it("com etapa posterior a prorrogação decide sem duplicar o título no replay", () => {
    const { engine, result } = start(true);
    const second = { ...result(1, 0), extraTime };
    engine.applyCupResult(second);
    expect(engine.cupChampion("final")).toBe("A");
    for (let i = 0; i < 100; i++) expect(engine.applyCupResult(second)).toEqual([]);
    expect(engine.events().filter(e => e.type === "cup.edition-completed")).toHaveLength(1);
  });
  it("agregado não empatado dispensa o momento do gol fora", () => {
    const { engine, result } = start();
    engine.applyCupResult(result(3, 0));
    expect(engine.cupChampion("final")).toBe("B");
  });
  it("recebe as duas vagas de outra competição, inverte os mandos e emite um título", () => {
    const { engine, result } = start(false, true);
    const second = result(1, 0);
    expect([second.homeClubId, second.awayClubId]).toEqual(["B", "A"]);
    engine.applyCupResult(second);
    expect(engine.events().filter(e => e.type === "cup.edition-completed")).toHaveLength(1);
    expect(engine.cupChampion("final")).toBe("B");
  });
  it("recusa escopo incorreto, clube desconhecido, vaga duplicada ou escolha ambígua", () => {
    for (const change of [{ sourceEditionId: "outra" }, { sourceCompetitionId: "outra" }, { sourcePhaseId: "outra" },
      { routeId: "outra" }, { clubId: "ausente" }, { clubId: "A" }]) {
      expect(resolveCupParticipants({ catalogClubs, routes: [route],
        qualificationFacts: [facts[0]!, { ...facts[1]!, ...change }] }).status).toBe("pending");
    }
    const single: ParticipantRoute = { ...route, slots: 1, source: { kind: "phase_finishers", ...origin,
      finishes: ["semifinalist"] } };
    const other: ParticipantRoute = { id: "outro", slots: 1, source: { kind: "club_ids", clubIds: ["C"] } };
    expect(resolveCupParticipants({ catalogClubs, routes: [single, other], qualificationFacts: facts }).status).toBe("pending");
    expect(resolveCupParticipants({ catalogClubs, routes: [route, { ...other, source: { kind: "club_ids", clubIds: ["A"] } }],
      qualificationFacts: facts }).status).toBe("pending");
  });
});

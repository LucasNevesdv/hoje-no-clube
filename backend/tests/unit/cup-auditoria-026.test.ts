import { describe, expect, it } from "vitest";
import type { EvidenceClaim, ParticipantRoute } from "../../src/modules/competition-catalog/domain/model.js";
import { CupEngine } from "../../src/modules/competition-catalog/domain/cup/cup-engine.js";
import { resolveCupParticipants } from "../../src/modules/competition-catalog/domain/cup/participants.js";

const approved = (value: boolean): EvidenceClaim<boolean> => ({
  status: "approved", value, decisionRef: "qa-026", rationale: "regra de teste"
});
const ids = ["A", "B"];
const scope = { accountId: "u", saveId: "s", competitionId: "c", editionId: "e", rulesVersion: "r" };
function final(stage?: boolean) {
  const engine = new CupEngine({
    scope, phase: { id: "final", name: "Final", format: "knockout", groups: [],
      knockout: { legsPerTie: 2, extraTime: approved(true), penalties: approved(true), awayGoals: approved(true) } },
    entrantClubIds: ids, knownClubIds: new Set(ids), seed: "qa", drawSource: () => [...ids],
    returnLegHomePolicy: "reverse", ...(stage === undefined ? {} : { awayGoalsAfterExtraTime: stage })
  });
  const apply = (homeGoals: number, awayGoals: number, extraTime?: { homeGoals: number; awayGoals: number }) => {
    const m = engine.currentMatches()[0]!;
    return engine.applyResult({ ...scope, id: "result-" + m.leg, phaseId: m.phaseId,
      matchId: m.id, tieId: m.tieId, leg: m.leg, homeClubId: m.homeClubId, awayClubId: m.awayClubId,
      date: m.leg === 1 ? "2027-06-01" : "2027-06-08",
      regulation: { homeGoals, awayGoals }, ...(extraTime ? { extraTime } : {}) });
  };
  apply(2, 1);
  return { engine, apply };
}
const extra = { homeGoals: 0, awayGoals: 1 };
function qualify(clubs: string[]) {
  const origin = { sourceCompetitionId: "cup", sourceEditionId: "2026", sourcePhaseId: "main" };
  const route: ParticipantRoute = { id: "semi", slots: 2, source: {
    kind: "phase_finishers", ...origin, finishes: ["semifinalist", "semifinalist"] } };
  return resolveCupParticipants({ routes: [route],
    catalogClubs: ["A", "B", "C"].map(id => ({ id, countryId: "br", sourceDivisionRecordIds: ["d"] })),
    qualificationFacts: clubs.map(clubId => ({ ...origin, routeId: route.id, clubId, finish: "semifinalist" })) });
}
describe("Auditoria independente da TASK-026", () => {
  it("não decide o título quando a etapa do gol fora pode mudar o campeão", () => {
    const { engine, apply } = final();
    const before = { events: engine.events(), matches: engine.matches() };
    let error: unknown;
    try { apply(1, 0, extra); } catch (failure) { error = failure; }
    expect.soft(engine.champion()).toBeNull();
    expect.soft(engine.events()).toEqual(before.events);
    expect.soft(engine.matches()).toEqual(before.matches);
    expect(error).toMatchObject({ message: "CUP_AWAY_GOALS_STAGE_PENDING" });
  });
  it("aplicação expressa antes da prorrogação classifica B pelo gol fora", () => {
    const { engine, apply } = final(false);
    apply(1, 0);
    expect(engine.champion()).toBe("B");
  });
  it("aplicação expressa após prorrogação classifica A com o gol extra", () => {
    const { engine, apply } = final(true);
    apply(1, 0, extra);
    expect(engine.champion()).toBe("A");
  });
  it("duas vagas de semifinalistas com dois classificados distintos resolvem uma única vez", () => {
    for (const order of [["A", "B"], ["B", "A"]]) {
      expect(qualify(order)).toEqual({ status: "resolved", entrantClubIds: ["A", "B"],
        routeClubIds: [{ routeId: "semi", clubIds: ["A", "B"] }] });
    }
  });
  it("evidência insuficiente, duplicada ou excedente não inventa classificados", () => {
    for (const candidates of [["A"], ["A", "A"], ["A", "B", "C"]]) {
      expect(qualify(candidates).status).toBe("pending");
    }
  });
});

import { expect, it } from "vitest";
import type { EvidenceClaim, ParticipantRoute } from "../../src/modules/competition-catalog/domain/model.js";
import { resolveTwoLegTie } from "../../src/modules/competition-catalog/domain/cup/tie-resolution.js";
import { resolveCupParticipants } from "../../src/modules/competition-catalog/domain/cup/participants.js";

const yes: EvidenceClaim<boolean> = { status: "approved", value: true, decisionRef: "qa", rationale: "ensaio" };
const no: EvidenceClaim<boolean> = { ...yes, value: false };
it("confere agregados empatados com vantagem visitante desigual e duas prorrogações", () => {
  let count = 0;
  for (let a = 0; a <= 3; a++) for (let b = 0; b <= 3; b++) {
    for (let c = 0; c <= 3; c++) for (let d = 0; d <= 3; d++) {
      if (a + d !== b + c || b === d) continue;
      const input = { legs: [
        { leg: 1, homeClubId: "A", awayClubId: "B", homeGoals: a, awayGoals: b },
        { leg: 2, homeClubId: "B", awayClubId: "A", homeGoals: c, awayGoals: d }
      ], format: { legsPerTie: 2 as const, extraTime: yes, penalties: yes, awayGoals: yes } };
      const winner = b > d ? "B" : "A";
      expect(resolveTwoLegTie({ ...input, awayGoalsAfterExtraTime: false }).winnerClubId).toBe(winner);
      for (const extraTime of [{ homeGoals: 1, awayGoals: 0 }, { homeGoals: 0, awayGoals: 1 }]) {
        expect.soft(() => resolveTwoLegTie({ ...input, extraTime }),
          `ida ${a}-${b}, volta ${c}-${d}, prorrogação ${extraTime.homeGoals}-${extraTime.awayGoals}`)
          .toThrow("CUP_AWAY_GOALS_STAGE_PENDING");
        expect(resolveTwoLegTie({ ...input, extraTime, awayGoalsAfterExtraTime: true }).winnerClubId)
          .toBe(extraTime.homeGoals ? "B" : "A");
      }
      count++;
    }
  }
  expect(count).toBe(28);
  const tiedLegs = [
    { leg: 1, homeClubId: "A", awayClubId: "B", homeGoals: 2, awayGoals: 1 },
    { leg: 2, homeClubId: "B", awayClubId: "A", homeGoals: 1, awayGoals: 0 }
  ];
  const format = { legsPerTie: 2 as const, extraTime: yes, penalties: yes, awayGoals: yes };
  const extraTime = { homeGoals: 0, awayGoals: 1 };
  expect(resolveTwoLegTie({ format: { ...format, awayGoals: no }, legs: tiedLegs, extraTime }))
    .toMatchObject({ winnerClubId: "A", reason: "extra_time" });
  const equalAwayLegs = [{ ...tiedLegs[0]!, homeGoals: 1, awayGoals: 0 }, tiedLegs[1]!];
  expect(resolveTwoLegTie({ format, legs: equalAwayLegs, extraTime }))
    .toMatchObject({ winnerClubId: "A", reason: "extra_time" });
  expect(resolveTwoLegTie({ format, legs: equalAwayLegs, awayGoalsAfterExtraTime: true,
    extraTime: { homeGoals: 0, awayGoals: 0 }, penalties: { homeGoals: 4, awayGoals: 3 } }))
    .toMatchObject({ winnerClubId: "B", reason: "penalties" });
});

it("seleciona vencedor, finalista e dois semifinalistas nas 24 ordens possíveis das evidências", () => {
  const origin = { sourceCompetitionId: "cup", sourceEditionId: "2026", sourcePhaseId: "main" };
  const route: ParticipantRoute = { id: "quatro", slots: 4, source: { kind: "phase_finishers",
    ...origin, finishes: ["winner", "finalist", "semifinalist", "semifinalist"] } };
  const clubs = ["A", "B", "C", "D"];
  const facts = clubs.map((clubId, i) => ({ ...origin, routeId: route.id, clubId,
    finish: (["winner", "finalist", "semifinalist", "semifinalist"] as const)[i]! }));
  let count = 0;
  for (const a of facts) for (const b of facts) for (const c of facts) for (const d of facts) {
    const order = [a, b, c, d];
    if (new Set(order).size !== 4) continue;
    const result = resolveCupParticipants({ routes: [route], qualificationFacts: order,
      catalogClubs: clubs.map(id => ({ id, countryId: "br", sourceDivisionRecordIds: ["d"] })) });
    expect.soft(result, order.map(fact => fact.clubId).join(" → ")).toEqual({ status: "resolved", entrantClubIds: clubs,
      routeClubIds: [{ routeId: route.id, clubIds: clubs }] });
    count++;
  }
  expect(count).toBe(24);
});

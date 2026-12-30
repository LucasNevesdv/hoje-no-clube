import { describe, expect, it } from "vitest";
import { buildPlayerConsequences, type PlayerConsequenceSnapshot } from "../../src/modules/player-health/application/player-consequences.js";
import { initialHealth } from "../../src/modules/player-health/domain/model.js";
import { beginDisciplineEdition } from "../../src/modules/discipline/domain/model.js";
import { qaMatch } from "../fixtures/match-simulation-qa-fixture.js";
import type { MatchPhysicalEffect } from "../../src/modules/match-simulation/domain/model.js";
describe("TASK030 batch consequences", () => {
  const fixture = qaMatch().fixture;
  const effect: MatchPhysicalEffect = { side: "home", occurrenceId: "p", personId: "person", minutes: 35,
    participationSeconds: 2100, exposure: { minutes: 35, endurance: 70, intensityBps: 10000, position: "CM" } };
  const snapshot: PlayerConsequenceSnapshot = {
    memberships: new Map([
      ["p", { personId: "person", clubId: fixture.homeClubId, initialState: {} }],
      ["suspended", { personId: "injured-person", clubId: fixture.homeClubId, initialState: { lesionado: true } }],
      ["unrelated", { personId: "other-person", clubId: "third-club", initialState: {} }]
    ]),
    health: new Map([["person", { ...initialHealth("person", fixture.date), conditionBps: 7000 }]]),
    discipline: ["suspended", "unrelated"].map(id => ({ ...beginDisciplineEdition(id, fixture.competitionId, fixture.editionId, fixture.date), remainingMatches: 1 }))
  };
  it("serves an injured, unlisted suspended player but only for the two participating clubs", () => {
    const result = buildPlayerConsequences(snapshot, fixture, [effect], [], true);
    expect(result.discipline.map(change => change.state)).toMatchObject([{ occurrenceId: "suspended", remainingMatches: 0 }]);
    expect(result.health[0]!.state.conditionBps).toBeLessThan(7000);
    expect(snapshot.discipline.every(state => state.remainingMatches === 1)).toBe(true);
  });
  it("does not create empty health rows for unused reserves or effects for postponement", () => {
    expect(buildPlayerConsequences(snapshot, fixture, [{ ...effect, minutes: 0, participationSeconds: 0, exposure: { ...effect.exposure, minutes: 0 } }], [], true).health).toEqual([]);
    expect(buildPlayerConsequences(snapshot, fixture, [], [], false)).toEqual({ health: [], discipline: [] });
  });
  it("rejects foreign identities and an injured legacy athlete taking part", () => {
    expect(() => buildPlayerConsequences(snapshot, fixture, [{ ...effect, occurrenceId: "unrelated" }], [], true)).toThrow();
    expect(() => buildPlayerConsequences({ ...snapshot, memberships: new Map([["p", { personId: "person", clubId: fixture.homeClubId, initialState: { lesionado: true } }]]) }, fixture, [effect], [], true)).toThrow();
  });
});

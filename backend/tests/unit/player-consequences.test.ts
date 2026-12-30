import { describe, expect, it } from "vitest";
import { buildManyPlayerConsequences, buildPlayerConsequences, type PlayerConsequenceSnapshot, type PlayerConsequenceRequest } from "../../src/modules/player-health/application/player-consequences.js";
import { addHealthDays, initialHealth } from "../../src/modules/player-health/domain/model.js";
import { beginDisciplineEdition } from "../../src/modules/discipline/domain/model.js";
import { qaMatch } from "../fixtures/match-simulation-qa-fixture.js";
import type { MatchPhysicalEffect } from "../../src/modules/match-simulation/domain/model.js";
describe("TASK030 batch consequences", () => {
  const fixture = qaMatch().fixture;
  const effect: MatchPhysicalEffect = { side: "home", occurrenceId: "p", personId: "person", minutes: 35,
    participationSeconds: 2100, exposure: { minutes: 35, endurance: 70, intensityBps: 10000, position: "CM" } };
  const snapshot: PlayerConsequenceSnapshot = {
    origin: null,
    memberships: new Map([
      ["p", { personId: "person", clubId: fixture.homeClubId, initialState: {}, contractData: { startsOn: "2026-01-01", endsOn: "2029-01-01" }, contract: { yearsRemaining: 3, assignmentKind: "qa" } }],
      ["suspended", { personId: "injured-person", clubId: fixture.homeClubId, initialState: { lesionado: true }, contractData: { startsOn: "2026-01-01", endsOn: "2029-01-01" }, contract: { yearsRemaining: 3, assignmentKind: "qa" } }],
      ["unrelated", { personId: "other-person", clubId: "third-club", initialState: {}, contractData: { startsOn: "2026-01-01", endsOn: "2029-01-01" }, contract: { yearsRemaining: 3, assignmentKind: "qa" } }]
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
    expect(() => buildPlayerConsequences({ ...snapshot, memberships: new Map([["p", { ...snapshot.memberships.get("p")!, initialState: { lesionado: true } }]]) }, fixture, [effect], [], true)).toThrow();
  });
  it("preserves a suspension for an expired contract and diagnoses unknown contract dates", () => {
    const memberships = new Map(snapshot.memberships);
    memberships.set("suspended", { ...memberships.get("suspended")!, contractData: { startsOn: "2026-01-01", endsOn: fixture.date } });
    expect(buildPlayerConsequences({ ...snapshot, memberships }, fixture, [], [], true).discipline).toEqual([]);
    memberships.set("suspended", { ...memberships.get("suspended")!, contractData: { startsOn: "2026-01-01", endsOn: "bad-date" } });
    expect(() => buildPlayerConsequences({ ...snapshot, memberships }, fixture, [], [], true)).toThrow("player_effects_contract_unknown");
    expect(snapshot.discipline[0]!.remainingMatches).toBe(1);
  });
  function globalFold(source: PlayerConsequenceSnapshot, requests: readonly PlayerConsequenceRequest[]) {
    const key = (s: PlayerConsequenceSnapshot["discipline"][number]) => JSON.stringify([s.competitionId, s.editionId, s.occurrenceId]);
    const health = new Map(source.health), discipline = new Map(source.discipline.map(state => [key(state), state]));
    return requests.map(request => {
      const change = buildPlayerConsequences({ ...source, health, discipline: [...discipline.values()] }, request.fixture, request.effects, request.cards, request.played);
      for (const item of change.health) health.set(item.state.personId, item.state);
      for (const item of change.discipline) discipline.set(key(item.state), item.state);
      return change;
    });
  }
  it("matches the global fold across clubs/editions/dates and preserves duplicate last-value/first-ordinal semantics", () => {
    const memberships = new Map(snapshot.memberships);
    memberships.set("away", { ...memberships.get("p")!, personId: "away-person", clubId: fixture.awayClubId });
    const state = (id: string, revision: number) => ({ ...beginDisciplineEdition(id, fixture.competitionId, fixture.editionId, fixture.date), remainingMatches: 1, revision });
    const source = { ...snapshot, memberships, discipline: [state("away", 7), state("p", 1), state("suspended", 3), state("p", 9),
      { ...state("p", 5), editionId: "history" }] };
    const before = structuredClone(source);
    const requests: PlayerConsequenceRequest[] = [
      { fixture, effects: [], cards: [], played: true },
      { fixture: { ...fixture, date: addHealthDays(fixture.date, 1), competitionId: "cup", editionId: "cup-edition" }, effects: [effect], cards: [], played: true },
      { fixture: { ...fixture, date: addHealthDays(fixture.date, 2) }, effects: [effect], cards: [{ side: "home", playerId: "p", card: "yellow" }], played: true }
    ];
    const actual = buildManyPlayerConsequences(source, requests);
    expect(actual).toEqual(globalFold(source, requests));
    expect(actual[0]!.discipline.map(item => [item.state.occurrenceId, item.expectedRevision])).toEqual([["away", 7], ["p", 9], ["suspended", 3]]);
    expect(source).toEqual(before);
  });
  it("does not publish a partial fold on failure and starts fresh for a subsequent valid call", () => {
    const before = structuredClone(snapshot);
    const valid: PlayerConsequenceRequest = { fixture, effects: [effect], cards: [], played: true };
    const bad = { ...valid, fixture: { ...fixture, date: addHealthDays(fixture.date, 1) }, cards: [{ side: "home" as const, playerId: "unknown", card: "yellow" as const }] };
    expect(() => buildManyPlayerConsequences(snapshot, [valid, bad])).toThrow("player_effects_membership_invalid");
    expect(snapshot).toEqual(before);
    expect(buildManyPlayerConsequences(snapshot, [valid])).toEqual(globalFold(snapshot, [valid]));
    expect(buildManyPlayerConsequences(snapshot, [])).toEqual([]);
    expect(buildManyPlayerConsequences(snapshot, [{ ...valid, effects: [], played: false }])).toEqual([{ health: [], discipline: [] }]);
  });
  it("retains zero-state revision and delegates expired/future/unknown availability exactly to the same builder", () => {
    const requests: PlayerConsequenceRequest[] = [{ fixture, effects: [], cards: [{ side: "home", playerId: "p", card: "yellow" }], played: true }];
    const zero = { ...beginDisciplineEdition("p", fixture.competitionId, fixture.editionId, fixture.date), revision: 12 };
    const source = { ...snapshot, discipline: [zero, { ...snapshot.discipline[0]!, effectiveFrom: addHealthDays(fixture.date, 1) }] };
    expect(buildManyPlayerConsequences(source, requests)).toEqual(globalFold(source, requests));
    expect(buildManyPlayerConsequences(source, requests)[0]!.discipline[0]!.expectedRevision).toBe(12);
    for (const endsOn of [fixture.date, "bad-date"]) {
      const memberships = new Map(source.memberships); memberships.set("p", { ...memberships.get("p")!, contractData: { startsOn: "2026-01-01", endsOn } });
      const invalid = { ...source, memberships };
      const message = endsOn === fixture.date ? "player_effects_contract_inactive" : "player_effects_contract_unknown";
      expect(() => buildManyPlayerConsequences(invalid, requests)).toThrow(message);
      expect(() => globalFold(invalid, requests)).toThrow(message);
    }
  });
});

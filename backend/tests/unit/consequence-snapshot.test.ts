import { describe, expect, it } from "vitest";
import { fromPreparedRoster, mergeConsequenceDiscipline, readConsequenceHealth } from "../../src/modules/player-health/application/consequence-snapshot.js";
import { initialHealth, recoverHealth } from "../../src/modules/player-health/domain/model.js";
import { beginDisciplineEdition } from "../../src/modules/discipline/domain/model.js";
import { buildPlayerConsequences } from "../../src/modules/player-health/application/player-consequences.js";
import { qaMatch, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";
import type { WorldMatchPreparationData, WorldMatchRosterPlayer } from "../../src/modules/world-initialization/application/world-state-reader.js";

const player = (occurrenceId = "bench", personId = "person"): WorldMatchRosterPlayer => ({ occurrenceId, personId, name: occurrenceId,
  clubId: "club", overall: 70, primaryPosition: "CM", secondaryPositions: [], attributes: {}, overallByPosition: {}, initialState: {}, contractData: {},
  contract: { yearsRemaining: 2, assignmentKind: "chosen" } });
function roster(players: WorldMatchRosterPlayer[], sources: NonNullable<WorldMatchPreparationData["consequenceSourceMap"]>): WorldMatchPreparationData {
  return { worldDate: "2027-01-05", origin: { date: "2027-01-01", source: "initialization_event", referenceId: "origin" },
    clubs: new Map([["club", { id: "club", name: "Club", coachStyle: null, coachFormation: null, players }]]), consequenceSourceMap: sources };
}
describe("TASK030 prepared consequence snapshot", () => {
  it("serves an injured suspended reserve and rejects the same preparation with that reserve truncated", () => {
    const raw = { lesionado: true };
    const suspended = { ...beginDisciplineEdition("bench", "league", "edition", "2027-01-01"), remainingMatches: 1 };
    const reserve = { ...player(), contractData: { startsOn: "2027-01-01", endsOn: "2029-01-01" } };
    const complete = roster([reserve], new Map([["bench", { initialState: raw, health: undefined, discipline: [suspended] }]]));
    const fixture = { ...qaMatch(qaTeam("club"), qaTeam("opponent")).fixture, date: complete.worldDate, competitionId: "league", editionId: "edition" };
    expect(buildPlayerConsequences(fromPreparedRoster(complete), fixture, [], [], true).discipline)
      .toEqual([{ expectedRevision: 0, state: { ...suspended, remainingMatches: 0, revision: 1 } }]);
    const truncated = { ...complete, clubs: new Map([["club", { ...complete.clubs.get("club")!, players: [] }]]) };
    expect(() => fromPreparedRoster(truncated)).toThrow("player_effects_preparation_membership_invalid");
  });
  it("rejects extra provenance and accepts an empty complete preparation", () => {
    const source = { initialState: {}, health: undefined, discipline: [] };
    expect(() => fromPreparedRoster(roster([player()], new Map([["bench", source], ["extra", source]]))))
      .toThrow("player_effects_preparation_membership_invalid");
    const empty = fromPreparedRoster(roster([], new Map()));
    expect(empty.health.size).toBe(0); expect(empty.memberships.size).toBe(0); expect(empty.discipline).toEqual([]);
  });
  it("keeps canonical health raw for staff intervals before the sporting projection date", () => {
    const health = { ...initialHealth("person", "2027-01-01"), conditionBps: 1000, revision: 2,
      injury: { injuryId: "injury", startedOn: "2027-01-01", diagnosis: "muscle_strain" as const, severity: "moderate" as const,
        forecastReturnOn: "2027-01-12", recoveryUnitsRemaining: 10000, lastProgressOn: "2027-01-01" } };
    const raw = { lesionado: false, condicao_fisica: 10 };
    const snap = fromPreparedRoster(roster([player()], new Map([["bench", { initialState: raw, health, discipline: [] }]])));
    expect(snap.health.get("person")).toBe(health);
    expect(snap.memberships.get("bench")!.initialState).toBe(raw);
    const staff = [{ from: "2027-01-02", until: "2027-01-04", qualityBps: 10000 }];
    expect(recoverHealth(snap.health.get("person")!, "2027-01-05", staff)).toEqual(recoverHealth(health, "2027-01-05", staff));
    expect(recoverHealth(health, "2027-01-05", staff)).not.toEqual(recoverHealth(health, "2027-01-05"));
  });
  it("includes suspended reserves and preserves persisted discipline over a legacy same-edition balance", () => {
    const persisted = { ...beginDisciplineEdition("bench", "league", "edition", "2027-01-01"), yellowBalance: 2 as const, revision: 3 };
    const raw = { lesionado: true, suspensions: [{ competitionId: "league", editionId: "edition", remainingMatches: 1 },
      { competitionId: "cup", editionId: "crossed", remainingMatches: 1 }] };
    const snapshot = fromPreparedRoster(roster([player()], new Map([["bench", { initialState: raw, health: undefined, discipline: [persisted] }]])));
    expect(snapshot.memberships.get("bench")!.initialState).toBe(raw);
    expect(snapshot.discipline).toEqual([persisted, { ...beginDisciplineEdition("bench", "cup", "crossed", "2027-01-01"), remainingMatches: 1 }]);
  });
  it.each([null, { condicao_fisica: null }, { lesionado: null }])("preserves unknown legacy health %j", raw => {
    expect(readConsequenceHealth("person", raw, undefined, "2027-01-01", "2027-01-05")).toBeUndefined();
    expect(fromPreparedRoster(roster([player()], new Map([["bench", { initialState: raw, health: undefined, discipline: [] }]]))).health.size).toBe(0);
  });
  it("shares invalid legacy diagnostics and missing-condition neutral internal baseline", () => {
    expect(readConsequenceHealth("person", {}, undefined, "2027-01-01", "2027-01-05")).toEqual(recoverHealth(initialHealth("person", "2027-01-01"), "2027-01-05"));
    expect(readConsequenceHealth("person", { condicao_fisica: 20 }, undefined, "2027-01-01", "2027-01-05")!.conditionBps).toBe(6600);
    expect(() => readConsequenceHealth("person", { condicao_fisica: "bad" }, undefined, "2027-01-01", "2027-01-05")).toThrow("health_legacy_condition_invalid");
    for (const suspensions of [null, "bad", [null], [{ competitionId: "league", editionId: "edition", remainingMatches: "1" }]])
      expect(() => mergeConsequenceDiscipline([{ occurrenceId: "bench", initialState: { suspensions } }], [], "2027-01-01")).toThrow("player_effects_legacy_discipline_invalid");
  });
  it("rejects missing provenance, identity mismatches and conflicting repeated-person states", () => {
    expect(() => fromPreparedRoster({ ...roster([], new Map()), consequenceSourceMap: undefined })).toThrow("player_effects_preparation_source_missing");
    const sources = new Map([["bench", { initialState: {}, health: initialHealth("person", "2027-01-01"), discipline: [] }],
      ["other", { initialState: {}, health: { ...initialHealth("person", "2027-01-01"), conditionBps: 1 }, discipline: [] }]]);
    expect(() => fromPreparedRoster(roster([player(), player("other")], sources))).toThrow("player_effects_duplicate_person_state_conflict");
    expect(() => fromPreparedRoster(roster([player("bench", "wrong")], sources))).toThrow("player_effects_health_identity_invalid");
  });
});

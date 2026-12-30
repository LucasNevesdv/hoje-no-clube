import { describe, expect, it } from "vitest";
import { legacyHealth, projectPhysicalState } from "../../src/modules/player-health/domain/legacy-health.js";
import { initialHealth } from "../../src/modules/player-health/domain/model.js";
import { resolvePlayerState } from "../../src/modules/world-initialization/domain/world-state-resolution.js";
import { eligibility } from "../../src/modules/tactics/domain/player-assessment.js";
describe("TASK030 legacy compatibility", () => {
  it("distinguishes missing, null and malformed condition", () => {
    expect(legacyHealth("person", {}, "2027-01-01").conditionBps).toBe(10000);
    expect(legacyHealth("person", { condicao_fisica: 73 }, "2027-01-01").conditionBps).toBe(7300);
    expect(() => legacyHealth("person", { condicao_fisica: null }, "2027-01-01")).toThrow("health_condition_unknown");
    expect(() => legacyHealth("person", { condicao_fisica: "73" }, "2027-01-01")).toThrow("health_legacy_condition_invalid");
    expect(() => legacyHealth("person", null, "2027-01-01")).toThrow("health_legacy_state_unknown");
    expect(() => legacyHealth("person", { lesionado: null }, "2027-01-01")).toThrow("health_injury_unknown");
  });
  it("does not expose a neutral motor baseline as an observed condition in an absent legacy DTO", () => {
    const legacy = {};
    expect(legacyHealth("person", legacy, "2027-01-01").conditionBps).toBe(10000);
    expect(projectPhysicalState(legacy, undefined, "2027-01-01")).toEqual({});
    expect(legacy).toEqual({});
  });
  it("merges partial legacy overrides without removing an unrelated injury", () => {
    const state = resolvePlayerState({ initialState: { lesionado: true, injuryUntil: "2027-01-10", condicao_fisica: 70 } }, "club",
      { clubOverridePresent: false, clubId: "club", stateOverrides: { initialState: { condicao_fisica: 90 } } });
    expect(state.initialState).toEqual({ lesionado: true, injuryUntil: "2027-01-10", condicao_fisica: 90 });
    expect(projectPhysicalState(state.initialState, initialHealth("person", "2027-01-01"), "2027-02-01").lesionado).toBe(true);
  });
  it("canonical injury recovery is effective for the fixture date while a legacy forecast never heals by itself", () => {
    const health = { ...initialHealth("person", "2027-01-01"), injury: { injuryId: "injury", startedOn: "2027-01-01", diagnosis: "contusion" as const,
      severity: "minor" as const, forecastReturnOn: "2027-01-10", recoveryUnitsRemaining: 2000, lastProgressOn: "2027-01-01" } };
    const player = { occurrenceId: "p", clubId: "club", overall: 70, primaryPosition: "CM", secondaryPositions: [], attributes: {}, overallByPosition: {},
      initialState: projectPhysicalState({ lesionado: false }, health, "2027-01-01"), contractData: { startsOn: "2026-01-01", endsOn: "2028-01-01" }, contract: { yearsRemaining: 2, assignmentKind: "other-club-draw" } };
    const match = { matchId: "m", editionId: "edition", competitionId: "league", opponentClubId: "away", date: "2027-01-03" };
    expect(eligibility(player, "club", "2027-01-01", null, match).status).toBe("eligible");
    expect(eligibility({ ...player, initialState: { lesionado: true, injuryUntil: "2027-01-02" } }, "club", "2027-01-01", null, match).reasons).toContain("injured");
  });
  it.each([null, "broken", [{ competitionId: "league", editionId: "2027", remainingMatches: "1" }], [{ competitionId: "league", editionId: "2027", remainingMatches: 1, effectiveFrom: "bad-date" }]])("does not treat malformed or unknown suspensions as absent: %j", suspensions => {
    const player = { occurrenceId: "p", clubId: "club", overall: 70, primaryPosition: "CM", secondaryPositions: [], attributes: {}, overallByPosition: {},
      initialState: { suspensions }, contractData: { startsOn: "2026-01-01", endsOn: "2028-01-01" }, contract: { yearsRemaining: 2, assignmentKind: "other-club-draw" } };
    const result = eligibility(player, "club", "2027-01-01", null, { matchId: "m", competitionId: "league", editionId: "2027", date: "2027-01-01", opponentClubId: "away" });
    expect(result.status).toBe("eligibility_unknown"); expect(result.reasons.some(reason => reason.startsWith("discipline_state_"))).toBe(true);
  });
});

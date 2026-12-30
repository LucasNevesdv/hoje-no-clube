import { describe, expect, it } from "vitest";
import { beginDisciplineEdition, foldDisciplineMatch } from "../../src/modules/discipline/domain/model.js";
describe("TASK030 D01 whole match fold", () => {
  const state = { ...beginDisciplineEdition("occurrence", "league", "2027", "2027-01-01"), yellowBalance: 2 };
  it("third yellow clears balance and suspends once", () => {
    expect(foldDisciplineMatch(state, ["yellow"], "2027-01-02", true)).toMatchObject({ yellowBalance: 0, remainingMatches: 1 });
  });
  it("second yellow preserves previous balance", () => {
    expect(foldDisciplineMatch(state, ["yellow", "second_yellow"], "2027-01-02", true)).toMatchObject({ yellowBalance: 2, remainingMatches: 1 });
  });
  it("third yellow plus direct red creates only one suspension", () => {
    expect(foldDisciplineMatch(state, ["yellow", "red"], "2027-01-02", true)).toMatchObject({ yellowBalance: 0, remainingMatches: 1 });
    expect(foldDisciplineMatch(state, ["red"], "2027-01-02", true)).toMatchObject({ yellowBalance: 2, remainingMatches: 1 });
  });
  it("consumes only existing suspension in a played match; postponed match preserves it", () => {
    const suspended = foldDisciplineMatch(state, ["red"], "2027-01-02", true);
    expect(foldDisciplineMatch(suspended, [], "2027-01-09", false)).toEqual(suspended);
    expect(foldDisciplineMatch(suspended, [], "2027-01-09", true).remainingMatches).toBe(0);
    expect(() => foldDisciplineMatch(suspended, ["yellow"], "2027-01-09", true)).toThrow();
  });
  it("new edition begins empty and does not mutate old edition", () => {
    expect(beginDisciplineEdition(state.occurrenceId, state.competitionId, "2028", "2028-01-01").yellowBalance).toBe(0);
    expect(state.yellowBalance).toBe(2);
  });
  it("rejects impossible ordering and malformed state", () => {
    for (const cards of [["second_yellow"], ["red", "yellow"], ["yellow", "yellow"]] as const) {
      expect(() => foldDisciplineMatch(state, cards, "2027-01-02", true)).toThrow();
    }
    expect(() => foldDisciplineMatch({ ...state, yellowBalance: 3 }, [], "2027-01-02", true)).toThrow();
  });
});

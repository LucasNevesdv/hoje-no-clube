import { describe, expect, it } from "vitest";
import { encodeMatchAggregate, decodeMatchAggregate } from "../../src/modules/match-simulation/domain/aggregate-codec.js";
import { simulateSeededMatchAggregate } from "../../src/modules/match-simulation/application/match-execution.js";
import { qaMatch, qaTeam, qaSeed, knockout } from "../fixtures/match-simulation-qa-fixture.js";
import type { MatchInput } from "../../src/modules/match-simulation/domain/model.js";

const input: MatchInput = { ...qaMatch(qaTeam("qa030-a", 70, "4-3-3", 15), qaTeam("qa030-b", 70, "4-3-3", 15)), engineVersion: 4, parametersVersion: 4 };
const aggregate = simulateSeededMatchAggregate({ input, seedHex: "4b56992fcd32077d903d17cac213a70b" });
const packed = encodeMatchAggregate(input, aggregate);
type Editable = {
  cards: Array<{ side: string; playerId: string; card: string; minute: number; sequence: number }>;
  injuries: Array<{ side: string; playerId: string; minute: number; injury: Record<string, unknown> }>;
  physical: Array<[number, string, string | null, number, number, number, string, Record<string, unknown>?]>;
  regulation: { homeGoals: number; awayGoals: number };
  scorers: { home: Record<string, number>; away: Record<string, number> };
};
function edited(change: (copy: Editable) => void): unknown { const copy = structuredClone(packed) as unknown as Editable; change(copy); return copy; }
const fail = { code: "match_aggregate_invalid" };

describe("TASK030 aggregate codec strict boundary", () => {
  it.each([1, 2, 3, 4] as const)("preserves engine %i league and cup facts", version => {
    for (let i = 0; i < 24; i++) {
      const job: MatchInput = { ...input, engineVersion: version, parametersVersion: version,
        fixture: { ...input.fixture, ...(i % 2 === 0 && { rules: { kind: "cup-single", format: knockout(1, true) } }) } };
      const result = simulateSeededMatchAggregate({ input: job, seedHex: qaSeed(i) });
      const compact = encodeMatchAggregate(job, result);
      expect(decodeMatchAggregate(compact, job)).toEqual(result);
      expect(decodeMatchAggregate(compact)).toEqual(result);
    }
  });
  it("rejects the reproduced unknown blue card and invalid card order/actors/clocks", () => {
    expect(aggregate.cards.length).toBeGreaterThan(0); expect(aggregate.injuries.length).toBeGreaterThan(0);
    for (const mutation of [
      (c: Editable) => { c.cards[0]!.card = "blue"; },
      (c: Editable) => { c.cards[0]!.side = "other"; },
      (c: Editable) => { c.cards[0]!.playerId = "phantom"; },
      (c: Editable) => { c.cards[0]!.minute = 121; },
      (c: Editable) => { c.cards[0]!.sequence = -1; },
      (c: Editable) => { c.cards[0]!.card = "second_yellow"; },
      (c: Editable) => { c.cards.splice(1, 0, { ...c.cards[0]! }); }
    ]) expect(() => decodeMatchAggregate(edited(mutation), input)).toThrow(expect.objectContaining(fail));
  });
  it("rejects impossible scores, ghost authors and inconsistent scorer sums", () => {
    for (const mutation of [
      (c: Editable) => { c.regulation.homeGoals = -1; },
      (c: Editable) => { c.regulation.homeGoals++; },
      (c: Editable) => { c.scorers.home.phantom = 1; c.regulation.homeGoals++; },
      (c: Editable) => { c.scorers.home[Object.keys(c.scorers.home)[0] ?? "qa030-a-s9"] = 1.5; }
    ]) expect(() => decodeMatchAggregate(edited(mutation))).toThrow(expect.objectContaining(fail));
  });
  it("requires injured athlete, injury payload and physical effects to agree", () => {
    for (const mutation of [
      (c: Editable) => { c.injuries[0]!.side = c.injuries[0]!.side === "home" ? "away" : "home"; },
      (c: Editable) => { c.injuries[0]!.injury.severity = "unknown"; },
      (c: Editable) => { c.injuries[0]!.minute = 1; },
      (c: Editable) => { c.injuries = []; },
      (c: Editable) => { c.physical = []; },
      (c: Editable) => { c.physical[0]![3] = 7200; },
      (c: Editable) => { c.physical[0]![5] = 0; },
      (c: Editable) => { c.physical[0]![6] = "unknown"; }
    ]) expect(() => decodeMatchAggregate(edited(mutation), input)).toThrow(expect.objectContaining(fail));
  });
  it("with the frozen input rejects divergent endurance, position and person identity", () => {
    for (const mutation of [
      (c: Editable) => { c.physical[0]![4] = 0; },
      (c: Editable) => { c.physical[0]![6] = c.physical[0]![6] === "GK" ? "CM" : "GK"; },
      (c: Editable) => { c.physical[0]![2] = "other-person"; }
    ]) expect(() => decodeMatchAggregate(edited(mutation), input)).toThrow(expect.objectContaining(fail));
  });
  it("validates decisions and optionally verifies the original fixture's rules", () => {
    expect(() => decodeMatchAggregate({ ...packed, decision: { winnerClubId: "qa030-a", reason: "unknown", regulation: packed.regulation } })).toThrow(expect.objectContaining(fail));
    expect(() => decodeMatchAggregate({ ...packed, penalties: { homeGoals: 5, awayGoals: 4 } })).toThrow(expect.objectContaining(fail));
  });
});

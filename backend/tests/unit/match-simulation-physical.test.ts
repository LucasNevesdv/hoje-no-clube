import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { qaMatch, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";
import { simulateSeededMatch, simulateSeededMatchAggregate } from "../../src/modules/match-simulation/application/match-execution.js";
import { decodeMatchTimeline, encodeMatchTimeline } from "../../src/modules/match-simulation/domain/timeline-codec.js";
import type { MatchInput } from "../../src/modules/match-simulation/domain/model.js";
describe("TASK030 natural physical facts", () => {
  it("retains natural facts, participation and codecs in both modes over predeclared seeds", () => {
    let cards = 0, injuries = 0, removals = 0;
    const input: MatchInput = { ...qaMatch(qaTeam("home", 70, "4-3-3", 7), qaTeam("away", 70, "4-3-3", 7)), engineVersion: 4, parametersVersion: 4 };
    for (let i = 0; i < 128; i++) {
      const seedHex = createHash("sha256").update(`task030/dev/checkpoint/declared/${i}`).digest("hex").slice(0, 32);
      const detailed = simulateSeededMatch({ input, seedHex });
      const aggregate = simulateSeededMatchAggregate({ input, seedHex });
      expect(aggregate.physicalEffects).toEqual(detailed.physicalEffects);
      expect(aggregate.regulation).toEqual(detailed.regulation);
      expect(aggregate.cards).toEqual(detailed.events.flatMap(event => event.type === "card" ? [{ side: event.side, playerId: event.playerId, card: event.card, sequence: event.sequence, minute: event.minute }] : []));
      expect(aggregate.injuries).toEqual(detailed.events.flatMap(event => event.type === "injury" ? [{ side: event.side, playerId: event.playerId, injury: event.injury, minute: event.minute }] : []));
      expect(decodeMatchTimeline(encodeMatchTimeline(input, detailed), input)).toEqual({ events: detailed.events, regulation: detailed.regulation, physicalEffects: detailed.physicalEffects });
      const removed = new Set<string>();
      for (const event of detailed.events) {
        if ("playerId" in event && event.type !== "player_removed") expect(removed.has(event.playerId)).toBe(false);
        if (event.type === "player_removed") { removed.add(event.playerId); removals++; }
      }
      for (const effect of detailed.physicalEffects!) {
        expect(effect.minutes).toBeGreaterThanOrEqual(0);
        expect(effect.minutes).toBeLessThanOrEqual(90);
        if (effect.occurrenceId.includes("-b")) expect(effect.minutes).toBe(0);
        const removal = detailed.events.find(event => event.type === "player_removed" && event.playerId === effect.occurrenceId);
        if (removal) expect(effect.minutes).toBe(removal.minute - 1);
      }
      cards += aggregate.cards.length;
      injuries += aggregate.injuries.length;
    }
    expect(cards).toBeGreaterThan(0); expect(injuries).toBeGreaterThan(0); expect(removals).toBeGreaterThan(0);
  });
  it.each([1, 35, 45, 90])("accounts exactly %i completed minutes before an injected boundary", minutes => {
    // The event clock's first minute starts at zero elapsed time.
    const base = qaMatch(qaTeam("home", 70, "4-3-3", 1), qaTeam("away", 70));
    const input: MatchInput = { ...base, engineVersion: 4, parametersVersion: 4,
      changes: minutes < 90 ? [{ minute: minutes + 1, side: "home", reason: "injected_substitution", outOccurrenceId: "home-s10", inOccurrenceId: "home-b0" }] : [] };
    const result = simulateSeededMatch({ input, seedHex: "1".repeat(32) });
    expect(result.physicalEffects!.find(effect => effect.occurrenceId === "home-s10")!.minutes).toBe(minutes);
    expect(result.physicalEffects!.find(effect => effect.occurrenceId === "home-b0")?.minutes ?? 0).toBe(90 - minutes);
  });
  it("diagnoses the reviewer's natural injury before a scheduled substitution without resurrecting the athlete", () => {
    const seedHex = "553a04a8622cd6c3d96ad90ec5b522cd";
    const input: MatchInput = { ...qaMatch(qaTeam("alfa", 70, "4-3-3", 1), qaTeam("beta", 70)), engineVersion: 4, parametersVersion: 4 };
    const original = simulateSeededMatch({ input, seedHex });
    expect(original.events).toContainEqual(expect.objectContaining({ type: "injury", playerId: "alfa-s8", minute: 34 }));
    const changed: MatchInput = { ...input, changes: [{ side: "home", minute: 85, reason: "injected_substitution", outOccurrenceId: "alfa-s8", inOccurrenceId: "alfa-b0" }] };
    for (const simulate of [simulateSeededMatch, simulateSeededMatchAggregate]) expect(() => simulate({ input: changed, seedHex })).toThrow(expect.objectContaining({
      code: "match_change_stale", details: expect.objectContaining({ attemptId: input.attemptId, matchId: input.fixture.matchId, outOccurrenceId: "alfa-s8", minute: 85 })
    }));
  });
  it.each([
    ["437a28aaeb5fa89569878085de18392c", "away", "beta-s6", 80, "second_yellow"],
    ["326f84f8ac46578d167f8f1434865ce7", "home", "alfa-s0", 45, "injury"]
  ] as const)("diagnoses a stale goalkeeper or sent-off removal in both modes (%s)", (seedHex, side, playerId, minute, reason) => {
    // First matching boundaries in the declared SHA256 family task030/review-stale-boundaries/{0..255}.
    // Search observed 36 attempts and zero diagnostics; this is a boundary fixture, not an incidence estimate.
    const input: MatchInput = { ...qaMatch(qaTeam("alfa", 70, "4-3-3", 1), qaTeam("beta", 70, "4-3-3", 1)), engineVersion: 4, parametersVersion: 4 };
    const original = simulateSeededMatch({ input, seedHex });
    expect(original.events).toContainEqual(expect.objectContaining({ type: "player_removed", side, playerId, minute, reason }));
    const changed: MatchInput = { ...input, changes: [{ side, minute: 90, reason: "injected_removal", outOccurrenceId: playerId }] };
    for (const simulate of [simulateSeededMatch, simulateSeededMatchAggregate]) expect(() => simulate({ input: changed, seedHex })).toThrow(expect.objectContaining({
      code: "match_change_stale", details: expect.objectContaining({ side, minute: 90, outOccurrenceId: playerId })
    }));
  });
  it("diagnoses a fifth combined natural/injected loss instead of finalizing six active players", () => {
    const seedHex = "8f77b089dd08549ab74513c64cf3a225";
    const input: MatchInput = { ...qaMatch(qaTeam("alfa", 70), qaTeam("beta", 70)), engineVersion: 4, parametersVersion: 4, changes: [
      { minute: 1, side: "home", reason: "injected_removal", outOccurrenceId: "alfa-s9" },
      { minute: 2, side: "home", reason: "injected_removal", outOccurrenceId: "alfa-s10" }
    ] };
    const original = simulateSeededMatch({ input, seedHex });
    expect(original.events.filter(event => event.type === "player_removed" && event.side === "home" && event.minute < 90)).toHaveLength(2);
    const changed: MatchInput = { ...input, changes: [...input.changes!, { minute: 90, side: "home", reason: "injected_removal", outOccurrenceId: "alfa-s1" }] };
    for (const simulate of [simulateSeededMatch, simulateSeededMatchAggregate]) expect(() => simulate({ input: changed, seedHex })).toThrow(expect.objectContaining({
      code: "match_abandonment_rule_missing", details: expect.objectContaining({ side: "home", minute: 90, activePlayers: 6, reason: "injected_removal" })
    }));
  });
});

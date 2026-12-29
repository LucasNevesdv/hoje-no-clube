import { describe, expect, it, vi } from "vitest";
import { generateSeededMatchEvents, simulateMatchBatch, simulateSeededMatch } from "../../src/modules/match-simulation/application/index.js";
import { consolidateMatch, createMatchRandom, decodeMatchTimeline, encodeMatchTimeline, generateMatchEvents,
  simulateMatch, toCalendarResult, type CompactMatchTimeline, type EventDetail, type MatchEvent, type MatchInput, type MatchTeam }
  from "../../src/modules/match-simulation/domain/index.js";
import type { EvidenceClaim, KnockoutFormat } from "../../src/modules/competition-catalog/domain/model.js";
import { formations } from "../../src/modules/tactics/domain/lineup.js";

const seed = "2b8e84382adf4b236446142276cc1d1a";

function team(clubId: string, quality: number): MatchTeam {
  const formation = formations.find(candidate => candidate.id === "4-3-3")!;
  const starters = formation.slots.map(({ id, position, x, y }, index) =>
    ({ occurrenceId: clubId + "-" + index, roleId: id, position, x, y }));
  return {
    clubId, formation: formation.id, starters, reserves: [], tactic: { style: "balanced", posture: "balanced", tempo: "balanced" },
    players: starters.map(slot => ({
      occurrenceId: slot.occurrenceId, clubId, overall: quality, primaryPosition: slot.position, secondaryPositions: [],
      eligible: true, attributes: { passe_curto: quality, finalizacao: quality, marcacao: quality, gk_reflexos: quality }
    }))
  };
}

function fixture(): MatchInput {
  const home = team("home", 72);
  const away = team("away", 54);
  return {
    attemptId: "attempt-unit", engineVersion: 1, parametersVersion: 1, home, away,
    fixture: {
      matchId: "match-unit", editionId: "edition-unit", competitionId: "competition-unit", phaseId: "phase-unit",
      date: "2027-05-10", venue: "neutral", rules: { kind: "league" }, homeClubId: home.clubId, awayClubId: away.clubId
    }
  };
}

function run(input: MatchInput, diagnostics = false) {
  return simulateMatch(input, createMatchRandom(input.engineVersion, seed), { diagnostics });
}

function claim(value: boolean): EvidenceClaim<boolean> {
  return { status: "approved", value, decisionRef: "unit-match", rationale: "Regras do cenário unitário" };
}

describe("match simulation v1", () => {
  it("replays the same events with diagnostics and leaves the input untouched", () => {
    const input = fixture();
    const before = structuredClone(input);
    const original = run(input);
    const { diagnostics, ...traced } = run(input, true);
    expect(traced).toEqual(original);
    expect(diagnostics?.length).toBeGreaterThan(90);
    expect(input).toEqual(before);
    expect(original.events.map(event => event.sequence)).toEqual(original.events.map((_, index) => index + 1));
    expect(original.events[0]).toMatchObject({ type: "period_start", minute: 0 });
    expect(original.events.at(-1)).toMatchObject({ type: "period_end", minute: 90, second: 59 });
    expect(original.statistics.home.possessionSeconds + original.statistics.away.possessionSeconds).toBe(90 * 60);
  });

  it("consolidates an existing chronology deterministically without consuming another draw", () => {
    const input = fixture();
    const random = { next: vi.fn(createMatchRandom(1, seed).next) };
    const generated = generateMatchEvents(input, random, { diagnostics: true });
    const draws = random.next.mock.calls.length;
    expect(draws).toBeGreaterThan(0);
    expect(generated).not.toHaveProperty("statistics");

    const consolidated = consolidateMatch(generated);
    expect(consolidated.events).toBe(generated.events);
    expect(consolidateMatch(generated)).toEqual(consolidated);
    expect(random.next).toHaveBeenCalledTimes(draws);
    expect(JSON.stringify(consolidated)).toBe(JSON.stringify(run(input, true)));
    expect(generateSeededMatchEvents({ input, seedHex: seed }, { diagnostics: true })).toEqual(generated);
  });

  it("links each shot to an earlier chance and derives saves, goals and assists", () => {
    const result = run(fixture());
    const shots = result.events.filter(event => event.type === "shot");
    expect(shots.length).toBeGreaterThan(0);
    for (const shot of shots) {
      expect(result.events[shot.chanceSequence - 1]).toMatchObject({
        type: "chance", playerId: shot.playerId, side: shot.side, minute: shot.minute
      });
      expect(shot.chanceSequence).toBeLessThan(shot.sequence);
      if (shot.assistId !== null) {
        expect(shot.outcome).toBe("goal");
        expect(shot.assistId).not.toBe(shot.playerId);
      }
    }
    expect(result.regulation.homeGoals + result.regulation.awayGoals).toBe(shots.filter(shot => shot.outcome === "goal").length);
    expect(result.statistics.home.saves + result.statistics.away.saves).toBe(shots.filter(shot => shot.outcome === "saved").length);
  });

  it("rejects an open or ineligible starter before consulting the random source", () => {
    const input = fixture();
    const random = { next: vi.fn() };
    const home = input.home;
    const open = { ...home, starters: home.starters.map((slot, index) => index === 0 ? { ...slot, occurrenceId: null } : slot) };
    const blocked = { ...home, players: home.players.map((player, index) => ({ ...player, eligible: index !== 0 })) };
    expect(() => simulateMatch({ ...input, home: open }, random)).toThrow(expect.objectContaining({ code: "match_lineup_incomplete" }));
    expect(() => simulateMatch({ ...input, home: blocked }, random)).toThrow(expect.objectContaining({ code: "match_player_ineligible" }));
    expect(random.next).not.toHaveBeenCalled();
  });

  it("keeps an improvised goalkeeper and applies a removal only from its minute", () => {
    const input = fixture();
    const outOccurrenceId = input.home.starters[0]!.occurrenceId!;
    const home = { ...input.home, players: input.home.players.map(player =>
      player.occurrenceId === outOccurrenceId ? { ...player, primaryPosition: "CM" } : player) };
    const baseline = run({ ...input, home });
    const changed = run({
      ...input, home, changes: [{ minute: 37, side: "home", reason: "injected_removal", outOccurrenceId }]
    }, true);
    expect(changed.events.filter(event => event.minute < 37)).toEqual(baseline.events.filter(event => event.minute < 37));
    expect(changed.events.find(event => event.minute === 37)).toMatchObject({ type: "field_change", outOccurrenceId });
    expect(changed.events.filter(event => event.type === "shot" && event.side === "away" && event.minute >= 37)
      .every(event => event.type === "shot" && event.keeperId === null)).toBe(true);
    expect(changed.diagnostics?.filter(row => row.minute >= 37).every(row =>
      row.side === "home" ? row.activePlayers === 10 : row.oppositionPlayers === 10)).toBe(true);
  });

  it("uses the aggregate for a return leg and preserves its regulation result", () => {
    const input = fixture();
    const format: KnockoutFormat = { legsPerTie: 2, extraTime: claim(true), awayGoals: claim(false), penalties: claim(true) };
    const result = simulateMatch({
      ...input, fixture: { ...input.fixture, rules: {
        kind: "cup-second-leg", format, firstLeg: { leg: 1, homeClubId: "away", awayClubId: "home", homeGoals: 2, awayGoals: 1 }
      } }
    }, { next: () => 0.99 });
    expect(result.decision).toMatchObject({ winnerClubId: "away", reason: "aggregate", regulation: { homeGoals: 2, awayGoals: 1 } });
    expect(toCalendarResult(result)).toEqual({ homeGoals: 0, awayGoals: 0 });
    expect(result.events.at(-1)?.minute).toBe(90);
  });

  it("propagates an unknown extra-time rule if the end of regulation requires it", () => {
    const input = fixture();
    const format: KnockoutFormat = {
      legsPerTie: 1, extraTime: { status: "unknown", reason: "Regra indisponível" }, awayGoals: claim(false), penalties: claim(true)
    };
    expect(() => simulateMatch({
      ...input, fixture: { ...input.fixture, rules: { kind: "cup-single", format } }
    }, { next: () => 0.99 })).toThrow("CUP_RULE_PENDING");
  });

  it("uses the v1 random stream and rejects unsupported seeds and versions", () => {
    const random = createMatchRandom(1, "00000001000000020000000300000004");
    expect(random.next() * 2 ** 32).toBe(11520);
    expect(random.next() * 2 ** 32).toBe(0);
    expect(() => createMatchRandom(1, "0".repeat(32))).toThrow(expect.objectContaining({ code: "match_seed_invalid" }));
    expect(() => createMatchRandom(2, seed)).toThrow(expect.objectContaining({ code: "match_engine_version_unsupported" }));
  });
});


describe("compact sporting history v1", () => {
  it("reconstructs every event type, authors, changes, score and decision after JSON transport", () => {
    const events: MatchEvent[] = [];
    function append(event: EventDetail, minute: number, second: number, period: MatchEvent["period"] = "first_half") {
      events.push({ ...event, sequence: events.length + 1, minute, second, period });
    }
    append({ type: "period_start" }, 0, 0);
    append({ type: "possession", side: "home", seconds: 31, source: "restart" }, 1, 0);
    append({ type: "progression", side: "home", passerId: "pass", receiverId: "shot", zone: "left" }, 1, 3);
    append({ type: "chance", side: "home", playerId: "shot", quality: 0.71972213212 }, 1, 21);
    append({ type: "shot", side: "home", playerId: "shot", keeperId: "keeper-away", outcome: "goal",
      assistId: "pass", chanceSequence: 4 }, 1, 30);
    append({ type: "turnover", side: "away", playerId: "pass-away", recoveredById: "pass" }, 1, 36);
    append({ type: "field_change", side: "home", reason: "injected_removal", outOccurrenceId: "keeper-home" }, 6, 0);
    append({ type: "field_change", side: "away", reason: "injected_substitution",
      outOccurrenceId: "pass-away", inOccurrenceId: "replacement" }, 6, 0);
    append({ type: "period_end" }, 45, 59);
    append({ type: "period_start" }, 46, 0, "second_half");
    append({ type: "chance", side: "home", playerId: "shot", quality: 0.5 }, 90, 42, "second_half");
    append({ type: "shot", side: "home", playerId: "shot", keeperId: "keeper-away", outcome: "saved",
      assistId: null, chanceSequence: 11 }, 90, 55, "second_half");
    append({ type: "period_end" }, 90, 59, "second_half");
    append({ type: "period_start" }, 91, 0, "extra_first_half");
    append({ type: "period_end" }, 105, 59, "extra_first_half");
    append({ type: "period_start" }, 106, 0, "extra_second_half");
    append({ type: "period_end" }, 120, 59, "extra_second_half");
    append({ type: "period_start" }, 120, 59, "shootout");
    for (let round = 1; round <= 5; round++) {
      append({ type: "penalty", side: "home", playerId: "home-" + round, keeperId: "keeper-away",
        outcome: round === 5 ? "goal" : "saved" }, 120, 59, "shootout");
      append({ type: "penalty", side: "away", playerId: "away-" + round, keeperId: null, outcome: "off_target" }, 120, 59, "shootout");
    }
    append({ type: "period_end" }, 120, 59, "shootout");
    const regulation = { homeGoals: 1, awayGoals: 0 };
    const extraTime = { homeGoals: 0, awayGoals: 0 };
    const penalties = { homeGoals: 1, awayGoals: 0 };
    const decision = { reason: "penalties" as const, winnerClubId: "home",
      regulation: { homeGoals: 1, awayGoals: 1 }, extraTime, penalties };
    const timeline = { events, regulation, extraTime, penalties, decision };
    const compact = encodeMatchTimeline(fixture(), { ...timeline, diagnostics: [] });
    const wire = JSON.stringify(compact);
    const decoded = decodeMatchTimeline(JSON.parse(wire) as CompactMatchTimeline);

    expect(compact).toMatchObject({ schemaVersion: 1, engineVersion: 1, parametersVersion: 1 });
    expect(compact.athletes.filter(id => id === "shot")).toHaveLength(1);
    expect(decoded).toStrictEqual(timeline);
    expect(consolidateMatch(decoded)).toEqual(consolidateMatch(timeline));
    expect(wire.length).toBeLessThan(JSON.stringify(timeline).length);
    expect(() => decodeMatchTimeline({ ...compact, schemaVersion: 2 } as unknown as CompactMatchTimeline))
      .toThrow(expect.objectContaining({ code: "match_timeline_version_unsupported" }));
    expect(() => encodeMatchTimeline(fixture(), { ...timeline, events: events.slice(1) }))
      .toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
  });

  it("keeps the complete sporting facts in compact batch results", () => {
    const input = fixture();
    const changed: MatchInput = { ...input, attemptId: "compact-paired", changes: [{
      minute: 23, side: "away", reason: "injected_removal", outOccurrenceId: input.away.starters[0]!.occurrenceId!
    }] };
    const jobs = [{ input, seedHex: seed }, { input: changed, seedHex: seed }];
    const original = [...simulateMatchBatch(jobs)];
    const compact = [...simulateMatchBatch(jobs, { includeTimeline: "compact" })];
    for (const [index, item] of compact.entries()) {
      const { compactTimeline, ...summary } = item;
      const rest = original[index]!;
      expect({ ...summary, events: decodeMatchTimeline(compactTimeline).events }).toStrictEqual(rest);
      expect(consolidateMatch(decodeMatchTimeline(compactTimeline)).statistics).toEqual(rest.statistics);
    }
  });
});

describe("match simulation batch", () => {
  it("reads only when the caller asks for the next sporting result", () => {
    const input = fixture();
    const pulls = vi.fn();
    const jobs = function* () {
      for (const attemptId of ["batch-1", "batch-2", "batch-3"]) {
        pulls(attemptId);
        yield { input: { ...input, attemptId }, seedHex: seed };
      }
    };
    const batch = simulateMatchBatch(jobs());
    expect(pulls).not.toHaveBeenCalled();
    const first = batch.next();
    expect(pulls).toHaveBeenCalledExactlyOnceWith("batch-1");
    expect(first.value).toMatchObject({ attemptId: "batch-1", editionId: "edition-unit", matchId: "match-unit" });
    expect(first.value.events[0]).toMatchObject({ type: "period_start", minute: 0 });
    expect(first.value).not.toHaveProperty("diagnostics");
    batch.return?.();
    expect(pulls).toHaveBeenCalledTimes(1);
  });

  it("preserves individual results and chronology in either order, including a paired seed", () => {
    const input = fixture();
    const jobs = [
      { input: { ...input, attemptId: "batch-a" }, seedHex: seed },
      { input: { ...input, attemptId: "batch-b", fixture: { ...input.fixture, venue: "home" as const } }, seedHex: seed }
    ];
    const inspect = { includeTimeline: true, diagnostics: true };
    const forward = [...simulateMatchBatch(jobs, inspect)];
    const reversed = [...simulateMatchBatch([...jobs].reverse(), inspect)];
    expect(forward).toEqual(reversed.reverse());
    for (const [index, job] of jobs.entries()) {
      expect(forward[index]).toEqual({
        attemptId: job.input.attemptId, editionId: job.input.fixture.editionId, matchId: job.input.fixture.matchId,
        ...simulateSeededMatch(job, { diagnostics: true })
      });
    }
    const compact = [...simulateMatchBatch(jobs, { includeTimeline: false })];
    for (const [index, result] of compact.entries()) {
      expect(result).toEqual(expect.objectContaining({
        regulation: forward[index]!.regulation, statistics: forward[index]!.statistics
      }));
      expect(result).not.toHaveProperty("events");
      expect(result.diagnostics).toBeUndefined();
    }
  });
});

import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { generateSeededMatchEvents, simulateMatchBatch, simulateSeededMatch } from "../../src/modules/match-simulation/application/index.js";
import { createDirectMatchBlockExecutor, executeMatchDay, startMatchDay, type DayMatchAttempt }
  from "../../src/modules/match-simulation/application/match-day-execution.js";
import type { PreparedMatchDay } from "../../src/modules/match-simulation/application/match-day-preparation.js";
import { consolidateMatch, createMatchRandom, decodeMatchTimeline, encodeMatchTimeline, generateMatchEvents,
  simulateMatch, toCalendarResult, type CompactMatchTimeline, type MatchEvent, type MatchInput, type MatchTeam }
  from "../../src/modules/match-simulation/domain/index.js";
import type { EvidenceClaim, KnockoutFormat } from "../../src/modules/competition-catalog/domain/model.js";
import { formations } from "../../src/modules/tactics/domain/lineup.js";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { deriveMatchRosterDigest } from "../../src/modules/match-simulation/infrastructure/match-worker-pool.js";
import { knockout, qaSample, qaMatch, qaSeed, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";
import { syntheticDay } from "../qa/match-simulation-r3-qa-publication-wire.js";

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
    expect(() => createMatchRandom(99, seed)).toThrow(expect.objectContaining({ code: "match_engine_version_unsupported" }));
  });
});


describe("compact sporting history v1", () => {
  it("reconstructs every event type, authors, changes, score and decision after JSON transport", () => {
    const original = qaMatch(qaTeam("home", 60, "4-3-3", 1), qaTeam("away", 60, "4-3-3", 1));
    const input: MatchInput = {
      ...original,
      fixture: { ...original.fixture, rules: {
        kind: "cup-single", format: { legsPerTie: 1, extraTime: claim(true), penalties: claim(true), awayGoals: claim(false) }
      } },
      changes: [{
        minute: 6, side: "away", reason: "injected_substitution",
        outOccurrenceId: original.away.starters[5]!.occurrenceId!, inOccurrenceId: original.away.reserves[0]!
      }]
    };
    const timeline = qaSample.slice(0, 64).map(seedHex => generateSeededMatchEvents({ input, seedHex }))
      .find(match => match.penalties && match.events.some(event => event.type === "shot" && event.assistId !== null));
    expect(timeline).toBeDefined();
    const events = timeline!.events;
    expect(new Set(events.map(event => event.type))).toEqual(new Set([
      "period_start", "period_end", "field_change", "possession", "progression", "turnover", "chance", "shot", "penalty"
    ]));
    const compact = encodeMatchTimeline(input, { ...timeline!, diagnostics: [] });
    const wire = JSON.stringify(compact);
    const decoded = decodeMatchTimeline(JSON.parse(wire), input);

    expect(compact).toMatchObject({ schemaVersion: 1, engineVersion: 1, parametersVersion: 1 });
    expect(new Set(compact.athletes).size).toBe(compact.athletes.length);
    expect(decoded).toStrictEqual(timeline);
    expect(consolidateMatch(decoded)).toEqual(consolidateMatch(timeline!));
    expect(wire.length).toBeLessThan(JSON.stringify(timeline).length);
    expect(() => decodeMatchTimeline({ ...compact, schemaVersion: 2 } as unknown as CompactMatchTimeline))
      .toThrow(expect.objectContaining({ code: "match_timeline_version_unsupported" }));
    expect(() => encodeMatchTimeline(fixture(), { ...timeline!, events: events.slice(1) }))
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

describe.each([[1, 38001], [2, 38004]] as const)("compact sporting history v%i possession and shootout order", (version, seedIndex) => {
  const original = qaMatch();
  const input: MatchInput = {
    ...original, engineVersion: version, parametersVersion: version,
    fixture: { ...original.fixture, rules: { kind: "cup-single", format: knockout(1, false) } },
    changes: (["home", "away"] as const).flatMap(side => [0, 1, 10, 2].map((index, minute) => ({
      side, minute: minute + 1, reason: "injected_removal" as const, outOccurrenceId: original[side].starters[index]!.occurrenceId!
    })))
  };
  const timeline = generateSeededMatchEvents({ input, seedHex: qaSeed(seedIndex) });

  it("checks taker rotation and the engine's order when the frozen teams are available", () => {
    const kicks = timeline.events.filter(event => event.type === "penalty");
    expect(kicks[0]?.side).toBe(kicks[2]?.side);
    expect(kicks[0]?.playerId).not.toBe(kicks[2]?.playerId);
    const thirdKick = kicks[2]!;
    const duplicated = timeline.events.map(event => event.sequence === thirdKick.sequence ?
      { ...thirdKick, playerId: kicks[0]!.playerId } : event);
    const reordered = timeline.events.map(event => {
      if (event.sequence === kicks[0]!.sequence) return { ...kicks[0]!, playerId: thirdKick.playerId };
      if (event.sequence === thirdKick.sequence) return { ...thirdKick, playerId: kicks[0]!.playerId };
      return event;
    });
    expect(decodeMatchTimeline(encodeMatchTimeline(input, timeline), input)).toEqual(timeline);
    expect(() => decodeMatchTimeline(encodeMatchTimeline(input, { ...timeline, events: duplicated })))
      .toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
    expect(() => decodeMatchTimeline(encodeMatchTimeline(input, { ...timeline, events: reordered }), input))
      .toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
  });

  it("checks possession sources and sides at the kickoff and after a turnover or shot", () => {
    const firstPossession = timeline.events.find(event => event.type === "possession")!;
    const secondHalf = timeline.events.find(event => event.type === "possession" && event.period === "second_half")!;
    const afterTurnover = timeline.events.find((event, index) => event.type === "possession" &&
      timeline.events[index - 1]?.type === "turnover" && timeline.events[index - 1]?.minute !== event.minute)!;
    const afterShot = timeline.events.find((event, index) => event.type === "possession" && timeline.events[index - 1]?.type === "shot")!;
    const tampered = [
      { ...firstPossession, source: "retained" as const },
      { ...secondHalf, side: firstPossession.side },
      { ...afterTurnover, source: "retained" as const },
      { ...afterShot, source: "recovered" as const }
    ];
    expect(decodeMatchTimeline(encodeMatchTimeline(input, timeline))).toEqual(timeline);
    for (const replacement of tampered) {
      expect(replacement.type).toBe("possession");
      const events = timeline.events.map(event => event.sequence === replacement.sequence ? replacement : event);
      expect(() => decodeMatchTimeline(encodeMatchTimeline(input, { ...timeline, events })))
        .toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
    }
  });
});

it("checks the deciding score even when a cup chronology has no frozen input to identify its format", () => {
  const original = qaMatch();
  const input: MatchInput = { ...original, engineVersion: 2, parametersVersion: 2,
    fixture: { ...original.fixture, rules: { kind: "cup-single", format: knockout(1, false) } } };
  const timeline = generateSeededMatchEvents({ input, seedHex: qaSeed(40006) });
  expect(timeline.decision?.reason).toBe("penalties");
  expect(decodeMatchTimeline(encodeMatchTimeline(input, timeline))).toEqual(timeline);
  const altered = encodeMatchTimeline(input, { ...timeline, decision: {
    ...timeline.decision!, regulation: { ...timeline.decision!.regulation, homeGoals: 99 }
  } });
  expect(() => decodeMatchTimeline(altered)).toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
  expect(() => decodeMatchTimeline(altered, input)).toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
});

it("rejects a replacement keeper inferred from shot data without a corresponding field change", () => {
  const input: MatchInput = { ...qaMatch(), engineVersion: 2, parametersVersion: 2 };
  const timeline = generateSeededMatchEvents({ input, seedHex: qaSeed(43000) });
  const [firstShot, secondShot, thirdShot] = timeline.events.filter(event => event.type === "shot").filter(event => event.side === "away");
  const passer = timeline.events.filter(event => event.type === "progression").find(event => event.side === "home");
  expect(passer?.type).toBe("progression");
  expect(firstShot?.keeperId).toBe(thirdShot?.keeperId);
  expect(firstShot?.keeperId).not.toBe(passer!.passerId);
  const events = timeline.events.map(event => event.sequence === secondShot!.sequence ?
    { ...secondShot!, keeperId: passer!.passerId } : event);
  expect(decodeMatchTimeline(encodeMatchTimeline(input, timeline))).toEqual(timeline);
  expect(() => decodeMatchTimeline(encodeMatchTimeline(input, { ...timeline, events })))
    .toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
});

it("rejects a twelfth inferred starter and a keeper reassignment without a compatible departure", () => {
  const input: MatchInput = { ...qaMatch(), engineVersion: 2, parametersVersion: 2 };
  const timeline = generateSeededMatchEvents({ input, seedHex: qaSeed(43000) });
  const firstTurnover = timeline.events.find(event => event.type === "turnover")!;
  const withExtra = timeline.events.map(event => event.sequence === firstTurnover.sequence ?
    { ...firstTurnover, recoveredById: "extra-athlete" } : event);
  const [opening, ...tail] = timeline.events;
  const fakeReassignment: MatchEvent = { type: "keeper_reassigned", side: "home", playerId: input.home.starters[0]!.occurrenceId!,
    minute: 1, second: 0, sequence: 2, period: "first_half" };
  const withoutExit = [opening!, fakeReassignment, ...tail.map(event => ({ ...event, sequence: event.sequence + 1,
    ...(event.type === "shot" && { chanceSequence: event.chanceSequence + 1 }) }))];
  for (const events of [withExtra, withoutExit]) {
    expect(() => decodeMatchTimeline(encodeMatchTimeline(input, { ...timeline, events })))
      .toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
  }
  expect(decodeMatchTimeline(encodeMatchTimeline(input, timeline))).toEqual(timeline);
});

function dayWithManager() {
  const day = syntheticDay(8, 0, { account: "00000000-0000-4000-a000-000000002901", save: "00000000-0000-4000-a000-000000002902",
    request: "qa-astra-day", revision: 24, target: "2027-07-29", engine: 2, params: 2, packet: 2 }, true);
  const request = { scope: day.scope, date: day.date, expectedSaveRevision: day.saveRevision, expectedCalendarRevision: day.calendarRevision };
  const attempts = new Map<string, DayMatchAttempt>(day.fixtures.map((fixture, index) => [calendarMatchKey(fixture),
    { attemptId: "qa-attempt-" + index, seedHex: qaSeed(index) }]));
  return { day, request, attempts };
}

it.each(["missing", "additional", "duplicate-id", "bad-versions", "bad-seed"])(
  "rejects the %s day attempt before dispatching even the manager", async problem => {
    const { day, request, attempts } = dayWithManager();
    const fixtureKey = calendarMatchKey(day.fixtures[0]!);
    const attempt = attempts.get(fixtureKey)!;
    if (problem === "missing") attempts.delete(fixtureKey);
    if (problem === "additional") attempts.set("extra", { ...attempt, attemptId: "extra" });
    if (problem === "duplicate-id") attempts.set(fixtureKey, { ...attempt, attemptId: attempts.get(calendarMatchKey(day.fixtures[1]!))!.attemptId });
    if (problem === "bad-versions") attempts.set(fixtureKey, { ...attempt, versions: { engineVersion: 1, parametersVersion: 2 } });
    if (problem === "bad-seed") attempts.set(fixtureKey, { ...attempt, seedHex: "" });
    const submit = vi.fn(createDirectMatchBlockExecutor().submit);
    const started = startMatchDay({
      async prepare(_request, options) {
        options?.onManagerPrepared?.({ ...day, fixtures: day.fixtures.slice(-1) }, day.fixtures);
        return day;
      },
      async revalidate() {}
    }, request, { attempts }, { parallelism: 1, submit });
    const code = problem === "bad-seed" ? "match_seed_invalid" : problem === "bad-versions" ? "match_version_unsupported" : "match_day_attempts_invalid";
    await expect(started.manager).rejects.toMatchObject({ code });
    await expect(started.blocks[Symbol.asyncIterator]().next()).rejects.toMatchObject({ code });
    expect(submit).not.toHaveBeenCalled();
  }
);

it("discards the calculated manager timeline when the same snapshot later fails", async () => {
  const { day, request, attempts } = dayWithManager();
  let failReading!: (error: Error) => void;
  const reading = new Promise<PreparedMatchDay>((_resolve, reject) => { failReading = reject; });
  const submit = vi.fn(createDirectMatchBlockExecutor().submit);
  const started = startMatchDay({
    prepare(_request, options) {
      options?.onManagerPrepared?.({ ...day, fixtures: day.fixtures.slice(-1) }, day.fixtures);
      return reading;
    },
    async revalidate() {}
  }, request, { attempts }, { parallelism: 1, submit });
  expect(submit).toHaveBeenCalledTimes(1);
  expect((await submit.mock.results[0]?.value)?.manager).toBe(true);
  failReading(new Error("restante do snapshot indisponível"));
  await expect(started.manager).rejects.toThrow("restante do snapshot indisponível");
  await expect(started.blocks[Symbol.asyncIterator]().next()).rejects.toThrow("restante do snapshot indisponível");
  expect(submit.mock.calls[0]?.[1]?.aborted).toBe(true);
});

it.each([false, true])("rejects a ready block after cancellation (first block consumed: %s)", async consumed => {
  const { day, request, attempts } = dayWithManager();
  const direct = createDirectMatchBlockExecutor();
  const submit = vi.fn(direct.submit);
  const started = startMatchDay({
    async prepare() { return day; },
    async revalidate() {}
  }, request, { attempts, blockSize: 1 }, { ...direct, overlapsConsumer: true, submit });
  const iterator = started.blocks[Symbol.asyncIterator]();

  await started.prepared;
  expect((await started.manager)?.manager).toBe(true);
  // Drain the microtasks of the eager pull before cancelling, without relying on a timer duration.
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(submit).toHaveBeenCalledTimes(2);
  expect((await submit.mock.results[1]?.value)?.compact.byteLength).toBeGreaterThan(0);
  if (consumed) expect((await iterator.next()).value).toMatchObject({ manager: true });

  started.cancel();
  await expect(iterator.next()).rejects.toMatchObject({ name: "AbortError" });
  expect(await iterator.next()).toMatchObject({ done: true });
  expect(submit).toHaveBeenCalledTimes(2);
});

it("rejects cancellation after delivering the last block", async () => {
  const { day, request, attempts } = dayWithManager();
  const fixtures = [day.fixtures[0]!, day.fixtures.at(-1)!];
  const keys = new Set(fixtures.map(calendarMatchKey));
  const started = startMatchDay({
    async prepare() { return { ...day, fixtures }; },
    async revalidate() {}
  }, request, { attempts: new Map([...attempts].filter(([id]) => keys.has(id))), blockSize: 1 }, createDirectMatchBlockExecutor());
  const iterator = started.blocks[Symbol.asyncIterator]();

  expect((await iterator.next()).value).toMatchObject({ manager: true });
  expect((await iterator.next()).value).toMatchObject({ manager: false });
  started.cancel();
  await expect(iterator.next()).rejects.toMatchObject({ name: "AbortError" });
  expect(await iterator.next()).toMatchObject({ done: true });
});

it.each(["home", "away", "changes"] as const)("ignores %s inside attempt versions under the same match binding", async extra => {
  const { day, attempts } = dayWithManager();
  const only = day.fixtures[0]!;
  const key = calendarMatchKey(only);
  const prepared = { ...day, fixtures: [only], managerClubId: "idle" };
  const cleanVersions = { engineVersion: 2, parametersVersion: 2 } as const;
  const attempt = { ...attempts.get(key)!, versions: cleanVersions };
  const value = extra === "changes" ? [{ minute: 1, side: "home", reason: "injected_removal", outOccurrenceId: "IMPOSTOR" }] :
    qaTeam(extra === "home" ? only.homeClubId : only.awayClubId, 90);
  const injected = { ...attempt, versions: { ...cleanVersions, [extra]: value } };
  const direct = createDirectMatchBlockExecutor();
  const block = { day, roster: day.roster!, manager: false, jobs: [{ fixture: only, attempt }] };
  const expected = (await direct.submit(block)).compact;
  const unsafeInput = { ...block, jobs: [{ fixture: only, attempt: injected }] };
  const observed = await direct.submit(unsafeInput).then(result => Buffer.from(result.compact).equals(Buffer.from(expected)), () => false);
  expect(observed).toBe(true);

  const submit = vi.fn(direct.submit);
  const iterator = executeMatchDay(prepared, { attempts: new Map([[key, injected]]) }, { ...direct, submit })[Symbol.asyncIterator]();
  expect((await iterator.next()).done).toBe(false);
  const submitted = submit.mock.calls[0]![0];
  expect(submitted.preload).toBeUndefined();
  if (!submitted.preload) expect(submitted.jobs[0]?.attempt.versions).toStrictEqual(cleanVersions);
  expect((await iterator.next()).done).toBe(true);
});

it("binds rosters across captures, including aliases and missing fields, to the effective participants and tactical state", () => {
  const { day } = dayWithManager();
  const fixture = day.fixtures[0]!;
  const roster = day.roster!;
  const material = { fitness: 70, restored: false, optional: undefined, rating: -0 };
  const nextRoster = () => {
    const copy = structuredClone(roster);
    const home = copy.clubs.get(fixture.homeClubId)!;
    home.players[0]!.initialState = { condicao_fisica: 70, material, alias: material };
    return copy;
  };
  const binder = nextRoster();
  const expected = deriveMatchRosterDigest(binder, [fixture]);
  expect(deriveMatchRosterDigest(structuredClone(binder), [fixture])).toBe(expected);
  expect(deriveMatchRosterDigest({ ...binder, clubs: new Map([...binder.clubs].reverse()) }, [fixture, fixture])).toBe(expected);

  const changedPlayer = nextRoster();
  changedPlayer.clubs.get(fixture.homeClubId)!.players[0]!.occurrenceId += "-alternative";
  expect(deriveMatchRosterDigest(changedPlayer, [fixture])).not.toBe(expected);
  const changedFitness = nextRoster();
  changedFitness.clubs.get(fixture.homeClubId)!.players[0]!.initialState = { condicao_fisica: 71, material, alias: material };
  expect(deriveMatchRosterDigest(changedFitness, [fixture])).not.toBe(expected);
  const changedCoach = nextRoster();
  const clubs = new Map(changedCoach.clubs);
  clubs.set(fixture.homeClubId, { ...clubs.get(fixture.homeClubId)!, coachStyle: "vertical" });
  expect(deriveMatchRosterDigest({ ...changedCoach, clubs }, [fixture])).not.toBe(expected);
  const changedAlias = nextRoster();
  changedAlias.clubs.get(fixture.homeClubId)!.players[0]!.initialState = { condicao_fisica: 70, material, alias: { ...material } };
  expect(deriveMatchRosterDigest(changedAlias, [fixture])).not.toBe(expected);
  const omitted = nextRoster();
  const noOptional = { fitness: 70, restored: false, rating: -0 };
  omitted.clubs.get(fixture.homeClubId)!.players[0]!.initialState = { condicao_fisica: 70, material: noOptional, alias: noOptional };
  expect(deriveMatchRosterDigest(omitted, [fixture])).not.toBe(expected);
  const renamedUndefined = nextRoster();
  const renamed = { fitness: 70, restored: false, another: undefined, rating: -0 };
  renamedUndefined.clubs.get(fixture.homeClubId)!.players[0]!.initialState = { condicao_fisica: 70, material: renamed, alias: renamed };
  expect(deriveMatchRosterDigest(renamedUndefined, [fixture])).not.toBe(expected);
  const circular = { next: undefined as unknown };
  circular.next = circular;
  changedAlias.clubs.get(fixture.homeClubId)!.players[0]!.initialState = circular;
  expect(() => deriveMatchRosterDigest(changedAlias, [fixture])).toThrow(expect.objectContaining({ code: "match_player_profile_invalid" }));
});

it.each([
  [1, "d3df0dbccab63f4bd2e20fba9f88737457fe507a3edc3cf1a731548e8c4030e0"],
  [2, "9672e04f3497c9149c539081122543a1b9c44a823ab7667b3d0a7ee1a1ccf77e"]
] as const)("replays the complete R3 version %i fixture after calibration", (version, expected) => {
  const input = { ...qaMatch(qaTeam("a", 85), qaTeam("b", 35)), engineVersion: version, parametersVersion: version };
  const result = simulateSeededMatch({ input, seedHex: qaSeed(351090) });
  expect(createHash("sha256").update(JSON.stringify(result)).digest("hex")).toBe(expected);
});

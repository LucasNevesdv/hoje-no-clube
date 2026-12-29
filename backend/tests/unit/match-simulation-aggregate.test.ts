import { describe, expect, it } from "vitest";
import { simulateSeededMatch, simulateSeededMatchAggregate, type MatchSimulationJob }
  from "../../src/modules/match-simulation/application/match-execution.js";
import { createMatchRandom, simulateMatch, simulateMatchAggregate, toCalendarResult, type MatchInput }
  from "../../src/modules/match-simulation/domain/index.js";
import { deepFreeze, knockout, qaMatch, qaSeed, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";

function checkAggregate(job: MatchSimulationJob, full = simulateSeededMatch(job)) {
  const aggregate = simulateSeededMatchAggregate(job);
  expect(aggregate).toStrictEqual({
    regulation: full.regulation,
    ...(full.extraTime && { extraTime: full.extraTime }),
    ...(full.penalties && { penalties: full.penalties }),
    ...(full.decision && { decision: full.decision }),
    scorers: { home: full.statistics.home.playerGoals, away: full.statistics.away.playerGoals }, cards: [], injuries: []
  });
  expect(toCalendarResult(aggregate)).toStrictEqual(toCalendarResult(full));
  return aggregate;
}

describe.each([1, 2] as const)("aggregate sporting facts v%i", version => {
  const original = qaMatch(qaTeam("home", 60, "4-3-3", 1), qaTeam("away", 60, "4-3-3", 1));
  const league: MatchInput = deepFreeze({ ...original, engineVersion: version, parametersVersion: version });

  it("returns only the score and goal authors and uses the same draws as the complete match", () => {
    const input: MatchInput = deepFreeze({ ...league, changes: [{
      side: "away", minute: 8, reason: "injected_removal", outOccurrenceId: league.away.starters[0]!.occurrenceId!
    }] });
    const job = { input, seedHex: qaSeed(43100) };
    const completeRandom = createMatchRandom(version, job.seedHex);
    const aggregateRandom = createMatchRandom(version, job.seedHex);
    const completeDraws: number[] = [], aggregateDraws: number[] = [];
    const full = simulateMatch(input, { next() {
      const value = completeRandom.next();
      completeDraws.push(value);
      return value;
    } });
    const aggregate = simulateMatchAggregate(input, { next() {
      const value = aggregateRandom.next();
      aggregateDraws.push(value);
      return value;
    } });
    expect(full.events).toContainEqual(expect.objectContaining({ type: "field_change", reason: "injected_removal" }));
    expect(aggregate).toStrictEqual(checkAggregate(job, full));
    expect(aggregateDraws).toEqual(completeDraws);
    expect(completeDraws.length).toBeGreaterThan(0);
  });

  it("keeps regulation, extra-time goals and shootout scores separate", () => {
    const single: MatchInput = { ...league, fixture: { ...league.fixture, rules: { kind: "cup-single", format: knockout(1, true) } } };
    const firstLeg = { leg: 1, homeClubId: league.away.clubId, awayClubId: league.home.clubId, homeGoals: 1, awayGoals: 1 };
    const secondLeg: MatchInput = { ...league, fixture: {
      ...league.fixture, rules: { kind: "cup-second-leg", format: knockout(2, true), firstLeg }
    } };
    for (const input of [single, secondLeg]) {
      let decidingExtraTime = false, decidingShootout = false;
      for (let sample = 0; sample < 96 && !(decidingExtraTime && decidingShootout); sample++) {
        const job = { input, seedHex: qaSeed(43200 + sample) };
        const full = simulateSeededMatch(job);
        if (!full.extraTime) continue;
        const aggregate = checkAggregate(job, full);
        expect(aggregate.decision?.reason).toBe(full.penalties ? "penalties" : "extra_time");
        expect(Object.values(aggregate.scorers.home).reduce((total, count) => total + count, 0))
          .toBe(aggregate.regulation.homeGoals + full.extraTime.homeGoals);
        expect(Object.values(aggregate.scorers.away).reduce((total, count) => total + count, 0))
          .toBe(aggregate.regulation.awayGoals + full.extraTime.awayGoals);
        if (full.penalties) decidingShootout = true;
        else decidingExtraTime = true;
      }
      expect({ decidingExtraTime, decidingShootout }).toEqual({ decidingExtraTime: true, decidingShootout: true });
    }
  });

  it("produces the same aggregate when replayed or reordered and can vary with the seed", () => {
    const jobs = Array.from({ length: 8 }, (_, index) => ({ input: league, seedHex: qaSeed(43400 + index) }));
    const forward = jobs.map(job => checkAggregate(job));
    const reverse = [...jobs].reverse().map(job => simulateSeededMatchAggregate(job));
    expect(reverse.reverse()).toStrictEqual(forward);
    expect(new Set(forward.map(item => JSON.stringify(item))).size).toBeGreaterThan(1);
  });
});

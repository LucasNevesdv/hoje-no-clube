import { describe, expect, it } from "vitest";
import { simulateMatchBatch, simulateSeededMatch, type MatchSimulationJob } from "../../src/modules/match-simulation/application/index.js";
import { decodeMatchTimeline } from "../../src/modules/match-simulation/domain/index.js";
import { deepFreeze, qaMatch, qaSeed, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";

describe("independência entre partidas da TASK-029 R3", () => {
  it.each([
    [2, [78027, 78050, 78096, 78099, 78136, 78138, 78144, 78158, 78179, 78231]],
    [3, [78040, 78049, 78050, 78081, 78096, 78098, 78099, 78100, 78101, 78123]]
  ] as const)("V%i permite dez vitórias legítimas seguidas do azarão e preserva todos os fatos em outras ordens", (version, directed) => {
    const fixture = qaMatch(qaTeam("favorito", 78), qaTeam("azarao", 61));
    // Prova dirigida de possibilidade. Sementes selecionadas individualmente entre 78000 e 78231.
    // A frequência imparcial de zebras é medida em outro ensaio com sementes pré-fixadas.

    const job = (index: number): MatchSimulationJob => deepFreeze({
      seedHex: qaSeed(index),
      input: { ...fixture, engineVersion: version, parametersVersion: version,
        attemptId: "qa-independence-attempt-" + index,
        fixture: { ...fixture.fixture, matchId: "qa-independence-match-" + index } }
    });
    const streak = directed.map(job);
    const interleaved = streak.flatMap((item, index) => [job(90000 + index), item]);
    const references = new Map(interleaved.map(item => [item.input.attemptId, simulateSeededMatch(item)]));

    for (const item of streak) {
      const result = references.get(item.input.attemptId)!;
      expect(result.regulation.awayGoals).toBeGreaterThan(result.regulation.homeGoals);
      const goals = result.events.filter(event => event.type === "shot" && event.side === "away" && event.outcome === "goal");
      expect(goals).toHaveLength(result.regulation.awayGoals);
      for (const goal of goals) {
        if (goal.type !== "shot") throw new Error("Gol sem finalização");
        expect(result.events[goal.chanceSequence - 1]).toMatchObject({ type: "chance", side: "away", playerId: goal.playerId });
      }
    }

    for (const jobs of [streak, [...streak].reverse(), interleaved]) {
      for (const [index, item] of [...simulateMatchBatch(jobs)].entries()) {
        const { attemptId, matchId, editionId, ...result } = item;
        expect({ attemptId, matchId, editionId }).toEqual({ attemptId: jobs[index]!.input.attemptId,
          matchId: jobs[index]!.input.fixture.matchId, editionId: jobs[index]!.input.fixture.editionId });
        expect(result).toEqual(references.get(attemptId));
      }
      for (const [index, item] of [...simulateMatchBatch(jobs, { includeTimeline: "compact" })].entries()) {
        const { statistics, ...timeline } = references.get(item.attemptId)!;
        expect(decodeMatchTimeline(item.compactTimeline, jobs[index]!.input)).toEqual(timeline);
        expect(item.statistics).toEqual(statistics);
      }
    }
  });
});

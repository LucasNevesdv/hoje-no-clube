import type { MatchInput } from "../../src/modules/match-simulation/domain/index.js";
import { qaMatchFixture, qaSeed, qaTeam } from "./match-simulation-qa-fixture.js";

export const qaBatchSizes = [1, 100, 500, 1000, 1663] as const;

export function qaBatchAttempt(index: number) {
  return { attemptId: "qa-tentativa-" + index, seedHex: qaSeed(index) };
}

const schemes = ["4-3-3", "4-4-2", "3-5-2"] as const;

export function qaBatchDefinition(index: number) {
  const home = { clubId: "lote-m-" + index, level: 45 + index % 35, formation: schemes[index % schemes.length]! };
  const away = { clubId: "lote-v-" + index, level: 45 + 7 * index % 35, formation: schemes[(index + 1) % schemes.length]! };
  const fixture = { ...qaMatchFixture(home.clubId, away.clubId, index % 2 === 0 ? "home" : "neutral"),
    matchId: "qa-jogo-" + index, editionId: "qa-edicao-" + index % 5 };
  return { fixture, home, away };
}

export function qaBatchJob(index: number): { input: MatchInput; seedHex: string } {
  const { attemptId, seedHex } = qaBatchAttempt(index);
  const { fixture, home, away } = qaBatchDefinition(index);
  return {
    input: {
      engineVersion: 1, parametersVersion: 1, attemptId, fixture,
      home: qaTeam(home.clubId, home.level, home.formation), away: qaTeam(away.clubId, away.level, away.formation)
    },
    seedHex
  };
}

export function* qaBatchJobs(size: number, start = 0) {
  for (let index = start; index < start + size; index++) yield qaBatchJob(index);
}

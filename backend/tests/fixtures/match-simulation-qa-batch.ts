import { qaMatch, qaSeed, qaTeam } from "./match-simulation-qa-fixture.js";

export const qaBatchSizes = [1, 100, 500, 1000, 1663] as const;

export function qaBatchAttempt(index: number) {
  return { attemptId: "qa-tentativa-" + index, seedHex: qaSeed(index) };
}

export function qaBatchJob(index: number) {
  const { attemptId, seedHex } = qaBatchAttempt(index);
  const schemes = ["4-3-3", "4-4-2", "3-5-2"] as const;
  const home = qaTeam("lote-m-" + index, 45 + index % 35, schemes[index % schemes.length]);
  const away = qaTeam("lote-v-" + index, 45 + 7 * index % 35, schemes[(index + 1) % schemes.length]);
  const input = qaMatch(home, away, index % 2 === 0 ? "home" : "neutral");
  return {
    input: {
      ...input,
      attemptId,
      fixture: { ...input.fixture, matchId: "qa-jogo-" + index, editionId: "qa-edicao-" + index % 5 }
    },
    seedHex
  };
}

export function* qaBatchJobs(size: number, start = 0) {
  for (let index = start; index < start + size; index++) yield qaBatchJob(index);
}
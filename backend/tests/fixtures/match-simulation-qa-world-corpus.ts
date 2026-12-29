import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { MatchSimulationJob } from "../../src/modules/match-simulation/application/index.js";
import { MATCH_ENGINE_VERSION, type MatchInput, type MatchTeam } from "../../src/modules/match-simulation/domain/index.js";
import { qaSeed } from "./match-simulation-qa-fixture.js";

interface WorldCorpus {
  readonly catalog: string;
  readonly date: string;
  readonly teams: readonly MatchTeam[];
}

export const worldSizes = [1, 10, 50, 100, 250, 500, 1000, 1663] as const;

export function readWorldCorpus(path: string): WorldCorpus {
  const value = JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, "")) as WorldCorpus;
  assert.equal(value.catalog, "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987");
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(value.date));
  assert.ok(Array.isArray(value.teams) && value.teams.length >= 12 && value.teams.length % 2 === 0);
  assert.equal(new Set(value.teams.map(team => team.clubId)).size, value.teams.length);
  for (const team of value.teams) assert.equal(team.starters.length, 11);
  return value;
}

function clone(team: MatchTeam, clubId: string): MatchTeam {
  const playerId = (source: string) => clubId + ":" + source;
  return {
    ...team, clubId,
    starters: team.starters.map(slot => ({ ...slot, occurrenceId: slot.occurrenceId === null ? null : playerId(slot.occurrenceId) })),
    reserves: team.reserves.map(playerId),
    players: team.players.map(player => ({ ...player, clubId, occurrenceId: playerId(player.occurrenceId) }))
  };
}

export function* worldJobs(corpus: WorldCorpus, size: number, start = 0,
  engineVersion: MatchInput["engineVersion"] = MATCH_ENGINE_VERSION): IterableIterator<MatchSimulationJob> {
  const pairs = corpus.teams.length / 2;
  for (let index = start; index < start + size; index++) {
    const first = (index % pairs) * 2;
    const flip = Math.floor(index / pairs) % 2;
    const home = clone(corpus.teams[first + flip], "world-h-" + index);
    const away = clone(corpus.teams[first + 1 - flip], "world-a-" + index);
    yield {
      seedHex: qaSeed(index),
      input: {
        engineVersion, parametersVersion: engineVersion, attemptId: "world-attempt-" + index,
        fixture: { homeClubId: home.clubId, awayClubId: away.clubId, matchId: "world-fixture-" + index,
          competitionId: "world-diagnostic", editionId: "world-edition-" + (index % pairs), phaseId: "qa",
          date: corpus.date, venue: index % 3 === 0 ? "neutral" : "home", rules: { kind: "league" } },
        home, away
      }
    };
  }
}

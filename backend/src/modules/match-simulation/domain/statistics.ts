import type { MatchEvent, MatchResult, MatchTimeline, Side, TeamStatistics } from "./model.js";
import { opposite } from "./model.js";

function emptyStatistics(): TeamStatistics {
  return { possessionSeconds: 0, chances: 0, shots: 0, shotsOnTarget: 0, saves: 0, goals: 0, playerGoals: {}, playerAssists: {} };
}

export function countGoalAuthor(authors: Map<string, number>, playerId: string): void {
  authors.set(playerId, (authors.get(playerId) ?? 0) + 1);
}

function summarizeMatch(events: readonly MatchEvent[]): Record<Side, TeamStatistics> {
  const statistics = { home: emptyStatistics(), away: emptyStatistics() };
  const goals = { home: new Map<string, number>(), away: new Map<string, number>() };
  const assists = { home: new Map<string, number>(), away: new Map<string, number>() };
  for (const event of events) {
    switch (event.type) {
      case "possession":
        statistics[event.side].possessionSeconds += event.seconds;
        break;
      case "chance":
        statistics[event.side].chances++;
        break;
      case "shot": {
        const team = statistics[event.side];
        team.shots++;
        if (event.outcome !== "off_target") team.shotsOnTarget++;
        if (event.outcome === "saved") statistics[opposite(event.side)].saves++;
        if (event.outcome === "goal") {
          team.goals++;
          countGoalAuthor(goals[event.side], event.playerId);
          if (event.assistId !== null) {
            const providers = assists[event.side];
            providers.set(event.assistId, (providers.get(event.assistId) ?? 0) + 1);
          }
        }
        break;
      }
    }
  }
  for (const side of ["home", "away"] as const) {
    statistics[side].playerGoals = Object.fromEntries(goals[side]);
    statistics[side].playerAssists = Object.fromEntries(assists[side]);
  }
  return statistics;
}

/** Consolidates an existing timeline without drawing random values or changing the chronology. */
export function consolidateMatch({ diagnostics, ...timeline }: MatchTimeline): MatchResult {
  return {
    ...timeline,
    statistics: summarizeMatch(timeline.events),
    ...(diagnostics && { diagnostics })
  };
}

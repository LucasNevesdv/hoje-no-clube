import { createMatchRandom, simulateMatch, type PossessionDiagnostic, type Side } from "../../src/modules/match-simulation/domain/index.js";
import { qaMatch, qaSample, qaSeed, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";

const columns = [
  "progressionProbability", "chanceProbability", "shotProbability", "onTargetProbability", "goalOnTargetProbability"
] as const;
type Stage = typeof columns[number];

function probabilitySummary(rows: readonly PossessionDiagnostic[], key: Stage) {
  const ratings = rows.flatMap(row => row[key] === null ? [] : [row[key]]);
  return {
    observations: ratings.length,
    min: Math.min(...ratings),
    mean: ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length,
    max: Math.max(...ratings)
  };
}

function analyze(home: number, away: number) {
  const input = qaMatch(qaTeam("alfa", home), qaTeam("beta", away));
  const intervals: Record<Side, PossessionDiagnostic[]> = { home: [], away: [] };
  const totals = {
    home: { goals: 0, chances: 0, shots: 0, onTarget: 0, possessionSeconds: 0, withoutShots: 0, wins: 0 },
    away: { goals: 0, chances: 0, shots: 0, onTarget: 0, possessionSeconds: 0, withoutShots: 0, wins: 0 }
  };
  const drawsByPossession = { selected: 0, forced: 0, selectedHomeProbability: 0 };
  let draws = 0;
  for (const seed of qaSample) {
    const result = simulateMatch(input, createMatchRandom(1, seed), { diagnostics: true });
    for (const item of result.diagnostics ?? []) {
      intervals[item.side].push(item);
      if (item.homePossessionProbability === null) drawsByPossession.forced++;
      else {
        drawsByPossession.selected++;
        drawsByPossession.selectedHomeProbability += item.homePossessionProbability;
      }
    }
    const margin = result.regulation.homeGoals - result.regulation.awayGoals;
    if (margin === 0) draws++;
    for (const side of ["home", "away"] as const) {
      const stats = result.statistics[side];
      const accumulated = totals[side];
      accumulated.goals += stats.goals;
      accumulated.chances += stats.chances;
      accumulated.shots += stats.shots;
      accumulated.onTarget += stats.shotsOnTarget;
      accumulated.possessionSeconds += stats.possessionSeconds;
      accumulated.withoutShots += Number(stats.shots === 0);
      accumulated.wins += Number(side === "home" ? margin > 0 : margin < 0);
    }
  }
  return {
    ratings: [home, away], games: qaSample.length, totals, draws,
    selection: {
      selected: drawsByPossession.selected, forced: drawsByPossession.forced,
      meanHomeProbabilityOnSelection: drawsByPossession.selectedHomeProbability / drawsByPossession.selected
    },
    probabilities: Object.fromEntries(["home", "away"].map(key => {
      const side = key as Side;
      return [side, Object.fromEntries(columns.map(column => [column, probabilitySummary(intervals[side], column)]))];
    }))
  };
}

const input = qaMatch(qaTeam("alfa", 85), qaTeam("beta", 35));
const tail = createMatchRandom(1, qaSeed(0));
let draws = 0;
const forced = simulateMatch(input, {
  next() {
    draws++;
    if (draws === 1) return 0.75;
    if (draws <= 16) return 0.005;
    return tail.next();
  }
}, { diagnostics: true });
const earlyUnderdogGoal = forced.events.find(event => event.type === "shot" && event.side === "away" && event.outcome === "goal");
const forcingProof = {
  earlyUnderdogGoal,
  firstPossession: forced.diagnostics?.[0]
};
if (!earlyUnderdogGoal) throw new Error("A fonte controlada não demonstrou a trajetória de probabilidade positiva do azarão.");

console.info(JSON.stringify({
  description: "Probe complementar, mesmas 512 sementes, perfis sintéticos 60/60, 75/55 e 85/35",
  contrasts: [analyze(60, 60), analyze(75, 55), analyze(85, 35)],
  forcingProof
}, null, 2));
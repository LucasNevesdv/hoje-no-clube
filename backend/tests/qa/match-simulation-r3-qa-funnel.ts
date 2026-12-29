import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { MatchInput, MatchResult, MatchTeam, PossessionDiagnostic } from "../../src/modules/match-simulation/domain/index.js";

const root = resolve(process.argv[2] ?? process.cwd());
const output = process.argv[3];
const officialSource = process.argv[4];
const fixture = await import(pathToFileURL(resolve(root, "backend/tests/fixtures/match-simulation-qa-fixture.ts")).href) as
  typeof import("../fixtures/match-simulation-qa-fixture.js");
const motor = await import(pathToFileURL(resolve(root, "backend/src/modules/match-simulation/application/match-execution.ts")).href) as
  typeof import("../../src/modules/match-simulation/application/match-execution.js");
const domain = await import(pathToFileURL(resolve(root, "backend/src/modules/match-simulation/domain/index.ts")).href) as
  typeof import("../../src/modules/match-simulation/domain/index.js");
const sha = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

const standard = [
  [60, 60, 0], [85, 85, 0], [85, 80, 0], [85, 75, 0], [85, 65, 0], [85, 55, 0], [85, 45, 0],
  [85, 35, 0], [35, 85, 0], [85, 35, 9000], [85, 35, 24000], [85, 65, 24000], [60, 60, 24000]
] as const;
const stages = ["possession", "progression", "chance", "shot", "onTarget", "goal"] as const;
type Stage = typeof stages[number];
type Side = "home" | "away";

const keyGroups = {
  passing: ["passe_curto", "short_pass", "passe_longo", "visao"],
  control: ["controle_bola", "drible"],
  marking: ["marcacao", "desarme", "interceptacao"],
  movement: ["posicionamento_ataque", "velocidade", "pace", "aceleracao"],
  finishing: ["finalizacao"],
  keeping: ["gk_reflexos", "gk_elasticidade", "gk_manejo", "gk_posicionamento"]
};
const allKeys = Object.values(keyGroups).flat();
const ablations = Object.entries(keyGroups).flatMap(([name, keys]) => [
  { name: "only-" + name, keys }, { name: "without-" + name, keys: allKeys.filter(key => !keys.includes(key)) }
]);

function ratedAlong(team: MatchTeam, keys: readonly string[], rating: number): MatchTeam {
  return {
    ...team, players: team.players.map(player => ({
      ...player, attributes: { ...player.attributes, ...Object.fromEntries(keys.map(key => [key, rating])) }
    }))
  };
}

function totals() {
  return { possessions: 0, seconds: 0, takeovers: 0, progressions: 0, chances: 0, chanceQualitySum: 0, qualityAtMin: 0,
    qualityAtMax: 0, shots: 0, onTarget: 0, goals: 0, saves: 0, scoreless: 0, gamesWithoutShot: 0, wins: 0 };
}

function occurrenceStats() {
  return { observations: 0, floor: 0, ceiling: 0, sum: 0, rawMin: Infinity, rawMax: -Infinity, rawSum: 0,
    rawObservations: 0, payoutMismatches: 0, scoreNeutralizedSum: 0, scoreNeutralizedObservations: 0 };
}

function onStage(
  pool: ReturnType<typeof occurrenceStats>, observed: number | null,
  estimate: number | null, scoreNeutralized: number | null
) {
  if (observed === null) return;
  pool.observations++;
  pool.floor += Number(observed === 0.025);
  pool.ceiling += Number(observed === 0.975);
  pool.sum += observed;
  if (estimate !== null) {
    pool.rawObservations++;
    pool.rawMin = Math.min(pool.rawMin, estimate);
    pool.rawMax = Math.max(pool.rawMax, estimate);
    pool.rawSum += estimate;
    pool.payoutMismatches += Number(Math.abs(Math.max(0.025, Math.min(0.975, estimate)) - observed) > 1e-10);
  }
  if (scoreNeutralized !== null) {
    pool.scoreNeutralizedObservations++;
    pool.scoreNeutralizedSum += scoreNeutralized;
  }
}

const sideKeys = ["home", "away"] as const;
const st = () => Object.fromEntries(stages.map(stage => [stage, occurrenceStats()])) as
  Record<Stage, ReturnType<typeof occurrenceStats>>;

function estimateV1(diagnostic: PossessionDiagnostic, home: number, away: number, lastSide: Side | undefined,
  source: string | undefined, chanceQuality: number | undefined) {
  // Derivação independente. Só válida com atributos uniformes, 11 × 11, campo neutro e tática equilibrada.
  const own = (diagnostic.side === "home" ? home : away) / 100;
  const opponent = (diagnostic.side === "home" ? away : home) / 100;
  const edge = own - opponent;
  const score = diagnostic.scoreBefore;
  const orientation = diagnostic.side === "home" ? 1 : -1;
  const margin = Math.max(-2, Math.min(2, orientation * (score.homeGoals - score.awayGoals)));
  const effective = -margin * (0.2 + 0.8 * (diagnostic.minute / 90) ** 2) * 0.24;
  const exposure = -0.14 * effective;
  const transition = source === "recovered" ? 0.02 * (0.55 + Math.max(0, exposure) * 4) : 0;
  const neutralTransition = source === "recovered" ? 0.02 * 0.55 : 0;
  return {
    raw: {
      possession: lastSide ? 0.5 + 0.42 * ((home - away) / 100) + (lastSide === "home" ? 0.13 : -0.13) : null,
      progression: 0.64 + 0.57 * edge + 0.44 * exposure + 0.35 * transition - 0.022 * effective,
      chance: 0.296 + 0.61 * edge + 0.088 * effective + 0.65 * exposure + transition,
      shot: chanceQuality === undefined ? null : 0.74 + 0.30 * (chanceQuality - 0.45) + 0.16 * edge,
      onTarget: chanceQuality === undefined ? null : 0.42 + 0.44 * (own - 0.6) + 0.40 * (chanceQuality - 0.45),
      goal: chanceQuality === undefined ? null : 0.32 + 0.57 * edge + 0.62 * (chanceQuality - 0.45)
    },
    fixedScore: {
      possession: null,
      progression: 0.64 + 0.57 * edge + 0.35 * neutralTransition,
      chance: 0.296 + 0.61 * edge + neutralTransition,
      shot: null, onTarget: null, goal: null
    }
  };
}

function collect(
  timeline: MatchResult, bySide: Record<Side, ReturnType<typeof totals>>,
  funnel: Record<Side, ReturnType<typeof st>>, uniform: readonly [number, number] | undefined
) {
  const diagnosticBySequence = new Map(timeline.diagnostics?.map(item => [item.sequence, item]));
  const teamEvents = timeline.events;
  let lastSide: Side | undefined;
  for (const [index, event] of teamEvents.entries()) {
    switch (event.type) {
      case "possession": {
        bySide[event.side].possessions++;
        bySide[event.side].seconds += event.seconds;
        bySide[event.side].takeovers += Number(event.source === "recovered");
        const diagnostic = diagnosticBySequence.get(event.sequence);
        if (diagnostic) {
          // A chance, quando existe, segue a progressão dentro da mesma posse.
          const potentialChance = teamEvents[index + 2];
          const quality = potentialChance?.type === "chance" && potentialChance.side === event.side
            ? potentialChance.quality : undefined;
          const v1 = uniform && estimateV1(diagnostic, uniform[0], uniform[1], lastSide, event.source, quality);
          const observed = {
            possession: diagnostic.homePossessionProbability, progression: diagnostic.progressionProbability,
            chance: diagnostic.chanceProbability, shot: diagnostic.shotProbability, onTarget: diagnostic.onTargetProbability,
            goal: diagnostic.goalOnTargetProbability
          };
          const rawCandidate = (diagnostic as PossessionDiagnostic & { preClipping?: Partial<Record<Stage, number | null>> }).preClipping;
          for (const stage of stages) {
            onStage(funnel[event.side][stage], observed[stage], rawCandidate?.[stage] ?? (v1 ? v1.raw[stage] : null),
              v1 ? v1.fixedScore[stage] : null);
          }
        }
        lastSide = event.side;
        break;
      }
      case "progression":
        bySide[event.side].progressions++;
        break;
      case "chance": {
        const side = bySide[event.side];
        side.chances++;
        side.chanceQualitySum += event.quality;
        side.qualityAtMin += Number(event.quality === 0.05);
        side.qualityAtMax += Number(event.quality === 0.95);
        break;
      }
      case "shot":
        bySide[event.side].shots++;
        bySide[event.side].onTarget += Number(event.outcome !== "off_target");
        bySide[event.side].goals += Number(event.outcome === "goal");
        if (event.outcome === "saved") bySide[event.side === "home" ? "away" : "home"].saves++;
        break;
    }
  }
}

function run(
  label: string, home: MatchTeam, away: MatchTeam, start: number, games: number,
  uniformRatings?: readonly [number, number], venue?: "home" | "neutral"
) {
  const startAt = performance.now();
  const base = fixture.qaMatch(home, away, venue ?? "neutral");
  const engineVersion = domain.MATCH_ENGINE_VERSION as MatchInput["engineVersion"];
  const parametersVersion = domain.MATCH_PARAMETERS_VERSION as MatchInput["parametersVersion"];
  const input: MatchInput = { ...base, engineVersion, parametersVersion };
  const stats = { home: totals(), away: totals() };
  const funnel = { home: st(), away: st() };
  const scores: Record<string, number> = {};
  const sportResults = createHash("sha256");
  let draws = 0, doubleDigits = 0;
  for (let index = start; index < start + games; index++) {
    const match = motor.simulateSeededMatch({ input, seedHex: fixture.qaSeed(index) }, { diagnostics: true });
    const asUniform = engineVersion === 1 ? uniformRatings : undefined;
    collect(match, stats, funnel, asUniform);
    sportResults.update(JSON.stringify([match.regulation, match.events]));
    const {homeGoals: h, awayGoals: a} = match.regulation;
    const score = h + "-" + a;
    scores[score] = (scores[score] ?? 0) + 1;
    draws += Number(h === a);
    doubleDigits += Number(Math.max(h, a) >= 10);
    stats.home.wins += Number(h > a); stats.away.wins += Number(a > h);
    stats.home.gamesWithoutShot += Number(match.statistics.home.shots === 0);
    stats.away.gamesWithoutShot += Number(match.statistics.away.shots === 0);
    stats.home.scoreless += Number(h === 0); stats.away.scoreless += Number(a === 0);
  }
  return {
    label, start, games, draws, doubleDigits, elapsedMs: performance.now() - startAt, scores,
    sportResultsHash: sportResults.digest("hex"),
    sides: Object.fromEntries(sideKeys.map(side => [side, {
      ...stats[side], averageGoals: stats[side].goals / games,
      averageQuality: stats[side].chanceQualitySum / stats[side].chances,
      rates: Object.fromEntries(stages.map(stage => {
        const v = funnel[side][stage];
        return [stage, {
          observations: v.observations, mean: v.observations ? v.sum / v.observations : null,
          floor: v.floor, ceiling: v.ceiling, preClipTimes: v.rawObservations,
          preClipMean: v.rawObservations ? v.rawSum / v.rawObservations : null,
          preClipMin: Number.isFinite(v.rawMin) ? v.rawMin : null, preClipMax: Number.isFinite(v.rawMax) ? v.rawMax : null,
          reconstructionMismatches: v.payoutMismatches,
          scoreNeutralizedPreClipMean: v.scoreNeutralizedObservations ? v.scoreNeutralizedSum / v.scoreNeutralizedObservations : null
        }];
      }))
    }]))
  };
}

const rows = standard.map(([home, away, start]) =>
  run(home + "x" + away, fixture.qaTeam("alfa", home), fixture.qaTeam("beta", away), start, 512, [home, away]));
const isolated = ablations.map(({name, keys}) =>
  run(name, ratedAlong(fixture.qaTeam("alfa"), keys, 85), fixture.qaTeam("beta"), 24000, 256));
const combined = run("all-groups", ratedAlong(fixture.qaTeam("alfa"), allKeys, 85), fixture.qaTeam("beta"), 24000, 256);
const officialPairs = [
  ["FC Bayern München", "Mirassol"], ["Real Madrid", "Real Madrid Castilla"], ["Manchester City", "Rotherham United"]
] as const;
const official = officialSource ? runOfficial(officialSource) : null;

function runOfficial(path: string) {
  const data = JSON.parse(readFileSync(path, "utf8")) as { catalog: string; date: string; teams: MatchTeam[] };
  const named = (name: string) => {
    const team = data.teams.find(club => club.name === name);
    if (!team) throw new Error("Missing official team " + name);
    return team;
  };
  return {
    catalog: data.catalog, date: data.date,
    cases: officialPairs.flatMap(([home, away]) => [
      run(home + " x " + away, named(home), named(away), 24000, 512, undefined, "neutral"),
      run(away + " x " + home, named(away), named(home), 24000, 512, undefined, "neutral")
    ])
  };
}

console.table([...rows, ...official?.cases ?? []].map(row => {
  const h = row.sides.home!, a = row.sides.away!;
  return {
    case: row.label, start: row.start, wins: h.wins, draws: row.draws, losses: a.wins,
    avgHome: h.averageGoals.toFixed(3), avgAway: a.averageGoals.toFixed(3), doubleDigits: row.doubleDigits,
    noAwayShot: a.gamesWithoutShot, awayChanceFloor: a.rates.chance!.floor, awayChanceTrials: a.rates.chance!.observations
  };
}));
if (output) writeFileSync(output, JSON.stringify({
  sha, node: process.version, engineVersion: domain.MATCH_ENGINE_VERSION, parametersVersion: domain.MATCH_PARAMETERS_VERSION,
  models: { initial: [0, 511], independentExternal: [9000, 9511], heldOutQa: [24000, 24511] },
  rows, isolated, combined, official
}, null, 2) + "\n");

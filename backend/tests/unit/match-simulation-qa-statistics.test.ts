import { performance } from "node:perf_hooks";
import { expect, it } from "vitest";
import {
  createMatchRandom, simulateMatch, type MatchInput, type MatchResult
} from "../../src/modules/match-simulation/domain/index.js";
import { boost, qaExpansion, qaMatch, qaSample, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";

type Observation = Pick<MatchResult, "regulation" | "statistics"> & {
  progression: number | undefined;
  transitionChances: number;
};
type Measure = (result: Observation) => number | undefined;
type Side = "home" | "away";

const baseline = qaMatch();
const run = (input: MatchInput, seed: string) => simulateMatch(input, createMatchRandom(input.engineVersion, seed));

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function estimate(values: readonly number[]) {
  const center = mean(values);
  const variance = values.reduce((sum, value) => sum + (value - center) ** 2, 0) / (values.length - 1);
  const error = 1.96 * Math.sqrt(variance / values.length);
  return { n: values.length, mean: center, low: center - error, high: center + error };
}

function paired(
  left: readonly Observation[], right: readonly Observation[], measure: Measure, rightMeasure = measure
) {
  const deltas = left.flatMap((result, index) => {
    const changed = measure(result);
    const control = rightMeasure(right[index]!);
    return changed === undefined || control === undefined ? [] : [changed - control];
  });
  return estimate(deltas);
}

const goalMargin = ({ regulation: score }: Observation) => score.homeGoals - score.awayGoals;
const winMargin = (result: Observation) => Math.sign(goalMargin(result));
const shotMargin = ({ statistics: side }: Observation) => side.home.shots - side.away.shots;
const chanceMargin = ({ statistics: side }: Observation) => side.home.chances - side.away.chances;
const precision = (numerator: number, denominator: number) => denominator ? numerator / denominator : undefined;
const conversion = ({ statistics: side }: Observation) => precision(side.home.goals, side.home.shots);
const resistance = ({ statistics: side }: Observation) => precision(side.home.saves, side.away.shotsOnTarget);

function observe(result: MatchResult): Observation {
  let possessions = 0;
  let advances = 0;
  let transitionChances = 0;
  let recovery = false;
  for (const event of result.events) {
    if (event.type === "possession") {
      if (event.side === "home") possessions++;
      recovery = event.side === "home" && event.source === "recovered";
    }
    if (event.type === "progression" && event.side === "home") advances++;
    if (event.type === "chance" && event.side === "home" && recovery) transitionChances++;
  }
  return { regulation: result.regulation, statistics: result.statistics,
    progression: precision(advances, possessions), transitionChances };
}

const progression = (result: Observation) => result.progression;

function summary(results: readonly Observation[]) {
  const frequencies = new Map<string, number>();
  const authors = new Set<string>();
  let withoutHomeShots = 0;
  let withoutAwayShots = 0;
  let homeWins = 0;
  let awayWins = 0;
  for (const result of results) {
    const score = result.regulation.homeGoals + "x" + result.regulation.awayGoals;
    frequencies.set(score, (frequencies.get(score) ?? 0) + 1);
    Object.keys(result.statistics.home.playerGoals).forEach(id => authors.add(id));
    Object.keys(result.statistics.away.playerGoals).forEach(id => authors.add(id));
    withoutHomeShots += Number(!result.statistics.home.shots);
    withoutAwayShots += Number(!result.statistics.away.shots);
    homeWins += Number(goalMargin(result) > 0);
    awayWins += Number(goalMargin(result) < 0);
  }

  function bySide(side: Side) {
    const lines = results.map(result => result.statistics[side]);
    const keys = [
      "goals", "shots", "shotsOnTarget", "saves", "chances", "possessionSeconds"
    ] as const satisfies readonly (keyof typeof lines[number])[];
    const [goals, shots, onTarget, saves, chances, possessionSeconds] = keys.map(key => mean(lines.map(item => item[key])));
    return {
      goals, shots, onTarget, saves, chances, possessionSeconds,
      precision: precision(onTarget!, shots!), conversion: precision(goals!, shots!)
    };
  }

  return {
    games: results.length, homeWins, awayWins, draws: results.length - homeWins - awayWins,
    goalMargin: mean(results.map(goalMargin)), home: bySide("home"), away: bySide("away"),
    authors: authors.size, withoutHomeShots, withoutAwayShots,
    scores: Object.fromEntries([...frequencies].sort((first, second) => second[1] - first[1]))
  };
}

function evidence(id: string, value: object) {
  console.info(id + " " + JSON.stringify(value));
}

function batch(input: MatchInput, seeds = qaSample) {
  return seeds.map(seed => observe(run(input, seed)));
}

function neutralReport(matches: readonly Observation[]) {
  return {
    goals: estimate(matches.map(goalMargin)),
    winProbability: estimate(matches.map(winMargin)),
    summary: summary(matches)
  };
}

function neutralEquivalent({ goals, winProbability }: ReturnType<typeof neutralReport>) {
  return goals.low > -0.25 && goals.high < 0.25 && winProbability.low > -0.10 && winProbability.high < 0.10;
}

it("M11 isola viés por lado no neutro, inclusive com perfis de pesos iguais", () => {
  const orientations = [baseline, qaMatch(baseline.away, baseline.home)];
  const initial = orientations.map(input => batch(input));
  const reports = initial.map(neutralReport);
  evidence("M11", { normal: reports[0], reversed: reports[1], sample: "0000-0511" });
  const final = reports.every(neutralEquivalent) ? reports : orientations.map((input, index) =>
    neutralReport([...initial[index]!, ...batch(input, qaExpansion)]));
  if (final !== reports) evidence("M11", { normal: final[0], reversed: final[1], sample: "0000-1023" });
  for (const report of final) expect.soft(neutralEquivalent(report), JSON.stringify(report.winProbability)).toBe(true);

  for (const [point, expected] of [[0.25, "home"], [0.75, "away"]] as const) {
    const tail = createMatchRandom(1, qaSample[0]!);
    let draws = 0;
    const sample = simulateMatch(baseline, { next: () => draws++ ? tail.next() : point });
    const first = sample.events.find(event => event.type === "possession");
    expect(first).toMatchObject({ source: "restart", side: expected });
  }
}, 30_000);

it("M12 favorita ampliando saldos de chances, chutes e gols contra adversária inferior", () => {
  const changed = batch(qaMatch(qaTeam("alfa", 85), qaTeam("beta", 35)));
  const control = batch(baseline);
  const contrasts = {
    goalMargin: paired(changed, control, goalMargin),
    shotMargin: paired(changed, control, shotMargin),
    chanceMargin: paired(changed, control, chanceMargin),
    winMargin: paired(changed, control, winMargin)
  };
  evidence("M12", { contrasts, favorite: summary(changed), equal: summary(control) });
  for (const contrast of Object.values(contrasts)) expect.soft(contrast.low).toBeGreaterThan(0);
}, 30_000);

it("M13 testa goleiro, finalização e meio em intervenções separadas", () => {
  const scenarios = [
    ["goleiro", boost(baseline.home, ["GK"],
      ["gk_reflexos", "gk_elasticidade", "gk_manejo", "gk_posicionamento", "gk_reposicao"]), resistance],
    ["finalização", boost(baseline.home, ["LW", "ST", "RW"], ["finalizacao"]), conversion],
    ["meio", boost(baseline.home, ["CM", "CDM"], ["passe_curto", "passe_longo", "visao", "controle_bola"]), progression]
  ] as const;
  const control = batch(baseline);
  for (const [label, changed, measure] of scenarios) {
    const matches = batch(qaMatch(changed, baseline.away));
    const contrast = paired(matches, control, measure);
    evidence("M13", { label, contrast, control: summary(control), changed: summary(matches) });
    expect.soft(contrast.low, label).toBeGreaterThan(0);
  }
}, 30_000);

it("M14 desloca o efeito para o mesmo clube em mando, neutro e fora", () => {
  const home = batch(qaMatch(baseline.home, baseline.away, "home"));
  const neutral = batch(baseline);
  const reversedNeutral = batch(qaMatch(baseline.away, baseline.home));
  const away = batch(qaMatch(baseline.away, baseline.home, "home"));
  const awayMargin = (result: Observation) => -goalMargin(result);
  const normal = {
    homeVersusNeutral: paired(home, neutral, goalMargin),
    neutralVersusAway: paired(neutral, away, goalMargin, awayMargin)
  };
  const reversed = {
    homeVersusNeutral: paired(away, reversedNeutral, goalMargin),
    neutralVersusAway: paired(reversedNeutral, home, goalMargin, awayMargin)
  };
  evidence("M14", { normal, reversed, home: summary(home), away: summary(away) });
  for (const effect of [...Object.values(normal), ...Object.values(reversed)]) expect.soft(effect.low).toBeGreaterThan(0);
}, 30_000);

it("M15 mede postura, ritmo, exposição ao contra-ataque e compatibilidade do treinador", () => {
  const tweak = (tactic: Partial<MatchInput["home"]["tactic"]>, coachStyle?: string) => ({
    ...baseline.home, tactic: { ...baseline.home.tactic, ...tactic }, ...(coachStyle ? { coachStyle } : {})
  });
  const sharp = batch(qaMatch(tweak({ posture: "attacking" })));
  const careful = batch(qaMatch(tweak({ posture: "defensive" })));
  const fast = batch(qaMatch(tweak({ tempo: "fast" })));
  const slow = batch(qaMatch(tweak({ tempo: "controlled" })));
  const counter = tweak({ style: "counter_attack", tempo: "fast" });
  const fastBalanced = tweak({ style: "balanced", tempo: "fast" });
  const opening = { ...baseline.away, tactic: { ...baseline.away.tactic, posture: "attacking" as const } };
  const closing = { ...baseline.away, tactic: { ...baseline.away.tactic, posture: "defensive" as const } };
  const exposed = batch(qaMatch(counter, opening));
  const closed = batch(qaMatch(counter, closing));
  const exposedControl = batch(qaMatch(fastBalanced, opening));
  const closedControl = batch(qaMatch(fastBalanced, closing));
  const coachAligned = batch(qaMatch(tweak({ style: "possession" }, "posse_controle")));
  const coachOther = batch(qaMatch(tweak({ style: "possession" }, "vertical")));
  const shots = (result: Observation) => result.statistics.home.shots;
  const shotsAgainst = (result: Observation) => result.statistics.away.shots;
  const volume = (result: Observation) => shots(result) + shotsAgainst(result);
  const chances = (result: Observation) => result.statistics.home.chances;
  const comparisons = {
    attackVolume: paired(sharp, careful, shots),
    attackExposure: paired(sharp, careful, shotsAgainst),
    tempoVolume: paired(fast, slow, volume),
    counterChances: paired(exposed, closed, chances),
    counterTransitions: paired(exposed, closed, result => result.transitionChances),
    counterSpecificity: estimate(exposed.map((result, index) =>
      result.transitionChances - closed[index]!.transitionChances
      - exposedControl[index]!.transitionChances + closedControl[index]!.transitionChances)),
    coachProgression: paired(coachAligned, coachOther, progression)
  };
  evidence("M15", comparisons);
  for (const [label, effect] of Object.entries(comparisons)) {
    expect.soft(effect.mean, label).toBeGreaterThan(0);
  }
}, 30_000);

it("M20 mede 512 simulações carregadas em memória, incluindo dispersão e RSS", () => {
  const rssStart = process.memoryUsage.rss();
  const start = performance.now();
  const samples: number[] = [];
  let events = 0;
  for (const seed of qaSample) {
    const next = performance.now();
    events += run(baseline, seed).events.length;
    samples.push(performance.now() - next);
  }
  const elapsed = performance.now() - start;
  samples.sort((first, second) => first - second);
  const quantile = (value: number) => samples[Math.ceil(value * samples.length) - 1];
  evidence("M20", {
    games: samples.length, events, elapsed, median: quantile(0.5), p95: quantile(0.95),
    rssStart, rssEnd: process.memoryUsage.rss(), node: process.version
  });
  expect(samples).toHaveLength(512);
  expect(events).toBeGreaterThan(0);
}, 30_000);
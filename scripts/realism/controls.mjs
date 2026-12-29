import assert from "node:assert/strict";
import { observations, observe, finishObservation } from "./observe.mjs";
import { distribution } from "./statistics.mjs";

const delays = [1, 2, 3, 5, 10];
const metrics = ["repeatScore", "repeat21", "changedOutcome", "swappedWinner", "longestScore", "longestA",
  "longestB", "longestRout", ...delays.map(value => `outcomeAgreementLag${value}`)];

function generator(seed) {
  let state = seed >>> 0;
  return bound => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 0x100000000) * bound);
  };
}

function sweep(sequence, outcomes, routs, score21, stats) {
  stats.fill(0);
  let scoreRun = 0, aRun = 0, bRun = 0, routRun = 0;
  let previous = -1, previousOutcome = -2;
  for (let index = 0; index < sequence.length; index++) {
    const current = sequence[index], outcome = outcomes[current];
    const repeats = current === previous;
    if (index) {
      stats[0] += repeats;
      stats[1] += repeats && current === score21;
      stats[2] += outcome !== previousOutcome;
      stats[3] += outcome * previousOutcome === -1;
    }
    scoreRun = repeats ? scoreRun + 1 : 1;
    aRun = outcome === 1 ? aRun + 1 : 0;
    bRun = outcome === -1 ? bRun + 1 : 0;
    routRun = routs[current] ? routRun + 1 : 0;
    if (scoreRun > stats[4]) stats[4] = scoreRun;
    if (aRun > stats[5]) stats[5] = aRun;
    if (bRun > stats[6]) stats[6] = bRun;
    if (routRun > stats[7]) stats[7] = routRun;
    if (index >= 1) stats[8] += outcome === outcomes[sequence[index - 1]];
    if (index >= 2) stats[9] += outcome === outcomes[sequence[index - 2]];
    if (index >= 3) stats[10] += outcome === outcomes[sequence[index - 3]];
    if (index >= 5) stats[11] += outcome === outcomes[sequence[index - 5]];
    if (index >= 10) stats[12] += outcome === outcomes[sequence[index - 10]];
    previous = current;
    previousOutcome = outcome;
  }
}

export function sequenceSanity(scores, { permutations = 2000, seed = 138768211 } = {}) {
  assert(scores.length > 10);
  assert(Number.isSafeInteger(permutations) && permutations > 0);
  const ids = new Map(), outcomes = [], routs = [], transition = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const score of new Set(scores)) {
    assert.match(score, /^\d+x\d+$/);
    const [a, b] = score.split("x").map(Number);
    ids.set(score, ids.size);
    outcomes.push(Math.sign(a - b));
    routs.push(Math.abs(a - b) >= 4);
  }
  const observed = Uint32Array.from(scores, score => ids.get(score));
  const facts = new Uint32Array(metrics.length);
  const score21 = ids.get("2x1");
  sweep(observed, outcomes, routs, score21, facts);
  let eligible21 = 0;
  for (let index = 1; index < observed.length; index++) {
    const prior = observed[index - 1], next = observed[index];
    transition[1 - outcomes[prior]][1 - outcomes[next]]++;
    if (prior === score21) eligible21++;
  }
  const diversity = Array(11).fill(0);
  for (let begin = 0; begin + 10 <= scores.length; begin += 10) diversity[new Set(scores.slice(begin, begin + 10)).size]++;
  const tables = metrics.map(() => new Uint32Array(permutations));
  const scratch = observed.slice(), permuted = new Uint32Array(facts.length);
  const sample = generator(seed);
  for (let index = 0; index < permutations; index++) {
    scratch.set(observed);
    for (let position = scratch.length - 1; position > 0; position--) {
      const pick = sample(position + 1), original = scratch[position];
      scratch[position] = scratch[pick];
      scratch[pick] = original;
    }
    sweep(scratch, outcomes, routs, score21, permuted);
    for (const [metric, value] of permuted.entries()) tables[metric][index] = value;
  }
  const comparison = Object.fromEntries(metrics.map((name, index) => {
    const count = facts[index], nullSample = tables[index];
    let atMost = 0, atLeast = 0, total = 0;
    for (const value of nullSample) {
      atMost += value <= count;
      atLeast += value >= count;
      total += value;
    }
    nullSample.sort();
    return [name, { observed: count, referenceMean: total / permutations,
      reference95: [nullSample[Math.floor(0.025 * permutations)], nullSample[Math.ceil(0.975 * permutations) - 1]],
      pTwoSided: Math.min(1, 2 * (Math.min(atMost, atLeast) + 1) / (permutations + 1)) }];
  }));
  const windows = Array.from(diversity.entries()).flatMap(([size, count]) => Array(count).fill(size));
  const middle = Math.floor(windows.length / 2);
  return { games: scores.length, permutations, seed, delays, transition,
    repetition21Given21: { count: facts[1], denominator: eligible21, rate: eligible21 ? facts[1] / eligible21 : null },
    repetitionAny: { count: facts[0], denominator: scores.length - 1, rate: facts[0] / (scores.length - 1) },
    windowsOfTen: { counts1Through10: diversity.slice(1), minimum: windows[0], maximum: windows.at(-1),
      median: windows.length % 2 ? windows[middle] : (windows[middle - 1] + windows[middle]) / 2 }, comparison };
}

function uniqueSeeds(attempts) {
  assert.equal(new Set(attempts).size, attempts.length, "semente nova reutilizada");
}

function sequenceGate(tape, feature, direction) {
  const { comparison } = sequenceSanity(tape, { permutations: 399 });
  const { observed, reference95, pTwoSided } = comparison[feature];
  if (direction === "high") assert(pTwoSided >= 0.02 || observed <= reference95[1], `excesso estrutural de ${feature}`);
  else assert(pTwoSided >= 0.02 || observed >= reference95[0], `redução estrutural de ${feature}`);
}

function fixtureWins(tape) {
  return tape.filter(score => score === "2x1").length / tape.length;
}

function authorTape(player) {
  return { regulation: { homeGoals: 2, awayGoals: 0 }, events: [12, 56].map(minute =>
    ({ type: "shot", side: "home", playerId: player, minute, period: "first", outcome: "goal" })) };
}

export function runSanityControls() {
  const checks = [];
  function negative(id, test, reason) {
    assert.throws(test, reason);
    checks.push({ id, expected: "detect", observed: "detect", reason: reason.source });
  }
  function positive(id, test) {
    test();
    checks.push({ id, expected: "accept", observed: "accept" });
  }
  const palette = ["2x1", "2x1", "1x0", "0x1", "1x2", "1x1"];
  const n = 2400, seeded = generator(40754321);
  const independent = Array.from({ length: n }, () => palette[seeded(palette.length)]);
  positive("independent-seeds", () => uniqueSeeds(independent.map((_, index) => String(index))));
  negative("reused-seed", () => uniqueSeeds(independent.map(() => "same")), /semente nova reutilizada/);
  const alternating = independent.map((_, index) => index % 2 ? "1x2" : "2x1");
  negative("forced-alternation", () => sequenceGate(alternating, "swappedWinner", "high"), /excesso estrutural/);
  const censored = [];
  for (const score of independent) censored.push(score === "2x1" && censored.at(-1) === score ? "2x0" : score);
  negative("rerolled-consecutive-21", () => sequenceGate(censored, "repeat21", "low"), /redução estrutural/);
  const legitimate = independent.slice();
  legitimate.splice(70, 12, ...Array(10).fill("5x0"), "2x1", "2x1");
  legitimate.splice(169, 5, ...Array(5).fill("1x2"));
  positive("legitimate-favorite-underdog-repeat", () => {
    sequenceGate(legitimate, "swappedWinner", "high");
    sequenceGate(legitimate, "repeat21", "low");
    const observed = distribution(legitimate);
    assert(observed.consecutive21 > 0);
    assert(observed.tails[4].count >= 10);
  });

  const contextSeed = generator(38169613);
  const uniforms = Array.from({ length: 4096 }, () => contextSeed(10_000));
  const treatment = winCents => uniforms.map(value => value < winCents ? "2x1" : "1x2");
  const baseline = fixtureWins(treatment(4000));
  const fixedEffectGate = tape => {
    const delta = fixtureWins(tape) - baseline;
    assert(delta >= 0.08 && delta <= 0.12, "efeito controlado ausente ou duplicado");
  };
  positive("nominal-treatment-effect", () => fixedEffectGate(treatment(5000)));
  negative("mando-ou-forca-ignorados", () => fixedEffectGate(treatment(4000)), /efeito controlado/);
  negative("mando-ou-forca-duplicados", () => fixedEffectGate(treatment(6000)), /efeito controlado/);

  const input = { home: { starters: ["p1", "p2", "p3", "p4"].map(occurrenceId => ({ occurrenceId, position: "ST" })) },
    away: { starters: [{ occurrenceId: "r", position: "CB" }] } };
  function checkAuthors(mutated) {
    const measured = observations();
    for (let index = 0; index < 16; index++) {
      observe(measured, input, authorTape(mutated ? "p1" : `p${index % 4 + 1}`), String(index), index);
    }
    assert.equal(finishObservation(measured).concentration.home.effective, 4, "artilharia artificial do primeiro atleta");
  }
  positive("equivalent-scorers", () => checkAuthors(false));
  negative("all-goals-first-attacker", () => checkAuthors(true), /artilharia artificial/);
  negative("off-field-scorer", () => observe(observations(), input, authorTape("off-field"), "fixed", 0), /chute fora de campo/);
  negative("aggregate-scorer-divergence", () => observe(observations(), input, authorTape("p1"), "fixed", 0,
    { regulation: { homeGoals: 2, awayGoals: 0 }, scorers: { home: { p2: 2 }, away: {} } }), /deep-equal/);
  negative("shootout-counted-as-goals", () => observe(observations(), input,
    { ...authorTape("p1"), regulation: { homeGoals: 7, awayGoals: 0 }, penalties: { homeGoals: 5, awayGoals: 4 } }, "fixed", 0), /2 !== 7/);

  const extremes = [...independent, ...Array(20).fill("8x0"), ...Array(3).fill("20x0")];
  const tail = scores => {
    const { tails } = distribution(scores);
    assert(tails[8].count >= 18 && tails[8].count <= 28 && tails[20].count === 3, "cauda de teste alterada");
  };
  positive("legitimate-rare-scores", () => tail(extremes));
  negative("truncated-routs", () => tail(extremes.map(score => score === "8x0" || score === "20x0" ? "4x0" : score)), /cauda de teste alterada/);
  negative("amplified-routs", () => tail([...extremes, ...Array(90).fill("10x0")]), /cauda de teste alterada/);
  return { checks, future: "Geração natural de cartões, expulsões e contusões aguarda a TASK-030." };
}

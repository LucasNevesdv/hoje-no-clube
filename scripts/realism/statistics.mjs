import assert from "node:assert/strict";

const sum = values => values.reduce((total, value) => total + value, 0);
export function interval(count, n, z = 1.95996398454) {
  if (!n) return null;
  const p = count / n, zz = z * z, factor = 1 + zz / n;
  const center = (p + zz / (2 * n)) / factor;
  const half = z * Math.sqrt(p * (1 - p) / n + zz / (4 * n * n)) / factor;
  return { count, n, rate: p, low: Math.max(0, center - half), high: Math.min(1, center + half),
    ...(count === 0 && { upperOneSided95: -Math.expm1(Math.log(0.05) / n) }) };
}

export function streakRisk(p, n, length = 10) {
  let state = Array(length).fill(0);
  state[0] = 1;
  for (let i = 0; i < n; i++) {
    const reset = sum(state) * (1 - p);
    for (let k = length - 1; k > 0; k--) state[k] = state[k - 1] * p;
    state[0] = reset;
  }
  return { specified: p ** length, atLeastOneInN: Math.max(0, 1 - sum(state)) };
}

export function add(map, key, count = 1) {
  map[key] = (map[key] ?? 0) + count;
}
function runs(series) {
  const lengths = {};
  let previous, length = 0;
  for (const value of series) {
    if (value === previous) length++;
    else {
      if (length) add(lengths, length);
      length = 1;
    }
    previous = value;
  }
  if (length) add(lengths, length);
  return lengths;
}
export function lag(series, k) {
  const mean = sum(series) / series.length;
  let numerator = 0, denominator = 0;
  for (let i = 0; i < series.length; i++) {
    const deviation = series[i] - mean;
    denominator += deviation ** 2;
    if (i >= k) numerator += deviation * (series[i-k] - mean);
  }
  return denominator ? numerator / denominator : null;
}
export function distribution(scores) {
  const n = scores.length;
  assert.ok(n > 1);
  const exact = {}, results = [0, 0, 0], margins = {}, totals = {}, transitions = {};
  const sequence = [], net = [], regulationGoals = [0, 0];
  let equalNeighbors = 0, consecutive21 = 0, maxMargin = 0, maxTotal = 0;
  for (const [i, score] of scores.entries()) {
    const [a, b] = score.split("x").map(Number);
    const margin = a - b, outcome = 1 - Math.sign(margin);
    net.push(margin); results[outcome]++; sequence.push(outcome);
    regulationGoals[0] += a; regulationGoals[1] += b;
    add(exact, score); add(totals, a+b); add(margins, Math.abs(margin));
    maxMargin = Math.max(maxMargin, Math.abs(margin)); maxTotal = Math.max(maxTotal, a+b);
    if (i > 0) {
      add(transitions, sequence[i-1] + ">" + outcome);
      if (scores[i-1] === score) { equalNeighbors++; if (score === "2x1") consecutive21++; }
    }
  }
  const sorted = Object.entries(exact).sort((a,b) => b[1] - a[1]);
  const entropyBits = -sum(sorted.map(([, count]) => (count/n) * Math.log2(count/n)));
  const tails = Object.fromEntries([4,6,8,10,15,20].map(m => [m, interval(net.filter(value => Math.abs(value) >= m).length,n)]));
  const exactReport = Object.fromEntries(["0x0","1x0","2x1","4x0","5x0","6x0","7x0","8x0","10x0","20x0"].map(key => {
    const reverse = key.split("x").reverse().join("x");
    return [key, { sideA: interval(exact[key] ?? 0,n), either: interval((exact[key] ?? 0) + (key === reverse ? 0 : exact[reverse] ?? 0),n) }];
  }));
  const risks = Object.fromEntries(Object.entries({home:results[0]/n,away:results[2]/n,modal:sorted[0][1]/n,margin4:tails[4].rate}).map(([key,p])=>[key,streakRisk(p,n)]));
  return { n, regulationGoals, outcomes:results.map(count=>interval(count,n)), distinct:sorted.length, top10:sorted.slice(0,10),
    entropyBits,effectiveScores:2 ** entropyBits, exact:exactReport, margins, totals, tails,maxMargin,maxTotal, equalNeighbors, consecutive21,
    expectedSameNeighborsIID:(n-1)*sum(sorted.map(([,count])=>(count/n)**2)), transitions,
    scoreRuns:runs(scores), resultRuns:runs(sequence),conditionalStreakRisk:risks,
    lagMargin:Object.fromEntries([1,2,3,5,10].map(k=>[k,lag(net,k)])) };
}

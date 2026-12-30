import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values: options } = parseArgs({ options: {
  tree: { type: 'string', default: '.' }, out: { type: 'string' }, corpus: { type: 'string' },
  version: { type: 'string', default: '3' }, scenario: { type: 'string', default: 'all' },
  family: { type: 'string', default: 'discovery' }, n: { type: 'string', default: '10000' }
} });
assert.ok(options.out && options.corpus, '--out and --corpus required');
assert.ok(['discovery', 'confirm'].includes(options.family));
const version = Number(options.version), n = Number(options.n), tree = resolve(options.tree), out = resolve(options.out);
assert.ok(Number.isSafeInteger(n) && n >= 10000 && n % 4 === 0);
const load = path => import(pathToFileURL(join(tree, path)).href);
const { qaTeam, qaMatch } = await load('backend/tests/fixtures/match-simulation-qa-fixture.ts');
const { simulateSeededMatch, simulateSeededMatchAggregate } = await load('backend/src/modules/match-simulation/application/match-execution.ts');
const hash = value => createHash('sha256').update(value).digest('hex');
function provenance() {
  const paths = ['backend/src/modules/match-simulation', 'backend/src/modules/player-health', 'backend/src/modules/discipline'].filter(path => existsSync(join(tree, path)));
  const files = execFileSync('rg', ['--files', ...paths], { cwd: tree, encoding: 'utf8' }).trim().split(/\r?\n/).sort();
  const fixture = 'backend/tests/fixtures/match-simulation-qa-fixture.ts';
  files.push(fixture);
  const fileHashes = files.map(file => ({ file, sha256: hash(readFileSync(join(tree, file))) }));
  const consumed = fileHashes.filter(row => row.file.replaceAll('\\', '/').includes('/domain/') || row.file.replaceAll('\\', '/').endsWith('/application/match-execution.ts') || row.file === fixture);
  return { head: execFileSync('git', ['-C', tree, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    diffSha256: hash(execFileSync('git', ['-C', tree, 'diff', 'HEAD', '--', ...paths])), sourceTreeSha256: hash(JSON.stringify(fileHashes)), consumedCoreAndFixtureSha256: hash(JSON.stringify(consumed)), files: fileHashes };
}
const corpusBytes = readFileSync(options.corpus), corpus = JSON.parse(corpusBytes.toString('utf8').replace(/^\uFEFF/, ''));
assert.equal(corpus.catalog, 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987');
const official = name => { const team = corpus.teams.find(t => t.name === name); assert.ok(team, name); return globalThis.structuredClone(team); };
const cases = [];
const add = (name, home, away, venue = 'neutral', seedBase = name) => {
  const input = { ...qaMatch(home, away, venue), engineVersion: version, parametersVersion: version };
  cases.push({ name, input, seedBase });
};
const synthetic = (name, home, away, venue = 'neutral', seedBase = name) => add(name, qaTeam('a', home, '4-3-3', 15), qaTeam('b', away, '4-3-3', 15), venue, seedBase);
synthetic('70-70', 70, 70); synthetic('70-70-home', 70, 70, 'home', '70-70');
add('70-70-away', qaTeam('b', 70, '4-3-3', 15), qaTeam('a', 70, '4-3-3', 15), 'home', '70-70');
synthetic('80-65', 80, 65); synthetic('85-35', 85, 35);
const weak = qaTeam('b', 35, '4-3-3', 15);
add('85-35-counter', qaTeam('a', 85, '4-3-3', 15), { ...weak, tactic: { ...weak.tactic, style: 'counter_attack' } }, 'neutral', '85-35');
add('bayern-mirassol', official('FC Bayern München'), official('Mirassol'));
add('guadalajara-pachuca', official('Guadalajara'), official('Pachuca'));
if (version >= 4) {
  const { initialHealth, recoverHealth, addHealthDays } = await load('backend/src/modules/player-health/domain/model.ts');
  for (const days of [0, 1, 3, 7]) {
    const home = qaTeam('a', 70, '4-3-3', 15);
    const assessmentDate = addHealthDays('2027-09-07', -days);
    home.players = home.players.map(player => ({ ...player, personId: player.occurrenceId, health: recoverHealth({ ...initialHealth(player.occurrenceId, assessmentDate), conditionBps: 3500, loadBuckets: [{ date: assessmentDate, load: 270 }] }, '2027-09-07') }));
    add(`70-70-recovery-${days}`, home, qaTeam('b', 70, '4-3-3', 15), 'neutral', '70-70');
  }
}
const selected = options.scenario === 'all' ? cases : cases.filter(c => c.name === options.scenario);
assert.ok(selected.length, 'Unknown scenario'); mkdirSync(out, { recursive: true });
const wilson = (k, denominator) => {
  if (!denominator) return null;
  const p = k / denominator, z2 = 1.959963984540054 ** 2, correction = 1 + z2 / denominator;
  const center = (p + z2 / (2 * denominator)) / correction;
  const half = Math.sqrt(z2 * p * (1 - p) / denominator + z2 ** 2 / (4 * denominator ** 2)) / correction;
  return { count: k, denominator, estimate: p, low95: center - half, high95: center + half };
};
const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))];
function injuryRateInterval(gameMetrics, totalInjuries, exposureHours, seedText) {
  if (!exposureHours) return null;
  if (totalInjuries === 0) return { method: 'Poisson upper one-sided95 for zero events, completed exposure only', low95: 0, high95: -Math.log(.05) / exposureHours * 1000 };
  let state = Number.parseInt(hash(seedText).slice(0, 8), 16) || 1;
  const random = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
  const values = [], games = gameMetrics.filter(Boolean), repetitions = 2000;
  for (let repeat = 0; repeat < repetitions; repeat++) {
    let injuries = 0, seconds = 0;
    for (let i = 0; i < games.length; i++) { const game = games[Math.floor(random() * games.length)]; seconds += game[0]; injuries += game[1]; }
    values.push(injuries / (seconds / 3600) * 1000);
  }
  values.sort((a, b) => a - b);
  return { method: 'Percentile bootstrap of whole completed games, preserving injuries/exposure pair; not Bernoulli seconds', repetitions, low95: quantile(values, .025), high95: quantile(values, .975), seedText };
}
const rows = [];
for (const { name, input, seedBase } of selected) {
  const sourceBefore = provenance();
  const started = performance.now(), histogram = {}, margins = [], totals = [], outcomes = [0, 0, 0], blocks = Array.from({ length: 4 }, () => ({ attempted: 0, completed: 0, diagnostics: 0, outcomes: [0, 0, 0], injuries: 0, cards: 0, exposureSeconds: 0 }));
  const diagnostics = [];
  const gameMetrics = Array(n).fill(null);
  const scoreSequence = [], firstTen = [], extremes = [], scorers = {}, positions = {};
  const natural = { fouls: 0, yellows: 0, secondYellows: 0, reds: 0, injuries: 0, exposureMinutes: 0, exposureSeconds: 0, noCards: 0, multipleCards: 0, withdrawn: 0, bySeverity: {}, byMinute: {}, byPlayer: {}, aggregateComparisons: 0 };
  let repeatedScores = 0, lastScore, longestScoreRun = 0, scoreRun = 0, longestOutcomeRun = 0, outcomeRun = 0, lastOutcome;
  for (let index = 0; index < n; index++) {
    const seedText = `task030-qa-independent-20261230|${options.family}|${seedBase}|${String(index).padStart(6, '0')}`;
    const seedHex = hash(seedText).slice(0, 32), job = { input, seedHex };
    const detailed = version >= 4 || index < 10, block = blocks[Math.floor(index / (n / 4))];
    block.attempted++;
    const attempt = run => { try { return { result: run() }; } catch (error) { return { error: { code: error.code ?? error.name, message: error.message } }; } };
    const fullRun = detailed ? attempt(() => simulateSeededMatch(job)) : { result: null };
    const aggregateRun = attempt(() => simulateSeededMatchAggregate(job));
    if (fullRun.error || aggregateRun.error) {
      if (detailed) assert.deepEqual(fullRun.error, aggregateRun.error, 'Detailed/aggregate diagnostics disagree');
      diagnostics.push({ index, seedHex, ...aggregateRun.error }); block.diagnostics++;
      scoreSequence.push('diagnostic:' + aggregateRun.error.code); lastScore = undefined; lastOutcome = undefined; scoreRun = 0; outcomeRun = 0;
      continue;
    }
    block.completed++;
    const full = fullRun.result, aggregate = aggregateRun.result;
    const { homeGoals: a, awayGoals: b } = aggregate.regulation, score = `${a}x${b}`, outcome = 1 - Math.sign(a - b);
    outcomes[outcome]++; block.outcomes[outcome]++; histogram[score] = (histogram[score] ?? 0) + 1;
    margins.push(Math.abs(a - b)); totals.push(a + b); scoreSequence.push(score);
    repeatedScores += Number(score === lastScore); scoreRun = score === lastScore ? scoreRun + 1 : 1; longestScoreRun = Math.max(longestScoreRun, scoreRun); lastScore = score;
    outcomeRun = outcome === lastOutcome ? outcomeRun + 1 : 1; longestOutcomeRun = Math.max(longestOutcomeRun, outcomeRun); lastOutcome = outcome;
    for (const side of ['home', 'away']) for (const [id, goals] of Object.entries(aggregate.scorers[side])) {
      const player = input[side].players.find(p => p.occurrenceId === id); assert.ok(player, 'Unknown scorer');
      scorers[side + '|' + id] = (scorers[side + '|' + id] ?? 0) + goals;
      positions[player.primaryPosition] = (positions[player.primaryPosition] ?? 0) + goals;
    }
    assert.equal(Object.values(aggregate.scorers.home).reduce((sum, goals) => sum + goals, 0), a);
    assert.equal(Object.values(aggregate.scorers.away).reduce((sum, goals) => sum + goals, 0), b);
    if (full) {
      assert.deepEqual(full.regulation, aggregate.regulation);
      const cards = full.events.filter(e => e.type === 'card'), injuries = full.events.filter(e => e.type === 'injury'), removed = new Set();
      const fields = Object.fromEntries(['home', 'away'].map(side => [side, new Set(input[side].starters.map(s => s.occurrenceId))]));
      for (const event of full.events) {
        if (event.type === 'field_change') throw new Error('Natural scenario unexpectedly includes injected field change');
        if (event.type === 'player_removed') { assert.ok(fields[event.side].delete(event.playerId)); removed.add(event.side + '|' + event.playerId); continue; }
        if (event.playerId) { assert.ok(!removed.has(event.side + '|' + event.playerId), 'Removed player participated'); assert.ok(fields[event.side].has(event.playerId), 'Inactive actor'); }
        for (const id of [event.passerId, event.receiverId, event.assistId].filter(Boolean)) assert.ok(fields[event.side].has(id), 'Inactive same-side participant');
        for (const id of [event.keeperId, event.recoveredById].filter(Boolean)) assert.ok(fields[event.side === 'home' ? 'away' : 'home'].has(id), 'Inactive opposing participant');
        if (event.type === 'foul') { assert.ok(fields[event.side === 'home' ? 'away' : 'home'].has(event.victimId), 'Inactive foul victim'); natural.fouls++; }
        if (event.type === 'card') {
          const cause = full.events[event.causeSequence - 1];
          assert.equal(cause?.type, 'foul'); assert.equal(cause?.playerId, event.playerId); assert.equal(cause?.side, event.side);
          assert.ok(cause.sequence < event.sequence);
        }
      }
      if (version >= 4) {
        natural.exposureMinutes += full.physicalEffects.reduce((sum, e) => sum + e.minutes, 0);
        const exposureSeconds = full.physicalEffects.reduce((sum, e) => sum + e.participationSeconds, 0);
        natural.exposureSeconds += exposureSeconds; block.exposureSeconds += exposureSeconds;
        gameMetrics[index] = [exposureSeconds, injuries.length, full.events.filter(e => e.type === 'foul').length, cards.filter(e => e.card === 'yellow').length, cards.filter(e => e.card === 'second_yellow').length, cards.filter(e => e.card === 'red').length, a, b];
        assert.deepEqual(full.physicalEffects, aggregate.physicalEffects);
        assert.deepEqual(cards.map(({ side, playerId, card, minute, sequence }) => ({ side, playerId, card, minute, sequence })), aggregate.cards);
        assert.deepEqual(injuries.map(({ side, playerId, minute, injury }) => ({ side, playerId, minute, injury })), aggregate.injuries);
        natural.aggregateComparisons++;
        for (const effect of full.physicalEffects) {
          assert.ok(effect.minutes >= 0 && effect.minutes <= 90 && Number.isInteger(effect.minutes));
          if (effect.injury) assert.ok(effect.participationSeconds > 0, 'Injury without exposure');
        }
      }
      natural.noCards += Number(cards.length === 0); natural.multipleCards += Number(cards.length > 1);
      for (const card of cards) { natural[card.card === 'yellow' ? 'yellows' : card.card === 'second_yellow' ? 'secondYellows' : 'reds']++; block.cards++; }
      for (const injury of injuries) {
        natural.injuries++; block.injuries++;
        const severity = injury.injury.severity;
        natural.bySeverity[severity] = (natural.bySeverity[severity] ?? 0) + 1;
        natural.byMinute[injury.minute] = (natural.byMinute[injury.minute] ?? 0) + 1;
        const key = injury.side + '|' + injury.playerId;
        natural.byPlayer[key] = (natural.byPlayer[key] ?? 0) + 1;
      }
      natural.withdrawn += removed.size;
      if (index < 10) firstTen.push({ index, seedHex, score, events: full.events.filter(e => ['card', 'injury', 'player_removed'].includes(e.type) || e.type === 'shot' && e.outcome === 'goal') });
    }
    if (Math.abs(a - b) >= 8 && extremes.length < 10) extremes.push({ index, seedHex, score });
  }
  margins.sort((a, b) => a - b); totals.sort((a, b) => a - b);
  const exposureHours = natural.exposureSeconds / 3600, completed = n - diagnostics.length;
  const sourceAfter = provenance();
  assert.deepEqual(sourceAfter, sourceBefore, 'Source changed during statistical scenario');
  const result = { scenario: name, version, n, attempted: n, completed, diagnostics, provenance: { before: sourceBefore, after: sourceAfter, stable: true }, family: options.family, seedBase, seedFormat: 'SHA256(UTF8(task030-qa-independent-20261230|family|scenario-base|index-padded6)) first32hex',
    head: execFileSync('git', ['-C', tree, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    relevantDiffSha256: hash(execFileSync('git', ['-C', tree, 'diff', 'HEAD', '--', 'backend/src/modules/match-simulation', 'backend/src/modules/player-health', 'backend/src/modules/discipline'])),
    corpusSha256: hash(corpusBytes), catalog: corpus.catalog, node: process.version, inputSha256: hash(JSON.stringify(input)), input,
    elapsedMs: performance.now() - started, blocks, outcomes: outcomes.map(k => wilson(k, completed)), histogram, sequence: scoreSequence.join(','),
    goals: { mean: completed ? totals.reduce((a, b) => a + b, 0) / completed : null, median: quantile(totals, .5), p95: quantile(totals, .95), p99: quantile(totals, .99), max: totals.at(-1) },
    margins: { p95: quantile(margins, .95), p99: quantile(margins, .99), max: margins.at(-1), tails: Object.fromEntries([4, 6, 8, 10, 15, 20].map(k => [k, wilson(margins.filter(m => m >= k).length, completed)])) },
    repeatedScores, longestScoreRun, longestOutcomeRun, scorers, positions, firstTen, extremes,
    natural: version >= 4 ? { ...natural, exposureHours, injuriesPer1000Hours: exposureHours ? natural.injuries / exposureHours * 1000 : null,
      injuryRateInterval95: injuryRateInterval(gameMetrics, natural.injuries, exposureHours, `task030-bootstrap|${options.family}|${name}`),
      yellowPer90PlayerMinutes: natural.exposureSeconds ? natural.yellows / natural.exposureSeconds * 5400 : null } : { status: 'Not generated by V3; zero must not be interpreted as calibrated incidence', detailedControls: 10 },
    gameMetricsSchema: ['exposureSeconds', 'injuries', 'fouls', 'yellows', 'secondYellows', 'directReds', 'homeGoals', 'awayGoals'],
    ...(version >= 4 && { gameMetrics }),
    interpretation: 'Invariant tolerance zero. All declared seeds counted as attempted; diagnostic attempts remain in sequence and denominator report, never replaced. Outcome/exposure rates condition on completed matches; no exposure is invented for a diagnostic. Any diagnostics require investigation, not silent acceptance. No required20x0 or result diversity quota. V4 comparisons require registered paired contrasts and independent confirmation.' };
  writeFileSync(join(out, name + '.json'), JSON.stringify(result) + '\n', { flag: 'wx' });
  rows.push({ scenario: name, n, completed, diagnostics: diagnostics.length, outcomes, maxMargin: margins.at(-1), distinct: Object.keys(histogram).length, elapsedMs: result.elapsedMs });
  console.log(JSON.stringify(rows.at(-1)));
}
writeFileSync(join(out, options.scenario + '-summary.md'), '# TASK-030 — amostra estatística independente\n\n' +
  `Motor V${version}; família ${options.family}; corpus SHA256 ${hash(corpusBytes)}. Quatro blocos iguais por cenário.\n\n` +
  '|Cenário|Tentativas|Concluídas|Diagnósticos|Mandante/empate/visitante|Maior margem|Placares distintos|Tempo (ms)|\n|---|---:|---:|---:|---|---:|---:|---:|\n' +
  rows.map(r => `|${r.scenario}|${r.n}|${r.completed}|${r.diagnostics}|${r.outcomes.join('/')}|${r.maxMargin}|${r.distinct}|${r.elapsedMs.toFixed(1)}|`).join('\n') +
  '\n\nFatos naturais da V4 e testes de fronteira injetados são relatados separadamente. A V3 não gera saúde ou disciplina naturais. O ensaio de domínio não mede o perfil web nem o custo SQL.\n', { flag: 'wx' });
if (rows.some(row => row.diagnostics > 0)) process.exitCode = 1;

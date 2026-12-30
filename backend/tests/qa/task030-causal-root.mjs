import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL, URL } from 'node:url';
import { parseArgs } from 'node:util';
import { performance } from 'node:perf_hooks';

const { values: opts } = parseArgs({ options: { tree: { type: 'string' }, out: { type: 'string' },
  arm: { type: 'string' }, family: { type: 'string', default: 'discovery' }, n: { type: 'string', default: '10000' }, smoke: { type: 'boolean' } } });
assert.ok(opts.tree && opts.out && opts.arm);
assert.ok(['discovery', 'confirm'].includes(opts.family));
const n = Number(opts.n); assert.ok(Number.isSafeInteger(n) && n > 0 && (opts.smoke || n >= 10000 && n % 4 === 0));
const tree = resolve(opts.tree), out = resolve(opts.out);
const load = path => import(pathToFileURL(join(tree, path)).href);
const { qaTeam, qaMatch } = await load('backend/tests/fixtures/match-simulation-qa-fixture.ts');
const { simulateSeededMatch, simulateSeededMatchAggregate } = await load('backend/src/modules/match-simulation/application/match-execution.ts');
const { initialHealth, recoverHealth, applyHealthExposure, addHealthDays, dayNumber } = await load('backend/src/modules/player-health/domain/model.ts');
const hash = text => createHash('sha256').update(text).digest('hex');
const source = () => {
  const files = execFileSync('rg', ['--files', 'backend/src/modules/match-simulation', 'backend/src/modules/player-health/domain', 'backend/tests/fixtures/match-simulation-qa-fixture.ts'], { cwd: tree, encoding: 'utf8' }).trim().split(/\r?\n/).sort();
  return { head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: tree, encoding: 'utf8' }).trim(),
    files: files.map(file => ({ file, sha256: hash(readFileSync(join(tree, file))) })) };
};
const before = source();
const input = { ...qaMatch(qaTeam('a', 70, '4-3-3', 15), qaTeam('b', 70, '4-3-3', 15)), engineVersion: 4, parametersVersion: 4 };
const date = input.fixture.date;
for (const side of ['home', 'away']) input[side].players = input[side].players.map(player => ({ ...player, personId: player.occurrenceId, health: initialHealth(player.occurrenceId, date) }));
const arms = ['control', 'endurance25', 'endurance90', 'tempo-controlled', 'tempo-fast', 'style-reactive',
  'overload', 'recovery3-neutral', 'recovery3-physio', 'remove-gk5', 'remove-gk85', 'remove-st5', 'remove-st85'];
assert.ok(arms.includes(opts.arm), 'Unknown arm');
if (opts.arm.startsWith('endurance')) {
  const endurance = Number(opts.arm.slice(9));
  input.home.players = input.home.players.map(player => ({ ...player, attributes: { ...player.attributes, folego: endurance } }));
}
if (opts.arm.startsWith('tempo-')) input.home.tactic = { ...input.home.tactic, tempo: opts.arm.slice(6) };
if (opts.arm === 'style-reactive') input.home.tactic = { ...input.home.tactic, style: 'reactive' };
if (opts.arm === 'overload' || opts.arm.startsWith('recovery3-')) {
  const on = opts.arm === 'overload' ? date : addHealthDays(date, -3);
  input.home.players = input.home.players.map(player => ({ ...player, health: recoverHealth({ ...initialHealth(player.personId, on),
    conditionBps: 3500, loadBuckets: [{ date: on, load: 270 }] }, date,
  opts.arm === 'recovery3-physio' ? [{ from: on, until: date, qualityBps: 8000 }] : []) }));
}
if (opts.arm.startsWith('remove-')) {
  const keeper = opts.arm.includes('-gk'), minute = opts.arm.endsWith('85') ? 85 : 5;
  const slot = input.home.starters.find(slot => keeper ? slot.position === 'GK' : slot.position === 'ST');
  assert.ok(slot);
  input.changes = [{ side: 'home', minute, reason: 'injected_removal', outOccurrenceId: slot.occurrenceId }];
}
const players = new Map([...input.home.players, ...input.away.players].map(player => [player.occurrenceId, player]));
const diagnosticCodes = new Set(['match_abandonment_rule_missing', 'match_change_stale']);
const attempts = [], metrics = [], injuries = [], severity = {}, cards = {}, counts = [0, 0, 0];
const blocks = Array.from({ length: 4 }, () => ({ attempted: 0, completed: 0, diagnostics: 0 }));
const recovery = { naturalInjuries: 0, checks: 0, neutralDays: [], staffDays: [], futureStaffDays: [], bySeverity: {}, projections: {} };
const started = performance.now();
for (let index = 0; index < n; index++) {
  const seedText = `task030-root-causal-20261230|${opts.family}|${String(index).padStart(6, '0')}`;
  const seedHex = hash(seedText).slice(0, 32), job = { input, seedHex }, block = blocks[Math.min(3, Math.floor(index / (n / 4)))];
  block.attempted++;
  const run = fn => { try { return { value: fn() }; } catch (error) { if (!diagnosticCodes.has(error.code)) throw error; return { diagnostic: { code: error.code, message: error.message, context: error.context ?? error.details } }; } };
  const full = run(() => simulateSeededMatch(job)), aggregate = run(() => simulateSeededMatchAggregate(job));
  if (full.diagnostic || aggregate.diagnostic) {
    assert.deepEqual(full.diagnostic, aggregate.diagnostic);
    block.diagnostics++; attempts.push({ index, seedHex, diagnostic: full.diagnostic }); metrics.push(null); continue;
  }
  block.completed++;
  const match = full.value, compact = aggregate.value;
  assert.deepEqual(match.regulation, compact.regulation); assert.deepEqual(match.physicalEffects, compact.physicalEffects);
  const foulCounts = [0, 0], injuryCounts = [0, 0], cardCounts = [0, 0], exposure = [0, 0], condition = [0, 0], wear = [0, 0], participation = [0, 0];
  const fields = Object.fromEntries(['home', 'away'].map(side => [side, new Set(input[side].starters.map(slot => slot.occurrenceId))]));
  const goals = [0, 0];
  for (const event of match.events) {
    const side = event.side === 'home' ? 0 : 1;
    if (event.type === 'field_change') { assert.ok(fields[event.side].delete(event.outOccurrenceId)); continue; }
    if (event.type === 'player_removed') { assert.ok(fields[event.side].delete(event.playerId)); continue; }
    if (event.playerId) assert.ok(fields[event.side].has(event.playerId), 'Inactive player');
    for (const id of [event.passerId, event.receiverId, event.assistId].filter(Boolean)) assert.ok(fields[event.side].has(id));
    for (const id of [event.keeperId, event.recoveredById].filter(Boolean)) assert.ok(fields[event.side === 'home' ? 'away' : 'home'].has(id));
    if (event.type === 'shot' && event.outcome === 'goal') goals[side]++;
    if (event.type === 'foul') { assert.ok(fields[event.side === 'home' ? 'away' : 'home'].has(event.victimId)); foulCounts[side]++; }
    if (event.type === 'card') { const cause = match.events[event.causeSequence - 1]; assert.equal(cause?.type, 'foul'); assert.equal(cause?.playerId, event.playerId); assert.equal(cause?.side, event.side); cardCounts[side]++; cards[event.card] = (cards[event.card] ?? 0) + 1; }
    if (event.type === 'injury') { injuryCounts[side]++; severity[event.injury.severity] = (severity[event.injury.severity] ?? 0) + 1; injuries.push({ index, side: event.side, minute: event.minute, severity: event.injury.severity, forecastDays: dayNumber(event.injury.forecastReturnOn) - dayNumber(date) }); }
  }
  assert.deepEqual(goals, [match.regulation.homeGoals, match.regulation.awayGoals]);
  const resultCards = match.events.filter(event => event.type === 'card').map(({ side, playerId, card, minute, sequence }) => ({ side, playerId, card, minute, sequence }));
  assert.deepEqual(resultCards, compact.cards);
  assert.deepEqual(match.events.filter(event => event.type === 'injury').map(({ side, playerId, minute, injury }) => ({ side, playerId, minute, injury })), compact.injuries);
  for (const effect of match.physicalEffects) {
    const side = effect.side === 'home' ? 0 : 1, player = players.get(effect.occurrenceId);
    assert.ok(player); assert.ok(effect.participationSeconds > 0 && effect.participationSeconds <= 5400);
    const state = applyHealthExposure(player.health, date, effect.exposure, effect.injury);
    exposure[side] += effect.participationSeconds; participation[side]++; condition[side] += state.conditionBps; wear[side] += player.health.conditionBps - state.conditionBps;
    if (effect.injury) {
      recovery.naturalInjuries++;
      const immutable = JSON.stringify(state), currentStaff = [{ from: date, until: addHealthDays(date, 366), qualityBps: 8000 }], futureStaff = [{ from: addHealthDays(date, 3), until: addHealthDays(date, 366), qualityBps: 8000 }];
      const firstDays = [undefined, undefined, undefined];
      for (let day = 0; day <= 365 && firstDays.some(value => value === undefined); day++) {
        const on = addHealthDays(date, day), projected = [recoverHealth(state, on), recoverHealth(state, on, currentStaff), recoverHealth(state, on, futureStaff)];
        assert.ok(projected[1].conditionBps >= projected[0].conditionBps);
        for (let arm = 0; arm < 3; arm++) if (!projected[arm].injury && firstDays[arm] === undefined) firstDays[arm] = day;
      }
      assert.ok(firstDays.every(Number.isInteger)); assert.ok(firstDays[1] <= firstDays[0] && firstDays[2] <= firstDays[0]);
      recovery.neutralDays.push(firstDays[0]); recovery.staffDays.push(firstDays[1]); recovery.futureStaffDays.push(firstDays[2]);
      const bySeverity = recovery.bySeverity[effect.injury.severity] ??= { count: 0, neutralDays: 0, staffDays: 0 }; bySeverity.count++; bySeverity.neutralDays += firstDays[0]; bySeverity.staffDays += firstDays[1];
      for (const day of [0, 1, 3, 7]) {
        const on = addHealthDays(date, day), direct = recoverHealth(state, on, currentStaff);
        let daily = state; for (let offset = 1; offset <= day; offset++) daily = recoverHealth(daily, addHealthDays(date, offset), currentStaff);
        assert.deepEqual(direct, daily); recovery.checks++;
        const row = recovery.projections[day] ??= { count: 0, neutralRecovered: 0, staffRecovered: 0 }; row.count++; row.neutralRecovered += Number(!recoverHealth(state, on).injury); row.staffRecovered += Number(!direct.injury);
      }
      assert.equal(JSON.stringify(state), immutable);
    }
  }
  const score = match.regulation, outcome = 1 - Math.sign(score.homeGoals - score.awayGoals); counts[outcome]++;
  metrics.push([score.homeGoals, score.awayGoals, ...foulCounts, ...cardCounts, ...injuryCounts, ...exposure,
    condition[0] / participation[0], condition[1] / participation[1], wear[0] / participation[0], wear[1] / participation[1]]);
  attempts.push({ index, seedHex, score: `${score.homeGoals}x${score.awayGoals}` });
}
assert.deepEqual(source(), before);
const result = { arm: opts.arm, family: opts.family, smoke: Boolean(opts.smoke), input, inputSha256: hash(JSON.stringify(input)), source: before, sourceStable: true,
  harnessSha256: hash(readFileSync(new URL(import.meta.url))), node: process.version, attempted: n, completed: metrics.filter(Boolean).length,
  diagnostics: attempts.filter(attempt => attempt.diagnostic), counts, blocks, attempts, metrics,
  metricSchema: ['homeGoals', 'awayGoals', 'homeFouls', 'awayFouls', 'homeCards', 'awayCards', 'homeInjuries', 'awayInjuries', 'homeExposureSeconds', 'awayExposureSeconds', 'homeMeanConditionBps', 'awayMeanConditionBps', 'homeMeanWearBps', 'awayMeanWearBps'],
  severity, cards, injuries, recovery, elapsedMs: performance.now() - started,
  interpretation: 'Synthetic causal laboratory, not E2E. Injected removals are controlled, not natural incidence. Diagnostics retained at original indexes; only jointly completed pairs qualify for conditional comparisons. No rerolls, guaranteed winner or score quotas.' };
mkdirSync(out, { recursive: true }); writeFileSync(join(out, opts.arm + '.json'), JSON.stringify(result) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ arm: result.arm, family: result.family, attempted: n, completed: result.completed, diagnostics: result.diagnostics.length, counts, elapsedMs: result.elapsedMs }));
if (result.diagnostics.length) process.exitCode = 1;

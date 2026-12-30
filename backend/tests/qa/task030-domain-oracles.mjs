import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [treeArg = '.', output] = process.argv.slice(2);
const tree = resolve(treeArg);
const load = path => import(pathToFileURL(join(tree, path)).href);
const d = await load('backend/src/modules/discipline/domain/model.ts');
const h = await load('backend/src/modules/player-health/domain/model.ts');
const rows = [];
const check = (id, run) => { try { run(); rows.push({ id, status: 'passed' }); } catch (e) { rows.push({ id, status: 'failed', message: e.message }); } };
const initial = () => d.beginDisciplineEdition('occurrence-A', 'league-X', 'edition-X-2027', '2027-01-01');
const date = '2027-01-08';
for (const [id, before, cards, expected] of [
  ['D01-X2-Y1', 2, [], [2, 0]], ['D01-third', 2, ['yellow'], [0, 1]],
  ['D01-double-preserves0', 0, ['yellow', 'second_yellow'], [0, 1]],
  ['D01-double-preserves1', 1, ['yellow', 'second_yellow'], [1, 1]],
  ['D01-double-preserves2', 2, ['yellow', 'second_yellow'], [2, 1]],
  ['D01-direct-preserves', 2, ['red'], [2, 1]],
  ['D01-third-plus-direct-single', 2, ['yellow', 'red'], [0, 1]],
  ['D01-first-plus-direct', 0, ['yellow', 'red'], [1, 1]]
]) check(id, () => {
  const state = Object.freeze({ ...initial(), yellowBalance: before });
  const result = d.foldDisciplineMatch(state, cards, date, true);
  assert.deepEqual([result.yellowBalance, result.remainingMatches], expected);
  assert.equal(state.yellowBalance, before);
});
check('D01-different-competition-does-not-mutate', () => {
  const league = Object.freeze({ ...initial(), yellowBalance: 2, remainingMatches: 1 });
  const cup = d.beginDisciplineEdition(league.occurrenceId, 'cup-Y', 'edition-Y', date);
  const playedCup = d.foldDisciplineMatch(cup, ['yellow'], date, true);
  assert.equal(playedCup.yellowBalance, 1); assert.equal(league.remainingMatches, 1); assert.equal(league.yellowBalance, 2);
});
check('D01-serving-even-without-participation', () => {
  const before = { ...initial(), remainingMatches: 1, yellowBalance: 2 };
  const after = d.foldDisciplineMatch(before, [], date, true);
  assert.deepEqual([after.yellowBalance, after.remainingMatches], [2, 0]);
});
check('D01-unplayed-no-consumption', () => {
  const before = { ...initial(), remainingMatches: 1, yellowBalance: 2 };
  assert.deepEqual(d.foldDisciplineMatch(before, [], date, false), before);
});
check('D01-new-edition-resets-and-preserves-old', () => {
  const old = Object.freeze({ ...initial(), remainingMatches: 1, yellowBalance: 2 });
  const next = d.beginDisciplineEdition(old.occurrenceId, old.competitionId, 'edition-X-2028', '2028-01-01');
  assert.deepEqual([next.yellowBalance, next.remainingMatches], [0, 0]); assert.equal(old.remainingMatches, 1);
});
for (const cards of [['second_yellow'], ['yellow', 'yellow'], ['red', 'yellow'], ['yellow', 'second_yellow', 'red'], ['unknown']])
  check('D01-reject-' + cards.join('-'), () => assert.throws(() => d.foldDisciplineMatch(initial(), cards, date, true)));
for (const invalid of ['2027-02-29', '2027-13-01', 'bad-date'])
  check('D01-reject-match-date-' + invalid, () => assert.throws(() => d.foldDisciplineMatch(initial(), [], invalid, true)));
check('D01-revision-overflow', () => assert.throws(() => d.foldDisciplineMatch({ ...initial(), revision: Number.MAX_SAFE_INTEGER }, [], date, true)));

const health = () => ({ ...h.initialHealth('person-A', '2027-12-29'), conditionBps: 0,
  loadBuckets: [{ date: '2027-12-29', load: 90 }], injury: { injuryId: 'qa-injury', startedOn: '2027-12-29', diagnosis: 'muscle_strain', severity: 'severe', forecastReturnOn: '2028-01-15', recoveryUnitsRemaining: 20000, lastProgressOn: '2027-12-29' } });
const staff = [{ from: '2027-12-30', until: '2028-01-02', qualityBps: 7500 }];
for (const withStaff of [false, true]) for (const days of [0, 1, 3, 7])
  check(`C02-C03-composition-${days}-staff${withStaff}`, () => {
    const before = health(), unchanged = globalThis.structuredClone(before), intervals = withStaff ? staff : [];
    const on = h.addHealthDays(before.assessedOn, days);
    const whole = h.recoverHealth(before, on, intervals);
    let daily = before;
    for (let day = 1; day <= days; day++) daily = h.recoverHealth(daily, h.addHealthDays(before.assessedOn, day), intervals);
    assert.deepEqual(whole, daily); assert.deepEqual(before, unchanged);
    assert.deepEqual(h.recoverHealth(before, on, intervals), whole);
    assert.ok(whole.conditionBps >= before.conditionBps && whole.conditionBps <= 10000);
  });
check('C05-no-retroactive-staff', () => assert.deepEqual(h.recoverHealth(health(), '2028-01-02', [{ from: '2028-01-02', until: '2028-01-09', qualityBps: 10000 }]), h.recoverHealth(health(), '2028-01-02')));
check('C05-staff-nonworsening', () => {
  const none = h.recoverHealth(health(), '2028-01-02'), yes = h.recoverHealth(health(), '2028-01-02', staff);
  assert.ok(yes.conditionBps >= none.conditionBps);
  assert.ok((yes.injury?.recoveryUnitsRemaining ?? 0) <= (none.injury?.recoveryUnitsRemaining ?? 0));
});
check('C06-forecast-not-recovery', () => assert.ok(h.recoverHealth({ ...health(), injury: { ...health().injury, forecastReturnOn: '2027-12-30' } }, '2027-12-31').injury));
check('C01-zero-minutes-no-load', () => {
  const before = h.initialHealth('person-A', date), after = h.applyHealthExposure(before, date, { minutes: 0, endurance: 70, intensityBps: 10000, position: 'ST' });
  assert.equal(after.conditionBps, before.conditionBps); assert.deepEqual(after.loadBuckets, []);
});
check('C01-exposure-monotonic', () => {
  const loads = [0, 1, 35, 45, 90, 120].map(minutes => h.exposureLoad({ minutes, endurance: 70, intensityBps: 10000, position: 'ST' }));
  for (let i = 1; i < loads.length; i++) assert.ok(loads[i] >= loads[i - 1]);
});
check('C06-injured-cannot-participate', () => assert.throws(() => h.applyHealthExposure(health(), health().assessedOn, { minutes: 1, endurance: 70, intensityBps: 10000, position: 'ST' })));
check('C18-health-invalid-values', () => {
  for (const conditionBps of [-1, 10001, NaN, Infinity, 0.5]) assert.throws(() => h.validateHealth({ ...health(), conditionBps }));
  for (const assessedOn of ['2027-02-29', '2027-13-01', 'bad']) assert.throws(() => h.validateHealth({ ...health(), assessedOn }));
});
check('C18-retroactive-rejected', () => assert.throws(() => h.recoverHealth(health(), '2027-12-28')));
const report = { scope: 'Independent domain checkpoint only; persistence idempotency, scope authorization and natural generation not covered here', counts: { passed: rows.filter(r => r.status === 'passed').length, failed: rows.filter(r => r.status === 'failed').length, skipped: 0 }, rows };
if (output) writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ counts: report.counts, failures: rows.filter(r => r.status === 'failed') }));
if (report.counts.failed) process.exitCode = 1;

import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [treeArg = '.', output] = process.argv.slice(2), tree = resolve(treeArg);
const load = path => import(pathToFileURL(join(tree, path)).href);
const { qaTeam, qaMatch, knockout } = await load('backend/tests/fixtures/match-simulation-qa-fixture.ts');
const { simulateSeededMatch, simulateSeededMatchAggregate } = await load('backend/src/modules/match-simulation/application/match-execution.ts');
const seed = index => createHash('sha256').update(`task030-qa-independent-20261230|discovery|league|${String(index).padStart(6, '0')}`).digest('hex').slice(0, 32);
const rows = [];
const check = (id, run) => { try { run(); rows.push({ id, status: 'passed' }); } catch (e) { rows.push({ id, status: 'failed', message: e.message }); } };
const setup = () => ({ ...qaMatch(qaTeam('qa030-a', 70, '4-3-3', 15), qaTeam('qa030-b', 70, '4-3-3', 15)), engineVersion: 4, parametersVersion: 4 });
// Independent wall-clock reconstruction; no physicalMatch tick counter is used.
function observe(job) {
  const full = simulateSeededMatch(job), aggregate = simulateSeededMatchAggregate(job);
  const active = new Map(), seconds = new Map(), exits = new Map();
  const key = (side, id) => side + '|' + id;
  for (const side of ['home', 'away']) for (const starter of job.input[side].starters) active.set(key(side, starter.occurrenceId), 0);
  const elapsed = event => (event.minute - 1) * 60 + event.second;
  const close = (side, id, on) => {
    const k = key(side, id); assert.ok(active.has(k), 'Removal of inactive player');
    seconds.set(k, (seconds.get(k) ?? 0) + on - active.get(k)); active.delete(k); exits.set(k, on);
  };
  for (const event of full.events) {
    if (event.period === 'shootout') continue;
    const on = elapsed(event);
    if (event.type === 'field_change') {
      close(event.side, event.outOccurrenceId, on);
      if (event.inOccurrenceId) active.set(key(event.side, event.inOccurrenceId), on);
    } else if (event.type === 'player_removed') close(event.side, event.playerId, on);
    else if (event.type === 'injury') {
      const k = key(event.side, event.playerId);
      assert.ok(active.has(k));
      assert.ok((seconds.get(k) ?? 0) + on - active.get(k) > 0, 'Natural injury at zero exposure seconds');
    } else if (event.playerId && event.side) assert.ok(!exits.has(key(event.side, event.playerId)), 'Removed player acted');
  }
  const ended = full.events.filter(event => event.type === 'period_end' && event.period !== 'shootout').at(-1);
  assert.ok(ended); const finalSeconds = elapsed(ended) + 1;
  assert.equal(finalSeconds, full.extraTime ? 7200 : 5400);
  for (const [k, from] of active) seconds.set(k, (seconds.get(k) ?? 0) + finalSeconds - from);
  for (const effect of full.physicalEffects) {
    const expectedSeconds = seconds.get(key(effect.side, effect.occurrenceId)) ?? 0;
    assert.equal(effect.participationSeconds, expectedSeconds, `${effect.side}/${effect.occurrenceId}: seconds mismatch`);
    const expected = Math.floor(expectedSeconds / 60);
    assert.equal(effect.minutes, expected, `${effect.side}/${effect.occurrenceId}: expected ${expected} minutes`);
    assert.equal(effect.exposure.minutes, expected);
  }
  assert.deepEqual(aggregate.physicalEffects, full.physicalEffects);
  return { full, seconds };
}
for (const [minute, expected] of [[1, 0], [2, 1], [36, 35], [46, 45], [90, 89]]) check(`C01-substitution-minute${minute}-elapsed${expected}`, () => {
  const input = setup(), outgoing = input.home.starters[9].occurrenceId, incoming = input.home.reserves[0];
  input.changes = [{ side: 'home', minute, reason: 'injected_substitution', outOccurrenceId: outgoing, inOccurrenceId: incoming }];
  const { full } = observe({ input, seedHex: seed(0) });
  const injected = full.events.find(e => e.type === 'field_change');
  assert.equal((injected.minute - 1) * 60 + injected.second, expected * 60);
  // A natural withdrawal can shorten exposure, so exact imposed minutes are asserted only when none occurred earlier.
  const priorNatural = full.events.some(e => e.type === 'player_removed' && e.side === 'home' && e.playerId === outgoing && e.sequence < injected.sequence);
  assert.equal(priorNatural, false);
});
check('C12-keeper-removal', () => {
  const input = setup(); input.changes = [{ side: 'away', minute: 36, reason: 'injected_removal', outOccurrenceId: input.away.starters[0].occurrenceId }];
  observe({ input, seedHex: seed(1) });
});
for (let index = 0; index < 256; index++) check('C01-C06-C12-natural-league-or-cup-' + index, () => {
  const input = setup();
  if (index % 2) input.fixture.rules = { kind: 'cup-single', format: knockout(1, true) };
  observe({ input, seedHex: seed(index) });
});
const report = { clockConvention: '(minute-1)*60+second; period_end includes its final second; floor summed active seconds/60; shootout adds no exposure', counts: { passed: rows.filter(r => r.status === 'passed').length, failed: rows.filter(r => r.status === 'failed').length, skipped: 0 }, rows };
if (output) writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ counts: report.counts, failures: rows.filter(r => r.status === 'failed') })); if (report.counts.failed) process.exitCode = 1;

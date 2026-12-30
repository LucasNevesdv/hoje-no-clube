import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [treeArg = '.', output] = process.argv.slice(2), tree = resolve(treeArg);
const load = path => import(pathToFileURL(join(tree, path)).href);
const { qaTeam, qaMatch } = await load('backend/tests/fixtures/match-simulation-qa-fixture.ts');
const { generateSeededMatchEvents } = await load('backend/src/modules/match-simulation/application/match-execution.ts');
const { encodeMatchTimeline, decodeMatchTimeline } = await load('backend/src/modules/match-simulation/domain/timeline-codec.ts');
const seed = index => createHash('sha256').update(`task030-qa-independent-20261230|discovery|league|${String(index).padStart(6, '0')}`).digest('hex').slice(0, 32);
const input = { ...qaMatch(qaTeam('qa030-a', 70, '4-3-3', 15), qaTeam('qa030-b', 70, '4-3-3', 15)), engineVersion: 4, parametersVersion: 4 };
let source;
// Boundary-fixture search only: all candidates belong to the registered family; no incidence estimate uses this selection.
for (let index = 0; index < 256 && !source; index++) {
  const timeline = generateSeededMatchEvents({ input, seedHex: seed(index) });
  if (timeline.events.some(e => e.type === 'injury') && timeline.events.some(e => e.type === 'card')) source = { index, seedHex: seed(index), timeline };
}
assert.ok(source, 'No card+injury boundary fixture in 256 declared seeds');
const original = JSON.parse(JSON.stringify(encodeMatchTimeline(input, source.timeline))), rows = [];
const clone = value => globalThis.structuredClone(value);
const expectRejected = (id, mutate, withInput = true) => {
  const changed = clone(original); mutate(changed);
  try { decodeMatchTimeline(changed, withInput ? input : undefined); rows.push({ id, status: 'failed', observed: 'accepted altered facts', withInput }); }
  catch (error) { rows.push({ id, status: 'passed', code: error.code ?? error.name, withInput }); }
};
const card = compact => compact.events.find(e => e[0] === 11);
const injury = compact => compact.events.find(e => e[0] === 12);
assert.deepEqual(decodeMatchTimeline(original, input), source.timeline);
rows.push({ id: 'valid-v4-roundtrip', status: 'passed' });
expectRejected('card-unknown-kind', c => { card(c)[6] = 'blue'; });
expectRejected('card-cause-self', c => { const e = card(c); e[7] = c.events.indexOf(e) + 1; });
expectRejected('card-cause-missing', c => { card(c)[7] = 999999; });
expectRejected('card-actor-opponent', c => { const e = card(c); e[5] = c.athletes.indexOf(input[e[4] === 0 ? 'away' : 'home'].starters[3].occurrenceId); });
expectRejected('card-second-without-first', c => { card(c)[6] = 'second_yellow'; });
expectRejected('card-frame-removed', c => { const e = card(c); c.events.splice(c.events.indexOf(e), 1); });
expectRejected('injury-null', c => { injury(c)[6] = null; });
expectRejected('injury-unknown-severity', c => { injury(c)[6].severity = 'unknown'; });
expectRejected('injury-invalid-date', c => { injury(c)[6].forecastReturnOn = '2027-02-29'; });
expectRejected('injury-frame-removed', c => { const e = injury(c); c.events.splice(c.events.indexOf(e), 1); });
expectRejected('removal-frame-removed', c => { const index = c.events.findIndex(e => e[0] === 13); c.events.splice(index, 1); });
expectRejected('ordinal-athlete-out-of-range', c => { injury(c)[5] = c.athletes.length; });
expectRejected('ordinal-athlete-negative', c => { card(c)[5] = -1; });
expectRejected('ordinal-frame-extra-field', c => { card(c).push('extra'); });
expectRejected('effects-absent', c => { delete c.physicalEffects; });
expectRejected('effects-null', c => { c.physicalEffects = null; });
expectRejected('effects-empty-with-input', c => { c.physicalEffects = []; });
expectRejected('effects-duplicate', c => { c.physicalEffects.push(clone(c.physicalEffects[0])); });
expectRejected('effect-minutes-conflict', c => { c.physicalEffects[0].minutes++; c.physicalEffects[0].exposure.minutes++; });
expectRejected('effect-seconds-conflict', c => { c.physicalEffects[0].participationSeconds--; });
expectRejected('effect-person-foreign', c => { c.physicalEffects[0].personId = 'foreign-person'; });
expectRejected('effect-occurrence-foreign', c => { c.physicalEffects[0].occurrenceId = 'foreign-occurrence'; });
expectRejected('effect-side-conflict', c => { const e = c.physicalEffects[0]; e.side = e.side === 'home' ? 'away' : 'home'; });
expectRejected('effect-injury-omitted', c => { const e = c.physicalEffects.find(e => e.injury); delete e.injury; });
expectRejected('effect-injury-disagrees', c => { c.physicalEffects.find(e => e.injury).injury.recoveryUnitsRemaining++; });
expectRejected('effect-endurance-disagrees-input', c => { c.physicalEffects[0].exposure.endurance = 0; });
expectRejected('effect-intensity-disagrees-input', c => { c.physicalEffects[0].exposure.intensityBps = 0; });
expectRejected('effect-position-disagrees-input', c => { const e = c.physicalEffects.find(e => e.exposure.position !== 'GK'); e.exposure.position = 'GK'; });
expectRejected('effect-position-unknown', c => { c.physicalEffects[0].exposure.position = 'unknown-position'; });
expectRejected('effects-empty-without-input', c => { c.physicalEffects = []; }, false);
rows.push({ id: 'effect-injury-owner-without-input', status: 'blocked', reason: 'No frozen input or person mapping: ownership cannot be independently inferred from occurrence ID.' });
for (const [id, health] of [['absent', undefined], ['null', null], ['malformed', {}]]) {
  const changed = clone(input); changed.home.players[0].health = health;
  try {
    generateSeededMatchEvents({ input: changed, seedHex: source.seedHex });
    rows.push({ id: 'health-' + id, status: id === 'absent' ? 'passed' : 'failed', observed: 'accepted' });
  } catch (error) { rows.push({ id: 'health-' + id, status: id === 'absent' ? 'failed' : 'passed', code: error.code ?? error.name }); }
}
const report = { scope: 'Independent codec/adversarial checkpoint; no database. Fixture selection for boundary coverage, not natural-rate inference. JSON transport deliberately separates shared event/effect object references.', fixture: { index: source.index, seedHex: source.seedHex, version: 4 }, counts: { passed: rows.filter(r => r.status === 'passed').length, failed: rows.filter(r => r.status === 'failed').length, blocked: rows.filter(r => r.status === 'blocked').length, skipped: 0 }, rows };
if (output) writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ fixture: report.fixture, counts: report.counts, failures: rows.filter(r => r.status === 'failed') }));
if (report.counts.failed) process.exitCode = 1;

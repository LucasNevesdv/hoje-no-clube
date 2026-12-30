import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
const [mode, treeArg, directoryArg] = process.argv.slice(2);
assert.ok(['capture', 'verify'].includes(mode) && treeArg && directoryArg);
const tree = resolve(treeArg), directory = resolve(directoryArg), hash = value => createHash('sha256').update(value).digest('hex');
const paths = ['backend/src/modules/match-simulation', 'backend/src/modules/player-health', 'backend/src/modules/discipline'];
function provenance(root) {
  const files = execFileSync('rg', ['--files', ...paths], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/).sort();
  const digest = createHash('sha256');
  for (const file of files) { digest.update(file); digest.update(readFileSync(join(root, file))); }
  return { head: execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    diffSha256: hash(execFileSync('git', ['-C', root, 'diff', 'HEAD', '--', ...paths])), sourceTreeSha256: digest.digest('hex') };
}
const before = provenance(tree);
const load = path => import(pathToFileURL(join(tree, path)).href);
const { qaTeam, qaMatch, knockout } = await load('backend/tests/fixtures/match-simulation-qa-fixture.ts');
const { generateSeededMatchEvents, simulateSeededMatchAggregate } = await load('backend/src/modules/match-simulation/application/match-execution.ts');
const normalize = result => ({ ...result, ...(result.physicalEffects && { physicalEffects: result.physicalEffects.filter(effect => effect.participationSeconds > 0 || effect.minutes > 0 || effect.injury).toSorted((a, b) => (a.side + '|' + a.occurrenceId).localeCompare(b.side + '|' + b.occurrenceId)) }) });
const jobAt = index => {
  const home = qaTeam('qa030-home-' + index, 65 + index % 15, '4-3-3', 15), away = qaTeam('qa030-away-' + index, 65 + 7 * index % 15, '4-2-3-1', 15);
  const input = { ...qaMatch(home, away, index % 2 ? 'home' : 'neutral'), engineVersion: 4, parametersVersion: 4, attemptId: 'qa030-optimization-' + index };
  input.fixture = { ...input.fixture, matchId: 'qa030-optimization-match-' + index };
  if (index % 4 === 1) input.fixture.rules = { kind: 'cup-single', format: knockout(1, true) };
  if (index % 4 === 2) input.fixture.rules = { kind: 'cup-second-leg', format: knockout(2, true), firstLeg: { leg: 1, homeClubId: away.clubId, awayClubId: home.clubId, homeGoals: 1, awayGoals: 1 } };
  if (index % 5 === 0) input.changes = [{ side: 'away', minute: 36, reason: 'injected_removal', outOccurrenceId: away.starters[0].occurrenceId }];
  const seedHex = hash(`task030-qa-independent-20261230|discovery|league|${String(index).padStart(6, '0')}`).slice(0, 32);
  return { input, seedHex };
};
function run(job) {
  try { return { timeline: normalize(generateSeededMatchEvents(job)), aggregate: normalize(simulateSeededMatchAggregate(job)) }; }
  catch (error) { return { diagnostic: { code: error.code ?? error.name, message: error.message } }; }
}
const started = performance.now();
if (mode === 'capture') {
  const records = Array.from({ length: 1000 }, (_, index) => { const job = jobAt(index); return { index, job, ...run(job) }; });
  assert.deepEqual(provenance(tree), before, 'Source changed while freezing outputs');
  const raw = JSON.stringify(records) + '\n'; mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'outputs.json.gz'), gzipSync(raw, { level: 9 }), { flag: 'wx' });
  const diagnostics = records.filter(record => record.diagnostic).map(({ index, job, diagnostic }) => ({ index, seedHex: job.seedHex, diagnostic }));
  const manifest = { mode, provenance: before, count: records.length, played: records.length - diagnostics.length, diagnostics, rawSha256: hash(raw), elapsedMs: performance.now() - started, normalization: 'Only zero-second,zero-minute,no-injury roster effects may be omitted. Physical effects sorted by side/occurrence; every timeline event and other fact kept exactly.', seedFamily: 'SHA256 UTF8 task030-qa-independent-20261230|discovery|league|index padded6; first32hex; indices0..999', scenarios: '250single-cup,250second-leg-cup,500league; every fifth includes away GK removal at minute36; varying identities/ratings' };
  writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify(manifest));
} else {
  const records = JSON.parse(gunzipSync(readFileSync(join(directory, 'outputs.json.gz'))));
  const failures = [];
  for (const { index, job, ...expected } of records) {
    try { assert.deepEqual(run(job), expected); } catch (error) { failures.push({ index, seedHex: job.seedHex, message: error.message.slice(0, 2000) }); }
  }
  assert.deepEqual(provenance(tree), before, 'Source changed while verifying');
  const report = { mode, provenance: before, count: records.length, passed: records.length - failures.length, failures, elapsedMs: performance.now() - started };
  writeFileSync(join(directory, 'verification-' + before.sourceTreeSha256.slice(0, 12) + '.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify(report)); if (failures.length) process.exitCode = 1;
}

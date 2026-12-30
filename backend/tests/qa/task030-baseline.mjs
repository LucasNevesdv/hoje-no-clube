import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';

const [treeArg, outArg, mode = 'capture'] = process.argv.slice(2);
assert.ok(treeArg && outArg, 'Usage: node --import tsx task030-baseline.mjs <tree> <out> [capture|verify]');
const tree = resolve(treeArg), out = resolve(outArg);
const load = path => import(pathToFileURL(join(tree, path)).href);
const { qaMatch, qaTeam, knockout } = await load('backend/tests/fixtures/match-simulation-qa-fixture.ts');
const { generateSeededMatchEvents, simulateSeededMatch, simulateSeededMatchAggregate, simulateMatchBatch } =
  await load('backend/src/modules/match-simulation/application/match-execution.ts');
const { encodeMatchTimeline, decodeMatchTimeline } = await load('backend/src/modules/match-simulation/domain/timeline-codec.ts');
const sha = execFileSync('git', ['-C', tree, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const hash = value => createHash('sha256').update(value).digest('hex');
const prefix = 'task030-qa-independent-20261230|discovery|';
const seedFor = (scenario, index) => hash(prefix + scenario + '|' + String(index).padStart(6, '0')).slice(0, 32);
const records = [], counts = { matches: 0, replay: 0, codecs: 0, aggregate: 0, batch: 0, extraTime: 0, penalties: 0, fieldChanges: 0 };
const started = performance.now();
for (const version of [1, 2, 3]) {
  for (const scenario of ['league', 'cup-single', 'cup-second-leg', 'field-removal']) {
    for (let index = 0; index < 16; index++) {
      const input = { ...qaMatch(qaTeam('qa030-home', 70, '4-3-3', 15), qaTeam('qa030-away', 70, '4-2-3-1', 15)), engineVersion: version, parametersVersion: version };
      input.attemptId = `qa030-v${version}-${scenario}-${index}`;
      if (scenario === 'cup-single') input.fixture.rules = { kind: scenario, format: knockout(1, true) };
      if (scenario === 'cup-second-leg') input.fixture.rules = { kind: scenario, format: knockout(2, true), firstLeg: { leg: 1, homeClubId: input.away.clubId, awayClubId: input.home.clubId, homeGoals: 1, awayGoals: 1 } };
      if (scenario === 'field-removal') input.changes = [
        { side: 'home', minute: 23, reason: 'injected_removal', outOccurrenceId: input.home.starters[0].occurrenceId },
        { side: 'away', minute: 64, reason: 'injected_substitution', outOccurrenceId: input.away.starters[5].occurrenceId, inOccurrenceId: input.away.reserves[0] }
      ];
      const seedHex = seedFor(scenario, index), job = { input, seedHex };
      const timeline = generateSeededMatchEvents(job), full = simulateSeededMatch(job), aggregate = simulateSeededMatchAggregate(job);
      assert.deepEqual(simulateSeededMatch(job), full); counts.replay++;
      const compact = JSON.parse(JSON.stringify(encodeMatchTimeline(input, timeline)));
      assert.deepEqual(decodeMatchTimeline(compact), timeline); counts.codecs++;
      assert.deepEqual(aggregate, { regulation: full.regulation, ...(full.extraTime && { extraTime: full.extraTime }), ...(full.penalties && { penalties: full.penalties }), ...(full.decision && { decision: full.decision }), scorers: { home: full.statistics.home.playerGoals, away: full.statistics.away.playerGoals }, cards: [], injuries: [] }); counts.aggregate++;
      const batch = [...simulateMatchBatch([job], { includeTimeline: true })];
      assert.deepEqual(batch[0].events, full.events); counts.batch++;
      counts.matches++; counts.extraTime += Number(Boolean(full.extraTime)); counts.penalties += Number(Boolean(full.penalties));
      counts.fieldChanges += timeline.events.filter(event => event.type === 'field_change').length;
      records.push({ version, scenario, index, seedHex, input, timeline, full, aggregate, compact, batch });
    }
  }
}
for (const version of [1, 2, 3]) {
  const rows = records.filter(row => row.version === version);
  assert.ok(rows.some(row => row.full.extraTime), `v${version}: extra time absent`);
  assert.ok(rows.some(row => row.full.penalties), `v${version}: penalties absent`);
}
const json = JSON.stringify(records) + '\n';
if (mode === 'verify') assert.equal(json, gunzipSync(readFileSync(join(out, 'outputs.json.gz'))).toString('utf8'));
else {
  assert.equal(sha, '07dd706b2f7a4244ad82d1cefce666d5c24b30ff');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'outputs.json.gz'), gzipSync(json, { level: 9 }), { flag: 'wx' });
  writeFileSync(join(out, 'manifest.json'), JSON.stringify({ sha, node: process.version, seed: `${prefix}<scenario>|<index padded6> SHA256 first32hex`, scenarios: ['league', 'cup-single', 'cup-second-leg', 'field-removal'], indices: [0, 15], versions: [1, 2, 3], counts, elapsedMs: performance.now() - started, outputsSha256: hash(json), semantics: 'field-removal is injected; historical cards/injuries absent; domain only, no PostgreSQL' }, null, 2) + '\n', { flag: 'wx' });
}
console.log(JSON.stringify({ mode, sha, counts, elapsedMs: performance.now() - started, outputsSha256: hash(json) }));

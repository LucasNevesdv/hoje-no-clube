import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { Buffer } from 'node:buffer';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const hash = value => createHash('sha256').update(value).digest('hex');
const args = process.argv.slice(2);
if (args[0] !== '--child') {
  const [baselineTree, candidateTree, outputDirectory] = args;
  assert.ok(baselineTree && candidateTree && outputDirectory);
  const outputs = [];
  for (const [tree, version] of [[baselineTree, 3], [candidateTree, 4]]) {
    const text = execFileSync(process.execPath, ['--expose-gc', '--import', 'tsx', fileURLToPath(import.meta.url), '--child', resolve(tree), String(version)], { cwd: resolve(candidateTree), encoding: 'utf8', timeout: 55000, windowsHide: true, maxBuffer: 5000000 });
    outputs.push(JSON.parse(text));
  }
  const directory = resolve(outputDirectory); mkdirSync(directory, { recursive: true });
  const result = { kind: 'ONE isolated domain cost diagnostic, not E2E or release latency qualification', order: 'V3 fresh process then V4 fresh process; each performs32aggregate warmups, then1/100/500/1000/1663 once', outputPolicy: 'simulateSeededMatchAggregate in both arms; no full IA timeline;52 roster effects per fixture may be emitted by V4', limitations: 'No database/worker transport/browser. One pass per size, host noise/JIT/GC remain. Same registered seeds and fixture identities across versions, never rate-adjusted.', outputs };
  writeFileSync(join(directory, 'diagnostic.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  const [v3, v4] = outputs;
  const rows = v3.rows.map((a, i) => { const b = v4.rows[i]; return `|${a.size}|${a.simulationMs.toFixed(2)}|${b.simulationMs.toFixed(2)}|${(b.simulationMs / a.simulationMs).toFixed(2)}|${a.bytes}|${b.bytes}|${b.facts.physicalEffects}|`; });
  writeFileSync(join(directory, 'diagnostic.md'), '# TASK-030 — diagnóstico isolado do agregado\n\nUma medição por tamanho, primeiro V3 e depois V4, em processos separados com 32 aquecimentos cada. Massa sintética com clubes, atletas e partidas distintos, 15 reservas por equipe. Sem PostgreSQL, worker ou navegador; não é E2E.\n\n|Partidas|V3 (ms)|V4 (ms)|Razão|JSON V3 (bytes)|JSON V4 (bytes)|Efeitos físicos V4|\n|---|---:|---:|---:|---:|---:|---:|\n' + rows.join('\n') + '\n\nMemória, CPU, serialização, identificação das fontes e paridade estão em diagnostic.json. Nenhuma taxa ou semente foi alterada em resposta ao desempenho. Este ensaio não mede perfil web nem custo SQL. Os limites de entrega exigem medição do fluxo completo com carga realista.\n', { flag: 'wx' });
  console.log(JSON.stringify({ outputs: outputs.map(({ version, provenance, rows, parity }) => ({ version, provenance, rows, parity })) }));
} else {
  const [, treeArg, versionArg] = args, tree = resolve(treeArg), version = Number(versionArg);
  const load = path => import(pathToFileURL(join(tree, path)).href);
  const { qaTeam, qaMatch } = await load('backend/tests/fixtures/match-simulation-qa-fixture.ts');
  const { simulateSeededMatchAggregate, simulateSeededMatch } = await load('backend/src/modules/match-simulation/application/match-execution.ts');
  const aggregateCodec = version >= 4 ? await load('backend/src/modules/match-simulation/domain/aggregate-codec.ts') : null;
  const git = (...gitArgs) => execFileSync('git', ['-C', tree, ...gitArgs], { encoding: 'utf8' });
  const paths = ['backend/src/modules/match-simulation', 'backend/src/modules/player-health', 'backend/src/modules/discipline'];
  const sourceHash = () => {
    const files = execFileSync('rg', ['--files', ...paths], { cwd: tree, encoding: 'utf8' }).trim().split(/\r?\n/).sort();
    const digest = createHash('sha256');
    for (const file of files) { digest.update(file); digest.update(readFileSync(join(tree, file))); }
    return digest.digest('hex');
  };
  // Historical baseline does not contain the two new modules.
  const existingPaths = paths.filter(path => { try { readFileSync(join(tree, path, 'domain/model.ts')); return true; } catch { return false; } });
  paths.splice(0, paths.length, ...existingPaths);
  const beforeDiffHash = hash(git('diff', 'HEAD', '--', ...paths));
  const beforeSourceHash = sourceHash();
  const makeJob = index => {
    const formations = ['4-3-3', '4-4-2', '3-5-2'];
    const input = { ...qaMatch(qaTeam('qa030-home-' + index, 45 + index % 35, formations[index % 3], 15), qaTeam('qa030-away-' + index, 45 + (7 * index) % 35, formations[(index + 1) % 3], 15), index % 2 ? 'neutral' : 'home'), engineVersion: version, parametersVersion: version, attemptId: 'qa030-cost-' + index };
    input.fixture = { ...input.fixture, matchId: 'qa030-match-' + index, competitionId: 'qa030-competition-' + index % 5, editionId: 'qa030-edition-' + index % 5 };
    return { input, seedHex: hash(`task030-qa-independent-20261230|discovery|league|${String(index).padStart(6, '0')}`).slice(0, 32) };
  };
  for (let index = 1663; index < 1695; index++) simulateSeededMatchAggregate(makeJob(index));
  const rows = [];
  let parity;
  for (const size of [1, 100, 500, 1000, 1663]) {
    const preparationStarted = performance.now(), jobs = Array.from({ length: size }, (_, index) => makeJob(index));
    const preparationMs = performance.now() - preparationStarted;
    globalThis.gc(); const memoryBefore = process.memoryUsage(), cpuBefore = process.cpuUsage(), simulationStarted = performance.now();
    const results = jobs.map(job => simulateSeededMatchAggregate(job));
    const simulationMs = performance.now() - simulationStarted, cpu = process.cpuUsage(cpuBefore), memoryAfterSimulation = process.memoryUsage();
    const serialStarted = performance.now(), serialized = JSON.stringify(results), serializationMs = performance.now() - serialStarted;
    let packedMeasurement;
    if (aggregateCodec) {
      const packStarted = performance.now(), packed = results.map(result => aggregateCodec.encodeMatchAggregate({ engineVersion: version, parametersVersion: version }, result));
      const packMs = performance.now() - packStarted, packSerialStarted = performance.now(), packedText = JSON.stringify(packed);
      const packedSerializationMs = performance.now() - packSerialStarted, unpackStarted = performance.now();
      const expanded = packed.map(item => aggregateCodec.decodeMatchAggregate(item));
      const unpackMs = performance.now() - unpackStarted;
      assert.deepEqual(expanded, results);
      packedMeasurement = { packMs, serializationMs: packedSerializationMs, unpackMs, bytes: Buffer.byteLength(packedText), resultsSha256: hash(packedText), losslessComparisons: size };
    }
    const facts = { homeGoals: 0, awayGoals: 0, cards: 0, injuries: 0, physicalEffects: 0, participatingEffects: 0, participationSeconds: 0 };
    for (const result of results) {
      facts.homeGoals += result.regulation.homeGoals; facts.awayGoals += result.regulation.awayGoals;
      facts.cards += result.cards.length; facts.injuries += result.injuries.length;
      facts.physicalEffects += result.physicalEffects?.length ?? 0;
      for (const effect of result.physicalEffects ?? []) { facts.participatingEffects += Number(effect.participationSeconds > 0); facts.participationSeconds += effect.participationSeconds; }
    }
    rows.push({ size, preparationMs, simulationMs, serializationMs, ...(packedMeasurement && { packedMeasurement }), cpuMicroseconds: cpu, memoryBefore, memoryAfterSimulation, memoryAfterSerialization: process.memoryUsage(), maxRssKiB: process.resourceUsage().maxRSS, bytes: Buffer.byteLength(serialized), resultsSha256: hash(serialized), facts });
    if (size === 100) {
      for (let i = size - 1; i >= 0; i--) assert.deepEqual(simulateSeededMatchAggregate(jobs[i]), results[i]);
      for (let i = 0; i < 10; i++) {
        const full = simulateSeededMatch(jobs[i]), aggregate = results[i];
        assert.deepEqual(full.regulation, aggregate.regulation);
        assert.deepEqual(full.statistics.home.playerGoals, aggregate.scorers.home);
        assert.deepEqual(full.statistics.away.playerGoals, aggregate.scorers.away);
        assert.deepEqual(full.physicalEffects, aggregate.physicalEffects);
        if (version >= 4) {
          assert.deepEqual(full.events.filter(e => e.type === 'card').map(({ side, playerId, card, minute, sequence }) => ({ side, playerId, card, minute, sequence })), aggregate.cards);
          assert.deepEqual(full.events.filter(e => e.type === 'injury').map(({ side, playerId, minute, injury }) => ({ side, playerId, minute, injury })), aggregate.injuries);
        }
      }
      parity = { reverseOrderAggregates: 100, individualDetailedComparisons: 10, passed: true };
    }
  }
  const afterDiffHash = hash(git('diff', 'HEAD', '--', ...paths));
  assert.equal(afterDiffHash, beforeDiffHash, 'Source changed during measurement');
  assert.equal(sourceHash(), beforeSourceHash, 'Tracked or untracked source changed during measurement');
  console.log(JSON.stringify({ version, provenance: { head: git('rev-parse', 'HEAD').trim(), diffSha256: beforeDiffHash, sourceTreeSha256: beforeSourceHash, sourceStableDuringRun: true }, node: process.version, rows, parity }));
}

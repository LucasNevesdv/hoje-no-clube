import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
const [treeArg, scenarioFile, indexArg, outputFile] = process.argv.slice(2), tree = resolve(treeArg), index = Number(indexArg);
const result = JSON.parse(readFileSync(scenarioFile, 'utf8')), diagnostic = result.diagnostics.find(item => item.index === index);
assert.ok(diagnostic);
const originalPath = join(tree, 'backend/src/modules/match-simulation/domain/simulate-match.ts'), original = readFileSync(originalPath, 'utf8');
assert.equal(original.split('function playMatch(').length, 2);
const exported = original.replace('function playMatch(', 'export function playMatch(').replace(/from "([^"]+)"/g, (all, specifier) =>
  specifier.startsWith('.') ? 'from "' + pathToFileURL(resolve(dirname(originalPath), specifier.replace(/\.js$/, '.ts'))).href + '"' : all);
const privatePath = 'C:/w/t030-runs/task030-emitter-trace.ts';
writeFileSync(privatePath, exported);
const { playMatch } = await import(pathToFileURL(privatePath).href + '?index=' + index);
const { createMatchRandom } = await import(pathToFileURL(join(tree, 'backend/src/modules/match-simulation/domain/random.ts')).href);
const events = []; let observed;
try { playMatch(result.input, createMatchRandom(result.version, diagnostic.seedHex), (event, sequence, minute, second, period) => events.push({ ...event, sequence, minute, second, period })); }
catch (error) { observed = { code: error.code ?? error.name, message: error.message }; }
assert.deepEqual(observed, { code: diagnostic.code, message: diagnostic.message });
const remaining = { home: 11, away: 11 }, removals = [];
for (const event of events) if (event.type === 'player_removed') {
  remaining[event.side]--; removals.push({ ...event, remaining: remaining[event.side] });
}
const report = { status: 'ABORTADA: timeline parcial de diagnóstico, não é resultado de partida nem efeito aplicável', scenario: result.scenario, index, seedHex: diagnostic.seedHex,
  diagnostic: observed, remaining, removals, instrumentation: 'Private copy only exports existing playMatch and rewrites import locations; event logic, PRNG and parameters unchanged. Frozen source not edited.',
  originalSourceSha256: createHash('sha256').update(original).digest('hex'), events };
mkdirSync(dirname(resolve(outputFile)), { recursive: true });
writeFileSync(outputFile, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, scenario: result.scenario, index, seedHex: diagnostic.seedHex, diagnostic: observed, remaining, removals }));

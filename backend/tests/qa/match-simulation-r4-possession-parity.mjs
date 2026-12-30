import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import console from "node:console";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import * as candidate from "../../src/modules/match-simulation/application/match-execution.ts";
import { knockout, qaMatch, qaSeed, qaTeam } from "../fixtures/match-simulation-qa-fixture.ts";

const { values } = parseArgs({ options: { baseline: { type: "string" }, time: { type: "boolean" } } });
assert(values.baseline, "Informe --baseline <checkout da versão de referência>");
const baseline = resolve(values.baseline);
const source = "backend/src/modules/match-simulation/application/match-execution.ts";
const reference = await import(pathToFileURL(resolve(baseline, source)).href);

function jobFor(index) {
  const version = 1 + index % 3;
  const home = qaTeam("qa-A", 35 + index % 51, "4-3-3", 6);
  const away = qaTeam("qa-B", 85 - index % 51, index % 2 ? "3-5-2" : "4-4-2", 5);
  const input = { ...qaMatch(home, away, index % 2 ? "home" : "neutral"), engineVersion: version, parametersVersion: version };
  if (index % 5 === 0) input.fixture.rules = { kind: "cup-single", format: knockout(1, true) };
  if (index % 7 === 0) {
    input.changes = [{ minute: 35, side: "home", outOccurrenceId: home.starters[0].occurrenceId, reason: "injected_removal" }];
  } else if (index % 5 === 1) {
    input.changes = [{ minute: 60, side: "away", outOccurrenceId: away.starters[6].occurrenceId,
      inOccurrenceId: away.reserves[0], reason: "injected_substitution" }];
  }
  return { input, seedHex: qaSeed(1450000 + index) };
}

const jobs = Array.from({ length: 768 }, (_, index) => jobFor(index));
const hash = createHash("sha256");
let events = 0, extraTime = 0, penalties = 0;
for (const job of jobs) {
  const expected = reference.generateSeededMatchEvents(job, { diagnostics: true });
  assert.deepStrictEqual(candidate.generateSeededMatchEvents(job, { diagnostics: true }), expected);
  assert.deepStrictEqual(candidate.simulateSeededMatchAggregate(job), reference.simulateSeededMatchAggregate(job));
  events += expected.events.length;
  if (expected.extraTime) extraTime++;
  if (expected.penalties) penalties++;
  hash.update(JSON.stringify(expected));
}

function timeBatch(implementation) {
  const started = performance.now();
  for (let index = 0; index < 1663; index++) implementation.simulateSeededMatchAggregate(jobs[index % jobs.length]);
  return performance.now() - started;
}
const samples = [];
if (values.time) {
  for (let pair = 0; pair < 8; pair++) {
    const reversed = pair % 2 === 1;
    const first = timeBatch(reversed ? candidate : reference);
    const second = timeBatch(reversed ? reference : candidate);
    samples.push({ pair: pair + 1, oldMs: reversed ? second : first, candidateMs: reversed ? first : second });
  }
}
const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
console.log(JSON.stringify({ reference: git(baseline, "rev-parse", "HEAD"), candidate: git(".", "rev-parse", "HEAD"),
  changes: git(".", "status", "--porcelain", "--", "backend/src/modules/match-simulation/domain").split("\n").filter(Boolean),
  jobs: jobs.length, events, extraTime, penalties, sha256: hash.digest("hex"), samples }));
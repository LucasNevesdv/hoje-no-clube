import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MatchSimulationError } from "../../src/modules/match-simulation/domain/model.js";
import { qaMatch, qaSeed } from "../fixtures/match-simulation-qa-fixture.js";

const helper = await import(new URL("../../../scripts/realism/attempts.mjs", import.meta.url).href);
const statistics = await import(new URL("../../../scripts/realism/statistics.mjs", import.meta.url).href);
const directories: string[] = [];
const source = "../../src/modules/match-simulation/application/match-execution.ts";
afterEach(async () => {
  vi.doUnmock(source); vi.resetModules();
  for (const directory of directories.splice(0)) {
    expect(dirname(resolve(directory))).toBe(resolve(tmpdir())); expect(basename(directory).startsWith("task030-realism-")).toBe(true);
    await rm(directory, { recursive: true, force: true });
  }
});
async function outputDirectory() { const directory = await mkdtemp(join(tmpdir(), "task030-realism-")); directories.push(directory); return directory; }
async function report(directory: string, name: string): Promise<Record<string, unknown>> { return JSON.parse(await readFile(join(directory, name), "utf8")) as Record<string, unknown>; }

async function runCli(directory: string, mode: "one" | "all" | "unexpected" | "none", version = 4) {
  vi.resetModules();
  vi.doMock(source, async importOriginal => {
    const original = await importOriginal<typeof import("../../src/modules/match-simulation/application/match-execution.js")>();
    const model = await import("../../src/modules/match-simulation/domain/model.js");
    const selected = new Set(Array.from({ length: 12 }, (_, index) => qaSeed(610000 + index)));
    return { ...original, simulateSeededMatchAggregate(job: Parameters<typeof original.simulateSeededMatchAggregate>[0]) {
      if (mode === "unexpected" && job.seedHex === qaSeed(610000)) throw new Error("test-invariant-broken");
      if (mode === "all" && selected.has(job.seedHex) || mode === "one" && job.seedHex === qaSeed(610001)) {
        throw new model.MatchSimulationError("match_abandonment_rule_missing", "Expected minimum-player diagnostic", { activePlayers: 6 });
      }
      return original.simulateSeededMatchAggregate(job);
    } };
  });
  const previousArgs = process.argv, previousExit = process.exitCode;
  process.argv = [process.execPath, "scripts/realism/run.mjs", "--profile", "training", "--version", String(version), "--n", "12", "--out", directory];
  process.exitCode = undefined;
  try { await import(new URL("../../../scripts/realism/run.mjs", import.meta.url).href); return process.exitCode ?? 0; }
  finally { process.argv = previousArgs; process.exitCode = previousExit; }
}

describe("permanent realism harness diagnostic evidence", () => {
  it("classifies only the declared V4 domain diagnostic without making a result", () => {
    const input = { ...qaMatch(), engineVersion: 4, parametersVersion: 4 };
    const error = new MatchSimulationError("match_abandonment_rule_missing", "minimum", { activePlayers: 6 });
    const outcome = helper.simulateAttempt({ input, seedHex: qaSeed(0) }, () => { throw error; });
    expect(outcome.status).toBe("diagnostic"); expect(outcome).not.toHaveProperty("match");
    expect(outcome.diagnostic.context).toMatchObject({ attemptId: input.attemptId, matchId: input.fixture.matchId });
    for (const unexpected of [new Error("invariant"), new MatchSimulationError("other_code", "invalid"), { code: error.code }]) {
      expect(() => helper.simulateAttempt({ input, seedHex: qaSeed(0) }, () => { throw unexpected; })).toThrow();
    }
    expect(() => helper.simulateAttempt({ input: { ...input, engineVersion: 3 }, seedHex: qaSeed(0) }, () => { throw error; })).toThrow(error);
  });
  it("keeps ordinary distribution schemas and never joins a sequence across missing attempts", () => {
    const scores = ["2x1", "2x1", "0x0"];
    expect(helper.completedDistribution(scores, false)).toEqual(statistics.distribution(scores));
    const incomplete = helper.completedDistribution(scores, true);
    expect(incomplete.n).toBe(3); expect(incomplete.regulationGoals).toEqual([4, 2]);
    for (const key of ["equalNeighbors", "consecutive21", "transitions", "scoreRuns", "resultRuns", "conditionalStreakRisk", "lagMargin"]) expect(incomplete[key]).toBeNull();
    expect(helper.completedSegments([0, 2, 3], 10)).toEqual([{ from: 10, toExclusive: 11, completed: 1 }, { from: 12, toExclusive: 14, completed: 2 }]);
    expect(helper.completedDistribution([], true)).toBeNull(); expect(helper.completedDistribution(["1x0"], true)).toBeNull();
  });
  it("persists every seeded attempt, continues after the expected diagnostic and finishes incomplete with exit1", async () => {
    const directory = await outputDirectory();
    expect(await runCli(directory, "one")).toBe(1);
    const ledger = await report(directory, "85-35-attempts.json"), scenario = await report(directory, "85-35.json"), manifest = await report(directory, "manifest.json");
    expect(ledger).toMatchObject({ requested: 12, attempted: 12, completed: 11, diagnostics: 1 });
    const attempts = ledger.attempts as Array<Record<string, unknown>>;
    expect(attempts.map(row => row.seed)).toEqual(Array.from({ length: 12 }, (_, index) => qaSeed(610000 + index)));
    expect(attempts[1]).toMatchObject({ index: 610001, status: "diagnostic", code: "match_abandonment_rule_missing" });
    expect(attempts[1]).not.toHaveProperty("score"); expect(attempts[1]).not.toHaveProperty("exposure"); expect(attempts[11]!.status).toBe("completed");
    expect(scenario).toMatchObject({ status: "incomplete", n: 11, attempted: 12, completed: 11, series: null, scoreRuns: null,
      sequenceQualification: { qualified: false, segments: [{ from: 610000, toExclusive: 610001, completed: 1 }, { from: 610002, toExclusive: 610012, completed: 10 }] } });
    expect(manifest).toMatchObject({ status: "incomplete", diagnosticScenarios: [{ name: "85-35", attempted: 12, completed: 11, diagnostics: 1 }] });
    expect(manifest.failures).toHaveLength(1);
  });
  it("records an all-diagnostic scenario without fabricating a score, extreme, exposure or denominator", async () => {
    const directory = await outputDirectory();
    expect(await runCli(directory, "all")).toBe(1);
    const scenario = await report(directory, "85-35.json"), ledger = await report(directory, "85-35-attempts.json");
    expect(scenario).toMatchObject({ status: "incomplete", n: 0, completed: 0, attempted: 12, outcomes: null, critical: null, maxMargin: null,
      regulationScores: "", sequenceQualification: { qualified: false, segments: [] } });
    expect(ledger).toMatchObject({ attempted: 12, completed: 0, diagnostics: 12 });
    expect((ledger.attempts as Array<Record<string, unknown>>).every(row => row.status === "diagnostic" && !Object.hasOwn(row, "score"))).toBe(true);
  });
  it("persists the failure context but propagates an actual invariant error immediately", async () => {
    const directory = await outputDirectory();
    await expect(runCli(directory, "unexpected")).rejects.toThrow("test-invariant-broken");
    expect(await report(directory, "manifest.json")).toMatchObject({ status: "failed", fatalIndex: 610000, fatalSeed: qaSeed(610000) });
    expect(await report(directory, "85-35-attempts.json")).toMatchObject({ attempted: 1, completed: 0, diagnostics: 0,
      attempts: [{ status: "failed", seed: qaSeed(610000), message: "test-invariant-broken" }] });
  });
  it.each([1, 2, 3])("keeps the V%i profile and existing report schema unchanged on successful real matches", async version => {
    const directory = await outputDirectory();
    expect(await runCli(directory, "none", version)).toBe(0);
    const scenario = await report(directory, "85-35.json"), manifest = await report(directory, "manifest.json");
    expect(scenario.n).toBe(12); expect(scenario.series).not.toBeNull();
    expect(scenario).not.toHaveProperty("attempted"); expect(scenario).not.toHaveProperty("sequenceQualification");
    expect(manifest).not.toHaveProperty("status"); expect(manifest).not.toHaveProperty("diagnosticScenarios");
    expect(await report(directory, "85-35-attempts.json")).toMatchObject({ attempted: 12, completed: 12, diagnostics: 0 });
  });
});

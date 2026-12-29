import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { simulateMatchBatch, type MatchSimulationJob } from "../../src/modules/match-simulation/application/index.js";
import { qaBatchJobs } from "../fixtures/match-simulation-qa-batch.js";

const total = 1663;
type Phase = "ready" | "compute" | "digest";
function consume(jobs: readonly MatchSimulationJob[],
  digest: boolean) {
  const start = performance.now();
  const hash = digest ? createHash("sha256") : null;
  let matches = 0, events = 0, goals = 0;
  for (const result of simulateMatchBatch(jobs)) {
    matches++;
    events += result.events.length;
    goals += result.regulation.homeGoals + result.regulation.awayGoals;
    if (hash) hash.update(JSON.stringify(result));
  }
  return { matches, events, goals, checksum: hash?.digest("hex"), elapsedMs: performance.now() - start };
}

if (!isMainThread) {
  const { start, size } = workerData as { start: number; size: number };
  const jobs = [...qaBatchJobs(size, start)];
  consume(jobs.slice(0, 100), false);
  const port = parentPort!;
  port.on("message", (phase: Phase) => port.postMessage(consume(jobs, phase === "digest")));
  port.postMessage("ready");
} else {
  function awaitResult(worker: Worker) {
    return new Promise<ReturnType<typeof consume> | string>((resolve, reject) => {
      const onError = (error: Error) => { worker.off("message", onResult); reject(error); };
      const onResult = (result: ReturnType<typeof consume> | string) => { worker.off("error", onError); resolve(result); };
      worker.once("error", onError);
      worker.once("message", onResult);
    });
  }
  function partition(concurrency: number) {
    const ranges = Array.from({ length: concurrency }, (_, i) => {
      const start = Math.floor(total * i / concurrency), end = Math.floor(total * (i + 1) / concurrency);
      return { start, size: end - start };
    });
    const workers = ranges.map(range => new Worker(new URL(import.meta.url), { workerData: range }));
    return { ranges, workers, ready: Promise.all(workers.map(awaitResult)) };
  }
  async function run(workers: Worker[], phase: Phase) {
    const answers = workers.map(awaitResult);
    const start = performance.now();
    workers.forEach(worker => worker.postMessage(phase));
    const results = await Promise.all(answers);
    const wallMs = performance.now() - start;
    const samples = results.map(result => {
      assert.notEqual(typeof result, "string");
      return result as ReturnType<typeof consume>;
    });
    return { wallMs, samples };
  }

  const local = [...qaBatchJobs(total)];
  const baseline = consume(local, false);
  const schemes = [2, 4].map(partition);
  try {
    await Promise.all(schemes.map(scheme => scheme.ready));
    const measured: Record<number, number[]> = { 1: [], 2: [], 4: [] };
    for (let i = 0; i < 5; i++) {
      if (i % 2 === 0) measured[1].push(consume(local, false).elapsedMs);
      for (const { workers } of i % 2 === 0 ? schemes : [...schemes].reverse()) {
        const { wallMs, samples } = await run(workers, "compute");
        for (const key of ["matches", "events", "goals"] as const) {
          assert.equal(samples.reduce((sum, result) => sum + result[key], 0), baseline[key]);
        }
        measured[workers.length].push(wallMs);
      }
      if (i % 2 !== 0) measured[1].push(consume(local, false).elapsedMs);
    }
    for (const { ranges, workers } of schemes) {
      const { samples } = await run(workers, "digest");
      for (const [i, { start, size }] of ranges.entries()) {
        assert.equal(samples[i].checksum, consume(local.slice(start, start + size), true).checksum);
      }
    }
    console.info(JSON.stringify({ scope: "CPU com workers pre-aquecidos, sem transferência de cronologias, banco ou confirmação",
      cpu: cpus()[0]?.model, node: process.version, counts: { matches: baseline.matches, events: baseline.events, goals: baseline.goals },
      equality: "SHA-256 da cronologia e dos resultados por fatia igual à execução serial",
      samplesMs: measured, medianMs: Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, [...v].sort((a, b) => a - b)[2]])) }, null, 2));
  } finally {
    await Promise.all(schemes.flatMap(scheme => scheme.workers.map(worker => worker.terminate())));
  }
}
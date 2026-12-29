import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { simulateMatchBatch, type MatchBatchSummary, type MatchSimulationJob } from "../../src/modules/match-simulation/application/index.js";
import { decodeMatchTimeline, type CompactMatchTimeline, type MatchEvent } from "../../src/modules/match-simulation/domain/index.js";
import { readWorldCorpus, worldJobs } from "../fixtures/match-simulation-qa-world-corpus.js";

type Mode = "clone" | "transfer" | "compact-clone" | "compact-transfer" | "summary";
type TransportItem = Omit<MatchBatchSummary, "events"> & { events?: readonly MatchEvent[]; compactTimeline?: CompactMatchTimeline };
interface Task { jobs: MatchSimulationJob[]; mode: Mode }
interface Reply {
  results?: TransportItem[];
  bytes?: Uint8Array;
  computeMs: number;
  codecMs: number;
}
const count = 1663;
const block = 24;
const rounds = 5;

if (!isMainThread) {
  const corpus = readWorldCorpus(workerData as string);
  for (const item of simulateMatchBatch(worldJobs(corpus, 60))) assert.ok(item.events.length);
  const port = parentPort!;
  port.on("message", ({ jobs, mode }: Task) => {
    const started = performance.now();
    const results = mode === "summary" ? [...simulateMatchBatch(jobs, { includeTimeline: false })] :
      mode.startsWith("compact") ? [...simulateMatchBatch(jobs, { includeTimeline: "compact" })] :
        [...simulateMatchBatch(jobs)];
    const computeMs = performance.now() - started;
    if (mode.endsWith("transfer")) {
      const beforeEncoding = performance.now();
      const bytes = new TextEncoder().encode(JSON.stringify(results));
      port.postMessage({ bytes, computeMs, codecMs: performance.now() - beforeEncoding } satisfies Reply, [bytes.buffer]);
    } else {
      port.postMessage({ results, computeMs, codecMs: 0 } satisfies Reply);
    }
  });
  port.postMessage("ready");
} else {
  function waitForWorker(worker: Worker): Promise<Reply | string> {
    return new Promise((resolve, reject) => {
      const onError = (error: Error) => { worker.off("message", onMessage); reject(error); };
      const onMessage = (result: Reply | string) => { worker.off("error", onError); resolve(result); };
      worker.once("message", onMessage);
      worker.once("error", onError);
    });
  }

  function consume(results: readonly TransportItem[], digest?: Map<string, string>) {
    let matches = 0, events = 0;
    for (const result of results) {
      matches++;
      if ("events" in result && Array.isArray(result.events)) events += result.events.length;
      if (digest) digest.set(result.attemptId, hash(result));
    }
    return { matches, events };
  }

  function canonical(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
        .map(([key, nested]) => [key, canonical(nested)]));
    }
    return value;
  }

  function hash(result: TransportItem) {
    return createHash("sha256").update(JSON.stringify(canonical(result))).digest("hex");
  }

  async function dispatch(pool: Worker[], jobs: MatchSimulationJob[], mode: Mode, digest?: Map<string, string>) {
    let index = 0, matches = 0, events = 0, workerComputeMs = 0, workerEncodeMs = 0, parentDecodeMs = 0, returnedBytes = 0;
    const rssBefore = process.memoryUsage().rss;
    let peakRss = rssBefore;
    const decoder = new TextDecoder();
    const start = performance.now();
    const distribute = async (worker: Worker) => {
      while (index < jobs.length) {
        const startIndex = index;
        index += block;
        const expected = jobs.slice(startIndex, index);
        const waiting = waitForWorker(worker);
        worker.postMessage({ jobs: expected, mode } satisfies Task);
        const reply = await waiting;
        assert(typeof reply !== "string");
        workerComputeMs += reply.computeMs;
        workerEncodeMs += reply.codecMs;
        const beforeDecode = performance.now();
        const delivered = reply.bytes ? JSON.parse(decoder.decode(reply.bytes)) as TransportItem[] : reply.results;
        const results = delivered?.map(item => {
          if (!item.compactTimeline) return item;
          const { compactTimeline, ...record } = item;
          return { ...record, ...decodeMatchTimeline(compactTimeline) };
        });
        parentDecodeMs += performance.now() - beforeDecode;
        returnedBytes += reply.bytes?.byteLength ?? 0;
        assert(results && results.length === expected.length);
        assert.equal(results[0].attemptId, expected[0].input.attemptId);
        assert.equal(results.at(-1)?.attemptId, expected.at(-1)?.input.attemptId);
        const observed = consume(results, digest);
        matches += observed.matches;
        events += observed.events;
        peakRss = Math.max(peakRss, process.memoryUsage().rss);
      }
    };
    // The pool size is fixed. Each worker has at most one dispatched chunk waiting for a response.
    await Promise.all(pool.map(distribute));
    assert.equal(matches, count);
    return { matches, events, wallMs: performance.now() - start, workerComputeMs, workerEncodeMs,
      parentDecodeMs, returnedBytes, rssBefore, peakRss };
  }

  async function main() {
    const path = process.argv[2];
    assert.ok(path, "Passe o JSON local do corpus oficial preparado.");
    const corpus = readWorldCorpus(path), jobs = [...worldJobs(corpus, count)];
    const serial = () => {
      const start = performance.now();
      const output = { matches: 0, events: 0 };
      for (const result of simulateMatchBatch(jobs)) {
        output.matches++;
        output.events += result.events.length;
      }
      return { ...output, wallMs: performance.now() - start };
    };
    const expected = serial();
    const methods: Mode[] = ["clone", "transfer", "compact-clone", "compact-transfer", "summary"];
    const serialSamples = [];
    const observations: Array<Awaited<ReturnType<typeof dispatch>> & { concurrency: number; round: number; mode: Mode }> = [];
    for (const concurrency of [2, 4]) {
      const pool = Array.from({ length: concurrency }, () => new Worker(new URL(import.meta.url), { workerData: path }));
      try {
        await Promise.all(pool.map(waitForWorker));
        for (let round = 0; round < rounds; round++) {
          if (round % 2 === 0) serialSamples.push(serial());
          const methodsInOrder = round % 2 === 0 ? methods : [...methods].reverse();
          for (const mode of methodsInOrder) {
            const sample = await dispatch(pool, jobs, mode);
            assert.equal(sample.events, mode === "summary" ? 0 : expected.events);
            observations.push({ concurrency, round, mode, ...sample });
          }
          if (round % 2 === 1) serialSamples.push(serial());
        }
        for (const mode of methods) {
          const reference = new Map<string, string>();
          const iterator = mode === "summary" ? simulateMatchBatch(jobs, { includeTimeline: false }) : simulateMatchBatch(jobs);
          for (const item of iterator) reference.set(item.attemptId, hash(item));
          const seen = new Map<string, string>();
          await dispatch(pool, jobs, mode, seen);
          assert.deepEqual(seen, reference);
        }
      } finally {
        await Promise.all(pool.map(worker => worker.terminate()));
      }
    }
    const p = (values: readonly number[], quantile: number) =>
      [...values].sort((a, b) => a - b)[Math.ceil(values.length * quantile) - 1];
    const describe = (values: readonly number[]) => ({ medianMs: p(values, 0.5), p95Ms: p(values, 0.95), worstMs: Math.max(...values) });
    const timings = [2, 4].flatMap(concurrency => methods.map(mode => ({
      concurrency, mode, ...describe(observations.filter(v => v.concurrency === concurrency && v.mode === mode).map(v => v.wallMs))
    })));
    console.log(JSON.stringify({ catalog: corpus.catalog, teams: corpus.teams.length, matches: count, block,
      node: process.version, cpu: cpus()[0]?.model.trim(), expected, serial: describe(serialSamples.map(v => v.wallMs)),
      hashParity: true, timings, serialSamples, observations }, null, 2));
  }

  void main().catch(error => { console.error(error); process.exitCode = 1; });
}
import { cpus, platform, release } from "node:os";
import { performance } from "node:perf_hooks";
import { simulateMatchBatch } from "../../src/modules/match-simulation/application/index.js";
import { qaBatchJobs, qaBatchSizes } from "../fixtures/match-simulation-qa-batch.js";

const startedAt = new Date().toISOString();
const beforeCorpus = process.memoryUsage();
const preparationStarted = performance.now();
const jobs = [...qaBatchJobs(1663)];
const preparationMs = performance.now() - preparationStarted;
const afterCorpus = process.memoryUsage();

function percentile(values: readonly number[], p: number) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)]!;
}

function measure(size: number, includeTimeline = true) {
  const selected = jobs.slice(0, size);
  const initial = process.memoryUsage();
  let peakRss = initial.rss;
  let peakHeap = initial.heapUsed;
  let shoots = 0;
  let events = 0;
  let matches = 0;
  const latencies: number[] = [];
  const cpuBefore = process.cpuUsage();
  const start = performance.now();
  const iterator = includeTimeline ? simulateMatchBatch(selected) : simulateMatchBatch(selected, { includeTimeline: false });
  let firstMs: number | null = null;
  for (;;) {
    const itemStart = performance.now();
    const next = iterator.next();
    const elapsed = performance.now() - itemStart;
    if (next.done) break;
    if (firstMs === null) firstMs = performance.now() - start;
    latencies.push(elapsed);
    const result = next.value;
    matches++;
    shoots += result.statistics.home.shots + result.statistics.away.shots;
    events += result.events?.length ?? 0;
    if (matches % 16 === 0) {
      const current = process.memoryUsage();
      peakRss = Math.max(peakRss, current.rss);
      peakHeap = Math.max(peakHeap, current.heapUsed);
    }
  }
  const wallMs = performance.now() - start;
  const { user, system } = process.cpuUsage(cpuBefore);
  const final = process.memoryUsage();
  peakRss = Math.max(peakRss, final.rss);
  peakHeap = Math.max(peakHeap, final.heapUsed);
  if (matches !== size || (includeTimeline && !events)) throw new Error("Lote incompleto na medição de QA.");
  return {
    matches, events, shots: shoots, wallMs, cpuUserMs: user / 1000, cpuSystemMs: system / 1000,
    firstMs, itemMedianMs: percentile(latencies, 0.5), itemP95Ms: percentile(latencies, 0.95),
    matchesPerSecond: matches * 1_000 / wallMs,
    rss: { initial: initial.rss, final: final.rss, peakSampled: peakRss, delta: final.rss - initial.rss },
    heap: { initial: initial.heapUsed, final: final.heapUsed, peakSampled: peakHeap, delta: final.heapUsed - initial.heapUsed }
  };
}

function serialize() {
  let bytes = 0;
  let totalMs = 0;
  let matches = 0;
  for (const result of simulateMatchBatch(jobs)) {
    const started = performance.now();
    bytes += Buffer.byteLength(JSON.stringify(result));
    totalMs += performance.now() - started;
    matches++;
  }
  return { matches, bytes, totalMs };
}

function consecutive(includeTimeline: boolean) {
  const measurements = [];
  for (const size of qaBatchSizes) {
    global.gc?.();
    const samples = [measure(size, includeTimeline), measure(size, includeTimeline), measure(size, includeTimeline)];
    measurements.push({ size, samples });
  }
  return measurements;
}

const cold = measure(1);
const warmup = measure(100);
const full = consecutive(true);
const summary = consecutive(false);
const serialization = serialize();
const cpu = cpus();
console.info(JSON.stringify({
  source: "qa-lote-v1", startedAt, endedAt: new Date().toISOString(), node: process.version,
  platform: platform(), release: release(), cpu: cpu[0]?.model, logicalCores: cpu.length,
  preparation: { jobs: jobs.length, clubs: jobs.length * 2, wallMs: preparationMs, beforeCorpus, afterCorpus },
  cold, warmup, full, summary, serialization
}, null, 2));
import { strict as assert } from "node:assert";
import { cpus, platform, release } from "node:os";
import { performance } from "node:perf_hooks";
import { generateSeededMatchEvents, simulateMatchBatch, simulateSeededMatch } from "../../src/modules/match-simulation/application/index.js";
import { consolidateMatch, decodeMatchTimeline, encodeMatchTimeline, MATCH_ENGINE_VERSION } from "../../src/modules/match-simulation/domain/index.js";
import { readWorldCorpus, worldJobs, worldSizes } from "../fixtures/match-simulation-qa-world-corpus.js";

const sizes = worldSizes;
const repetitions = 20;
const profilePath = process.argv[2];
assert(profilePath, "Informe o arquivo de perfis oficiais do corpus.");
const requestedVersion = process.argv[3];
assert(requestedVersion === undefined || requestedVersion === "1" || requestedVersion === "2");
const engineVersion = requestedVersion === "1" ? 1 : requestedVersion === "2" ? 2 : MATCH_ENGINE_VERSION;
const startedAt = new Date().toISOString();
const beforeCorpus = process.memoryUsage();
const preparationStarted = performance.now();
const corpus = await readWorldCorpus(profilePath);
const jobs = [...worldJobs(corpus, 1663, 0, engineVersion)];
const preparationMs = performance.now() - preparationStarted;
const afterCorpus = process.memoryUsage();

type Mode = "full" | "summary" | "compact";
type Job = Parameters<typeof simulateSeededMatch>[0];
function output(mode: Mode, selected: readonly Job[]) {
  if (mode === "full") return simulateMatchBatch(selected);
  if (mode === "compact") return simulateMatchBatch(selected, { includeTimeline: "compact" });
  return simulateMatchBatch(selected, { includeTimeline: false });
}

function percentile(values: readonly number[], quantile: number) {
  const ordered = [...values].sort((left, right) => left - right);
  return ordered[Math.max(0, Math.ceil(ordered.length * quantile) - 1)]!;
}

function median(values: readonly number[]) {
  const ordered = [...values].sort((left, right) => left - right);
  return (ordered[Math.floor((ordered.length - 1) / 2)]! + ordered[Math.floor(ordered.length / 2)]!) / 2;
}

function mean(values: readonly number[]) {
  return values.reduce((sum, item) => sum + item, 0) / values.length;
}

function sample(mode: Mode, collection: readonly Job[]) {
  const previous = process.memoryUsage();
  let peakRss = previous.rss;
  let peakHeap = previous.heapUsed;
  let matches = 0;
  let events = 0;
  let packets = 0;
  let goals = 0;
  let shots = 0;
  let firstMs: number | null = null;
  const items: number[] = [];
  const initialCPU = process.cpuUsage();
  const start = performance.now();
  const nextResult = output(mode, collection);
  for (;;) {
    const startItem = performance.now();
    const seen = nextResult.next();
    if (seen.done) break;
    const result = seen.value;
    items.push(performance.now() - startItem);
    if (firstMs === null) firstMs = performance.now() - start;
    matches++;
    events += ("events" in result ? result.events?.length : 0) ?? 0;
    packets += Number("compactTimeline" in result);
    goals += result.regulation.homeGoals + result.regulation.awayGoals;
    shots += result.statistics.home.shots + result.statistics.away.shots;
    if (matches % 32 === 0) {
      const memory = process.memoryUsage();
      peakRss = Math.max(peakRss, memory.rss);
      peakHeap = Math.max(peakHeap, memory.heapUsed);
    }
  }
  const wallMs = performance.now() - start;
  const cpu = process.cpuUsage(initialCPU);
  const final = process.memoryUsage();
  assert.equal(matches, collection.length);
  return {
    matches, events, packets, goals, shots, wallMs, firstMs, itemP95Ms: percentile(items, 0.95), matchesPerSecond: matches * 1_000 / wallMs,
    cpuUserMs: cpu.user / 1000, cpuSystemMs: cpu.system / 1000, cpuCorePercent: (cpu.user + cpu.system) / wallMs / 10,
    rss: { start: previous.rss, end: final.rss, peak: Math.max(peakRss, final.rss), delta: final.rss - previous.rss },
    heap: { start: previous.heapUsed, end: final.heapUsed, peak: Math.max(peakHeap, final.heapUsed), delta: final.heapUsed - previous.heapUsed }
  };
}

function measure(mode: Mode) {
  return sizes.map(size => {
    const selected = jobs.slice(0, size);
    global.gc?.();
    const values = Array.from({ length: repetitions }, () => sample(mode, selected));
    const first = values[0]!;
    assert(values.every(row => row.goals === first.goals && row.shots === first.shots && row.events === first.events));
    const wall = values.map(row => row.wallMs);
    const cpu = values.map(row => row.cpuUserMs + row.cpuSystemMs);
    const middle = median(wall);
    return {
      size, sampleCount: values.length,
      observed: {
        eventsPerBatch: first.events, packetsPerBatch: first.packets, goalsPerBatch: first.goals, shotsPerBatch: first.shots,
        meanWallMs: mean(wall), meanMatchMs: mean(wall) / size, medianMs: middle, p95Ms: percentile(wall, 0.95),
        worstMs: Math.max(...wall), medianThroughput: size * 1000 / middle, meanCpuMs: mean(cpu),
        medianCpuCorePercent: median(values.map(row => row.cpuCorePercent)),
        p95FirstMs: percentile(values.map(row => row.firstMs!), 0.95),
        meanItemP95Ms: mean(values.map(row => row.itemP95Ms)),
        maxRss: Math.max(...values.map(row => row.rss.peak)), maxHeap: Math.max(...values.map(row => row.heap.peak)),
        rssNetDelta: values.at(-1)!.rss.end - first.rss.start,
        heapNetDelta: values.at(-1)!.heap.end - first.heap.start
      },
      values
    };
  });
}

function serializations(mode: Mode) {
  return sizes.map(size => {
    const selected = jobs.slice(0, size);
    const values = Array.from({ length: 5 }, () => {
      let count = 0;
      let bytes = 0;
      let serializationMs = 0;
      for (const value of output(mode, selected)) {
        const clock = performance.now();
        bytes += Buffer.byteLength(JSON.stringify(value));
        serializationMs += performance.now() - clock;
        count++;
      }
      assert.equal(count, size);
      return { serializationMs, bytes };
    });
    const ms = values.map(row => row.serializationMs);
    return { size, medianMs: median(ms), maxMs: Math.max(...ms), bytes: values[0]!.bytes, values };
  });
}

function officialParity() {
  const selected = jobs.slice(0, 100);
  const actual = [...simulateMatchBatch(selected)];
  const inverted = [...simulateMatchBatch([...selected].reverse())];
  const packed = [...simulateMatchBatch(selected, { includeTimeline: "compact" })];
  const summaries = [...simulateMatchBatch(selected, { includeTimeline: false })];
  const byId = new Map(actual.map(result => [result.attemptId, result]));
  for (const [index, item] of actual.entries()) {
    const job = selected[index]!;
    const reference = simulateSeededMatch(job);
    assert.equal(item.attemptId, job.input.attemptId);
    assert.deepEqual(item.events, reference.events);
    assert.deepEqual(item.statistics, reference.statistics);
    assert.deepEqual(item.regulation, reference.regulation);
    const { statistics, ...timeline } = reference;
    const packet = packed[index]!;
    assert.equal(packet.attemptId, item.attemptId);
    assert.deepEqual(decodeMatchTimeline(packet.compactTimeline), timeline);
    assert.deepEqual(packet.statistics, statistics);
    const { events, ...fromFull } = item;
    assert(events.length > 0);
    assert.deepEqual(summaries[index], fromFull);

  }
  for (const item of inverted) assert.deepEqual(item, byId.get(item.attemptId));
  return { checked: selected.length, exactChronology: true, exactStatistics: true, exactResult: true, officialCompactRoundTrip: true };
}

function phases() {
  return sizes.map(size => {
    const selected = jobs.slice(0, size);
    const samples = Array.from({ length: 5 }, () => {
      let generateMs = 0;
      let consolidateMs = 0;
      let encodeMs = 0;
      let decodeMs = 0;
      let eventCount = 0;
      let shotCount = 0;
      for (const job of selected) {
        const start = performance.now();
        const timeline = generateSeededMatchEvents(job);
        const split = performance.now();
        const output = consolidateMatch(timeline);
        const end = performance.now();
        generateMs += split - start;
        consolidateMs += end - split;
        const encodeStart = performance.now();
        const encoded = encodeMatchTimeline(job.input, timeline);
        const encodeEnd = performance.now();
        const decoded = decodeMatchTimeline(encoded);
        const decodeEnd = performance.now();
        encodeMs += encodeEnd - encodeStart;
        decodeMs += decodeEnd - encodeEnd;
        eventCount += decoded.events.length;
        shotCount += output.statistics.home.shots + output.statistics.away.shots;
      }
      assert(eventCount > 0);
      return { generateMs, consolidateMs, encodeMs, decodeMs, eventCount, shotCount };
    });
    return {
      size, generationMedianMs: median(samples.map(row => row.generateMs)),
      consolidationMedianMs: median(samples.map(row => row.consolidateMs)),
      encodeMedianMs: median(samples.map(row => row.encodeMs)), decodeMedianMs: median(samples.map(row => row.decodeMs)), samples
    };
  });
}

const cold = sample("full", jobs.slice(0, 1));
const warmup = {
  full: sample("full", jobs.slice(0, 100)),
  summary: sample("summary", jobs.slice(0, 100)),
  compact: sample("compact", jobs.slice(0, 100))
};
const parity = officialParity();
const full = measure("full");
const summary = measure("summary");
const compact = measure("compact");
for (const [index, group] of full.entries()) {
  for (const other of [compact[index]!, summary[index]!]) {
    assert.equal(group.observed.goalsPerBatch, other.observed.goalsPerBatch);
    assert.equal(group.observed.shotsPerBatch, other.observed.shotsPerBatch);
  }
  assert.equal(compact[index]!.observed.packetsPerBatch, group.size);
}

const serialization = { full: serializations("full"), summary: serializations("summary"), compact: serializations("compact") };
const decomposition = phases();
console.info(JSON.stringify({
  startedAt, endedAt: new Date().toISOString(), node: process.version, engineVersion,
  platform: platform() + " " + release(), cpu: cpus()[0]?.model, logicalCores: cpus().length,
  source: { catalog: corpus.catalog, date: corpus.date, clubProfiles: corpus.teams.length },
  preparation: { preparationMs, beforeCorpus, afterCorpus, jobs: jobs.length },
  cold, warmup, full, summary, compact, serialization, decomposition, parity
}));

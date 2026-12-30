import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpus } from "node:os";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { createDirectMatchBlockExecutor, executeMatchDay, type DayMatchAttempt, type MatchBlockExecutor, type MatchDayBlockResult } from "../../src/modules/match-simulation/application/match-day-execution.js";
import type { PreparedMatchDay } from "../../src/modules/match-simulation/application/match-day-preparation.js";
import { MatchLineupCache } from "../../src/modules/match-simulation/application/match-lineup-cache.js";
import { createMatchWorkerPool } from "../../src/modules/match-simulation/infrastructure/match-worker-pool.js";
import { formations, positions } from "../../src/modules/tactics/domain/lineup.js";
import type { WorldMatchClubData, WorldMatchRosterPlayer } from "../../src/modules/world-initialization/application/world-state-reader.js";
import { qaSeed } from "../fixtures/match-simulation-qa-fixture.js";

const [workerArgument = "4", blockArgument = "32", repeatsArgument = "5", sizesArgument = "500,1663", affinity = "dynamic",
  worldOutput = "aggregate"] = process.argv.slice(2);
const workers = Number(workerArgument), blockSize = Number(blockArgument), repeats = Number(repeatsArgument);
const sizes = sizesArgument.split(",").map(Number);
assert([0, 1, 2, 4].includes(workers) && [16, 32, 64].includes(blockSize));
assert(Number.isInteger(repeats) && repeats > 0 && repeats <= 100);
assert(sizes.every(size => Number.isInteger(size) && size >= 0 && size <= 1663));
assert(affinity === "dynamic" || affinity === "participants");
assert(worldOutput === "aggregate" || worldOutput === "timeline");
const workerAffinity: "dynamic" | "participants" = affinity;

const date = "2027-04-28";
const attributes = ["gk_reflexos", "passe_curto", "drible", "finalizacao", "desarme", "posicionamento_ataque", "cabeceio"];
function makeClubs(size: number): WorldMatchClubData[] {
  let state = 32;
  const rand = (max: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state % max;
  };
  return Array.from({ length: size * 2 }, (_, clubIndex) => {
    const id = "bench-club-" + clubIndex;
    const formation = formations[clubIndex % formations.length]!;
    const players: WorldMatchRosterPlayer[] = Array.from({ length: 16 + rand(17) }, (_, playerIndex) => ({
      occurrenceId: `${id}-player-${playerIndex}`, personId: `${id}-person-${playerIndex}`, name: "Perfil de QA", clubId: id,
      overall: 25 + rand(70), primaryPosition: playerIndex < 11 ? formation.slots[playerIndex]!.position : positions[rand(positions.length)]!,
      secondaryPositions: [positions[rand(positions.length)]!], attributes: Object.fromEntries(attributes.map(key => [key, rand(100)])),
      overallByPosition: {}, initialState: { condicao_fisica: rand(100) },
      contract: { assignmentKind: "other-club-draw", yearsRemaining: 2 },
      contractData: { startsOn: "2026-07-01", endsOn: "2028-07-01" }
    }));
    return { id, name: "Clube de QA " + clubIndex, coachStyle: "equilibrado", coachFormation: formation.id, players };
  });
}

function schedule(clubs: readonly WorldMatchClubData[], manager: boolean): PreparedMatchDay {
  return {
    scope: { accountId: "00000000-0000-4000-a000-000000002901", saveId: "00000000-0000-4000-a000-000000002902" },
    date, worldDate: date, saveRevision: 1n, calendarRevision: 1, catalogVersion: "qa-synthetic-32",
    managerClubId: manager && clubs.length ? clubs[0]!.id : "bench-club-idle",
    fixtures: Array.from({ length: clubs.length / 2 }, (_, index) => ({
      date, homeClubId: clubs[index * 2]!.id, awayClubId: clubs[index * 2 + 1]!.id,
      matchId: "bench-match-" + index, competitionId: "bench-competition", editionId: "bench-edition",
      phaseId: "bench-phase", venue: "home", rules: { kind: "league" }
    })), pending: [], roster: clubs.length ? { worldDate: date, origin: null, confirmed: new Map(),
      clubs: new Map(clubs.map(club => [club.id, club])) } : null
  };
}

function changedClubs(clubs: WorldMatchClubData[], fraction: 10 | 100): WorldMatchClubData[] {
  return clubs.map((club, index) => {
    if (fraction === 10 && index % 10 !== 0) return club;
    const [first, ...rest] = club.players;
    assert(first);
    const { condicao_fisica } = first.initialState as { condicao_fisica: number };
    return { ...club, players: [{ ...first, initialState: { condicao_fisica: (condicao_fisica + 37) % 101 } }, ...rest] };
  });
}

function executor(cached: boolean, manager = false) {
  const cacheEntries = cached ? 4096 : 0;
  if (!workers) return { ...createDirectMatchBlockExecutor(new MatchLineupCache(cacheEntries, 32 * 1024 * 1024)), close: async () => {} };
  return createMatchWorkerPool({ workers, cacheEntries, cacheBytes: 32 * 1024 * 1024, reserveManagerWorker: manager, affinity: workerAffinity });
}

async function sample(day: PreparedMatchDay, pool: MatchBlockExecutor) {
  const attempts = new Map(day.fixtures.map((fixture, index): [string, DayMatchAttempt] => [calendarMatchKey(fixture),
    { attemptId: "bench-attempt-" + index, seedHex: qaSeed(50000 + index) }]));
  const memory = process.memoryUsage();
  const cpu = process.cpuUsage();
  const start = performance.now();
  let firstMs: number | null = null, managerMs: number | null = null, peakRss = memory.rss, peakHeap = memory.heapUsed;
  let recommendations = 0, hits = 0, invalidated = 0, events = 0, matches = 0, bytes = 0;
  let timelineBytes = 0, aggregateBytes = 0;
  let adaptations = 0, adaptationHits = 0;
  let preparationMs = 0, simulationMs = 0, packingMs = 0, validationMs = 0, maxQueueMs = 0;
  const buffers: ArrayBuffer[] = [];
  const summaries: MatchDayBlockResult["summaries"][number][] = [];
  for await (const block of executeMatchDay(day, { attempts, blockSize,
    ...(worldOutput === "timeline" && { worldOutput }) }, pool)) {
    const time = performance.now() - start;
    if (firstMs === null) firstMs = time;
    if (block.manager) managerMs = time;
    const usage = process.memoryUsage();
    peakRss = Math.max(peakRss, usage.rss);
    peakHeap = Math.max(peakHeap, usage.heapUsed);
    matches += block.summaries.length;
    summaries.push(...block.summaries);
    buffers.push(block.compact);
    bytes += block.compact.byteLength;
    if (block.format === "timeline") timelineBytes += block.compact.byteLength;
    else aggregateBytes += block.compact.byteLength;
    const metrics = block.metrics;
    events += metrics.eventCount;
    recommendations += metrics.recommendations;
    hits += metrics.hits;
    invalidated += metrics.invalidated;
    adaptations += metrics.adaptations;
    adaptationHits += metrics.adaptationHits;
    preparationMs += metrics.preparationMs;
    simulationMs += metrics.simulationMs;
    packingMs += metrics.packingMs;
    validationMs += metrics.validationMs ?? 0;
    maxQueueMs = Math.max(maxQueueMs, metrics.queueMs ?? 0);
  }
  const wallMs = performance.now() - start;
  const { user, system } = process.cpuUsage(cpu);
  assert.equal(matches, day.fixtures.length);
  assert.equal(day.fixtures.length * 2, recommendations + hits);

  // Check identity and byte parity outside the delivery clock.
  const digestStart = performance.now();
  const byMatch = new Map<string, string>();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for (const buffer of buffers) for (const row of decoder.decode(buffer).split("\n")) {
    const { editionId, matchId } = JSON.parse(row) as { editionId: string; matchId: string };
    const key = calendarMatchKey({ editionId, matchId });
    assert(attempts.has(key) && !byMatch.has(key));
    byMatch.set(key, row);
  }
  assert.equal(byMatch.size, attempts.size);
  const digest = createHash("sha256").update(JSON.stringify([...byMatch.entries()].sort(([left], [right]) => left.localeCompare(right)))).digest("hex");
  const sports = summaries.map(summary => {
    const { editionId, matchId, regulation, extraTime, penalties, decision } = summary;
    const scorers = "scorers" in summary ? summary.scorers :
      { home: summary.statistics.home.playerGoals, away: summary.statistics.away.playerGoals };
    return [calendarMatchKey({ editionId, matchId }), regulation, extraTime, penalties, decision, scorers] as const;
  }).sort(([left], [right]) => left.localeCompare(right));
  const sportsDigest = createHash("sha256").update(JSON.stringify(sports)).digest("hex");
  return { wallMs, cpuMs: (user + system) / 1000, firstMs, managerMs, recommendations, hits, invalidated, adaptations, adaptationHits, matches, events, bytes,
    timelineBytes, aggregateBytes,
    preparationMs, simulationMs, packingMs, validationMs, maxQueueMs, rssBefore: memory.rss, peakRss, heapBefore: memory.heapUsed, peakHeap,
    digest, sportsDigest, digestMs: performance.now() - digestStart };
}

const report = [];
for (const size of sizes) {
  const clubs = makeClubs(size);
  const day = schedule(clubs, false);
  const noCache = executor(false), cached = executor(true);
  try {
    const cold = await sample(day, cached);
    const pairs = [];
    for (let index = 0; index < repeats; index++) {
      const uncached = index % 2 === 0 ? await sample(day, noCache) : undefined;
      const warm = await sample(day, cached);
      const reference = uncached ?? await sample(day, noCache);
      assert.equal(reference.digest, warm.digest);
      assert.equal(cold.digest, warm.digest);
      pairs.push({ first: index % 2 === 0 ? "recompute" : "warm", reference, warm });
    }
    const changes = [];
    for (const fraction of [10, 100] as const) {
      const changed = schedule(changedClubs(clubs, fraction), false);
      const reference = await sample(changed, noCache);
      const mutationCache = executor(true);
      try {
        const fill = await sample(day, mutationCache);
        assert.equal(fill.digest, cold.digest);
        const refreshed = await sample(changed, mutationCache);
        assert.equal(reference.digest, refreshed.digest);
        changes.push({ fraction, fillMs: fill.wallMs, reference, refreshed });
      } finally { await mutationCache.close(); }
    }
    const priority = executor(true, true);
    const prioritized = await sample(schedule(clubs, true), priority).finally(() => priority.close());
    assert.equal(prioritized.sportsDigest, cold.sportsDigest);
    report.push({ size, clubs: clubs.length, players: clubs.reduce((sum, club) => sum + club.players.length, 0),
      cold, pairs, changes, prioritized });
  } finally { await Promise.all([cached.close(), noCache.close()]); }
}
console.log(JSON.stringify({ node: process.version, cpu: cpus()[0]?.model.trim(), workers, blockSize, repeats, affinity, worldOutput, report }, null, 2));

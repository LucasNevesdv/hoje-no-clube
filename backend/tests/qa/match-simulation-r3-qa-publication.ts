import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { Worker } from "node:worker_threads";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { createDirectMatchBlockExecutor, executeMatchDay, matchDayOutputFormat, type MatchBlockExecutor, type MatchDayBlockResult } from "../../src/modules/match-simulation/application/match-day-execution.js";
import type { PreparedMatchDay } from "../../src/modules/match-simulation/application/match-day-preparation.js";
import { buildMatchTeams } from "../../src/modules/match-simulation/application/load-tactics-match-input.js";
import { createPostgresMatchDayPreparation } from "../../src/modules/match-simulation/infrastructure/postgres-match-day-preparation.js";
import { copyValidatedMatchWorkerBlock, createMatchWorkerPool } from "../../src/modules/match-simulation/infrastructure/match-worker-pool.js";
import { simulateMatchBatch, simulateSeededMatch, simulateSeededMatchAggregate, type MatchSimulationJob } from "../../src/modules/match-simulation/application/match-execution.js";
import {
  consolidateMatch, decodeMatchTimeline, encodeMatchTimeline, MATCH_ENGINE_VERSION, MATCH_PARAMETERS_VERSION, MATCH_TIMELINE_SCHEMA_VERSION,
  type CompactMatchTimeline, type MatchAggregate, type MatchInput, type MatchTeam
} from "../../src/modules/match-simulation/domain/index.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { qaBatchAttempt, qaBatchJob } from "../fixtures/match-simulation-qa-batch.js";
import { knockout } from "../fixtures/match-simulation-qa-fixture.js";
import {
  capturePublicationBinding, projectionSql, projectionStore, type CompactFact, type FixtureFact, type ProjectionAttempt, type ProjectionScope,
  schema, type WireFact, type WriterMethod
} from "./match-simulation-r3-qa-publication-store.js";
import { aggregateFactCount, aggregatePacket, syntheticDay, wireFacts, type AggregatePacket } from "./match-simulation-r3-qa-publication-wire.js";
import { readC20Profile, Task030C20Effects } from "./task030-c20-adapter.js";
import { c20Source } from "./task030-c20-source.js";

const [port, cluster, mode, target, samples, output, requestedBlockSize = "64", requestedWorldOutput = "aggregate"] = process.argv.slice(2);
const startup = { importsFinishedMs: performance.now(), identityFinishedMs: 0, schemaFinishedMs: 0, firstReadyMs: 0 };
assert(requestedWorldOutput === "aggregate" || requestedWorldOutput === "timeline");
const benchmarkWorldOutput = requestedWorldOutput === "timeline" ? "timeline" : undefined;
assert(["16", "32", "64"].includes(requestedBlockSize), "O tamanho do bloco de medição deve ser 16, 32 ou 64.");
const benchmarkBlockSize = Number(requestedBlockSize);
const c20Profile = process.env.FUTEBAS_QA_TASK030_PROFILE ? readC20Profile(process.env.FUTEBAS_QA_TASK030_PROFILE) : undefined;
assert(port && /^[1-9][0-9]{3,4}$/.test(port) && port !== "5432");
assert(cluster && (c20Profile ? cluster === c20Profile.cluster && port === c20Profile.port : /^futebas_t029r3qa[0-9]+$/.test(cluster)));

const settings = readTestDatabaseSettings({
  ...process.env,
  TEST_DATABASE_URL: process.env.FUTEBAS_QA_SINK_RUNTIME_URL ?? process.env.TEST_DATABASE_URL,
  TEST_MIGRATOR_DATABASE_URL: process.env.FUTEBAS_QA_SINK_MIGRATOR_URL ?? process.env.TEST_MIGRATOR_DATABASE_URL,
  FUTEBAS_RUNTIME_PASSWORD: process.env.FUTEBAS_QA_SINK_RUNTIME_PASSWORD ?? process.env.FUTEBAS_RUNTIME_PASSWORD,
  FUTEBAS_MIGRATOR_PASSWORD: process.env.FUTEBAS_QA_SINK_MIGRATOR_PASSWORD ?? process.env.FUTEBAS_MIGRATOR_PASSWORD
});
for (const url of [settings.migratorUrl, settings.runtimeUrl]) {
  assert.equal(new URL(url).host, "127.0.0.1:" + port);
}
const migrator = createPostgresPool(settings.migratorUrl, 5);
const c20ReadOnlyUrl = c20Profile ? new URL(settings.runtimeUrl) : undefined;
c20ReadOnlyUrl?.searchParams.set("options", "-c default_transaction_read_only=on");
const c20ReadOnly = c20ReadOnlyUrl ? createPostgresPool(c20ReadOnlyUrl.toString(), 2) : undefined;
const c20AdminUrl = c20Profile ? new URL(process.env.DATABASE_ADMIN_URL!) : undefined;
if (c20AdminUrl) assert.equal(c20AdminUrl.host, "127.0.0.1:" + c20Profile!.port);
const c20Admin = c20AdminUrl ? createPostgresPool(c20AdminUrl.toString(), 1) : undefined;
const c20Effects = c20Profile ? new Task030C20Effects(migrator, c20Profile, c20ReadOnly, c20Admin) : undefined;
let c20SourceQueries = 0;
c20ReadOnly?.on("connect", client => { client.query = new Proxy(client.query, { apply(fn, receiver, args) {
  c20SourceQueries++; return Reflect.apply(fn, receiver, args);
} }); });
const store = projectionStore(migrator);
const owned: ProjectionScope[] = [];
const child = promisify(execFile);
const date = "2027-07-29";

function scenario(size: number, start: number) {
  const jobs: MatchSimulationJob[] = Array.from({ length: size }, (_, index) => {
    const job = qaBatchJob(start + index);
    return { ...job, input: { ...job.input, engineVersion: MATCH_ENGINE_VERSION, parametersVersion: MATCH_PARAMETERS_VERSION,
      fixture: { ...job.input.fixture, date } } };
  });
  const fixtures: FixtureFact[] = jobs.map(({ input: { fixture } }, index) => ({
    match: calendarMatchKey(fixture), edition: fixture.editionId, home: fixture.homeClubId, away: fixture.awayClubId,
    league: fixture.rules.kind === "league",
    cash: String(index % 5 === 0 ? 98 : -35)
  }));
  return { jobs, fixtures };
}

function createAttempt(targetDate: string) {
  return { account: randomUUID(), save: randomUUID(), request: randomUUID(), revision: 1, target: targetDate,
    engine: MATCH_ENGINE_VERSION, params: MATCH_PARAMETERS_VERSION, packet: MATCH_TIMELINE_SCHEMA_VERSION } satisfies ProjectionAttempt;
}

async function registerAttempt(attempt: ProjectionAttempt, originDate: string) {
  const scope = { account: attempt.account, save: attempt.save };
  await store.open(scope, originDate);
  owned.push(scope);
}

async function open(targetDate = date, originDate = "2027-07-28") {
  const attempt = createAttempt(targetDate);
  await registerAttempt(attempt, originDate);
  return attempt;
}

function sportFact(output: ReturnType<typeof collect>[number], input?: MatchSimulationJob["input"]): CompactFact {
  return { match: calendarMatchKey(output), timeline: output.compactTimeline, input };
}

function collect(jobs: readonly MatchSimulationJob[]) {
  return [...simulateMatchBatch(jobs, { includeTimeline: "compact" })];
}

function expectedPoints(seeds: readonly FixtureFact[], facts: ReadonlyMap<string, CompactFact | WireFact>) {
  const entries = seeds.filter(fixture => fixture.league !== false).flatMap(fixture => {
    const fact = facts.get(fixture.match)!;
    const home = "payload" in fact ? fact.homeGoals : fact.timeline.regulation.homeGoals + (fact.timeline.extraTime?.homeGoals ?? 0);
    const away = "payload" in fact ? fact.awayGoals : fact.timeline.regulation.awayGoals + (fact.timeline.extraTime?.awayGoals ?? 0);
    return [
      { edition: fixture.edition, club: fixture.home, played: 1, points: home === away ? 1 : home > away ? 3 : 0 },
      { edition: fixture.edition, club: fixture.away, played: 1, points: home === away ? 1 : away > home ? 3 : 0 }
    ];
  });
  const grouped = new Map<string, typeof entries[number]>();
  for (const entry of entries) {
    const key = JSON.stringify([entry.edition, entry.club]);
    const previous = grouped.get(key);
    grouped.set(key, previous ? { ...entry, played: previous.played + entry.played, points: previous.points + entry.points } : entry);
  }
  return [...grouped.values()].sort((a, b) => a.edition < b.edition ? -1 : a.edition > b.edition ? 1 : a.club < b.club ? -1 : Number(a.club > b.club));
}

async function readWal() {
  const { rows: [stamp] } = await migrator.query<{ lsn: string }>("SELECT pg_current_wal_insert_lsn()::text AS lsn");
  return stamp!.lsn;
}

async function compareRound(attempt: ProjectionAttempt, seeds: readonly FixtureFact[], facts: ReadonlyMap<string, CompactFact | WireFact>) {
  const beginRead = performance.now();
  const rows = (await store.read(attempt)).rows;
  const points = (await store.points(attempt)).rows;
  const readMs = performance.now() - beginRead;
  assert.equal(rows.length, seeds.length);
  const digest = createHash("sha256");
  const startDecode = performance.now();
  const timeline = { matches: 0, events: 0, bytes: 0 };
  const aggregate = { matches: 0, facts: 0, bytes: 0, goals: 0, cards: 0, injuries: 0 };
  for (const row of rows) {
    const fact = facts.get(row.match);
    assert(fact);
    const wire = "payload" in fact;
    const original = wire ? fact.payload : Buffer.from(JSON.stringify(fact.timeline));
    assert(original.equals(row.payload));
    assert.equal(row.format, wire ? fact.format : "timeline");
    assert.equal(row.packet, wire ? fact.packet : fact.timeline.schemaVersion);
    if (row.format === "timeline") {
      const recovered = consolidateMatch(decodeMatchTimeline(JSON.parse(row.payload.toString("utf8"))));
      assert.equal(recovered.events.length, row.events);
      assert.equal(recovered.statistics.home.goals, row.home_goals);
      assert.equal(recovered.statistics.away.goals, row.away_goals);
      timeline.matches++;
      timeline.events += row.events;
      timeline.bytes += row.payload.length;
    } else {
      const decoded = aggregatePacket(row.payload);
      const { regulation, extraTime, cards, injuries } = decoded.facts;
      assert.equal(decoded.packet, row.packet);
      assert.equal(aggregateFactCount(decoded.facts), row.events);
      assert.equal(regulation.homeGoals + (extraTime?.homeGoals ?? 0), row.home_goals);
      assert.equal(regulation.awayGoals + (extraTime?.awayGoals ?? 0), row.away_goals);
      aggregate.matches++;
      aggregate.facts += row.events;
      aggregate.bytes += row.payload.length;
      aggregate.goals += row.home_goals + row.away_goals;
      aggregate.cards += cards.length;
      aggregate.injuries += injuries.length;
    }
    digest.update(row.match);
    digest.update(row.payload);
  }
  assert.deepEqual(points, expectedPoints(seeds, facts));
  return { readMs, decodeMs: performance.now() - startDecode, bytes: timeline.bytes + aggregate.bytes,
    events: timeline.events, timeline, aggregate, digest: digest.digest("hex") };
}

async function bench(size: number, start: number, method: WriterMethod, blockSize = 64) {
  const beforeWal = await readWal();
  const begin = performance.now();
  const memoryBefore = process.memoryUsage();
  const attempt = await open();
  const { jobs, fixtures } = scenario(size, start);
  await store.prepare(attempt, fixtures);
  const prepared = performance.now() - begin;
  const facts = new Map<string, CompactFact>();
  let simulateMs = 0, stageMs = 0, stageCommitMs = 0, validationMs = 0, firstBlockReadyMs: number | null = null;
  let firstBlockDurableMs: number | null = null;
  let blockCount = 0;
  for (let i = 0; i < jobs.length; i += blockSize) {
    const blockBegin = performance.now();
    const blockJobs = jobs.slice(i, i + blockSize);
    const block = collect(blockJobs).map((output, index) => sportFact(output, blockJobs[index]!.input));
    simulateMs += performance.now() - blockBegin;
    firstBlockReadyMs ??= performance.now() - begin;
    for (const fact of block) facts.set(fact.match, fact);
    const writeBegin = performance.now();
    const stored = await store.stage(attempt, block, method);
    stageCommitMs += stored.commitMs;
    validationMs += stored.validationMs;
    stageMs += performance.now() - writeBegin;
    firstBlockDurableMs ??= performance.now() - begin;
    blockCount++;
  }
  const allDurableMs = performance.now() - begin;
  const publishBegin = performance.now();
  const publication = await store.publish(attempt);
  const publishMs = performance.now() - publishBegin;
  const durableMs = performance.now() - begin;
  assert.deepEqual({ replayed: publication.result.replayed, reply: publication.result.reply }, {
    replayed: false, reply: { matches: size, revision: "2", date,
      cash: String(fixtures.reduce((balance, item) => balance + BigInt(item.cash), 1000000n)) }
  });
  const wal = await migrator.query<{ bytes: string }>("SELECT pg_wal_lsn_diff(pg_current_wal_insert_lsn(),$1)::text AS bytes", [beforeWal]);
  const relearning = await compareRound(attempt, fixtures, facts);
  const totalMs = performance.now() - begin;
  const memoryAfter = process.memoryUsage();
  await store.clear(attempt);
  return {
    size, method, blockSize, blockCount, preparedMs: prepared, simulateMs, stageMs, stageCommitMs, validationMs, firstBlockReadyMs,
    firstBlockDurableMs, allDurableMs, publishMs, publishCommitMs: publication.commitMs, publicationPhases: publication.result.phases, durableMs, totalMs,
    walBytes: Number(wal.rows[0]!.bytes), memoryBefore, memoryAfter, ...relearning
  };
}

interface OfficialSource {
  date: string;
  originDate: string;
  prepare(): Promise<PreparedMatchDay>;
  revalidate(day: PreparedMatchDay): Promise<void>;
  queryCount(): number;
}

async function pipeline(size: number, start: number, method: WriterMethod, executor: MatchBlockExecutor,
  hasManager: boolean | "away" = false, blockSize = 64, official?: OfficialSource, keepProjection = false,
  worldOutput?: "timeline", syntheticTarget?: string, databaseGate?: Promise<void>) {
  const c20Case = c20Effects ? c20Effects.select((start - 61000) / 1700, syntheticTarget!) : undefined;
  const attemptStart = c20Case ? 61000+(c20Case.seedSample??c20Case.sample)*1700 : start;
  if (c20Case) {
    assert(c20ReadOnly && c20Profile && !official);
    official = c20Source(c20ReadOnly, c20Profile, c20Case, size, () => c20SourceQueries);
  }
  const writerConcurrency = official ? 1 : Number(process.env.FUTEBAS_QA_MATCH_WRITERS ?? 1);
  assert(writerConcurrency === 1 || writerConcurrency === 2);
  const begin = performance.now();
  const memoryBefore = process.memoryUsage();
  const originDate = syntheticTarget === undefined ? undefined : new Date(Date.parse(syntheticTarget + "T12:00:00Z") - 86_400_000)
    .toISOString().slice(0, 10);
  const attempt = createAttempt(official?.date ?? syntheticTarget ?? date);
  // The first synthetic request already came from the click. Its fixture needs no SQL.
  // Both the identity checks and confirmation of that exact request precede all SQL here.
  const database = (async () => {
    if (databaseGate) await databaseGate;
    const beforeWal = await readWal();
    await registerAttempt(attempt, official?.originDate ?? originDate ?? "2027-07-28");
    return beforeWal;
  })();
  void database.catch(() => undefined);
  if (!databaseGate || c20Case) await database;
  const beforeAgenda = performance.now();
  const queriesBefore = official?.queryCount() ?? 0;
  const prepared = official ? await official.prepare() : syntheticDay(size, start, attempt, hasManager, originDate, true);
  const sourcePreparationMs = performance.now() - beforeAgenda;
  const sourcePreparationQueries = (official?.queryCount() ?? 0) - queriesBefore;
  const actualSize = prepared.fixtures.length;
  const manager = prepared.fixtures.find(fixture =>
    fixture.homeClubId === prepared.managerClubId || fixture.awayClubId === prepared.managerClubId);
  const fixtures = prepared.fixtures.map((fixture, index) => ({
    match: calendarMatchKey(fixture), edition: fixture.editionId, home: fixture.homeClubId, away: fixture.awayClubId,
    league: fixture.rules.kind === "league", format: matchDayOutputFormat({ manager: fixture === manager, worldOutput }),
    cash: String(index % 5 === 0 ? 98 : -35)
  }));
  const attempts = new Map(prepared.fixtures.map((fixture, index) =>
    [calendarMatchKey(fixture), qaBatchAttempt(attemptStart + index)]));
  const binding = capturePublicationBinding(attempt, prepared, attempts, worldOutput);
  const bindingReadyMs = performance.now() - begin;
  // Workers read only the captured input. Join the concurrent manifest write
  // before staging the first block, including when the schedule is empty.
  const manifest = database.then(() => store.prepare(attempt, fixtures)).then(() => performance.now() - begin);
  void manifest.catch(() => undefined);
  let preparedMs: number;
  const facts = new Map<string, WireFact>();
  const acceptedMatches = new Set<string>();
  let stageMs = 0, stageCommitMs = 0, validationMs = 0, transportBytes = 0, blockCount = 0, recommendations = 0, peakRss = memoryBefore.rss;
  let managerReadyMs: number | null = null, firstBlockReadyMs: number | null = null, firstBlockDurableMs: number | null = null;
  let workerPrepMs = 0, workerSimMs = 0, workerPackMs = 0, workerValidationMs = 0, largestWorkerQueueMs = 0;
  let verificationMs = 0, witnessedBlocks = 0, fallbackBlocks = 0;
  const rosterValidation = { submitted: 0, digest: 0, replay: 0 };
  let firstWriteMs: number | null = null, lastBlockReadyMs: number | null = null;
  const writes = new Set<Promise<void>>();
  try {
    for await (const block of executeMatchDay({ ...prepared, roster: binding.roster }, { attempts, blockSize, worldOutput }, executor)) {
      lastBlockReadyMs = performance.now() - begin;
      firstBlockReadyMs ??= lastBlockReadyMs;

      peakRss = Math.max(peakRss, process.memoryUsage().rss);
      transportBytes += block.compact.byteLength;
      recommendations += block.metrics.recommendations;
      workerPrepMs += block.metrics.preparationMs;
      workerSimMs += block.metrics.simulationMs;
      workerPackMs += block.metrics.packingMs;
      workerValidationMs += block.metrics.validationMs ?? 0;
      largestWorkerQueueMs = Math.max(largestWorkerQueueMs, block.metrics.queueMs ?? 0);
      if (!blockCount) await manifest;
      const writeBegin = performance.now();
      firstWriteMs ??= writeBegin - begin;
      const onValidated = (matches: readonly string[]) => {
        for (const match of matches) {
          assert(!acceptedMatches.has(match));
          acceptedMatches.add(match);
        }
        if (block.manager) {
          assert.equal(matches.length, 1);
          assert.equal(managerReadyMs, null);
          assert(manager);
          assert.equal(matches[0], calendarMatchKey(manager));
          managerReadyMs = performance.now() - begin;
        }
      };
      const write = store.stageBlock(attempt, block, binding, method, onValidated).then(stored => {
        for (const fact of stored.facts) facts.set(fact.match, fact);
        stageCommitMs += stored.commitMs;
        validationMs += stored.validationMs;
        verificationMs += stored.verificationMs;
        rosterValidation[stored.rosterValidation]++;
        if (stored.path === "witness") witnessedBlocks++;
        else fallbackBlocks++;
        stageMs += performance.now() - writeBegin;
        firstBlockDurableMs ??= performance.now() - begin;
      });
      writes.add(write);
      void write.catch(() => undefined);
      if (writes.size >= writerConcurrency) {
        await Promise.race([...writes].map(item => item.then(() => writes.delete(item))));
      }
      blockCount++;
    }
    preparedMs = await manifest;
    await Promise.all(writes);
  } finally {
    await Promise.allSettled([manifest, ...writes]);
  }
  assert.equal(facts.size, actualSize);
  assert.equal(managerReadyMs !== null, Boolean(manager));
  const allDurableMs = performance.now() - begin;
  const revalidateBegin = performance.now();
  const beforeRevalidation = official?.queryCount() ?? 0;
  await official?.revalidate(prepared);
  const sourceRevalidationMs = performance.now() - revalidateBegin;
  const sourceRevalidationQueries = (official?.queryCount() ?? 0) - beforeRevalidation;
  // QA target is deliberately a separate career. Its UOW, COMMIT and independent
  // reread all precede publication/worldReady and remain inside the click clock.
  const appliedConsequences = c20Case ? await c20Effects!.apply(c20Case, prepared, facts, attempts) : undefined;
  const playerConsequences=appliedConsequences?.metrics,c20Audit=appliedConsequences?.audit;
  const publishBegin = performance.now();
  const publication = await store.publish(attempt);
  const publishMs = performance.now() - publishBegin;
  const durableMs = performance.now() - begin;
  assert.deepEqual(publication.result.reply, { matches: actualSize, revision: "2", date: attempt.target,
    cash: String(fixtures.reduce((balance, item) => balance + BigInt(item.cash), 1000000n)) });
  const wal = await migrator.query<{ bytes: string }>("SELECT pg_wal_lsn_diff(pg_current_wal_insert_lsn(),$1)::text AS bytes", [await database]);
  const reread = await compareRound(attempt, fixtures, facts);
  const totalMs = performance.now() - begin;
  if (!keepProjection) await store.clear(attempt);
  return { size: actualSize, date: prepared.date, playerConsequences, c20Audit, worldOutput: worldOutput ?? "aggregate", pending: prepared.pending.length, clubs: prepared.roster?.clubs.size ?? 0, method, blockSize,
    blockCount, preparedMs, bindingReadyMs, sourcePreparationMs, sourcePreparationQueries, sourceRevalidationMs, sourceRevalidationQueries,
    managerReadyMs, firstBlockReadyMs, lastBlockReadyMs, firstWriteMs, firstBlockDurableMs,
    writerConcurrency, stageMs, stageCommitMs, validationMs, verificationMs, witnessedBlocks, fallbackBlocks, rosterValidation,
    workerPrepMs, workerSimMs, workerPackMs, workerValidationMs, largestWorkerQueueMs, recommendations,
    allDurableMs, publishMs, publishCommitMs: publication.commitMs, publicationPhases: publication.result.phases,
    durableMs, totalMs, walBytes: Number(wal.rows[0]!.bytes), transportBytes, peakRss, memoryBefore, ...reread };
}

function corruptFirstTimeline(block: MatchDayBlockResult): MatchDayBlockResult {
  const lines = Buffer.from(block.compact).toString("utf8").split("\n");
  const first = JSON.parse(lines[0]!);
  first.timeline.regulation.homeGoals = 99;
  lines[0] = JSON.stringify(first);
  return { ...block, compact: new TextEncoder().encode(lines.join("\n")).buffer };
}

async function cupWireSummary() {
  const attempt = await open();
  const day = syntheticDay(1, 79415, attempt, true);
  const fixture = { ...day.fixtures[0]!, rules: { kind: "cup-single", format: knockout(1, true) } } as const;
  const key = calendarMatchKey(fixture);
  const lookup = new Map([[key, fixture]]);
  const engine = createDirectMatchBlockExecutor();
  let checked: MatchDayBlockResult | undefined;
  let binding: ReturnType<typeof capturePublicationBinding> | undefined;
  const cupDay = { ...day, fixtures: [fixture] };
  let index = 0;
  for (; index < 80 && !checked; index++) {
    const attempts = new Map([[key, { attemptId: "qa-cup", seedHex: qaBatchJob(79400 + index).seedHex }]]);
    const candidateBinding = capturePublicationBinding(attempt, cupDay, attempts);
    for await (const block of executeMatchDay(cupDay, { attempts }, engine)) {
      if (block.summaries[0]?.extraTime && block.summaries[0]?.penalties) {
        checked = block;
        binding = candidateBinding;
      }
    }
  }
  assert(checked && binding);
  await store.prepare(attempt, [{ match: key, edition: fixture.editionId, home: fixture.homeClubId, away: fixture.awayClubId,
    league: false, cash: "0" }]);
  const [fact] = wireFacts(checked, lookup);
  const summary = checked.summaries[0]!;
  assert(fact && summary.extraTime && summary.penalties && summary.decision && "statistics" in summary);
  const mutated = [
    { ...summary, extraTime: { ...summary.extraTime, homeGoals: 99 } },
    { ...summary, penalties: { ...summary.penalties, homeGoals: 99 } },
    { ...summary, statistics: { ...summary.statistics,
      home: { ...summary.statistics.home, shots: summary.statistics.home.shots + 99 } } }
  ];
  for (const alteration of mutated) {
    await assert.rejects(store.stageBlock(attempt, { ...checked, summaries: [alteration] }, binding, "values"), /Resumo esportivo diverge/);
  }
  const packet = JSON.parse(Buffer.from(checked.compact).toString("utf8"));
  packet.timeline.decision.winnerClubId = "qa-club-not-in-fixture";
  const alteredWinner = { ...summary, decision: { ...summary.decision, winnerClubId: packet.timeline.decision.winnerClubId } };
  await assert.rejects(store.stageBlock(attempt, { ...checked, summaries: [alteredWinner],
    compact: new TextEncoder().encode(JSON.stringify(packet)).buffer }, binding, "values"), { code: "match_timeline_invalid" });
  assert.equal((await store.read(attempt)).rowCount, 0);
  await assert.rejects(store.publish(attempt), /qa_incomplete_round/);
  await store.stageBlock(attempt, checked, binding, "values");
  const confirmed = await store.publish(attempt);
  const stored = await compareRound(attempt, [{ match: key, edition: fixture.editionId, home: fixture.homeClubId,
    away: fixture.awayClubId, league: false, cash: "0" }], new Map([[key, fact]]));
  return { seedIndex: 79400 + index - 1, rejectedSummaries: mutated.length, rejectedWinnerOutsideFixture: true,
    confirmed: confirmed.result.reply.matches, extraTime: summary.extraTime, penalties: summary.penalties, events: stored.events };
}

async function wireValidationFaults() {
  const direct = createDirectMatchBlockExecutor();
  const corrupt: MatchBlockExecutor = { parallelism: direct.parallelism, async submit(request, signal) {
    return corruptFirstTimeline(await direct.submit(request, signal));
  } };
  await assert.rejects(pipeline(2, 79000, "values", corrupt, false, 64, undefined, false, "timeline"), { code: "match_timeline_invalid" });
  const scope = owned.at(-1)!;
  const { rows: [unchanged] } = await migrator.query(
    "SELECT revision::text,game_date::text,cash::text,(SELECT count(*)::int FROM " + schema + ".result r " +
    "WHERE (r.account,r.save)=(s.account,s.save)) AS staged,(SELECT count(*)::int FROM " + schema + ".published p " +
    "WHERE (p.account,p.save)=(s.account,s.save)) AS published,(SELECT count(*)::int FROM " + schema + ".standings p " +
    "WHERE (p.account,p.save)=(s.account,s.save)) AS standings FROM " + schema + ".scope s WHERE (account,save)=($1,$2)",
    [scope.account, scope.save]);
  const away = await pipeline(2, 79000, "values", direct, "away")
    .then(result => ({ managerReadyMs: result.managerReadyMs, matches: result.size }), () => null);
  console.info("QA_ASTRA_WIRE " + JSON.stringify({ unchanged, away }));
  assert.deepEqual(unchanged, {
    revision: "1", game_date: "2027-07-28", cash: "1000000", staged: 0, published: 0, standings: 0
  });
  assert(away?.managerReadyMs !== null && away?.matches === 2);
  return { unchanged, away, cup: await cupWireSummary() };
}

async function mixedAggregateFaults() {
  const attempt = await open();
  const day = syntheticDay(3, 79625, attempt, "away");
  const direct = createDirectMatchBlockExecutor();
  const roster = day.roster!;
  const attempts = new Map(day.fixtures.map((fixture, index) => [calendarMatchKey(fixture), qaBatchAttempt(79625 + index)]));
  // Pick one legitimate 0–0 and one legitimate scorer so both SQL and the author oracle are exercised.
  for (const [index, fixture] of day.fixtures.slice(0, 2).entries()) {
    const key = calendarMatchKey(fixture);
    const request = attempts.get(key)!;
    const input: MatchInput = { ...buildMatchTeams(roster, fixture), fixture, attemptId: request.attemptId,
      engineVersion: MATCH_ENGINE_VERSION, parametersVersion: MATCH_PARAMETERS_VERSION };
    const candidates = Array.from({ length: 24 }, (_, offset) => qaBatchAttempt(87720 + offset).seedHex);
    const seedHex = candidates.find(seed => {
      const scored = simulateSeededMatchAggregate({ input, seedHex: seed }).regulation;
      return (scored.homeGoals + scored.awayGoals === 0) === (index === 0);
    });
    assert(seedHex);
    attempts.set(key, { ...request, seedHex });
  }
  const binding = capturePublicationBinding(attempt, day, attempts);
  const fixtures: FixtureFact[] = day.fixtures.map(fixture => ({
    match: calendarMatchKey(fixture), edition: fixture.editionId, home: fixture.homeClubId, away: fixture.awayClubId,
    format: matchDayOutputFormat({ manager: fixture.awayClubId === day.managerClubId }), cash: "0"
  }));
  const normal = new Map<string, MatchDayBlockResult>();
  for await (const block of executeMatchDay(day, { attempts, blockSize: 1 }, direct)) {
    normal.set(calendarMatchKey(block.summaries[0]!), block);
  }
  const full = new Map<string, MatchDayBlockResult>();
  for await (const block of executeMatchDay(day, { attempts, blockSize: 1, worldOutput: "timeline" }, direct)) {
    full.set(calendarMatchKey(block.summaries[0]!), block);
  }
  const [zeroFixture, scorerFixture] = fixtures;
  const zero = normal.get(zeroFixture!.match)!;
  const scorer = normal.get(scorerFixture!.match)!;
  assert.equal(zero.format, "aggregate");
  assert.equal(zero.metrics.eventCount, 0);
  assert.equal(scorer.format, "aggregate");
  const original = JSON.parse(Buffer.from(scorer.compact).toString("utf8")) as {
    attemptId: string; matchId: string; editionId: string; eventCount: number; aggregate: AggregatePacket
  };
  const homeOrAway = Object.keys(original.aggregate.scorers.home).length ? "home" : "away";
  const [[author, count]] = Object.entries(original.aggregate.scorers[homeOrAway]);
  assert(author && count);
  const scorerSideWithoutAuthor = Object.fromEntries(Object.entries(original.aggregate.scorers[homeOrAway])
    .filter(([id]) => id !== author));
  const variants: Array<Partial<MatchAggregate>> = [
    { scorers: { ...original.aggregate.scorers, [homeOrAway]: { ...scorerSideWithoutAuthor, "qa-autor-intruso": count } } },
    { cards: [{ side: homeOrAway, playerId: author, card: "yellow" }] },
    { injuries: [{ side: homeOrAway, playerId: author }] }
  ];

  await store.prepare(attempt, fixtures);
  await assert.rejects(store.stageBlock(attempt, full.get(scorerFixture!.match)!, binding, "values"),
    /Formato diverge da saída autorizada/);
  for (const variant of variants) {
    const aggregate = { ...original.aggregate, ...variant };
    const eventCount = aggregateFactCount(aggregate);
    const forged: MatchDayBlockResult = { ...scorer,
      compact: new TextEncoder().encode(JSON.stringify({ ...original, eventCount, aggregate })).buffer,
      summaries: [{ ...scorer.summaries[0]!, ...variant }], metrics: { ...scorer.metrics, eventCount } };
    await assert.rejects(store.stageBlock(attempt, forged, binding, "values"), /agregado diverge do replay/);
  }
  const partial = await migrator.query<{ count: number }>(
    "SELECT count(*)::int FROM " + schema + ".result WHERE (account,save,request)=($1,$2,$3)",
    [attempt.account, attempt.save, attempt.request]);
  assert.equal(partial.rows[0]!.count, 0);
  const stored = new Map<string, WireFact>();
  for (const fixture of fixtures) {
    const block = normal.get(fixture.match)!;
    const result = await store.stageBlock(attempt, block, binding, "values");
    assert.equal(result.path, "decoder");
    const [fact] = result.facts;
    assert(fact);
    if (fact.format === "aggregate") {
      const legacy = wireFacts(full.get(fixture.match)!, binding.fixtures)[0]!;
      const old = consolidateMatch(decodeMatchTimeline(JSON.parse(legacy.payload.toString("utf8"))));
      const { regulation, extraTime, penalties, decision, statistics } = old;
      const reduced = aggregatePacket(fact.payload).facts;
      assert.deepEqual(reduced, { regulation, ...(extraTime && { extraTime }), ...(penalties && { penalties }),
        ...(decision && { decision }), scorers: { home: statistics.home.playerGoals, away: statistics.away.playerGoals },
        cards: [], injuries: [] });
    }
    stored.set(fact.match, fact);
    assert.equal((await store.read(attempt)).rowCount, 0);
  }
  const confirmed = await store.publish(attempt);
  const retry = await store.publish(attempt);
  assert.equal(confirmed.result.reply.matches, 3);
  assert.deepEqual(retry.result, { ...confirmed.result, replayed: true, phases: retry.result.phases });
  const reread = await compareRound(attempt, fixtures, stored);
  assert.equal(reread.timeline.matches, 1);
  assert.equal(reread.aggregate.matches, 2);
  return { forgedFormatRejected: true, forgedAggregateFieldsRejected: variants.length, zeroFactsPersisted: true, ...reread };
}

async function workerFaults() {
  const attempt = await open();
  const day = syntheticDay(14, 76000, attempt, true);
  const fixtures = day.fixtures.map(fixture => ({
    match: calendarMatchKey(fixture), edition: fixture.editionId, home: fixture.homeClubId, away: fixture.awayClubId, cash: "-10"
  }));
  const fixturesByKey = new Map(day.fixtures.map(fixture => [calendarMatchKey(fixture), fixture]));
  const identity = new Map(day.fixtures.map((fixture, index) => {
    const job = qaBatchJob(76000 + index);
    return [calendarMatchKey(fixture), { attemptId: job.input.attemptId, seedHex: job.seedHex }];
  }));
  const binding = capturePublicationBinding(attempt, day, identity, "timeline");
  const baselinePool = createMatchWorkerPool({ workers: 2, reserveManagerWorker: false });
  const facts = new Map<string, Buffer>();
  try {
    for await (const block of executeMatchDay(day, { attempts: identity, blockSize: 2, worldOutput: "timeline" }, baselinePool)) {
      for (const row of wireFacts(block, fixturesByKey)) facts.set(row.match, row.payload);
    }
  } finally {
    await baselinePool.close();
  }

  let objects = 0;
  let killed = false;
  const faulty = createMatchWorkerPool({ workers: 2, reserveManagerWorker: false, workerFactory(url, options) {
    const worker = new Worker(url, options);
    objects++;
    if (objects === 1) {
      worker.once("online", () => {
        killed = true;
        void worker.terminate();
      });
    }
    return worker;
  } });
  await store.prepare(attempt, fixtures);
  let submissions = 0;
  const tracked: MatchBlockExecutor = { ...faulty, submit(...args) { submissions++; return faulty.submit(...args); } };
  const persisted = new Map<string, WireFact>();
  let factoryFallbackBlocks = 0;
  let deliveredBlocks = 0, peakPendingBlocks = 0;
  try {
    for await (const block of executeMatchDay(day, { attempts: identity, blockSize: 2, worldOutput: "timeline" }, tracked)) {
      deliveredBlocks++;
      peakPendingBlocks = Math.max(peakPendingBlocks, submissions - deliveredBlocks);
      assert(peakPendingBlocks <= tracked.parallelism);
      if (!persisted.size) {
        const before = submissions;
        await new Promise<void>(resolve => setTimeout(resolve, 125));

        assert.equal(submissions, before);
        assert.equal((await store.read(attempt)).rowCount, 0);
      }
      assert.equal(copyValidatedMatchWorkerBlock(block), undefined);
      const staged = await store.stageBlock(attempt, block, binding, "values");
      assert.equal(staged.path, "decoder");
      factoryFallbackBlocks++;
      for (const row of staged.facts) {
        assert(!persisted.has(row.match));
        persisted.set(row.match, row);
        assert(row.payload.equals(facts.get(row.match)!));
      }
    }
    assert(killed && objects >= 3);
    assert.equal(persisted.size, day.fixtures.length);
    assert.equal((await store.publish(attempt)).result.reply.matches, day.fixtures.length);
    await compareRound(attempt, fixtures, persisted);
    return { attempted: day.fixtures.length, threadsCreated: objects, injectedSlowWriterMs: 125, submissions,
      interruptedThreadRecovered: true, exactBufferParity: true, invisibleWhileWriterDelayed: true,
      queueBound: tracked.parallelism, peakPendingBlocks, factoryFallbackBlocks };
  } finally {
    await faulty.close();
  }
}

function overwriteDigit(block: MatchDayBlockResult, field: string) {
  const bytes = Buffer.from(block.compact);
  const offset = bytes.indexOf(field);
  assert(offset >= 0);
  const index = offset + field.length;
  assert(bytes[index]! >= 48 && bytes[index]! <= 57);
  bytes[index] = bytes[index] === 57 ? 48 : 57;
}

async function versionEnvelopeFaults() {
  const attempt = await open();
  const day = syntheticDay(1, 79600, attempt, false);
  const fixture = day.fixtures[0]!;
  const match = calendarMatchKey(fixture);
  const roster = day.roster!;
  const expected = qaBatchAttempt(79600);
  const versions = { engineVersion: MATCH_ENGINE_VERSION, parametersVersion: MATCH_PARAMETERS_VERSION } as const;
  const cleanAttempts = new Map([[match, { ...expected, versions }]]);
  const clean = capturePublicationBinding(attempt, day, cleanAttempts, "timeline");
  const teams = buildMatchTeams(roster, fixture);
  const remap = (id: string) => "qa-version-IMPOSTOR-" + id;
  const impostorTeam = (team: MatchTeam): MatchTeam => ({
    ...team, players: team.players.map(player => ({ ...player, occurrenceId: remap(player.occurrenceId) })),
    starters: team.starters.map(slot => ({ ...slot, occurrenceId: slot.occurrenceId === null ? null : remap(slot.occurrenceId) })),
    reserves: team.reserves.map(remap)
  });
  const fakeHome = impostorTeam(teams.home);
  const fakeAway = impostorTeam(teams.away);
  const injectedVersions = {
    ...versions, home: fakeHome, away: fakeAway,
    changes: [{ minute: 10, side: "home", outOccurrenceId: fakeHome.starters[0]!.occurrenceId!, reason: "injected_removal" }]
  } satisfies Pick<MatchInput, "engineVersion" | "parametersVersion" | "home" | "away" | "changes">;
  const injectedAttempts = new Map([[match, { ...expected, versions: injectedVersions }]]);
  const captured = capturePublicationBinding(attempt, day, injectedAttempts, "timeline");
  assert.deepEqual(captured.attempts.get(match)?.versions, versions);

  const deliberatelyForged = simulateSeededMatch({
    input: { ...injectedVersions, attemptId: expected.attemptId, fixture }, seedHex: expected.seedHex
  });
  const { events, ...forgedSummary } = deliberatelyForged;
  const envelope = { matchId: fixture.matchId, editionId: fixture.editionId, attemptId: expected.attemptId };
  const forged: MatchDayBlockResult = { manager: false, format: "timeline",
    compact: new TextEncoder().encode(JSON.stringify({
      ...envelope, eventCount: events.length, timeline: encodeMatchTimeline(versions, deliberatelyForged)
    })).buffer,
    summaries: [{ ...forgedSummary, ...envelope }],
    metrics: { recommendations: 0, hits: 0, invalidated: 0, adaptations: 0, adaptationHits: 0,
      preparationMs: 0, simulationMs: 0, packingMs: 0, eventCount: events.length }
  };
  assert(Buffer.from(forged.compact).includes("qa-version-IMPOSTOR-"));

  const fixtureFact = { match, edition: fixture.editionId, home: fixture.homeClubId, away: fixture.awayClubId, cash: "0" };
  const attacked = { ...attempt, request: randomUUID() };
  const untrusted = capturePublicationBinding(attacked, day, injectedAttempts, "timeline");
  await store.prepare(attacked, [fixtureFact]);
  const denied = await store.stageBlock(attacked, forged, untrusted, "values")
    .then(() => false, (error: unknown) => {
      assert(error instanceof Error && "code" in error && error.code === "match_timeline_invalid");
      return true;
    });
  const { rows: [prior] } = await migrator.query<{ staged: number }>(
    "SELECT count(*)::int AS staged FROM " + schema + ".result WHERE (account,save,request)=($1,$2,$3)",
    [attacked.account, attacked.save, attacked.request]);
  console.info("QA_ASTRA_VERSIONS " + JSON.stringify({ denied, staged: prior!.staged, published: (await store.read(attacked)).rowCount }));
  assert(denied);
  assert.equal(prior!.staged, 0);
  await assert.rejects(store.publish(attacked), /qa_incomplete_round/);

  const direct = createDirectMatchBlockExecutor();
  const worker = createMatchWorkerPool({ workers: 1, reserveManagerWorker: false });
  async function capture(engine: MatchBlockExecutor, attempts: typeof cleanAttempts) {
    for await (const block of executeMatchDay(day, { attempts, blockSize: 1, worldOutput: "timeline" }, engine)) return block;
    throw new Error("A prova de versões não produziu confronto");
  }
  try {
    const authorized = await capture(direct, cleanAttempts);
    const injectedDirect = await capture(direct, injectedAttempts);
    const injectedWorker = await capture(worker, injectedAttempts);
    const canonical = Buffer.from(authorized.compact);
    assert(canonical.equals(Buffer.from(injectedDirect.compact)));
    assert(canonical.equals(Buffer.from(injectedWorker.compact)));
    assert(!canonical.includes("qa-version-IMPOSTOR-"));
    const { timeline: packet } = JSON.parse(canonical.toString("utf8")) as { timeline: CompactMatchTimeline };
    const allowed = new Set([...teams.home.players, ...teams.away.players].map(player => player.occurrenceId));
    assert(packet.athletes.length > 0 && packet.athletes.every(id => allowed.has(id)));
    await store.prepare(attempt, [fixtureFact]);
    const staged = await store.stageBlock(attempt, injectedWorker, clean, "values");
    assert.equal(staged.path, "witness");
    const published = await store.publish(attempt);
    const reread = await compareRound(attempt, [fixtureFact], new Map(staged.facts.map(fact => [fact.match, fact])));
    assert.equal(published.result.reply.matches, 1);
    return { forgedRejected: true, stagedForgedRows: 0, realWorkerDigest: createHash("sha256").update(canonical).digest("hex"),
      projectionDigest: reread.digest, injectedAthletesInAuthorizedPacket: 0, authorizedMatches: published.result.reply.matches };
  } finally {
    await worker.close();
  }
}

async function frozenAuthorityFaults() {
  const attempt = await open();
  const day = syntheticDay(1, 79600, attempt, false);
  const fixture = day.fixtures[0]!;
  const match = calendarMatchKey(fixture);
  const expected = qaBatchAttempt(79600);
  const binding = capturePublicationBinding(attempt, day, new Map([[match, expected]]), "timeline");
  const fixtureFact = { match, edition: fixture.editionId, home: fixture.homeClubId, away: fixture.awayClubId, cash: "0" };
  const worker = createMatchWorkerPool({ workers: 1, reserveManagerWorker: false });
  async function capture(prepared: PreparedMatchDay) {
    for await (const block of executeMatchDay(prepared, { attempts: binding.attempts, blockSize: 1, worldOutput: "timeline" }, worker)) return block;
    throw new Error("A prova de autoridade não produziu confronto");
  }
  await store.prepare(attempt, [fixtureFact]);
  async function rejectBeforeWrite(block: MatchDayBlockResult, rules: typeof binding) {
    const probe = attempt;
    let rejected = false;
    try {
      await store.stageBlock(probe, block, rules, "values");
    } catch {
      rejected = true;
    }
    const { rows: [count] } = await migrator.query<{ staged: number }>(
      "SELECT count(*)::int AS staged FROM " + schema + ".result WHERE (account,save,request)=($1,$2,$3)",
      [probe.account, probe.save, probe.request]);
    return { rejected, staged: count!.staged, published: (await store.read(probe)).rowCount };
  }

  try {
    const authentic = await capture(day);
    assert(copyValidatedMatchWorkerBlock(authentic));
    const plain = structuredClone(authentic);
    assert.equal(copyValidatedMatchWorkerBlock(plain), undefined);
    const envelope = JSON.parse(Buffer.from(plain.compact).toString("utf8"));
    envelope.timeline.athletes[0] = "qa-intruso-na-cronologia";
    const invented = { ...plain, compact: new TextEncoder().encode(JSON.stringify(envelope)).buffer,
      summaries: [{ ...plain.summaries[0]!, statistics: consolidateMatch(decodeMatchTimeline(envelope.timeline)).statistics }] };
    const intruder = await rejectBeforeWrite(invented, binding);
    const wrongSeed = await rejectBeforeWrite(plain, capturePublicationBinding(attempt, day,
      new Map([[match, { ...expected, seedHex: qaBatchAttempt(79731).seedHex }]]), "timeline"));

    const otherDay = structuredClone(day);
    const otherRoster = otherDay.roster!;
    const officialHome = otherRoster.clubs.get(fixture.homeClubId)!;
    const clubs = new Map(otherRoster.clubs);
    clubs.set(fixture.homeClubId, { ...officialHome, players: officialHome.players.map(player => ({
      ...player, occurrenceId: "qa-intruso-" + player.occurrenceId
    })) });
    const foreignRoster = await capture({ ...otherDay, roster: { ...otherRoster, clubs } });
    assert(copyValidatedMatchWorkerBlock(foreignRoster));
    assert(Buffer.from(foreignRoster.compact).includes("qa-intruso-"));
    const trustedIntruder = await rejectBeforeWrite(foreignRoster, binding);
    const missingRoster = await rejectBeforeWrite(plain, capturePublicationBinding(attempt, { ...day, roster: null },
      binding.attempts, "timeline"));
    const missingSeed = await rejectBeforeWrite(plain, capturePublicationBinding(attempt, day,
      new Map([[match, { ...expected, seedHex: "" }]]), "timeline"));
    const cases = { intruder, wrongSeed, trustedIntruder, missingRoster, missingSeed };
    console.info("QA_ASTRA_AUTHORITY " + JSON.stringify(cases));
    for (const result of Object.values(cases)) assert.deepEqual(result, { rejected: true, staged: 0, published: 0 });

    const staged = await store.stageBlock(attempt, plain, binding, "values");
    assert.equal(staged.path, "decoder");
    const published = await store.publish(attempt);
    assert.equal(published.result.reply.matches, 1);
    const reread = await compareRound(attempt, [fixtureFact], new Map(staged.facts.map(fact => [fact.match, fact])));
    return { cases, validReplayMatches: published.result.reply.matches, digest: reread.digest };
  } finally {
    await worker.close();
  }
}

async function workerWitnessFaults() {
  const attempt = await open();
  const day = syntheticDay(3, 79600, attempt, false);
  const fixtures = day.fixtures.map(fixture => ({
    match: calendarMatchKey(fixture), edition: fixture.editionId, home: fixture.homeClubId, away: fixture.awayClubId, cash: "-10"
  }));
  const binding = capturePublicationBinding(attempt, day, new Map(day.fixtures.map((fixture, index) =>
    [calendarMatchKey(fixture), qaBatchAttempt(79600 + index)] as const)), "timeline");
  const worker = createMatchWorkerPool({ workers: 2, reserveManagerWorker: false });
  const fresh = async () => {
    const blocks: MatchDayBlockResult[] = [];
    for await (const block of executeMatchDay(day, { attempts: binding.attempts, blockSize: 2, worldOutput: "timeline" }, worker)) blocks.push(block);
    assert.equal(blocks.length, 2);
    for (const block of blocks) assert(copyValidatedMatchWorkerBlock(block));
    return blocks.sort((a, b) => b.summaries.length - a.summaries.length);
  };
  await store.prepare(attempt, fixtures);
  try {
    const [bytes] = await fresh();
    overwriteDigit(bytes!, '"regulation":{"homeGoals":');
    await assert.rejects(store.stageBlock(attempt, bytes!, binding, "values"), { code: "match_day_wire_witness_invalid" });

    const [versions] = await fresh();
    overwriteDigit(versions!, '"engineVersion":');
    await assert.rejects(store.stageBlock(attempt, versions!, binding, "values"), { code: "match_day_wire_witness_invalid" });

    const [summary] = await fresh();
    const summaryItem = summary!.summaries[0]!;
    assert("statistics" in summaryItem);
    const team = summaryItem.statistics.home;
    team.shots++;
    await assert.rejects(store.stageBlock(attempt, summary!, binding, "values"), { code: "match_day_wire_witness_invalid" });

    const [identity] = await fresh();
    Object.assign(identity!.summaries[0]!, { matchId: "qa-id-adulterado" });
    await assert.rejects(store.stageBlock(attempt, identity!, binding, "values"), { code: "match_day_wire_witness_invalid" });

    const [reordered] = await fresh();
    Array.prototype.reverse.call(reordered!.summaries);
    await assert.rejects(store.stageBlock(attempt, reordered!, binding, "values"), { code: "match_day_wire_witness_invalid" });

    const [genuine, last] = await fresh();
    const wrongDay = { ...day, saveRevision: day.saveRevision + 1n, scope: { ...day.scope, accountId: randomUUID() } };
    await assert.rejects(store.stageBlock(attempt, genuine!,
      capturePublicationBinding(attempt, wrongDay, binding.attempts, "timeline"), "values"), /outra revisão/);

    const wrongAttempts = new Map(binding.attempts);
    const firstMatch = calendarMatchKey(genuine!.summaries[0]!);
    const requested = wrongAttempts.get(firstMatch)!;
    wrongAttempts.set(firstMatch, { ...requested, seedHex: qaBatchJob(81100).seedHex });
    await assert.rejects(store.stageBlock(attempt, genuine!,
      capturePublicationBinding(attempt, day, wrongAttempts, "timeline"), "values"), /semente/);

    const cloned = corruptFirstTimeline(structuredClone(genuine!));
    const forged = { ...cloned, digest: createHash("sha256").update(Buffer.from(cloned.compact)).digest("hex") };
    assert.equal(copyValidatedMatchWorkerBlock(forged), undefined);
    await assert.rejects(store.stageBlock(attempt, forged, binding, "values"), { code: "match_timeline_invalid" });
    assert.equal((await store.read(attempt)).rowCount, 0);
    assert.equal((await store.points(attempt)).rowCount, 0);
    await assert.rejects(store.publish(attempt), /qa_incomplete_round/);

    const clonedValid = structuredClone(genuine!);
    assert.equal(copyValidatedMatchWorkerBlock(clonedValid), undefined);
    const first = await store.stageBlock(attempt, clonedValid, binding, "values");
    assert.equal(first.path, "decoder");
    assert(first.validationMs > 0);
    const provenFirst = await store.stageBlock(attempt, genuine!, binding, "values");
    assert.equal(provenFirst.path, "witness");
    assert.equal(provenFirst.validationMs, 0);

    overwriteDigit(last!, '"regulation":{"homeGoals":');
    await assert.rejects(store.stageBlock(attempt, last!, binding, "values"), { code: "match_day_wire_witness_invalid" });
    assert.equal((await store.read(attempt)).rowCount, 0);
    assert.equal((await store.points(attempt)).rowCount, 0);
    await assert.rejects(store.publish(attempt), /qa_incomplete_round/);

    const [, legitimateLast] = await fresh();
    const second = await store.stageBlock(attempt, legitimateLast!, binding, "values");
    assert.equal(second.path, "witness");
    const published = await store.publish(attempt);
    assert.deepEqual(published.result.reply, { matches: 3, revision: "2", cash: "999970", date });
    const reread = await compareRound(attempt, fixtures, new Map([...first.facts, ...second.facts].map(fact => [fact.match, fact])));
    return {
      forgedBytesRejected: true, forgedVersionRejected: true, forgedStatisticsRejected: true, forgedIdentityRejected: true,
      wrongScopeAndRevisionRejected: true, wrongSeedRejected: true, changedOrderRejected: true, forgedDigestOnCloneRejected: true, validClonePath: first.path,
      untrustedDecoderMs: first.validationMs, authenticatedBlockPath: provenFirst.path,
      authenticatedVerificationMs: provenFirst.verificationMs, lastBlockFailureInvisible: true,
      recoveredMatches: published.result.reply.matches, digest: reread.digest
    };
  } finally {
    await worker.close();
  }
}

async function faults() {
  const { jobs, fixtures } = scenario(4, 62001);
  const facts = collect(jobs).map((output, index) => sportFact(output, jobs[index]!.input));
  const staged = await open();
  await store.prepare(staged, fixtures);
  await store.stage(staged, facts.slice(0, 2), "unnest");
  assert.equal((await store.read(staged)).rowCount, 0);
  assert.equal((await store.points(staged)).rowCount, 0);
  await assert.rejects(store.publish(staged), /qa_incomplete_round/);
  await assert.rejects(store.stage(staged, [facts[2]!, { ...facts[3]!, input: undefined, match: "not-due" }], "values"), { code: "23503" });
  await assert.rejects(store.publish(staged), /qa_incomplete_round/);
  await store.stage(staged, facts.slice(0, 2), "values");
  await assert.rejects(store.stage(staged, [facts[0]!, facts[0]!], "unnest"), /qa_duplicate_in_block/);
  const corrupted = { ...facts[0]!, timeline: { ...facts[0]!.timeline, regulation: { homeGoals: 99, awayGoals: 0 } } };
  await assert.rejects(store.stage(staged, [corrupted], "unnest"), { code: "match_timeline_invalid" });
  const alternate = collect([{ ...jobs[0]!, seedHex: qaBatchJob(69991).seedHex }])[0]!;
  await assert.rejects(store.stage(staged, [sportFact(alternate, jobs[0]!.input)], "unnest"), /qa_conflicting_block/);
  await assert.rejects(store.stage({ ...staged, packet: 99 }, [facts[2]!], "unnest"), /qa_versions/);
  await assert.rejects(store.stage({ ...staged, target: "2027-07-30" }, [facts[2]!], "unnest"), /qa_wrong_or_finished_attempt/);
  const unique = await open();
  const foreign = { ...staged, account: unique.account };
  assert.equal((await store.read(foreign)).rowCount, 0);
  await assert.rejects(store.stage(foreign, [facts[2]!], "unnest"), /qa_wrong_or_finished_attempt/);
  await assert.rejects(store.publish(foreign), /qa_unknown_attempt/);
  const stale = { ...staged, request: randomUUID() };
  await store.prepare(stale, fixtures);
  await store.stage(stale, facts, "unnest");

  const restart = (attempt: ProjectionAttempt) => child(process.execPath, [
    "--import", "tsx", "backend/tests/qa/match-simulation-r3-qa-publication.ts", port!, cluster!, "resume", JSON.stringify(attempt)
  ], { timeout: 12000, windowsHide: true });
  await store.stage(staged, facts.slice(2), "unnest");
  assert.equal((await store.read(staged)).rowCount, 0);
  const firstAfterRestart = JSON.parse((await restart(staged)).stdout) as Awaited<ReturnType<typeof store.publish>>;
  assert.equal(firstAfterRestart.result.replayed, false);
  assert.equal(firstAfterRestart.result.reply.revision, "2");
  assert.equal(firstAfterRestart.result.reply.matches, fixtures.length);
  const stored = await compareRound(staged, fixtures, new Map(facts.map(fact => [fact.match, fact])));
  await assert.rejects(store.publish(stale), /qa_stale_revision_or_date/);
  assert.equal((await store.read(stale)).rowCount, 0);
  assert.equal((await store.points(stale)).rowCount, 0);
  const recovered = JSON.parse((await restart(staged)).stdout) as Awaited<ReturnType<typeof store.publish>>;
  assert.deepEqual({ replayed: recovered.result.replayed, reply: recovered.result.reply },
    { replayed: true, reply: firstAfterRestart.result.reply });

  const race = await open();
  await store.prepare(race, fixtures);
  await store.stage(race, facts, "unnest");
  const racing = await Promise.all([store.publish(race), store.publish(race)]);
  assert.deepEqual(racing.map(item => item.result.replayed).sort(), [false, true]);
  assert.deepEqual(racing[0]!.result.reply, racing[1]!.result.reply);

  const dependency = await open();
  await store.prepare(dependency, [{ ...fixtures[0]!, predecessor: "unresolved-qualifier" }]);
  await store.stage(dependency, facts.slice(0, 1), "unnest");
  await assert.rejects(store.publish(dependency), /qa_incomplete_round/);
  assert.equal((await store.read(dependency)).rowCount, 0);
  return { corruptionRejected: true, wrongDateAndVersionRejected: true, incompleteReadInvisible: true, sqlAtomicBlock: true,
    sameBlockReplayed: true, staleRevisionRejected: true, foreignScopeRejected: true, replayFromNewProcess: true,
    lostResponseReplayed: true, doubleClickPublicationEffects: 1, unresolvedDependencyRejected: true, stored };
}

async function waitForClockClick() {
  assert(process.send);
  const command = once(process, "message", { signal: AbortSignal.timeout(90_000) });
  startup.firstReadyMs = performance.now();
  process.send({ type: "ready", startup });
  const [received] = await command;
  assert.deepEqual(received, { type: "execute" });
}

function clockEvidence(result: Awaited<ReturnType<typeof pipeline>>, source: "official_read_only" | "synthetic_stress") {
  return { type: "done", method: result.method, source, date: result.date,
    startup, bindingReadyMs: result.bindingReadyMs, manifestReadyMs: result.preparedMs,
    preparationMs: result.sourcePreparationMs, durableMs: result.durableMs, readyMs: result.totalMs,
    rereadMs: result.readMs, validationMs: result.validationMs, workerValidationMs: result.workerValidationMs,
    verificationMs: result.verificationMs, witnessedBlocks: result.witnessedBlocks, fallbackBlocks: result.fallbackBlocks,
    rosterValidation: result.rosterValidation,
    preparationQueries: result.sourcePreparationQueries, revalidationMs: result.sourceRevalidationMs,
    revalidationQueries: result.sourceRevalidationQueries, games: result.size, clubs: result.clubs,
    pending: result.pending, events: result.events, bytes: result.bytes, timeline: result.timeline, aggregate: result.aggregate,
    digest: result.digest, transportBytes: result.transportBytes, walBytes: result.walBytes, peakRss: result.peakRss,
    blockSize: result.blockSize, writerConcurrency: result.writerConcurrency, firstWriteMs: result.firstWriteMs,
    workerPreparationMs: result.workerPrepMs, workerSimulationMs: result.workerSimMs, workerPackingMs: result.workerPackMs,
    queueMs: result.largestWorkerQueueMs, publishMs: result.publishMs, publishCommitMs: result.publishCommitMs,
    playerConsequences: result.playerConsequences };
}

async function publishClockResult(result: Awaited<ReturnType<typeof pipeline>>, source: "official_read_only" | "synthetic_stress", clock: boolean) {
  const evidence = clockEvidence(result, source);
  if (clock) {
    const cleanup = once(process, "message", { signal: AbortSignal.timeout(90_000) });
    process.send!(evidence);
    if(result.c20Audit){const audit=await result.c20Audit();process.send!({type:"audited",audit});assert.equal(audit.status,'passed');}
    const [received] = await cleanup;
    assert.deepEqual(received, { type: "finish" });
    process.disconnect?.();
  } else console.info(JSON.stringify(evidence));
}

function validStress(matches: unknown, sample: unknown): asserts sample is number {
  assert(matches === 500 || matches === 1663);
  assert(typeof sample === "number" && Number.isSafeInteger(sample) && sample >= 0 && sample <= 100);
}

type SyntheticClick = { matches: 500 | 1663; sample: number; targetDate: string };

function checkSyntheticClick(value: SyntheticClick): SyntheticClick {
  validStress(value.matches, value.sample);
  assert.match(value.targetDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(value.targetDate).toISOString().slice(0, 10), value.targetDate);
  return { matches: value.matches, sample: value.sample, targetDate: value.targetDate };
}

type FirstSyntheticClick = {
  command: SyntheticClick;
  confirm(): void;
  cancel(error: Error): void;
  result: ReturnType<typeof pipeline>;
};

function beginSyntheticClick(engine: ReturnType<typeof createMatchWorkerPool>, command: SyntheticClick): FirstSyntheticClick {
  let confirm!: () => void;
  let cancel!: (error: Error) => void;
  const confirmed = new Promise<void>((resolve, reject) => { confirm = resolve; cancel = reject; });
  void confirmed.catch(() => undefined);
  const result = pipeline(command.matches, 61000 + command.sample * 1700, "values", engine,
    false, benchmarkBlockSize, undefined, true, undefined, command.targetDate, confirmed);
  void result.catch(() => undefined);
  return { command, confirm, cancel, result };
}

async function runSyntheticSession(engine: ReturnType<typeof createMatchWorkerPool>, first?: FirstSyntheticClick) {
  assert(process.send);
  const start = once(process, "message", { signal: AbortSignal.timeout(90_000) });
  const usedSamples = new Set<number>();
  startup.firstReadyMs = performance.now();
  process.send({ type: "ready", startup });
  let [received] = await start;
  while (received?.type === "execute") {
    const command = checkSyntheticClick(received);
    const { matches, sample, targetDate } = command;
    assert(!usedSamples.has(sample));
    usedSamples.add(sample);
    if (first) {
      assert.deepEqual(command, first.command);
      first.confirm();
    }
    const result = await (first?.result ?? pipeline(matches, 61000 + sample * 1700, "values", engine,
      false, benchmarkBlockSize, undefined, true, undefined, targetDate));
    first = undefined;
    const release = once(process, "message", { signal: AbortSignal.timeout(90_000) });
    process.send(clockEvidence(result, "synthetic_stress"));
    if(result.c20Audit){const audit=await result.c20Audit();process.send({type:"audited",audit});assert.equal(audit.status,'passed');}
    const [message] = await release;
    assert.deepEqual(message, { type: "release" });
    const scope = owned.at(-1);
    assert(scope);
    await store.clear(scope);
    owned.pop();
    const next = once(process, "message", { signal: AbortSignal.timeout(90_000) });
    process.send({ type: "released" });
    [received] = await next;
  }
  assert.deepEqual(received, { type: "finish" });
  process.disconnect?.();
}

// Synthetic sessions are forked by the click. Loading the four computation
// threads requires no database access and can overlap PostgreSQL's identity checks.
const syntheticWorkers = mode === "synthetic-session"
  ? createMatchWorkerPool({ workers: 4, reserveManagerWorker: false, retainSubmittedRoster: true }) : undefined;
let firstSynthetic: FirstSyntheticClick | undefined;
try {
  syntheticWorkers?.startWorkers();
  const identityCheck = verifyDatabaseIdentity(migrator, "test", "futebas_migrator");
  void identityCheck.catch(() => undefined);
  if (syntheticWorkers && process.env.FUTEBAS_QA_FIRST_SYNTHETIC_CLICK) {
    const command = checkSyntheticClick(JSON.parse(process.env.FUTEBAS_QA_FIRST_SYNTHETIC_CLICK));
    firstSynthetic = beginSyntheticClick(syntheticWorkers, command);
  }
  await identityCheck;
  const { rows: [identity] } = await migrator.query("SELECT current_setting('cluster_name') AS cluster, " +
    "inet_server_port()::text AS port, current_setting('fsync') AS fsync,current_setting('synchronous_commit') AS synchronous_commit, " +
    "current_setting('full_page_writes') AS full_page_writes,(SELECT count(*)::int FROM saves) AS saves, " +
    "(SELECT count(*)::int FROM accounts) AS accounts");
  if (c20Effects) {
    await c20Effects.verifyIdentity();
    assert.deepEqual({ ...identity, saves: 0, accounts: 0 }, { cluster, port, fsync: "on", synchronous_commit: "on", full_page_writes: "on", saves: 0, accounts: 0 });
  } else assert.deepEqual(identity, { cluster, port, fsync: "on", synchronous_commit: "on", full_page_writes: "on", saves: 0, accounts: 0 });
  startup.identityFinishedMs = performance.now();
  if (mode === "resume") {
    const supplied: ProjectionAttempt = JSON.parse(target!);
    console.info(JSON.stringify(await store.publish(supplied)));
  } else {
    for (const sql of projectionSql) await migrator.query(sql);
    const { rows: [projection] } = await migrator.query<{ active: number; compression: string }>(
      "SELECT (SELECT count(*)::int FROM " + schema + ".scope) AS active, " +
      "CASE column_meta.attcompression WHEN 'l' THEN 'lz4' WHEN 'p' THEN 'pglz' ELSE current_setting('default_toast_compression') END " +
      "AS compression FROM pg_attribute column_meta WHERE attrelid='" + schema + ".result'::regclass AND attname='payload'");
    assert.equal(projection?.active, 0);
    const compression = process.env.FUTEBAS_QA_MATCH_TOAST ?? "pglz";
    assert(compression === "pglz" || compression === "lz4");
    if (projection.compression !== compression) {
      await migrator.query("ALTER TABLE " + schema + ".result ALTER COLUMN payload SET COMPRESSION " + compression);
    }
    startup.schemaFinishedMs = performance.now();
    const rows = [];
    const clock = mode === "official-clock";
    const syntheticClock = mode === "synthetic-clock";
    const syntheticSession = mode === "synthetic-session";
    const task030Clock = mode === "task030-clock";
    const single = clock || syntheticClock || syntheticSession || task030Clock || mode === "official-once";
    const checks = single ? null : await faults();
    const integrated = mode === "pipeline" || mode === "pipeline-world";
    const workerChecks = integrated || mode === "worker-faults" || mode === "witness-faults" ? await workerFaults() : null;
    const wireChecks = mode === "wire-faults" || mode === "witness-faults" ? await wireValidationFaults() : null;
    const aggregateChecks = mode === "aggregate-faults" || mode === "witness-faults" ? await mixedAggregateFaults() : null;
    const witnessChecks = mode === "witness-faults" ? await workerWitnessFaults() : null;
    const authorityChecks = mode === "authority-faults" ? await frozenAuthorityFaults() : null;
    const versionChecks = mode === "version-faults" ? await versionEnvelopeFaults() : null;
    if (mode === "bench") {
      const sizes = (target ?? "0,10,100,500,1000,1663").split(",").map(Number);
      const count = Number(samples ?? 5);
      assert(Number.isInteger(count) && count >= 1);
      for (const size of sizes) {
        assert(Number.isInteger(size) && size >= 0 && size <= 1663);
        for (let sample = 0; sample < count; sample++) {
          const order = sample % 2 ? ["values", "unnest"] as const : ["unnest", "values"] as const;
          const start = 61000 + sample * 1700;
          const first = await bench(size, start, order[0], benchmarkBlockSize);
          const second = await bench(size, start, order[1], benchmarkBlockSize);
          assert.equal(first.digest, second.digest);
          rows.push({ sample, coldFirst: sample === 0, first, second });
          console.info(JSON.stringify({ size, sample, first: first.method, firstMs: first.durableMs,
            second: second.method, secondMs: second.durableMs, bytes: first.bytes, events: first.events, timeline: first.timeline, aggregate: first.aggregate }));
        }
      }
    }
    if (integrated) {
      const sizes = (target ?? "0,10,100,500,1000,1663").split(",").map(Number);
      const count = Number(samples ?? 5);
      const threads = createMatchWorkerPool({ workers: 4, reserveManagerWorker: false, retainSubmittedRoster: true });
      try {
        for (const size of sizes) {
          assert(Number.isInteger(size) && size >= 0 && size <= 1663);
          for (let sample = 0; sample < count; sample++) {
            const order = sample % 2 ? ["values", "unnest"] as const : ["unnest", "values"] as const;
            const start = 61000 + sample * 1700;
            const first = await pipeline(size, start, order[0], threads, mode === "pipeline", benchmarkBlockSize, undefined, false, benchmarkWorldOutput);
            const second = await pipeline(size, start, order[1], threads, mode === "pipeline", benchmarkBlockSize, undefined, false, benchmarkWorldOutput);
            assert.equal(first.digest, second.digest);
            rows.push({ sample, coldFirst: rows.length === 0, first, second });
            console.info(JSON.stringify({ size, sample, first: first.method, firstMs: first.durableMs,
              firstManager: first.managerReadyMs, second: second.method, secondMs: second.durableMs,
              secondManager: second.managerReadyMs, bytes: first.bytes, events: first.events, timeline: first.timeline, aggregate: first.aggregate }));
          }
        }
      } finally {
        await threads.close();
      }
    }
    if (syntheticClock) {
      const matches = Number(target);
      const sample = Number(samples);
      validStress(matches, sample);
      const engine = createMatchWorkerPool({ workers: 4, reserveManagerWorker: false, retainSubmittedRoster: true });
      try {
        await waitForClockClick();
        const result = await pipeline(matches, 61000 + sample * 1700, "values", engine, false, benchmarkBlockSize, undefined, true);
        await publishClockResult(result, "synthetic_stress", true);
      } finally {
        await engine.close();
      }
    }
    if (syntheticWorkers) await runSyntheticSession(syntheticWorkers, firstSynthetic);
    if(task030Clock){
      assert(c20Profile && c20Effects);
      const sample=Number(samples);assert(Number.isSafeInteger(sample)&&sample>=0);
      const candidates=c20Profile.cases.filter(item=>item.sample===sample);assert.equal(candidates.length,1);
      const item=candidates[0]!;
      const engine=createMatchWorkerPool({workers:2,reserveManagerWorker:false,retainSubmittedRoster:true});
      try{
        await waitForClockClick();
        const result=await pipeline(0,61000+sample*1700,"values",engine,false,8,undefined,true,undefined,item.targetDate);
        await publishClockResult(result,"official_read_only",true);
      }finally{await engine.close();}
    }
    let sourceIdentity: unknown;
    if (mode === "official-read" || mode === "official-once" || clock) {
      const manifest = JSON.parse(readFileSync(target!, "utf8")) as {
        accountId: string; saveId: string; worldDate: string; targetDate: string; cluster: string
      };
      const source = new URL(process.env.FUTEBAS_QA_SOURCE_DATABASE_URL!);
      assert.equal(source.hostname, "127.0.0.1");
      assert.equal(source.port, "55458");
      assert.equal(source.pathname, "/gestor_futebol_test");
      assert.equal(source.username, "futebas_app");
      source.searchParams.set("options", "-c default_transaction_read_only=on");
      const readOnly = createPostgresPool(source.toString(), 2);
      let sourceQueries = 0;
      readOnly.on("connect", client => {
        client.query = new Proxy(client.query, {
          apply(target, receiver, args) {
            sourceQueries++;
            return Reflect.apply(target, receiver, args);
          }
        });
      });
      const engine = createMatchWorkerPool({ workers: 2, reserveManagerWorker: false, retainSubmittedRoster: true });
      try {
        await verifyDatabaseIdentity(readOnly, "test", "futebas_app");
        const { rows: [metadata] } = await readOnly.query("SELECT system_identifier::text AS cluster," +
          "current_setting('transaction_read_only') AS read_only,inet_server_port()::text AS port FROM pg_control_system()");
        assert.deepEqual(metadata, { cluster: manifest.cluster, read_only: "on", port: "55458" });
        const { rows: [state] } = await readOnly.query<{ world_date: string; save_revision: string; calendar_revision: number; catalog: string }>(
          "SELECT s.world_date::text,s.revision::text AS save_revision,COALESCE(p.revision,0) AS calendar_revision," +
          "s.catalog_version_sha256 AS catalog FROM saves s LEFT JOIN save_calendar_publications p ON " +
          "(p.account_id,p.save_id)=(s.account_id,s.id) WHERE (s.account_id,s.id)=($1,$2)", [manifest.accountId, manifest.saveId]);
        assert.equal(state?.world_date, manifest.worldDate);
        const scope = { accountId: manifest.accountId, saveId: manifest.saveId };
        const guard = createPostgresMatchDayPreparation(readOnly);
        const request = { scope, date: manifest.targetDate, expectedSaveRevision: BigInt(state.save_revision),
          expectedCalendarRevision: state.calendar_revision };
        if (!single) await assert.rejects(guard.prepare({ ...request, expectedSaveRevision: request.expectedSaveRevision + 1n }),
          { code: "match_day_revision_conflict" });
        const sourceMaterial: OfficialSource = { date: manifest.targetDate, originDate: manifest.worldDate,
          prepare: () => guard.prepare(request), revalidate: day => guard.revalidate(day), queryCount: () => sourceQueries };
        if (single) {
          const sampleIndex = Number(samples ?? 0);
          assert(Number.isSafeInteger(sampleIndex) && sampleIndex >= 0);
          if (clock) await waitForClockClick();
          const result = await pipeline(0, 91000 + sampleIndex * 50, "values", engine, false, 8, sourceMaterial, clock);
          await publishClockResult(result, "official_read_only", clock);
        }
        const repetitions = single ? 0 : Number(samples ?? 5);
        assert(Number.isInteger(repetitions) && repetitions >= 0);
        for (let sample = 0; sample < repetitions; sample++) {
          const order = sample % 2 ? ["values", "unnest"] as const : ["unnest", "values"] as const;
          const first = await pipeline(0, 91000 + sample * 50, order[0], engine, false, 8, sourceMaterial);
          const second = await pipeline(0, 91000 + sample * 50, order[1], engine, false, 8, sourceMaterial);
          assert.equal(first.digest, second.digest);
          assert.equal(first.size, second.size);
          rows.push({ sample, coldFirst: sample === 0, first, second });
        }
        sourceIdentity = { ...metadata, catalog: state.catalog, worldDate: manifest.worldDate, targetDate: manifest.targetDate,
          saveRevision: state.save_revision, calendarRevision: state.calendar_revision };
      } finally {
        await Promise.all([readOnly.end(), engine.close()]);
      }
    }
    const evidence = { identity, sourceIdentity, node: process.version, mode, compression, checks, workerChecks, wireChecks, aggregateChecks, witnessChecks, authorityChecks, versionChecks, rows };
    if (!single && output) writeFileSync(output, JSON.stringify(evidence, null, 2) + "\n");
    else if (!single) console.info(JSON.stringify(evidence, null, 2));
  }
} finally {
  firstSynthetic?.cancel(new Error("Synthetic projection session ended"));
  if (firstSynthetic) await Promise.allSettled([firstSynthetic.result]);
  await syntheticWorkers?.close();
  await Promise.all(owned.map(scope => store.clear(scope)));
  await Promise.all([migrator.end(), c20ReadOnly?.end(), c20Admin?.end()]);
}

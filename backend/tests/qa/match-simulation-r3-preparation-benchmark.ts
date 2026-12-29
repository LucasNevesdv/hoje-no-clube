import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpus } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { simulateMatchBatch, type MatchSimulationJob } from "../../src/modules/match-simulation/application/index.js";
import { MATCH_ENGINE_VERSION, MATCH_PARAMETERS_VERSION, type MatchFixture } from "../../src/modules/match-simulation/domain/index.js";
import { createPostgresMatchInputLoader } from "../../src/modules/match-simulation/infrastructure/postgres-match-inputs.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { qaSeed } from "../fixtures/match-simulation-qa-fixture.js";
import { readWorldCorpus } from "../fixtures/match-simulation-qa-world-corpus.js";

const [reference, profiles, port, cluster, saveId, scopeMode = "sample", batchSizes = "1,100,500,1000,1663", repetitions = "3"] = process.argv.slice(2);
assert(reference && profiles && port && cluster && saveId);
assert(port !== "5432" && (scopeMode === "sample" || scopeMode === "all"));
const sizes = batchSizes.split(",").map(Number);
const trials = Number(repetitions);
assert(sizes.every(size => Number.isInteger(size) && size > 0 && size <= 1663));
assert(Number.isInteger(trials) && trials > 0 && trials <= 20);
const corpus = readWorldCorpus(profiles);
const settings = readTestDatabaseSettings();
for (const url of [settings.runtimeUrl, settings.migratorUrl]) assert.equal(new URL(url).host, "127.0.0.1:" + port);
const admin = createPostgresPool(settings.migratorUrl, 1);
const pool = createPostgresPool(settings.runtimeUrl, 1);
const fromReference = <Source>(path: string): Promise<Source> =>
  import(pathToFileURL(resolve(reference, "backend/src/modules", path)).href) as Promise<Source>;

const { loadTacticsMatchInput } = await fromReference<typeof import("../../src/modules/match-simulation/application/index.js")>(
  "match-simulation/application/load-tactics-match-input.ts");
const { PostgresTransaction } = await fromReference<typeof import("../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js")>(
  "save-context/infrastructure/postgres/postgres-transaction.ts");
const { PostgresWorldStateReader } = await fromReference<typeof import("../../src/modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.js")>(
  "world-initialization/infrastructure/postgres/postgres-world-state-reader.ts");
const { PostgresTacticsStore } = await fromReference<typeof import("../../src/modules/tactics/infrastructure/postgres-tactics-store.js")>(
  "tactics/infrastructure/postgres-tactics-store.ts");

async function measure<Output>(operation: () => Output | Promise<Output>) {
  const before = process.memoryUsage();
  const cpuBefore = process.cpuUsage();
  const start = performance.now();
  const output = await operation();
  const wallMs = performance.now() - start;
  const { user, system } = process.cpuUsage(cpuBefore);
  const after = process.memoryUsage();
  return { output, stats: { wallMs, cpuMs: (user + system) / 1000,
    rssBefore: before.rss, rssAfter: after.rss, heapBefore: before.heapUsed, heapAfter: after.heapUsed } };
}

try {
  await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
  await verifyDatabaseIdentity(pool, "test", "futebas_app");
  const { rows: [identity] } = await admin.query("SELECT system_identifier::text AS id FROM pg_control_system()");
  assert.equal(identity?.id, cluster);
  const { rows: [save] } = await pool.query<{ account_id: string; date: string; storage_model: string }>(
    `SELECT s.account_id,w.world_date::text AS date,w.storage_model FROM saves s
     JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
     WHERE s.id=$1 AND s.catalog_version_sha256=$2 AND s.lifecycle_state='ready'`, [saveId, corpus.catalog]);
  assert(save);
  assert.equal(save.date, corpus.date);
  const context = { accountId: save.account_id, saveId };
  const clubIds = scopeMode === "all" ? (await pool.query<{ id: string }>(
    "SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id", [corpus.catalog])).rows.map(row => row.id)
    : corpus.teams.map(team => team.clubId);
  assert.equal(new Set(clubIds).size, clubIds.length);
  assert.equal(clubIds.length % 2, 0);
  const pairCount = clubIds.length / 2;
  const load = createPostgresMatchInputLoader(pool);

  async function loadOriginal(fixtures: MatchFixture[]) {
    const db = await pool.connect();
    try {
      await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const transaction = Object.assign(new PostgresTransaction(db), {
        world: new PostgresWorldStateReader(db), tactics: new PostgresTacticsStore(db)
      });
      const result = [];
      for (const fixture of fixtures) result.push(await loadTacticsMatchInput(transaction, context, fixture));
      await db.query("COMMIT");
      return result;
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally { db.release(); }
  }

  const report = [];
  for (const size of sizes) {
    const fixtures = Array.from({ length: size }, (_, i): MatchFixture => {
      const pair = (i % pairCount) * 2;
      return { matchId: "qa-r3-prep-" + i, homeClubId: clubIds[pair]!, awayClubId: clubIds[pair + 1]!,
        date: save.date, competitionId: "qa-r3-prep", editionId: "qa-r3-prep-edition", phaseId: "qa",
        venue: i % 2 === 0 ? "home" : "neutral", rules: { kind: "league" } };
    });
    const row = [];
    for (let n = 0; n < trials; n++) {
      const original = n % 2 === 0 ? await measure(() => loadOriginal(fixtures)) : undefined;
      const grouped = await measure(() => load(context, fixtures));
      const reference = original ?? await measure(() => loadOriginal(fixtures));
      assert.deepEqual(grouped.output, reference.output);
      const jobs = fixtures.flatMap<MatchSimulationJob>((fixture, i) => {
        const teams = grouped.output[i]!;
        if ([teams.home, teams.away].some(team => team.starters.length !== 11 || team.starters.some(slot => !slot.occurrenceId))) return [];
        return [{ seedHex: qaSeed(i), input: { ...teams, fixture, attemptId: fixture.matchId,
          engineVersion: MATCH_ENGINE_VERSION, parametersVersion: MATCH_PARAMETERS_VERSION } }];
      });
      assert(scopeMode !== "sample" || jobs.length === size);
      const motor = await measure(() => {
        let matches = 0;
        for (const value of simulateMatchBatch(jobs, { includeTimeline: "compact" })) {
          assert(value.compactTimeline.events.length > 0);
          matches++;
        }
        return matches;
      });
      assert.equal(motor.output, jobs.length);
      row.push({ run: n + 1, baseline: reference.stats, grouped: grouped.stats, motor: motor.stats,
        combinedMs: grouped.stats.wallMs + motor.stats.wallMs, simulated: motor.output });
    }
    const digest = createHash("sha256").update(JSON.stringify(fixtures)).digest("hex");
    report.push({ size, clubCount: new Set(fixtures.flatMap(f => [f.homeClubId, f.awayClubId])).size, digest, exactTeams: true, samples: row });
  }
  console.log(JSON.stringify({ catalog: corpus.catalog, date: save.date, storage: save.storage_model, scopeMode,
    cpu: cpus()[0]?.model.trim(), node: process.version, report }, null, 2));
} finally {
  await Promise.all([admin.end(), pool.end()]);
}

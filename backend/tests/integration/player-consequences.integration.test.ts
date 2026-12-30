import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isOwnedJson } from "../../src/shared/owned-json.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { createBackendComposition } from "../../src/shared/composition.js";
import { PostgresPlayerConsequenceStore } from "../../src/modules/player-health/infrastructure/postgres-player-consequences.js";
import { buildPlayerConsequences, noPhysiotherapy, preparePlayerConsequences, type PhysiotherapyPort, type PlayerConsequenceBatch } from "../../src/modules/player-health/application/player-consequences.js";
import { addHealthDays, applyHealthExposure, recoverHealth, type PhysiotherapyInterval } from "../../src/modules/player-health/domain/model.js";
import { PostgresWorldStateReader, useMatchRosterCandidates } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import { fromPreparedRoster } from "../../src/modules/player-health/application/consequence-snapshot.js";
import { PostgresSaveRecovery } from "../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import type { SaveContext } from "../../src/modules/save-context/domain/model.js";
import type { PostgresQueryExecutor } from "../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js";
import { prepareMatchQaCatalog, qaAwayClub } from "../fixtures/match-simulation-qa-catalog.js";
import { tacticsClub } from "../fixtures/catalog/tactics-fixture.js";
import { qaMatch, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";
import { simulateMatchBatch } from "../../src/modules/match-simulation/application/match-execution.js";
import type { MatchInput } from "../../src/modules/match-simulation/domain/model.js";
import { createPostgresMatchInputLoader } from "../../src/modules/match-simulation/infrastructure/postgres-match-inputs.js";
import { alignmentDefinition } from "../fixtures/catalog/alignment-definition.js";

const child = promisify(execFile);
let admin: Pool, runtime: Pool, composition: ReturnType<typeof createBackendComposition>;
const scopes: SaveContext[] = [];
const accountIds: string[] = [];
async function transaction<T>(run: (store: PostgresPlayerConsequenceStore, tx: PostgresQueryExecutor) => Promise<T>): Promise<T> {
  const client = await runtime.connect();
  try {
    await client.query("BEGIN");
    const value = await run(new PostgresPlayerConsequenceStore(client), client);
    await client.query("COMMIT");
    return value;
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
}
async function revision(scope: SaveContext): Promise<bigint> {
  const row = await runtime.query<{ revision: string }>("SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2", [scope.accountId, scope.saveId]);
  return BigInt(row.rows[0]!.revision);
}
async function counts(scope: SaveContext) {
  const result = await admin.query(`SELECT revision::text,world_date::text,
    (SELECT count(*)::int FROM save_player_health WHERE account_id=$1 AND save_id=$2) health,
    (SELECT count(*)::int FROM save_player_discipline WHERE account_id=$1 AND save_id=$2) discipline,
    (SELECT count(*)::int FROM save_player_effect_batches WHERE account_id=$1 AND save_id=$2) batches,
    (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) receipts,
    (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) events,
    (SELECT count(*)::int FROM event_outbox WHERE account_id=$1 AND save_id=$2) outbox,
    (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) finance
    FROM saves WHERE account_id=$1 AND id=$2`, [scope.accountId, scope.saveId]);
  return result.rows[0];
}
beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  admin = createPostgresPool(settings.migratorUrl, 2); runtime = createPostgresPool(settings.runtimeUrl, 3);
  await verifyDatabaseIdentity(admin, "test", "futebas_migrator"); await verifyDatabaseIdentity(runtime, "test", "futebas_app");
  await runMigrations(admin, "test", "backend/migrations");
  const hash = await prepareMatchQaCatalog(admin);
  composition = createBackendComposition("test");
  for (const model of [1, 2]) {
    const accountId = randomUUID(); accountIds.push(accountId);
    await admin.query("INSERT INTO accounts(id) VALUES($1)", [accountId]);
    const created = await composition.savesApplication.create(accountId, randomUUID(), { managerName: "QA TASK030", catalogVersion: hash, clubId: tacticsClub, slotNumber: 1 });
    const saveId = created.save.id;
    if (model === 1) await admin.query("UPDATE saves SET world_model=1 WHERE id=$1 AND account_id=$2", [saveId, accountId]);
    await child(process.execPath, ["--import", "tsx", "backend/src/workers/main.ts", "--target=test", `--save-id=${saveId}`, "--once"], { windowsHide: true, timeout: 30000 });
    scopes.push({ accountId, saveId });
  }
}, 60000);
afterAll(async () => {
  if (admin && accountIds.length) {
    await admin.query("DELETE FROM save_recovery_copies WHERE source_account_id=ANY($1::uuid[])", [accountIds]);
    await admin.query("DELETE FROM accounts WHERE id=ANY($1::uuid[])", [accountIds]);
  }
  await Promise.all([composition?.close(), admin?.end(), runtime?.end()]);
});

describe.each([0, 1])("TASK030 persisted consequences storage model %i", modelIndex => {
  async function prepare(label: string): Promise<{ scope: SaveContext; batch: PlayerConsequenceBatch }> {
    const scope = scopes[modelIndex]!;
    const players = await composition.worldStateReader.getRoster(scope, tacticsClub);
    const player = players.players[0]!;
    const snapshot = await new PostgresPlayerConsequenceStore(runtime).readMany(scope, { personIds: [player.personId], clubIds: [tacticsClub, qaAwayClub] });
    const before = snapshot.health.get(player.personId)!;
    const fixture = { ...qaMatch(qaTeam(tacticsClub), qaTeam(qaAwayClub)).fixture, matchId: label, date: players.worldDate };
    const health = applyHealthExposure(before, fixture.date, { minutes: 35, endurance: 70, intensityBps: 10000, position: "CM" });
    return { scope, batch: { commandId: randomUUID(), idempotencyKey: randomUUID(), expectedSaveRevision: await revision(scope), attemptId: label,
      engineVersion: 4, parametersVersion: 4, fixture, health: [{ expectedRevision: before.revision, state: health }], discipline: [] } };
  }
  it("commits once in concurrent sessions, replays after later revision and rejects divergent origin", async () => {
    const { scope, batch } = await prepare("concurrent");
    const before = await counts(scope);
    const results = await Promise.all([transaction(store => store.applyBatch(scope, batch)), transaction(store => store.applyBatch(scope, batch))]);
    expect(results.map(result => result.replayed).sort()).toEqual([false, true]);
    const after = await counts(scope);
    expect(after.health).toBe(1); expect(after.batches).toBe(before.batches + 1);
    expect(after.events).toBe(before.events + 1); expect(after.outbox).toBe(before.outbox + 1);
    expect(after.finance).toBe(before.finance); expect(after.world_date).toBe(before.world_date);
    const next = await prepare("later-match"); await transaction(store => store.applyBatch(scope, next.batch));
    const projected = (await composition.worldStateReader.getRoster(scope, tacticsClub)).players.find(player => player.personId === batch.health[0]!.state.personId)!;
    expect(projected.initialState).toMatchObject({ healthSource: "persisted", condicao_fisica: next.batch.health[0]!.state.conditionBps / 100 });
    expect((await transaction(store => store.applyBatch(scope, batch))).revision).toBe(batch.expectedSaveRevision + 1n);
    const stable = await counts(scope);
    await expect(transaction(store => store.applyBatch(scope, { ...batch, attemptId: "divergent" }))).rejects.toMatchObject({ code: "player_effects_idempotency_conflict" });
    await expect(transaction(store => store.applyBatch(scope, { ...batch, idempotencyKey: randomUUID(), attemptId: "divergent" }))).rejects.toMatchObject({ code: "player_effects_payload_conflict" });
    expect(await counts(scope)).toEqual(stable);
  });
  it("rolls back every health/receipt/event change after an injected mid-write failure", async () => {
    const { scope, batch } = await prepare("rollback"); const before = await counts(scope);
    await expect(transaction(async (_store, tx) => {
      const failing: PostgresQueryExecutor = { query: async (sql, values) => {
        if (sql.includes("INSERT INTO save_player_discipline")) throw new Error("injected-domain-write-failure");
        return tx.query(sql, values);
      } };
      return new PostgresPlayerConsequenceStore(failing).applyBatch(scope, batch);
    })).rejects.toThrow("injected-domain-write-failure");
    expect(await counts(scope)).toEqual(before);
  });
  it("rejects another account and stale save/entity revision without writes", async () => {
    const { scope, batch } = await prepare("isolation"); const before = await counts(scope);
    const foreign = { ...scope, accountId: scopes[1 - modelIndex]!.accountId };
    await expect(transaction(store => store.applyBatch(foreign, batch))).rejects.toMatchObject({ code: "player_effects_save_not_found" });
    await expect(new PostgresPlayerConsequenceStore(runtime).readMany(foreign, { personIds: [] })).rejects.toMatchObject({ code: "player_effects_save_not_found" });
    await expect(transaction(store => store.applyBatch(scope, { ...batch, expectedSaveRevision: batch.expectedSaveRevision - 1n }))).rejects.toMatchObject({ code: "player_effects_save_revision_conflict" });
    expect(await counts(scope)).toEqual(before);
  });
  it("folds D01 and consumes existing suspension without a player on the match sheet", async () => {
    const { scope, batch } = await prepare("discipline-base");
    const roster = await composition.worldStateReader.getRoster(scope, tacticsClub); const player = roster.players[1]!;
    const store = new PostgresPlayerConsequenceStore(runtime);
    for (let i = 0; i < 4; i++) {
      const snapshot = await store.readMany(scope, { personIds: [], clubIds: [tacticsClub, qaAwayClub], competitionId: batch.fixture.competitionId, editionId: batch.fixture.editionId });
      const fixture = { ...batch.fixture, matchId: `discipline-${i}` };
      const changes = buildPlayerConsequences(snapshot, fixture, [], i < 3 ? [{ side: "home", playerId: player.occurrenceId, card: "yellow" }] : [], true);
      const expectedSaveRevision = await revision(scope);
      await transaction(store => store.applyBatch(scope, { ...batch, ...changes, commandId: randomUUID(), idempotencyKey: randomUUID(), expectedSaveRevision, fixture }));
      const persisted = await store.readMany(scope, { personIds: [], occurrenceIds: [player.occurrenceId], competitionId: fixture.competitionId, editionId: fixture.editionId });
      expect(persisted.discipline[0]).toMatchObject({ yellowBalance: i < 2 ? i + 1 : 0, remainingMatches: i === 2 ? 1 : 0 });
    }
  });
  it("exports and loads physical states and per-match idempotency together", async () => {
    const scope = scopes[modelIndex]!, recovery = new PostgresSaveRecovery(admin), destination = `task030-${randomUUID()}`;
    const report = await recovery.copy(scope.saveId, destination); expect(report.usable).toBe(true);
    const loaded = await recovery.loadCopy(destination);
    expect(loaded.tables.save_player_health!.length).toBeGreaterThan(0);
    expect(loaded.tables.save_player_effect_batches!.length).toBeGreaterThan(0);
  });
  it("applies 128 ordered matches with one save revision and a fixed number of SQL round trips", async () => {
    const { scope, batch } = await prepare("bulk-origin");
    const personId = batch.health[0]!.state.personId;
    const snapshot = await new PostgresPlayerConsequenceStore(runtime).readMany(scope, { personIds: [personId] });
    let current = snapshot.health.get(personId)!;
    const matches = Array.from({ length: 128 }, (_, i) => {
      const expectedRevision = current.revision;
      current = applyHealthExposure(current, batch.fixture.date, { minutes: 1, endurance: 70, intensityBps: 10000, position: "CM" });
      return { attemptId: `bulk-${i}`, engineVersion: 4, parametersVersion: 4, fixture: { ...batch.fixture, matchId: `bulk-${i}` },
        health: [{ expectedRevision, state: current }], discipline: [] };
    });
    const before = await counts(scope); let calls = 0, singleCalls = 0;
    await expect(transaction(async (_store, tx) => {
      const store = new PostgresPlayerConsequenceStore({ query: (sql, values) => { singleCalls++; return tx.query(sql, values); } });
      await store.applyMany(scope, { commandId: randomUUID(), idempotencyKey: randomUUID(), expectedSaveRevision: batch.expectedSaveRevision, matches: [matches[0]!] });
      throw new Error("single-query-budget-probe-rollback");
    })).rejects.toThrow("single-query-budget-probe-rollback");
    expect(await counts(scope)).toEqual(before);
    const queries: string[] = [], writes: { sql: string; value: string }[] = [];
    const result = await transaction(async (_store, tx) => new PostgresPlayerConsequenceStore({ query: (sql, values) => {
      calls++; queries.push(sql);
      if (sql.includes("INSERT INTO save_player_effect_batches") || sql.includes("INSERT INTO events")) writes.push({ sql, value: String(values![4]) });
      return tx.query(sql, values);
    } })
      .applyMany(scope, { commandId: randomUUID(), idempotencyKey: randomUUID(), expectedSaveRevision: batch.expectedSaveRevision, matches }));
    // Contract membership reuses the existing batched world reader: six/seven fixed reads, not one per match.
    expect(result.revision).toBe(batch.expectedSaveRevision + 1n); expect(calls).toBe(modelIndex === 0 ? 18 : 19); expect(calls).toBe(singleCalls);
    expect(queries.some(sql => sql.startsWith('SELECT wanted."competitionId"'))).toBe(false);
    const origins = JSON.parse(writes.find(item => item.sql.includes("INSERT INTO save_player_effect_batches"))!.value);
    const eventWire = writes.find(item => item.sql.includes("INSERT INTO events"))!.value;
    const events = JSON.parse(eventWire);
    expect(events).toEqual(origins.map((item: Record<string, unknown>) => ({ competitionId: item.competitionId, editionId: item.editionId,
      matchId: item.matchId, attemptId: item.attemptId, payloadHash: item.payloadHash, eventId: item.eventId, eventIndex: item.eventIndex, date: item.date })));
    expect(Buffer.byteLength(eventWire)).toBeLessThan(Buffer.byteLength(JSON.stringify(origins)));
    expect(origins.map((item: { payload: unknown }) => item.payload)).toEqual(matches);
    const persistedEvents = await runtime.query<{ event_index: number; event_id: string; command_id: string; correlation_id: string; payload: unknown; schema_version: number; outbox: string }>(`SELECT e.event_index,e.event_id,e.command_id,e.correlation_id,e.payload,e.schema_version,o.event_id AS outbox
      FROM events e JOIN event_outbox o ON o.event_id=e.event_id AND o.account_id=e.account_id AND o.save_id=e.save_id
      WHERE e.account_id=$1 AND e.save_id=$2 AND e.event_type='player-consequences.applied' AND e.aggregate_revision=$3 ORDER BY e.event_index`,
      [scope.accountId, scope.saveId, result.revision.toString()]);
    expect(persistedEvents.rows).toEqual(events.map((item: typeof origins[number]) => ({ event_index: item.eventIndex, event_id: item.eventId,
      command_id: persistedEvents.rows[0]!.command_id, correlation_id: persistedEvents.rows[0]!.command_id, schema_version: 1, outbox: item.eventId,
      payload: { competitionId: item.competitionId, editionId: item.editionId, matchId: item.matchId, attemptId: item.attemptId, payloadHash: item.payloadHash } })));
    const after = await counts(scope); expect(after.batches).toBe(before.batches + 128); expect(after.receipts).toBe(before.receipts + 1);
    expect(after.events).toBe(before.events + 128); expect(after.outbox).toBe(before.outbox + 128);
    const persisted = await new PostgresPlayerConsequenceStore(runtime).readMany(scope, { personIds: [personId] });
    expect(persisted.health.get(personId)).toEqual(current);
  });
  it("consumes dated physiotherapy from PostgreSQL QA data, with explicit neutral absence", async () => {
    const { scope, batch } = await prepare("physiotherapy-base"), personId = batch.health[0]!.state.personId;
    const member = await runtime.query<{ occurrence_id: string }>("SELECT occurrence_id FROM save_effective_player_identities WHERE account_id=$1 AND save_id=$2 AND person_id=$3 AND club_id=$4 LIMIT 1", [scope.accountId, scope.saveId, personId, tacticsClub]);
    const occurrenceId = member.rows[0]!.occurrence_id, client = await runtime.connect();
    try {
      await client.query("BEGIN");
      await client.query("CREATE TEMP TABLE task030_physiotherapy(account_id uuid,save_id uuid,person_id uuid,starts_on date,ends_on date,quality_bps integer) ON COMMIT PRESERVE ROWS");
      await client.query("INSERT INTO task030_physiotherapy VALUES($1,$2,$3,$4,$5,10000)", [scope.accountId, scope.saveId, personId, batch.fixture.date, addHealthDays(batch.fixture.date, 3)]);
      await client.query("COMMIT");
      // Read the committed QA rows in another transaction, never an invented production employee.
      await client.query("BEGIN");
      const store = new PostgresPlayerConsequenceStore(client);
      const injury = { injuryId: "qa-physio", startedOn: batch.fixture.date, diagnosis: "muscle_strain" as const, severity: "moderate" as const,
        forecastReturnOn: addHealthDays(batch.fixture.date, 4), recoveryUnitsRemaining: 4000, lastProgressOn: batch.fixture.date };
      await store.applyBatch(scope, { ...batch, health: [{ ...batch.health[0]!, state: { ...batch.health[0]!.state, injury } }] });
      const port: PhysiotherapyPort = { async readIntervals(context, personIds, from, until) {
        const rows = await client.query<{ person_id: string; from: string; until: string; qualityBps: number }>(`SELECT person_id::text,starts_on::text AS "from",ends_on::text AS "until",quality_bps AS "qualityBps"
          FROM task030_physiotherapy WHERE account_id=$1 AND save_id=$2 AND person_id=ANY($3::uuid[]) AND starts_on<$5::date AND ends_on>$4::date`,
        [context.accountId, context.saveId, personIds, from, until]);
        const grouped = new Map<string, PhysiotherapyInterval[]>();
        for (const row of rows.rows) { const list = grouped.get(row.person_id) ?? []; list.push(row); grouped.set(row.person_id, list); }
        return grouped;
      } };
      const fixture = { ...batch.fixture, matchId: "after-recovery", date: addHealthDays(batch.fixture.date, 3) };
      const effects = [{ side: "home" as const, occurrenceId, personId, minutes: 1, participationSeconds: 60,
        exposure: { minutes: 1, endurance: 70, intensityBps: 10000, position: "CM" } }];
      await expect(preparePlayerConsequences(store, noPhysiotherapy, scope, fixture, effects, [], true)).rejects.toThrow("health_injured_participant");
      const recovered = await preparePlayerConsequences(store, port, scope, fixture, effects, [], true);
      expect(recovered.health[0]!.state.injury).toBeNull();
      // A later sporting projection must retain raw canonical recovery intervals for the same persisted staff port.
      await client.query("UPDATE saves SET world_date=$3 WHERE account_id=$1 AND id=$2", [scope.accountId, scope.saveId, fixture.date]);
      await client.query("UPDATE save_worlds SET world_date=$3 WHERE account_id=$1 AND save_id=$2", [scope.accountId, scope.saveId, fixture.date]);
      const prepared = await new PostgresWorldStateReader(client).getMatchPreparationData(scope, [tacticsClub, qaAwayClub]);
      const converted = fromPreparedRoster(prepared);
      const current = await store.readMany(scope, { personIds: [], clubIds: [tacticsClub, qaAwayClub] });
      expect(converted.health.size).toBe(current.health.size);
      for (const [id, state] of current.health) expect(converted.health.get(id), id).toEqual(state);
      expect(converted.memberships).toEqual(current.memberships);
      expect(converted.origin).toEqual(current.origin);
      expect([...converted.discipline].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))))
        .toEqual([...current.discipline].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
      expect(converted.health.get(personId)!.assessedOn).toBe(batch.fixture.date);
      const preparedStore = { readMany: async () => converted, applyBatch: store.applyBatch.bind(store), applyMany: store.applyMany.bind(store) };
      expect(await preparePlayerConsequences(preparedStore, port, scope, fixture, effects, [], true)).toEqual(recovered);
      await expect(preparePlayerConsequences(preparedStore, noPhysiotherapy, scope, fixture, effects, [], true)).rejects.toThrow("health_injured_participant");
      await client.query("ROLLBACK");
    } finally {
      await client.query("ROLLBACK"); await client.query("DROP TABLE IF EXISTS task030_physiotherapy"); client.release();
    }
  });
  it("isolates identical match and edition labels by competition", async () => {
    const first = await prepare("same-label-different-competition");
    await transaction(store => store.applyBatch(first.scope, first.batch));
    const second = await prepare("same-label-different-competition");
    await transaction(store => store.applyBatch(second.scope, { ...second.batch, fixture: { ...second.batch.fixture, competitionId: "independent-cup" } }));
    const rows = await runtime.query<{ competition_id: string }>("SELECT competition_id FROM save_player_effect_batches WHERE account_id=$1 AND save_id=$2 AND match_id=$3 ORDER BY competition_id",
      [first.scope.accountId, first.scope.saveId, first.batch.fixture.matchId]);
    expect(rows.rows.map(row => row.competition_id)).toEqual(["independent-cup", first.batch.fixture.competitionId].sort());
  });
  it("rejects incomplete/unknown SQL states and protects immutable runtime origins", async () => {
    const { scope, batch } = await prepare("strict-state-check");
    const state = (await new PostgresPlayerConsequenceStore(runtime).readMany(scope, { personIds: [batch.health[0]!.state.personId] })).health.get(batch.health[0]!.state.personId)!;
    const { injury, ...missingInjury } = state; expect(injury).toBeNull();
    const before = await counts(scope);
    for (const malformed of [{}, { ...state, conditionBps: null }, { ...state, schemaVersion: 2 }, missingInjury,
      { ...state, loadBuckets: [{ date: state.assessedOn, load: 1.5 }] }]) {
      await expect(transaction(async (_store, tx) => tx.query("UPDATE save_player_health SET state=$3::jsonb WHERE account_id=$1 AND save_id=$2 AND person_id=$4",
        [scope.accountId, scope.saveId, JSON.stringify(malformed), state.personId]))).rejects.toMatchObject({ code: "23514" });
    }
    await expect(transaction(async (_store, tx) => tx.query("DELETE FROM save_player_effect_batches WHERE account_id=$1 AND save_id=$2", [scope.accountId, scope.saveId])))
      .rejects.toMatchObject({ code: "42501" });
    expect(await counts(scope)).toEqual(before);
  });
  it("preserves the frozen 0090 health validator for boundary, malformed and persisted states", async () => {
    const client = await runtime.connect();
    try {
      await client.query("BEGIN");
      const migration = await readFile("backend/migrations/0090_strict_player_consequences.sql", "utf8");
      const reference = migration.slice(migration.indexOf("CREATE FUNCTION valid_player_health_state"), migration.indexOf("CREATE FUNCTION valid_player_discipline_state"))
        .replace("CREATE FUNCTION valid_player_health_state", "CREATE FUNCTION pg_temp.task030_health_reference");
      await client.query(reference);
      const good = { schemaVersion: 1, personId: randomUUID(), conditionBps: 10000, assessedOn: "2028-02-29", loadBuckets: [], injury: null, revision: 1 };
      const injury = { injuryId: "injury", startedOn: "2028-02-28", diagnosis: "muscle_strain", severity: "moderate", forecastReturnOn: "2028-03-01", recoveryUnitsRemaining: 1, lastProgressOn: good.assessedOn };
      const corpus: unknown[] = [null, [], "bad", {}, good, { ...good, injury }, { ...good, revision: 2147483647, conditionBps: 0 },
        { ...good, loadBuckets: [{ date: good.assessedOn, load: 0 }, { date: "2028-02-28", load: 100000 }] },
        { ...good, injury: { ...injury, recoveryUnitsRemaining: 3650000 } }];
      const malformed: unknown[] = [null, [], {}, "1", true, -1, 0.5];
      for (const key of Object.keys(good)) {
        const missing: Record<string, unknown> = { ...good }; delete missing[key]; corpus.push(missing);
        for (const value of malformed) corpus.push({ ...good, [key]: value });
      }
      for (const key of Object.keys(injury)) {
        const missing: Record<string, unknown> = { ...injury }; delete missing[key]; corpus.push({ ...good, injury: missing });
        for (const value of malformed) corpus.push({ ...good, injury: { ...injury, [key]: value } });
      }
      for (const value of [-1, 0, 0.1, 1, 10000, 10001, 2147483647, 2147483648, 1e100]) {
        corpus.push({ ...good, conditionBps: value }, { ...good, revision: value }, { ...good, injury: { ...injury, recoveryUnitsRemaining: value } });
      }
      for (const date of ["0000-01-01", "1900-02-29", "2000-02-29", "2100-02-29", "9999-12-31", "9999-99-99", "2028-02-30", "2028-2-29", "infinity", "bad"])
        corpus.push({ ...good, assessedOn: date }, { ...good, loadBuckets: [{ date, load: 1 }] }, { ...good, injury: { ...injury, forecastReturnOn: date } });
      for (const load of [...malformed, 100000, 100001, 1e100]) corpus.push({ ...good, loadBuckets: [{ date: good.assessedOn, load }] });
      corpus.push({ ...good, loadBuckets: [{ date: good.assessedOn, load: 1 }, { date: good.assessedOn, load: 2 }] },
        { ...good, loadBuckets: [{ date: "2028-03-01", load: 1 }] });
      const results = await client.query<{ old: boolean; next: boolean }>(`SELECT pg_temp.task030_health_reference(s) AS old,public.valid_player_health_state(s) AS next
        FROM jsonb_array_elements($1::jsonb) s`, [JSON.stringify(corpus)]);
      for (const [index, result] of results.rows.entries()) expect(result.next, JSON.stringify(corpus[index])).toBe(result.old);
      expect(results.rows[4]!.next).toBe(true); expect(results.rows[5]!.next).toBe(true);
      expect(results.rows[6]!.next).toBe(true); expect(results.rows[7]!.next).toBe(true); expect(results.rows[8]!.next).toBe(true);
      const sqlNull = await client.query("SELECT pg_temp.task030_health_reference(NULL) AS old,public.valid_player_health_state(NULL) AS next");
      expect(sqlNull.rows).toEqual([{ old: false, next: false }]);
      const actual = await client.query(`SELECT count(*) FILTER(WHERE pg_temp.task030_health_reference(state) IS DISTINCT FROM public.valid_player_health_state(state))::int AS mismatches
        FROM save_player_health WHERE account_id=$1 AND save_id=$2`, [scopes[modelIndex]!.accountId, scopes[modelIndex]!.saveId]);
      expect(actual.rows[0]!.mismatches).toBe(0);
      const config = await client.query("SELECT proconfig FROM pg_proc WHERE oid='public.valid_player_health_state(jsonb)'::regprocedure");
      expect(config.rows[0]!.proconfig).toContain("search_path=pg_catalog");
    } finally { await client.query("ROLLBACK"); client.release(); }
  });
  it("preserves legacy injury through a forecast and serves its legacy suspension outside the sheet", async () => {
    const { scope, batch } = await prepare("legacy-suspension-service");
    const roster = await composition.worldStateReader.getRoster(scope, tacticsClub), player = roster.players[2]!;
    const prior = modelIndex === 0
      ? await admin.query<{ data: unknown }>("SELECT base_state->'initialState' AS data FROM save_world_players WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId])
      : await admin.query<{ data: unknown }>("SELECT state_overrides AS data FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId]);
    const legacy = { lesionado: true, injuryUntil: addHealthDays(batch.fixture.date, -1), condicao_fisica: 80,
      suspensions: [{ competitionId: "legacy-league", editionId: "legacy-edition", remainingMatches: 1, effectiveFrom: batch.fixture.date }] };
    try {
      if (modelIndex === 0) await admin.query("UPDATE save_world_players SET base_state=jsonb_set(base_state,'{initialState}',$4::jsonb) WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(legacy)]);
      else await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4::jsonb)
        ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=EXCLUDED.state_overrides`, [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify({ initialState: legacy })]);
      const fixture = { ...batch.fixture, competitionId: "legacy-league", editionId: "legacy-edition" };
      const snapshot = await new PostgresPlayerConsequenceStore(runtime).readMany(scope, { personIds: [], clubIds: [tacticsClub, qaAwayClub], competitionId: fixture.competitionId, editionId: fixture.editionId });
      const changes = buildPlayerConsequences(snapshot, fixture, [], [], true);
      expect(changes.discipline).toHaveLength(1); expect(changes.discipline[0]!.state.remainingMatches).toBe(0);
      await transaction(store => store.applyBatch(scope, { ...batch, ...changes, fixture }));
      const after = (await composition.worldStateReader.getRoster(scope, tacticsClub)).players.find(item => item.occurrenceId === player.occurrenceId)!;
      expect(after.initialState).toMatchObject({ lesionado: true, legacyLesionado: true,
        suspensions: [{ competitionId: "legacy-league", editionId: "legacy-edition", remainingMatches: 0 }] });
    } finally {
      if (modelIndex === 0) await admin.query("UPDATE save_world_players SET base_state=jsonb_set(base_state,'{initialState}',$4::jsonb) WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(prior.rows[0]!.data)]);
      else if (!prior.rows.length) await admin.query("DELETE FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId]);
      else await admin.query("UPDATE save_world_player_overrides SET state_overrides=$4::jsonb WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(prior.rows[0]!.data)]);
    }
  });
  it("persists no partial consequence when the natural minimum-player diagnostic interrupts calculation", async () => {
    const { scope, batch } = await prepare("diagnostic-must-not-apply"); const before = await counts(scope);
    const input: MatchInput = { ...qaMatch(qaTeam("a", 70, "4-3-3", 15), qaTeam("b", 70, "4-3-3", 15), "neutral"), engineVersion: 4, parametersVersion: 4 };
    let computed = 0, applied = 0;
    await expect(transaction(async store => {
      for (const result of simulateMatchBatch([
        { input: { ...input, attemptId: "completed-before-diagnostic" }, seedHex: "1".repeat(32) },
        { input, seedHex: "f98ddd00352c9706a90f44c4a866f918" }
      ], { includeTimeline: false })) { expect(result.regulation).toBeDefined(); computed++; }
      // TASK032 owns official publication; this isolated application boundary only accepts a completed calculation.
      applied++;
      return store.applyBatch(scope, batch);
    })).rejects.toMatchObject({ code: "match_abandonment_rule_missing" });
    expect(computed).toBe(1); expect(applied).toBe(0);
    expect(await counts(scope)).toEqual(before);
  });
  it("binds replay aliases atomically and rejects reusing the successful alias for different content", async () => {
    const { scope, batch } = await prepare("alias-origin");
    const original = await transaction(store => store.applyBatch(scope, batch));
    const alias = { ...batch, commandId: randomUUID(), idempotencyKey: randomUUID() };
    const before = await counts(scope);
    const repeated = await Promise.all([transaction(store => store.applyBatch(scope, alias)), transaction(store => store.applyBatch(scope, alias))]);
    expect(repeated).toEqual([{ ...original, replayed: true }, { ...original, replayed: true }]);
    const after = await counts(scope);
    expect(after).toEqual({ ...before, receipts: before.receipts + 1 });
    await expect(transaction(store => store.applyBatch(scope, { ...alias, expectedSaveRevision: original.revision, fixture: { ...alias.fixture, matchId: "alias-different-match" } })))
      .rejects.toMatchObject({ code: "player_effects_idempotency_conflict" });
    expect(await counts(scope)).toEqual(after);
    const origin = await runtime.query<{ command_id: string }>("SELECT command_id FROM save_player_effect_batches WHERE account_id=$1 AND save_id=$2 AND competition_id=$3 AND edition_id=$4 AND match_id=$5",
      [scope.accountId, scope.saveId, batch.fixture.competitionId, batch.fixture.editionId, batch.fixture.matchId]);
    expect(origin.rows[0]!.command_id).toBe(batch.commandId);
    const rolledBack = { ...alias, commandId: randomUUID(), idempotencyKey: randomUUID() };
    await expect(transaction(async store => { await store.applyBatch(scope, rolledBack); throw new Error("alias-rollback"); })).rejects.toThrow("alias-rollback");
    expect(await counts(scope)).toEqual(after);
    const recovery = new PostgresSaveRecovery(admin), destination = `task030-alias-${randomUUID()}`;
    expect((await recovery.copy(scope.saveId, destination)).usable).toBe(true);
    const snapshot = await recovery.loadCopy(destination);
    expect(snapshot.tables.command_receipts!.find(row => row.idempotency_key === alias.idempotencyKey)?.result).toMatchObject({ revision: original.revision.toString(), replayed: true });
  });
  it("retains unknown discipline from PostgreSQL through roster, tactics and match freeze", async () => {
    const { scope, batch } = await prepare("invalid-discipline");
    const roster = await composition.worldStateReader.getRoster(scope, tacticsClub), player = roster.players[3]!;
    const prior = modelIndex === 0
      ? await admin.query<{ data: unknown }>("SELECT base_state->'initialState' AS data FROM save_world_players WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId])
      : await admin.query<{ data: unknown }>("SELECT state_overrides AS data FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId]);
    const before = await counts(scope);
    try {
      for (const suspensions of ["broken", null, [{ competitionId: batch.fixture.competitionId, editionId: batch.fixture.editionId, remainingMatches: "1" }]]) {
        const initialState = { lesionado: false, condicao_fisica: 100, suspensions };
        if (modelIndex === 0) await admin.query("UPDATE save_world_players SET base_state=jsonb_set(base_state,'{initialState}',$4::jsonb) WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(initialState)]);
        else await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4::jsonb)
          ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=EXCLUDED.state_overrides`, [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify({ initialState })]);
        const read = (await composition.worldStateReader.getRoster(scope, tacticsClub)).players.find(item => item.occurrenceId === player.occurrenceId)!;
        expect(read.initialState).toMatchObject({ suspensions });
        const tactics = await composition.tacticsApplication.read(scope);
        expect(tactics.players.find(item => item.occurrenceId === player.occurrenceId)!.availability.status).toBe("eligibility_unknown");
        const frozen = await createPostgresMatchInputLoader(runtime)(scope, [batch.fixture]);
        expect(frozen[0]!.home.players.some(item => item.occurrenceId === player.occurrenceId)).toBe(false);
        await expect(new PostgresPlayerConsequenceStore(runtime).readMany(scope, { personIds: [], clubIds: [tacticsClub] })).rejects.toThrow("player_effects_legacy_discipline_invalid");
        const prepared = await new PostgresWorldStateReader(runtime).getMatchPreparationData(scope, [tacticsClub]);
        expect(() => fromPreparedRoster(prepared)).toThrow("player_effects_legacy_discipline_invalid");
      }
    } finally {
      if (modelIndex === 0) await admin.query("UPDATE save_world_players SET base_state=jsonb_set(base_state,'{initialState}',$4::jsonb) WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(prior.rows[0]!.data)]);
      else if (!prior.rows.length) await admin.query("DELETE FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId]);
      else await admin.query("UPDATE save_world_player_overrides SET state_overrides=$4::jsonb WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(prior.rows[0]!.data)]);
    }
    expect(await counts(scope)).toEqual(before);
  });
  it("does not serve suspension under expired or unknown contract dates and validates the store independently", async () => {
    const { scope, batch } = await prepare("contract-validity");
    const personId = batch.health[0]!.state.personId;
    const identity = await runtime.query<{ occurrence_id: string }>("SELECT occurrence_id FROM save_effective_player_identities WHERE account_id=$1 AND save_id=$2 AND person_id=$3 AND club_id=$4 LIMIT 1", [scope.accountId, scope.saveId, personId, tacticsClub]);
    const occurrenceId = identity.rows[0]!.occurrence_id;
    const prior = modelIndex === 0
      ? await admin.query<{ data: unknown }>("SELECT base_state AS data FROM save_world_players WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, occurrenceId])
      : await admin.query<{ data: unknown }>("SELECT state_overrides AS data FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, occurrenceId]);
    const fixture = { ...batch.fixture, competitionId: "contract-league", editionId: "contract-edition" };
    const before = await counts(scope);
    const patch = async (endsOn: string, startsOn = addHealthDays(fixture.date, -10)) => {
      const fields = { contractData: { startsOn, endsOn }, initialState: { lesionado: true, condicao_fisica: 100,
        suspensions: [{ competitionId: fixture.competitionId, editionId: fixture.editionId, remainingMatches: 1, effectiveFrom: fixture.date }] } };
      if (modelIndex === 0) await admin.query("UPDATE save_world_players SET base_state=base_state||$4::jsonb WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, occurrenceId, JSON.stringify(fields)]);
      else await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4::jsonb)
        ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=save_world_player_overrides.state_overrides||EXCLUDED.state_overrides`, [scope.accountId, scope.saveId, occurrenceId, JSON.stringify(fields)]);
    };
    try {
      await patch(fixture.date);
      const store = new PostgresPlayerConsequenceStore(runtime);
      const expired = await store.readMany(scope, { personIds: [personId], clubIds: [tacticsClub, qaAwayClub], competitionId: fixture.competitionId, editionId: fixture.editionId });
      const reader = new PostgresWorldStateReader(runtime);
      const metadata = await reader.getContractMembershipData(scope, [tacticsClub, qaAwayClub]);
      const prepared = await reader.getMatchPreparationData(scope, [tacticsClub, qaAwayClub]);
      const sport = [...prepared.clubs.values()].flatMap(club => club.players).find(player => player.occurrenceId === occurrenceId)!;
      expect(metadata.players.get(occurrenceId)).toEqual({ occurrenceId, personId, clubId: sport.clubId, contractData: sport.contractData, contract: sport.contract });
      expect((await reader.getContractMembershipData(scope, [tacticsClub, qaAwayClub], [occurrenceId])).players).toEqual(new Map([[occurrenceId, metadata.players.get(occurrenceId)!]]));
      expect(expired.memberships.get(occurrenceId)!.contractData).toEqual({ startsOn: addHealthDays(fixture.date, -10), endsOn: fixture.date });
      expect(buildPlayerConsequences(expired, fixture, [], [], true).discipline).toEqual([]);
      await expect(transaction(store => store.applyBatch(scope, { ...batch, fixture }))).rejects.toMatchObject({ code: "player_effects_contract_inactive" });
      expect(await counts(scope)).toEqual(before);
      await patch(addHealthDays(fixture.date, 10), addHealthDays(fixture.date, 1));
      const future = await store.readMany(scope, { personIds: [personId], clubIds: [tacticsClub, qaAwayClub], competitionId: fixture.competitionId, editionId: fixture.editionId });
      expect(buildPlayerConsequences(future, fixture, [], [], true).discipline).toEqual([]);
      await expect(transaction(store => store.applyBatch(scope, { ...batch, fixture }))).rejects.toMatchObject({ code: "player_effects_contract_inactive" });
      await patch("bad-date");
      const unknown = await store.readMany(scope, { personIds: [personId], clubIds: [tacticsClub, qaAwayClub], competitionId: fixture.competitionId, editionId: fixture.editionId });
      expect(() => buildPlayerConsequences(unknown, fixture, [], [], true)).toThrow("player_effects_contract_unknown");
      expect(unknown.discipline[0]!.remainingMatches).toBe(1);
      expect(await counts(scope)).toEqual(before);
    } finally {
      if (modelIndex === 0) await admin.query("UPDATE save_world_players SET base_state=$4::jsonb WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, occurrenceId, JSON.stringify(prior.rows[0]!.data)]);
      else if (!prior.rows.length) await admin.query("DELETE FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, occurrenceId]);
      else await admin.query("UPDATE save_world_player_overrides SET state_overrides=$4::jsonb WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, occurrenceId, JSON.stringify(prior.rows[0]!.data)]);
    }
  });
  it("resolves closed annual and active crossed editions without deleting history; pending fixtures/phases/conflicts remain unknown", async () => {
    const { scope, batch } = await prepare("edition-lifecycle");
    const roster = await composition.worldStateReader.getRoster(scope, tacticsClub), player = roster.players[5]!;
    const oldId = `qa-old-${randomUUID()}`, crossedId = `qa-crossed-${randomUUID()}`, competitionId = "qa-lifecycle";
    const old = alignmentDefinition("annual", 2026), crossed = alignmentDefinition("crossed", 2026);
    old.edition.id = oldId; old.edition.competitionId = competitionId;
    crossed.edition.id = crossedId; crossed.edition.competitionId = competitionId;
    const source = await admin.query<{ source: string; division_id: string }>(`SELECT s.catalog_version_sha256 AS source,c.division_id FROM saves s
      JOIN catalog_clubs c ON c.source_sha256=s.catalog_version_sha256 AND c.id=$3 WHERE s.account_id=$1 AND s.id=$2`, [scope.accountId, scope.saveId, tacticsClub]);
    const priorState = modelIndex === 0
      ? await admin.query<{ data: unknown }>("SELECT base_state->'initialState' AS data FROM save_world_players WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId])
      : await admin.query<{ data: unknown }>("SELECT state_overrides AS data FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId]);
    const priorPlan = await admin.query<{ plan: unknown }>("SELECT plan FROM save_calendar_publications WHERE account_id=$1 AND save_id=$2", [scope.accountId, scope.saveId]);
    const suspension = (editionId: string) => ({ competitionId, editionId, remainingMatches: 1, effectiveFrom: addHealthDays(batch.fixture.date, -10) });
    const set = async (editions: string[]) => {
      const fields = { lesionado: false, condicao_fisica: 100, suspensions: editions.map(suspension) };
      if (modelIndex === 0) await admin.query("UPDATE save_world_players SET base_state=jsonb_set(base_state,'{initialState}',$4::jsonb) WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(fields)]);
      else await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4::jsonb)
        ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=EXCLUDED.state_overrides`, [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify({ initialState: fields })]);
    };
    const view = async () => (await composition.tacticsApplication.read(scope, null)).players.find(item => item.occurrenceId === player.occurrenceId)!;
    try {
      for (const [id, definition] of [[oldId, old], [crossedId, crossed]] as const) await admin.query("INSERT INTO save_world_editions(account_id,save_id,edition_id,division_id,definition) VALUES($1,$2,$3,$4,$5::jsonb)", [scope.accountId, scope.saveId, id, source.rows[0]!.division_id, JSON.stringify(definition)]);
      await set([oldId, crossedId]);
      const both = await view(); expect(both.availability.suspendedCompetitions.map(item => item.editionId)).toEqual([crossedId]);
      await set([oldId]);
      expect((await view()).availability).toMatchObject({ status: "competition_pending", reasons: [] });
      const legacy = (await composition.worldStateReader.getRoster(scope, tacticsClub)).players.find(item => item.occurrenceId === player.occurrenceId)!;
      expect(legacy.initialState).toMatchObject({ suspensions: [suspension(oldId)] });
      await admin.query(`INSERT INTO save_world_matches(account_id,save_id,match_id,edition_id,phase_id,group_id,round_number,match_date,home_club_id,away_club_id)
        VALUES($1,$2,'qa-postponed',$3,'league','all',1,$4,$5,$6)`, [scope.accountId, scope.saveId, oldId, addHealthDays(batch.fixture.date, 1), tacticsClub, qaAwayClub]);
      expect((await view()).availability).toMatchObject({ status: "eligibility_unknown", reasons: ["discipline_edition_unknown"] });
      await admin.query("DELETE FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND edition_id=$3", [scope.accountId, scope.saveId, oldId]);
      for (const diagnostic of [false, true]) {
        const plan = { scope, catalogVersion: source.rows[0]!.source, worldDate: batch.fixture.date, policyVersion: "qa", policySource: "QA",
          scheduled: [], pending: [], publishable: false,
          waitingPhases: diagnostic ? [] : [{ editionId: oldId, phaseId: "next", predecessorPhaseIds: [] }],
          diagnostics: diagnostic ? [{ code: "POSTPONED", matchKeys: [JSON.stringify([oldId, "qa-conflict"])], resources: [], period: null, policyVersion: "qa", detail: "Synthetic QA conflict" }] : [] };
        await admin.query(`INSERT INTO save_calendar_publications(account_id,save_id,revision,format_version,source,overrides,plan)
          VALUES($1,$2,1,1,'{}','[]',$3::jsonb) ON CONFLICT(account_id,save_id) DO UPDATE SET plan=EXCLUDED.plan`, [scope.accountId, scope.saveId, JSON.stringify(plan)]);
        expect((await view()).availability).toMatchObject({ status: "eligibility_unknown", reasons: ["discipline_edition_unknown"] });
      }
    } finally {
      if (priorPlan.rows.length) await admin.query("UPDATE save_calendar_publications SET plan=$3::jsonb WHERE account_id=$1 AND save_id=$2", [scope.accountId, scope.saveId, JSON.stringify(priorPlan.rows[0]!.plan)]);
      else await admin.query("DELETE FROM save_calendar_publications WHERE account_id=$1 AND save_id=$2", [scope.accountId, scope.saveId]);
      await admin.query("DELETE FROM save_world_editions WHERE account_id=$1 AND save_id=$2 AND edition_id=ANY($3::text[])", [scope.accountId, scope.saveId, [oldId, crossedId]]);
      if (modelIndex === 0) await admin.query("UPDATE save_world_players SET base_state=jsonb_set(base_state,'{initialState}',$4::jsonb) WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(priorState.rows[0]!.data)]);
      else if (!priorState.rows.length) await admin.query("DELETE FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId]);
      else await admin.query("UPDATE save_world_player_overrides SET state_overrides=$4::jsonb WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(priorState.rows[0]!.data)]);
    }
  });
  it("preserves roster and nominal contracts against the previous CTE under club and state overrides", async () => {
    const scope = scopes[modelIndex]!, client = await admin.connect();
    try {
      await client.query("BEGIN");
      const reader = new PostgresWorldStateReader(client);
      const executor: PostgresQueryExecutor = client;
      const unique = Array.from({ length: 1000 }, (_, i) => `strategy-club-${i}`);
      expect(useMatchRosterCandidates(unique.slice(0, 999))).toBe(true);
      expect(useMatchRosterCandidates(unique)).toBe(false);
      expect(useMatchRosterCandidates([])).toBe(true);
      expect(useMatchRosterCandidates(unique.slice(0, 999), [])).toBe(false);
      expect(useMatchRosterCandidates([], [])).toBe(false);
      const routed: string[] = [];
      const probe = new PostgresWorldStateReader({ query: (sql, values) => { if (sql.includes("FROM catalog_world_player_base base")) routed.push(sql); return executor.query(sql, values); } });
      await probe.getMatchPreparationData(scope, Array.from({ length: 1000 }, (_, i) => i % 2 ? tacticsClub : qaAwayClub));
      await probe.getContractMembershipData(scope, [tacticsClub, qaAwayClub], []);
      if (modelIndex === 1) {
        expect(routed).toHaveLength(2);
        expect(routed[0]).toContain("WITH roster_candidates");
        expect(routed[1]).not.toContain("WITH roster_candidates");
      }
      const old = new PostgresWorldStateReader({ query: (sql, values) => {
        if (sql.includes("FROM catalog_world_player_base base") && sql.includes("AS club_id") && !sql.includes("WITH roster_candidates")) {
          sql = `WITH roster_candidates AS MATERIALIZED (
            SELECT occurrence_id FROM catalog_world_player_base WHERE source_sha256=$3 AND projection_version=$4 AND original_club_id=ANY($5::text[])
            UNION SELECT occurrence_id FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND club_override_present AND club_id=ANY($5::text[])) ` +
            sql.replace("FROM catalog_world_player_base base", "FROM catalog_world_player_base base JOIN roster_candidates candidates ON candidates.occurrence_id=base.occurrence_id");
        }
        return executor.query(sql, values);
      } });
      // Exercise the large-query SQL shape against real small fixtures and their overrides without inventing catalog clubs.
      const withoutCandidates = new PostgresWorldStateReader({ query: (sql, values) => {
        if (sql.includes("WITH roster_candidates") && sql.includes("FROM catalog_world_player_base base"))
          sql = sql.slice(sql.indexOf("SELECT base.occurrence_id")).replace("JOIN roster_candidates candidates ON candidates.occurrence_id=base.occurrence_id", "");
        return executor.query(sql, values);
      } });
      const initial = await reader.getMatchPreparationData(scope, [tacticsClub, qaAwayClub]);
      const home = initial.clubs.get(tacticsClub)!.players[12]!, away = initial.clubs.get(qaAwayClub)!.players[12]!;
      const otherScope = scopes[1 - modelIndex]!;
      const foreign = await reader.getContractMembershipData(otherScope, [tacticsClub, qaAwayClub]);
      await client.query("SAVEPOINT matrix");
      const cases = [
        { id: home.occurrenceId, club: tacticsClub, present: true },
        { id: home.occurrenceId, club: qaAwayClub, present: true },
        { id: away.occurrenceId, club: tacticsClub, present: true },
        { id: home.occurrenceId, club: null, present: true },
        { id: home.occurrenceId, club: null, present: false }
      ];
      for (const item of cases) {
        await client.query("ROLLBACK TO SAVEPOINT matrix");
        if (modelIndex === 0) {
          if (item.present) await client.query("UPDATE save_world_players SET club_id=$4 WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, item.id, item.club]);
        } else {
          await client.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id,state_overrides)
            VALUES($1,$2,$3,$4,$5,'{"initialState":{"lesionado":true}}') ON CONFLICT(account_id,save_id,occurrence_id)
            DO UPDATE SET club_override_present=EXCLUDED.club_override_present,club_id=EXCLUDED.club_id,state_overrides=EXCLUDED.state_overrides`,
            [scope.accountId, scope.saveId, item.id, item.present, item.club]);
          const effectiveClub = item.present ? item.club : tacticsClub;
          await client.query(`INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents)
            VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state=EXCLUDED.state,club_id=EXCLUDED.club_id,
            years_remaining=EXCLUDED.years_remaining,monthly_salary_cents=EXCLUDED.monthly_salary_cents`,
            [scope.accountId, scope.saveId, item.id, effectiveClub === null ? "released" : "active", effectiveClub, effectiveClub === null ? null : 2, effectiveClub === null ? null : "1000"]);
        }
        for (const clubs of [[tacticsClub], [qaAwayClub], [qaAwayClub, tacticsClub, tacticsClub], []]) {
          const actual = await reader.getMatchPreparationData(scope, clubs);
          expect(actual).toEqual(await old.getMatchPreparationData(scope, clubs));
          expect(actual).toEqual(await withoutCandidates.getMatchPreparationData(scope, clubs));
          const contracts = await reader.getContractMembershipData(scope, clubs, [home.occurrenceId, away.occurrenceId]);
          expect(contracts).toEqual(await old.getContractMembershipData(scope, clubs, [home.occurrenceId, away.occurrenceId]));
        }
        expect(await reader.getContractMembershipData(otherScope, [tacticsClub, qaAwayClub])).toEqual(foreign);
      }
    } finally { await client.query("ROLLBACK"); client.release(); }
  });
  it("converts raw legacy absent/null/invalid states and an unavailable reserve exactly like readMany", async () => {
    const scope = scopes[modelIndex]!, reader = new PostgresWorldStateReader(runtime), clubIds = [tacticsClub, qaAwayClub];
    const original = await reader.getMatchPreparationData(scope, clubIds);
    const player = original.clubs.get(tacticsClub)!.players.at(-1)!;
    const base = await runtime.query<{ state: Record<string, unknown> }>(`SELECT p.initial_state AS state FROM catalog_players p
      JOIN saves s ON s.catalog_version_sha256=p.source_sha256 WHERE s.account_id=$1 AND s.id=$2 AND p.id=$3`, [scope.accountId, scope.saveId, player.occurrenceId]);
    const prior = modelIndex === 0
      ? await admin.query<{ data: unknown }>("SELECT base_state AS data FROM save_world_players WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId])
      : await admin.query<{ data: unknown }>("SELECT state_overrides AS data FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId]);
    const patch = async (initialState: unknown) => {
      if (modelIndex === 0) await admin.query("UPDATE save_world_players SET base_state=jsonb_set(base_state,'{initialState}',$4::jsonb) WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(initialState)]);
      else await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4::jsonb)
        ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=EXCLUDED.state_overrides`, [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify({ initialState })]);
    };
    const normalize = (value: ReturnType<typeof fromPreparedRoster>) => ({ ...value, discipline: [...value.discipline].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) });
    const before = await counts(scope);
    try {
      for (const raw of [{}, null, { condicao_fisica: null }, { lesionado: null }, { condicao_fisica: 20, lesionado: true,
        suspensions: [{ competitionId: "reserve-cup", editionId: "crossed", remainingMatches: 1 }] }]) {
        await patch(raw);
        const prepared = await reader.getMatchPreparationData(scope, clubIds);
        const converted = fromPreparedRoster(prepared);
        expect(normalize(converted)).toEqual(normalize(await new PostgresPlayerConsequenceStore(runtime).readMany(scope, { personIds: [], clubIds })));
        const expected = modelIndex === 1 && raw !== null && typeof raw === "object" ? { ...base.rows[0]!.state, ...raw } : raw;
        expect(converted.memberships.get(player.occurrenceId)!.initialState).toEqual(expected);
      }
      await patch({ condicao_fisica: "broken" });
      const prepared = await reader.getMatchPreparationData(scope, clubIds);
      expect(() => fromPreparedRoster(prepared)).toThrow("health_legacy_condition_invalid");
      await expect(new PostgresPlayerConsequenceStore(runtime).readMany(scope, { personIds: [], clubIds })).rejects.toThrow("health_legacy_condition_invalid");
      for (const raw of [[], "broken"]) {
        await patch(raw);
        const invalid = await reader.getMatchPreparationData(scope, clubIds);
        expect(() => fromPreparedRoster(invalid)).toThrow("health_legacy_state_invalid");
        await expect(new PostgresPlayerConsequenceStore(runtime).readMany(scope, { personIds: [], clubIds })).rejects.toThrow("health_legacy_state_invalid");
      }
    } finally {
      if (modelIndex === 0) await admin.query("UPDATE save_world_players SET base_state=$4::jsonb WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(prior.rows[0]!.data)]);
      else if (!prior.rows.length) await admin.query("DELETE FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId]);
      else await admin.query("UPDATE save_world_player_overrides SET state_overrides=$4::jsonb WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", [scope.accountId, scope.saveId, player.occurrenceId, JSON.stringify(prior.rows[0]!.data)]);
    }
    expect(await counts(scope)).toEqual(before);
  });
  it("rereads committed future health through contract metadata without projecting it backwards", async () => {
    const { scope, batch } = await prepare("future-health-reread");
    const reader = new PostgresWorldStateReader(runtime);
    const clubIds = [tacticsClub, qaAwayClub];
    const queries: string[] = [];
    const executor: PostgresQueryExecutor = runtime;
    const metadata = await new PostgresWorldStateReader({ query: (sql, values) => { queries.push(sql); return executor.query(sql, values); } }).getContractMembershipData(scope, clubIds);
    expect(queries.join("\n")).not.toMatch(/save_player_health|save_player_discipline|p\.attributes|p\.overall_by_position|p\.initial_state|base_state->'initialState'/);
    const sport = await reader.getMatchPreparationData(scope, clubIds);
    for (const club of sport.clubs.values()) {
      expect(isOwnedJson(club)).toBe(true); expect(isOwnedJson(club.players)).toBe(true);
      for (const player of club.players) { expect(isOwnedJson(player)).toBe(true); expect(Object.isFrozen(player)).toBe(true); }
    }
    const snapshot = await new PostgresPlayerConsequenceStore(runtime).readMany(scope, { personIds: [], clubIds });
    const converted = fromPreparedRoster(sport);
    const normalized = (value: typeof snapshot) => ({ ...value, discipline: [...value.discipline].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) });
    expect(normalized(converted)).toEqual(normalized(snapshot));
    // Only the sporting club graph is certified; provenance maps/raw canonical records stay outside that boundary.
    const clubGraph = JSON.stringify([...sport.clubs]);
    const rawSource = [...sport.consequenceSourceMap!.values()].find(source => source.health !== undefined && source.health !== null);
    expect(rawSource).toBeDefined();
    const rawHealth = rawSource!.health as { conditionBps: number };
    rawHealth.conditionBps = rawHealth.conditionBps === 0 ? 1 : 0;
    expect(JSON.stringify([...sport.clubs])).toBe(clubGraph);
    expect(sport.consequenceSourceMap!.size).toBe([...sport.clubs.values()].reduce((sum, club) => sum + club.players.length, 0));
    const publicRoster = await reader.getRoster(scope, tacticsClub);
    expect(isOwnedJson(publicRoster.players[0])).toBe(false);
    expect(publicRoster).not.toHaveProperty("consequenceSourceMap");
    expect(publicRoster.players.every(player => !Object.hasOwn(player, "consequenceSourceMap"))).toBe(true);
    expect(metadata.origin).toEqual(sport.origin);
    const selected = [...metadata.players.keys()].filter((_, index) => index % 3 === 0);
    expect((await reader.getContractMembershipData(scope, clubIds, selected)).players).toEqual(new Map([...metadata.players].filter(([id]) => selected.includes(id))));
    expect((await reader.getContractMembershipData(scope, clubIds, [])).players.size).toBe(0);
    expect((await reader.getContractMembershipData(scope, [tacticsClub], [...metadata.players.keys()])).players).toEqual(new Map([...metadata.players].filter(([, member]) => member.clubId === tacticsClub)));
    expect(metadata.players).toEqual(new Map([...sport.clubs.values()].flatMap(club => club.players.map(player => [player.occurrenceId, {
      occurrenceId: player.occurrenceId, personId: player.personId, clubId: player.clubId, contractData: player.contractData, contract: player.contract
    }]))));
    const personId = batch.health[0]!.state.personId;
    const store = new PostgresPlayerConsequenceStore(runtime);
    const initial = await store.readMany(scope, { personIds: [personId], clubIds });
    const future = addHealthDays(batch.fixture.date, 1);
    const state = applyHealthExposure(initial.health.get(personId)!, future, { minutes: 35, endurance: 70, intensityBps: 10000, position: "CM" });
    await transaction(store => store.applyBatch(scope, { ...batch, fixture: { ...batch.fixture, date: future },
      health: [{ expectedRevision: initial.health.get(personId)!.revision, state }] }));
    const committed = await counts(scope);
    expect(committed.world_date).toBe(batch.fixture.date);
    const raw = await runtime.query("SELECT state FROM save_player_health WHERE account_id=$1 AND save_id=$2 AND person_id=$3", [scope.accountId, scope.saveId, personId]);
    expect(raw.rows[0]!.state).toEqual(state);
    expect((await store.readMany(scope, { personIds: [personId], clubIds })).health.get(personId)).toEqual(state);
    expect(await reader.getContractMembershipData(scope, clubIds)).toEqual(metadata);
    await expect(reader.getMatchPreparationData(scope, clubIds)).rejects.toThrow("health_retroactive_date");
    await expect(reader.getRoster(scope, tacticsClub)).rejects.toThrow("health_retroactive_date");
    expect(() => recoverHealth(state, batch.fixture.date)).toThrow("health_retroactive_date");
    expect(await counts(scope)).toEqual(committed);
    const reread = await runtime.query("SELECT state FROM save_player_health WHERE account_id=$1 AND save_id=$2 AND person_id=$3", [scope.accountId, scope.saveId, personId]);
    expect(reread.rows).toEqual(raw.rows);
  });
});

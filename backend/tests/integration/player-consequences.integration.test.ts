import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { createBackendComposition } from "../../src/shared/composition.js";
import { PostgresPlayerConsequenceStore } from "../../src/modules/player-health/infrastructure/postgres-player-consequences.js";
import { buildPlayerConsequences, noPhysiotherapy, preparePlayerConsequences, type PhysiotherapyPort, type PlayerConsequenceBatch } from "../../src/modules/player-health/application/player-consequences.js";
import { addHealthDays, applyHealthExposure, type PhysiotherapyInterval } from "../../src/modules/player-health/domain/model.js";
import { PostgresSaveRecovery } from "../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import type { SaveContext } from "../../src/modules/save-context/domain/model.js";
import type { PostgresQueryExecutor } from "../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js";
import { prepareMatchQaCatalog, qaAwayClub } from "../fixtures/match-simulation-qa-catalog.js";
import { tacticsClub } from "../fixtures/catalog/tactics-fixture.js";
import { qaMatch, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";
import { simulateMatchBatch } from "../../src/modules/match-simulation/application/match-execution.js";
import type { MatchInput } from "../../src/modules/match-simulation/domain/model.js";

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
    const before = await counts(scope); let calls = 0;
    const result = await transaction(async (_store, tx) => new PostgresPlayerConsequenceStore({ query: (sql, values) => { calls++; return tx.query(sql, values); } })
      .applyMany(scope, { commandId: randomUUID(), idempotencyKey: randomUUID(), expectedSaveRevision: batch.expectedSaveRevision, matches }));
    expect(result.revision).toBe(batch.expectedSaveRevision + 1n); expect(calls).toBe(13);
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
});

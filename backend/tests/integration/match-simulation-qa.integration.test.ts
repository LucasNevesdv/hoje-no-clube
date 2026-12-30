import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createMatchAttempts, loadTacticsMatchInput, loadTacticsMatchInputs } from "../../src/modules/match-simulation/application/index.js";
import { MATCH_ENGINE_VERSION, MATCH_PARAMETERS_VERSION, createMatchRandom, simulateMatch, type MatchInput } from "../../src/modules/match-simulation/domain/index.js";
import { createBackendComposition } from "../../src/shared/composition.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import type { SaveContext } from "../../src/modules/save-context/domain/model.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { nodeIdGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { tacticsClub, validLineup } from "../fixtures/catalog/tactics-fixture.js";
import { createPostgresMatchAttempts } from "../../src/modules/match-simulation/infrastructure/postgres-match-attempts.js";
import { createPostgresMatchInputLoader } from "../../src/modules/match-simulation/infrastructure/postgres-match-inputs.js";
import { PostgresTacticsStore } from "../../src/modules/tactics/infrastructure/postgres-tactics-store.js";
import { PostgresWorldStateReader } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import type { PostgresQueryExecutor } from "../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js";
import { prepareMatchQaCatalog, qaAwayClub } from "../fixtures/match-simulation-qa-catalog.js";
import { knockout, qaMatch, qaSeed, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";

const child = promisify(execFile);
const accounts: string[] = [];
const fixture = qaMatch(qaTeam(tacticsClub), qaTeam(qaAwayClub)).fixture;
let admin: Pool;
let runtime: Pool;
let secondRuntime: Pool;
let composition: ReturnType<typeof createBackendComposition>;
let snapshot: SaveContext;
let catalog: SaveContext;

async function createCareer(catalogVersion: string, model: 1 | 2): Promise<SaveContext> {
  const accountId = randomUUID();
  await admin.query("INSERT INTO accounts(id) VALUES($1)", [accountId]);
  accounts.push(accountId);
  const created = await composition.savesApplication.create(accountId, randomUUID(), {
    managerName: "QA Match 029", catalogVersion, clubId: tacticsClub, slotNumber: 1
  });
  const saveId = created.save.id;
  if (model === 1) await admin.query("UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2", [accountId, saveId]);
  await child(process.execPath, ["--import", "tsx", "backend/src/workers/main.ts", "--target=test", "--save-id=" + saveId, "--once"],
    { windowsHide: true, timeout: 20_000 });
  const state = await runtime.query("SELECT storage_model FROM save_worlds WHERE account_id=$1 AND save_id=$2", [accountId, saveId]);
  expect(state.rows).toEqual([{ storage_model: model === 1 ? "snapshot_v1" : "catalog_base_v2" }]);
  if (model === 1) {
    await admin.query("UPDATE saves SET save_schema_version=1, save_format_origin='legacy_known_structure' WHERE account_id=$1 AND id=$2", [accountId, saveId]);
  }
  const format = await runtime.query("SELECT save_schema_version FROM saves WHERE account_id=$1 AND id=$2", [accountId, saveId]);
  expect(format.rows).toEqual([{ save_schema_version: model }]);
  return { accountId, saveId };
}

async function state(context: SaveContext) {
  const result = await runtime.query<{
    revision: string; game_date: string; events: number; outbox: number; fixtures: number; finance: number; cash: string;
  }>(
    "SELECT revision::text,world_date::text AS game_date, " +
    "(SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events, " +
    "(SELECT count(*)::int FROM event_outbox WHERE account_id=$1 AND save_id=$2) AS outbox, " +
    "(SELECT count(*)::int FROM save_world_matches WHERE account_id=$1 AND save_id=$2) AS fixtures, " +
    "(SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS finance, " +
    "(SELECT COALESCE(sum(opening_balance_cents),0) FROM save_finance_openings WHERE account_id=$1 AND save_id=$2)::text AS cash " +
    "FROM saves WHERE account_id=$1 AND id=$2",
    [context.accountId, context.saveId]
  );
  return result.rows[0]!;
}

async function readReceipt(context: SaveContext, key: string, storedKey = "match-simulation.prepare:" + key) {
  const rows = await runtime.query<{
    command_id: string; command_type: string; schema_version: number; result: { input: MatchInput; seedHex: string };
  }>("SELECT command_id,command_type,schema_version,result FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND idempotency_key=$3",
    [context.accountId, context.saveId, storedKey]);
  return rows.rows;
}

function attempts(pool: Pool, seeds: { next(): string }, loader: Parameters<typeof createMatchAttempts>[4]) {
  return createMatchAttempts(new PostgresUnitOfWork(pool), nodeIdGenerator, nodePayloadHasher, seeds, loader);
}

beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  admin = createPostgresPool(settings.migratorUrl, 2);
  runtime = createPostgresPool(settings.runtimeUrl, 2);
  secondRuntime = createPostgresPool(settings.runtimeUrl, 1);
  await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
  await verifyDatabaseIdentity(runtime, "test", "futebas_app");
  await verifyDatabaseIdentity(secondRuntime, "test", "futebas_app");
  await runMigrations(admin, "test", "backend/migrations");
  const catalogVersion = await prepareMatchQaCatalog(admin);
  composition = createBackendComposition("test");
  await composition.verifyRuntimeDatabase();
  snapshot = await createCareer(catalogVersion, 1);
  catalog = await createCareer(catalogVersion, 2);
}, 60_000);

afterAll(async () => {
  try {
    if (admin && accounts.length) {
      await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
      await admin.query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [accounts]);
    }
  } finally {
    await Promise.all([composition?.close(), admin?.end(), runtime?.end(), secondRuntime?.end()]);
  }
});

it("M02 PostgreSQL não conserva uma tentativa de escalação inválida", async () => {
  const before = await state(snapshot);
  const key = randomUUID();
  const valid = qaMatch(qaTeam(fixture.homeClubId), qaTeam(fixture.awayClubId));
  const home = { ...valid.home, starters: [{ ...valid.home.starters[0]!, occurrenceId: null }, ...valid.home.starters.slice(1)] };
  const app = attempts(runtime, { next: () => qaSeed(3) }, async () => ({ home, away: valid.away }));
  await expect(app.prepare(snapshot, { idempotencyKey: key, expectedRevision: BigInt(before.revision), fixture }))
    .rejects.toMatchObject({ code: "match_lineup_incomplete" });
  expect(await readReceipt(snapshot, key)).toEqual([]);
  expect(await state(snapshot)).toEqual(before);
});

it("M07 concorre em duas conexões, perde a resposta e retoma após nova revisão em outro processo", async () => {
  const before = await state(snapshot);
  const key = randomUUID();
  const request = { idempotencyKey: key, expectedRevision: BigInt(before.revision), fixture };
  const otherCommand = await composition.application.executeIdempotentCommand(snapshot, {
    idempotencyKey: key, commandType: "qa.match-simulation-other-command", schemaVersion: 1,
    expectedRevision: BigInt(before.revision), payload: { check: "independent" }
  }, async () => ({ stored: "different operation" }));
  const valid = qaMatch(qaTeam(fixture.homeClubId), qaTeam(fixture.awayClubId));
  let loads = 0;
  let generations = 0;
  const seeds = { next: () => qaSeed(100 + generations++) };
  const loader = async () => { loads++; return { home: valid.home, away: valid.away }; };
  const first = attempts(runtime, seeds, loader);
  const second = attempts(secondRuntime, seeds, loader);
  const starts = await Promise.all([first.prepare(snapshot, request), second.prepare(snapshot, request)]);
  expect(starts.map(result => result.replayed).sort()).toEqual([false, true]);
  expect(starts[0]?.attemptId).toBe(starts[1]?.attemptId);
  expect(loads).toBe(1);
  expect(generations).toBe(1);
  expect(await state(snapshot)).toEqual(before);

  const [receipt, ...duplicates] = await readReceipt(snapshot, key);
  expect(duplicates).toEqual([]);
  expect(await readReceipt(snapshot, key, key)).toMatchObject([{
    command_id: otherCommand.commandId, command_type: "qa.match-simulation-other-command",
    result: { stored: "different operation" }
  }]);
  expect(receipt).toMatchObject({
    command_id: starts[0]?.attemptId, command_type: "match-simulation.prepare", schema_version: 1,
    result: { seedHex: qaSeed(100), input: {
      engineVersion: MATCH_ENGINE_VERSION, parametersVersion: MATCH_PARAMETERS_VERSION, fixture, home: valid.home, away: valid.away
    } }
  });
  const persisted = receipt!.result;
  const initial = await first.resume(snapshot, { idempotencyKey: key, attemptId: receipt!.command_id });
  const equal = simulateMatch(persisted.input, createMatchRandom(persisted.input.engineVersion, persisted.seedHex));
  expect(initial).toEqual(equal);

  const edited = validLineup(0);
  edited.tactic = { style: "vertical", posture: "defensive", tempo: "fast" };
  await composition.tacticsApplication.confirm(snapshot, randomUUID(), BigInt(before.revision), edited, null);
  const afterTactics = await state(snapshot);
  expect(BigInt(afterTactics.revision)).toBeGreaterThan(BigInt(before.revision));
  const retry = attempts(secondRuntime, { next: () => { throw new Error("retry pediu semente"); } },
    async () => { throw new Error("retry recarregou escalação"); });
  expect(await retry.prepare(snapshot, request)).toEqual({ attemptId: receipt!.command_id, replayed: true });
  await expect(retry.prepare(snapshot, {
    ...request, fixture: { ...fixture, date: "2027-09-08" }
  })).rejects.toMatchObject({ name: "IdempotencyConflictError" });

  const processResult = await child(process.execPath, ["--import", "tsx", "backend/tests/fixtures/match-simulation-qa-process.ts",
    "resume", snapshot.accountId, snapshot.saveId, key, receipt!.command_id], { windowsHide: true, timeout: 15_000 });
  expect(JSON.parse(processResult.stdout)).toEqual(equal);
  expect(await state(snapshot)).toEqual(afterTactics);

  const staleKey = randomUUID();
  await expect(first.prepare(snapshot, { ...request, idempotencyKey: staleKey }))
    .rejects.toMatchObject({ name: "SaveRevisionConflictError" });
  expect(await readReceipt(snapshot, staleKey)).toEqual([]);
  const freshKey = randomUUID();
  await first.prepare(snapshot, { ...request, idempotencyKey: freshKey, expectedRevision: BigInt(afterTactics.revision) });
  const [newReceipt] = await readReceipt(snapshot, freshKey);
  expect(newReceipt?.command_id).not.toBe(receipt!.command_id);
  expect(newReceipt?.result.seedHex).toBe(qaSeed(101));
  expect(newReceipt?.result.seedHex).not.toBe(persisted.seedHex);
  expect(await state(snapshot)).toEqual(afterTactics);
  console.info("M07 " + JSON.stringify({ rowsPerKey: [1, 1], loads, generations, before, afterTactics,
    regulation: initial.regulation, events: initial.events.length, replay: "processo Node novo" }));
}, 30_000);

it("M18 isola a mesma chave e confronto em dois formatos de save e rejeita conta alheia", async () => {
  const before = await Promise.all([state(snapshot), state(catalog)]);
  const valid = qaMatch(qaTeam(fixture.homeClubId), qaTeam(fixture.awayClubId));
  const key = randomUUID();
  let generations = 0;
  const app = attempts(runtime, { next: () => qaSeed(110 + generations++) }, async () => ({ home: valid.home, away: valid.away }));
  // A ausência de resposta ao primeiro prepare é intencional. A identidade volta pelo banco.
  await app.prepare(snapshot, { idempotencyKey: key, expectedRevision: BigInt(before[0]!.revision), fixture });
  await app.prepare(catalog, { idempotencyKey: key, expectedRevision: BigInt(before[1]!.revision), fixture });
  const [[one], [two]] = await Promise.all([readReceipt(snapshot, key), readReceipt(catalog, key)]);
  expect(one?.command_id).not.toBe(two?.command_id);
  expect(one?.result.seedHex).toBe(qaSeed(110));
  expect(two?.result.seedHex).toBe(qaSeed(111));

  const foreign = { accountId: catalog.accountId, saveId: snapshot.saveId };
  const credentials = { idempotencyKey: key, attemptId: one!.command_id };
  await expect(app.prepare(foreign, {
    idempotencyKey: key, expectedRevision: BigInt(before[0]!.revision), fixture
  })).rejects.toThrow();
  await expect(app.resume(foreign, credentials)).rejects.toThrow();
  await expect(app.resume(catalog, credentials)).rejects.toThrow();
  expect(await readReceipt(foreign, key)).toEqual([]);
  expect(await app.resume(snapshot, credentials)).toEqual(
    simulateMatch(one!.result.input, createMatchRandom(one!.result.input.engineVersion, qaSeed(110)))
  );
  expect(await app.resume(catalog, { idempotencyKey: key, attemptId: two!.command_id })).toEqual(
    simulateMatch(two!.result.input, createMatchRandom(two!.result.input.engineVersion, qaSeed(111)))
  );
  expect(await Promise.all([state(snapshot), state(catalog)])).toEqual(before);
  console.info("M18 " + JSON.stringify({ models: ["snapshot_v1", "catalog_base_v2"], attempts: 2, scopedCrossReads: 2, before }));
});
it("M18 adaptador real congela ocorrências e tática do PostgreSQL nos dois formatos", async () => {
  const app = createPostgresMatchAttempts(runtime);
  const proof = [];
  for (const scope of [snapshot, catalog]) {
    const before = await state(scope);
    const idempotencyKey = randomUUID();
    const pending = await app.prepare(scope, {
      idempotencyKey, expectedRevision: BigInt(before.revision), fixture: { ...fixture, date: before.game_date }
    });

    const [stored] = await readReceipt(scope, idempotencyKey);
    expect(stored?.command_id).toBe(pending.attemptId);
    expect(stored?.result.seedHex).toMatch(/^[a-f0-9]{32}$/);
    const nextKey = randomUUID();
    const next = await app.prepare(scope, { idempotencyKey: nextKey, expectedRevision: BigInt(before.revision),
      fixture: { ...fixture, date: before.game_date, matchId: fixture.matchId + "-return" } });
    const [second] = await readReceipt(scope, nextKey);
    expect(next.attemptId).not.toBe(pending.attemptId);
    expect(second?.result.seedHex).toMatch(/^[a-f0-9]{32}$/);
    expect(second?.result.seedHex).not.toBe(stored!.result.seedHex);
    const source = stored!.result.input;
    for (const side of ["home", "away"] as const) {
      const real = await composition.worldStateReader.getRoster(scope, source[side].clubId);
      const known = new Set(real.players.map(player => player.occurrenceId));
      expect(source[side].starters).toHaveLength(11);
      expect(source[side].starters.every(player => player.occurrenceId && known.has(player.occurrenceId))).toBe(true);
      expect(source[side].players.every(player => player.eligible && known.has(player.occurrenceId))).toBe(true);
    }
    const expected = simulateMatch(source, createMatchRandom(source.engineVersion, stored!.result.seedHex));
    expect(await app.resume(scope, { idempotencyKey, attemptId: pending.attemptId })).toEqual(expected);
    expect(await state(scope)).toEqual(before);
    proof.push({ starters: [source.home.starters.length, source.away.starters.length], homeTactic: source.home.tactic,
      version: source.engineVersion, events: expected.events.length });
  }
  console.info("M18-adapter " + JSON.stringify(proof));
}, 20_000);
async function injectInjury(context: SaveContext, model: 1 | 2, occurrenceId: string) {
  const injury = { lesionado: true, previsaoRetorno: "2027-02-01" };
  if (model === 1) {
    const updated = await admin.query(
      "UPDATE save_world_players SET base_state=jsonb_set(base_state,'{initialState}',$4::jsonb) " +
      "WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3",
      [context.accountId, context.saveId, occurrenceId, JSON.stringify(injury)]
    );
    expect(updated.rowCount).toBe(1);
  } else {
    const updated = await admin.query(
      "INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4) " +
      "ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=EXCLUDED.state_overrides",
      [context.accountId, context.saveId, occurrenceId, JSON.stringify({ initialState: injury })]
    );
    expect(updated.rowCount).toBe(1);
  }
}

it.each([1, 2] as const)("QA-029-01 formato %i conserva a partida com reserva impedido depois da confirmação", async model => {
  const scope = model === 1 ? snapshot : catalog;
  const original = await state(scope);
  const lineup = validLineup(1);
  const blocked = lineup.reserves[0]!;
  await composition.tacticsApplication.confirm(scope, randomUUID(), BigInt(original.revision), lineup, null);
  await injectInjury(scope, model, blocked);

  const current = await state(scope);
  const match = { ...fixture, date: current.game_date };
  const tactics = await composition.tacticsApplication.read(scope, null);
  expect(tactics.confirmed?.lineup.reserves).toContain(blocked);
  expect(tactics.effectiveLineup.starters.every(slot => slot.occurrenceId)).toBe(true);
  expect(tactics.effectiveLineup.reserves).toHaveLength(15);
  expect(tactics.effectiveLineup.reserves).not.toContain(blocked);

  const app = createPostgresMatchAttempts(runtime);
  const idempotencyKey = randomUUID();
  const pending = await app.prepare(scope, { idempotencyKey, expectedRevision: BigInt(current.revision), fixture: match });
  const [stored] = await readReceipt(scope, idempotencyKey);
  expect(stored?.result.input.home.reserves).toEqual(tactics.effectiveLineup.reserves);
  expect(stored?.result.input.home.players.some(player => player.occurrenceId === blocked)).toBe(false);
  expect((await app.resume(scope, { idempotencyKey, attemptId: pending.attemptId })).events.length).toBeGreaterThan(0);
  expect((await composition.tacticsApplication.read(scope, null)).confirmed?.lineup.reserves).toContain(blocked);
  expect(await state(scope)).toEqual(current);
}, 20_000);

it.each([1, 2] as const)("QA-029-01 formato %i mantém rejeição se o titular ficar impedido", async model => {
  const scope = model === 1 ? snapshot : catalog;
  const original = await state(scope);
  const lineup = validLineup();
  const blocked = lineup.starters[5]!.occurrenceId;
  await composition.tacticsApplication.confirm(scope, randomUUID(), BigInt(original.revision), lineup, null);
  await injectInjury(scope, model, blocked);

  const current = await state(scope);
  const tactics = await composition.tacticsApplication.read(scope, null);
  expect(tactics.effectiveLineup.starters).toContainEqual(expect.objectContaining({
    occurrenceId: null, blockedPlayerId: blocked, blockingReasons: ["injured"]
  }));
  const key = randomUUID();
  await expect(createPostgresMatchAttempts(runtime).prepare(scope, {
    idempotencyKey: key, expectedRevision: BigInt(current.revision), fixture: { ...fixture, date: current.game_date }
  })).rejects.toMatchObject({ code: "match_lineup_incomplete" });
  expect(await readReceipt(scope, key)).toEqual([]);
  expect(await state(scope)).toEqual(current);
}, 20_000);
it.each(["field-change", "cup-rules", "team-profile"] as const)(
  "QA-029-02 aceita opcional ausente ou undefined explícito em %s no mesmo recibo",
  async scenario => {
    const scope = catalog;
    const before = await state(scope);
    const key = randomUUID();
    const valid = qaMatch(qaTeam(fixture.homeClubId), qaTeam(fixture.awayClubId));
    const neutralRules = {
      kind: "cup-second-leg", format: knockout(2, false, true),
      firstLeg: { leg: 1, homeClubId: fixture.awayClubId, awayClubId: fixture.homeClubId, homeGoals: 0, awayGoals: 0 }
    } as const;
    const removed = {
      minute: 46, side: "home", outOccurrenceId: valid.home.starters[9]!.occurrenceId!, reason: "injected_removal"
    } as const;
    const defaultFixture = scenario === "cup-rules" ? { ...fixture, rules: neutralRules } : fixture;
    const explicitFixture = scenario === "cup-rules"
      ? { ...fixture, rules: { ...neutralRules, awayGoalsAfterExtraTime: undefined } }
      : fixture;
    const omissions = scenario === "field-change" ? [removed] : [];
    const explicit = scenario === "field-change" ? [{ ...removed, inOccurrenceId: undefined }] : [];
    const explicitHome = scenario === "team-profile" ? {
      ...valid.home, coachStyle: undefined,
      players: valid.home.players.map(player => ({ ...player, overallByPosition: undefined }))
    } : valid.home;
    const app = attempts(runtime, { next: () => qaSeed(422) }, async () => ({ home: explicitHome, away: valid.away }));
    const request = { idempotencyKey: key, expectedRevision: BigInt(before.revision) };
    const first = await app.prepare(scope, { ...request, fixture: explicitFixture, changes: explicit });
    const clean = attempts(secondRuntime, { next: () => { throw new Error("Replay pediu nova semente"); } },
      async () => { throw new Error("Replay recarregou o perfil"); });
    expect(await clean.prepare(scope, { ...request, fixture: defaultFixture, changes: omissions })).toEqual({
      attemptId: first.attemptId, replayed: true
    });
    const rows = await readReceipt(scope, key);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.result.input.fixture).toEqual(defaultFixture);
    expect(rows[0]?.result.input.changes).toEqual(omissions);
    expect(rows[0]?.result.input.home).toEqual(valid.home);
    expect((await clean.resume(scope, { idempotencyKey: key, attemptId: first.attemptId })).events.length).toBeGreaterThan(0);
    expect(await state(scope)).toEqual(before);
  }
);

it("prepara confrontos em lote nos dois formatos com os mesmos times e consultas por conjunto", async () => {
  const load = createPostgresMatchInputLoader(runtime);
  const unit = new PostgresUnitOfWork(runtime);
  const proof = [];
  // One additional indexed health/discipline overlay per whole roster batch, independent of fixture count.
  for (const [scope, storageModel, expectedReads] of [[snapshot, "snapshot_v1", 7], [catalog, "catalog_base_v2", 8]] as const) {
    const before = await state(scope);
    const today = { ...fixture, date: before.game_date };
    const fixtures = [today, {
      ...today, matchId: today.matchId + "-return", editionId: today.editionId + "-cup", competitionId: today.competitionId + "-cup",
      homeClubId: today.awayClubId, awayClubId: today.homeClubId
    }, { ...today, matchId: today.matchId + "-repeat" }];

    const measurement = await unit.execute(async transaction => {
      let queries = 0;
      const measured: PostgresQueryExecutor = {
        query(text, values) { queries++; return transaction.query(text, values); }
      };
      const world = new PostgresWorldStateReader(measured);
      const tactics = new PostgresTacticsStore(measured);
      const groupedReader = {
        getMatchPreparationData: world.getMatchPreparationData.bind(world), readMany: tactics.readMany.bind(tactics)
      };
      const grouped = await loadTacticsMatchInputs(groupedReader, scope, fixtures);
      const groupedReads = queries;
      const more = await loadTacticsMatchInputs(groupedReader, scope, [...fixtures, ...fixtures]);
      expect(queries - groupedReads).toBe(groupedReads);
      expect(more).toEqual([...grouped, ...grouped]);
      const bulkReads = queries;
      const isolated = [];
      for (const match of fixtures) {
        isolated.push(await loadTacticsMatchInput(Object.assign(transaction, { world, tactics }), scope, match));
      }
      return { grouped, isolated, groupedReads, isolatedReads: queries - bulkReads };
    }, { isolationLevel: "REPEATABLE READ", readOnly: true });

    expect(measurement.grouped).toEqual(measurement.isolated);
    expect(measurement.groupedReads).toBe(expectedReads);
    expect(measurement.isolatedReads).toBeGreaterThan(measurement.groupedReads);
    expect(await load(scope, fixtures)).toEqual(measurement.isolated);
    expect(await load(scope, [...fixtures].reverse())).toEqual([...measurement.isolated].reverse());
    expect(await state(scope)).toEqual(before);
    proof.push({ storageModel, fixtures: fixtures.length, groupedReads: measurement.groupedReads, isolatedReads: measurement.isolatedReads });
  }
  await expect(load({ accountId: catalog.accountId, saveId: snapshot.saveId }, [fixture])).rejects.toMatchObject({
    code: "CAREER_WORLD_NOT_READY"
  });
  console.info("R3 D " + JSON.stringify(proof));
});

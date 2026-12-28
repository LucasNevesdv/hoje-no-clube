import { createHash, randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { Pool, PoolClient, QueryResult } from "pg";
import { createBackendComposition } from "../../src/shared/composition.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { PostgresSaveRecovery } from "../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import { PostgresTransaction } from "../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js";
import { calendarRecoveryTables } from "../../src/modules/save-context/domain/recovery-calendar.js";
import type { RecoverySnapshot } from "../../src/modules/save-context/domain/recovery-snapshot.js";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import type { SaveContext } from "../../src/modules/save-context/domain/model.js";
import type { CalendarInput, CalendarFixture } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { CompetitionCalendarApplication, type CalendarCommandResult, type CalendarRescheduleCommand } from "../../src/modules/competition-catalog/application/competition-calendar.js";
import { PostgresCalendarStore } from "../../src/modules/competition-catalog/infrastructure/postgres/postgres-calendar-store.js";
import { PostgresWorldTimeStore } from "../../src/modules/world-time/infrastructure/postgres/postgres-world-time-store.js";
import { readCatalogJson } from "../../src/modules/catalog/infrastructure/json/read-catalog-json.js";
import { CupEngine } from "../../src/modules/competition-catalog/domain/cup/cup-engine.js";
import type { CompetitionPhase, EvidenceClaim } from "../../src/modules/competition-catalog/domain/model.js";
import type { AlignmentDefinition } from "../../src/modules/world-initialization/domain/pre-entry-sport.js";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { alignmentDefinition } from "../fixtures/catalog/alignment-definition.js";
import type { CalendarProcessCommand } from "../fixtures/calendar/qa-r4-process.js";
import { releaseFixturePlayers } from "../fixtures/roster-release.js";

interface MatchRow {
  match_id: string;
  edition_id: string;
  competition_id: string;
  phase_id: string;
  group_id: string;
  date: string;
  home_club_id: string;
  away_club_id: string;
  round_number: number;
  state: "scheduled" | "confirmed";
  home_goals: number | null;
  away_goals: number | null;
}
type Snapshot = Awaited<ReturnType<CompetitionCalendarApplication["snapshot"]>>;
type Appointment = Awaited<ReturnType<CompetitionCalendarApplication["next"]>>;
type CalendarView = Awaited<ReturnType<CompetitionCalendarApplication["query"]>>;
interface CalendarQAProcess {
  pid: number;
  call<T>(request: Exclude<CalendarProcessCommand, { operation: "stop" }>): Promise<T>;
  finish(operation: CalendarProcessCommand): Promise<void>;
}

const year = 2027;
const club = "alignment-0-0";
const owner = randomUUID();
const foreign = randomUUID();
const cupOwner = randomUUID();
const copies = new Set<string>();
const children = new Set<ChildProcess>();
let admin: Pool;
let runtime: Pool;
let composition: ReturnType<typeof createBackendComposition>;
let hash: string;

beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  admin = createPostgresPool(settings.migratorUrl, 3);
  runtime = createPostgresPool(settings.runtimeUrl, 3);
  await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
  await verifyDatabaseIdentity(runtime, "test", "futebas_app");
  await runMigrations(admin, "test", resolve("backend/migrations"));
  const bytes = await readFile("backend/tests/fixtures/catalog/catalog-alignment-v1.json");
  const document = JSON.parse(bytes.toString("utf8")) as Record<string, unknown>;
  document._fixture = { purpose: "qa-r4-agenda-durable", synthetic: true };
  const raw = Buffer.from(JSON.stringify(document), "utf8");
  hash = createHash("sha256").update(raw).digest("hex");
  const catalog = validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(admin, runtime, false)).execute({
    sourceSha256: hash, sourceFile: "integration-test/qa-r4-agenda", sourceBytes: raw.length, format: catalog.document.formato
  }, catalog.document, false);
  await new PostgresIdentityReconciliationStore(admin).initializeAssignments(hash);
  for (const [calendar, calendarYear] of [["annual", 2027], ["crossed", 2026], ["crossed", 2027]] as const) {
    const definition = alignmentDefinition(calendar, calendarYear);
    await admin.query(
      `INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition)
       VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [hash, "fixture-division-" + calendar, definition.edition.seasonLabel, JSON.stringify(definition)]
    );
  }
  await new PostgresWorldBasePreparation(admin).prepare(hash);
  await admin.query("INSERT INTO accounts(id) VALUES($1), ($2), ($3)", [owner, foreign, cupOwner]);
  composition = createBackendComposition("test");
  await composition.verifyRuntimeDatabase();
}, 45_000);

afterEach(async () => {
  for (const child of children) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    const exited = once(child, "exit");
    if (child.connected) child.send({ operation: "stop" });
    else child.kill();
    await exited;
  }
  children.clear();
});

afterAll(async () => {
  if (admin) {
    await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
    await admin.query("DELETE FROM save_recovery_copies WHERE destination=ANY($1::text[]) AND source_account_id=ANY($2::uuid[])", [[...copies], [owner, foreign, cupOwner]]);
    await admin.query("DELETE FROM accounts WHERE id=ANY($1::uuid[])", [[owner, foreign, cupOwner]]);
  }
  await composition?.close();
  await runtime?.end();
  await admin?.end();
});

async function startProcess(): Promise<CalendarQAProcess> {
  const child = spawn(process.execPath, ["--import", "tsx", "backend/tests/fixtures/calendar/qa-r4-process.ts"],
    { stdio: ["ignore", "ignore", "pipe", "ipc"], windowsHide: true });
  children.add(child);
  let childError = "";
  child.stderr?.on("data", (chunk: Buffer) => { childError += chunk.toString("utf8"); });
  type Reply = { pid?: number; ok?: boolean; value?: unknown; error?: string };
  function message(): Promise<Reply> {
    return new Promise((resolveReply, reject) => {
      const onMessage = (value: unknown) => {
        child.off("exit", onExit);
        resolveReply(value as Reply);
      };
      const onExit = (code: number | null) => {
        child.off("message", onMessage);
        reject(new Error("Processo de agenda encerrou antes da resposta: " + code + " " + childError.slice(-250)));
      };
      child.once("message", onMessage);
      child.once("exit", onExit);
    });
  }
  const ready = await message();
  if (!ready.pid) throw new Error("Processo da agenda não informou PID.");
  return {
    pid: ready.pid,
    async call<T>(request: Exclude<CalendarProcessCommand, { operation: "stop" }>): Promise<T> {
      const response = message();
      child.send(request);
      const reply = await response;
      if (!reply.ok) throw new Error(reply.error ?? "CALENDAR_QA_NO_RESPONSE");
      return reply.value as T;
    },
    async finish(request: CalendarProcessCommand) {
      const completion = once(child, "exit");
      child.send(request);
      const [code] = await completion;
      expect(code).toBe(0);
      children.delete(child);
    }
  };
}

async function createCareer(slotNumber: number, snapshot = false, accountId = owner, selectedClub = club, source = hash): Promise<SaveContext> {
  const created = await composition.savesApplication.create(accountId, randomUUID(), {
    managerName: "Agenda QA R4 " + slotNumber, catalogVersion: source, clubId: selectedClub, slotNumber
  });
  const scope = { accountId, saveId: created.save.id };
  if (snapshot) await admin.query("UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2", [accountId, scope.saveId]);
  for (let step = 0; step < 50; step++) {
    await composition.worldInitializationWorker.runStep({ saveId: scope.saveId, batchSize: 120 });
    const state = (await admin.query<{ lifecycle_state: string }>(
      "SELECT lifecycle_state FROM saves WHERE account_id=$1 AND id=$2", [accountId, scope.saveId]
    )).rows[0]?.lifecycle_state;
    if (state === "ready") return scope;
    if (state === "recoverable") throw new Error("Fixture da agenda entrou em falha recuperável.");
  }
  throw new Error("Fixture da agenda não inicializou nos lotes esperados.");
}

async function sources(scope: SaveContext, selectedClub = club) {
  const world = (await admin.query<{ world_date: string; storage_model: string; source_sha256: string }>(
    "SELECT world_date::text AS world_date,storage_model,source_sha256 FROM save_worlds WHERE account_id=$1 AND save_id=$2",
    [scope.accountId, scope.saveId]
  )).rows[0]!;
  const rows = (await admin.query<MatchRow>(
    `SELECT m.match_id,m.edition_id,e.definition->'edition'->>'competitionId' AS competition_id,
       m.phase_id,m.group_id,m.match_date::text AS date,m.home_club_id,m.away_club_id,m.round_number,m.state,m.home_goals,m.away_goals
     FROM save_world_matches m JOIN save_world_editions e USING(account_id,save_id,edition_id)
     WHERE m.account_id=$1 AND m.save_id=$2 ORDER BY m.match_date,m.match_id`, [scope.accountId, scope.saveId]
  )).rows;
  const selected = rows.find(row => row.state === "scheduled" && (row.home_club_id === selectedClub || row.away_club_id === selectedClub))!;
  expect(selected).toBeDefined();
  const moved = new Date(Date.parse(selected.date + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10);
  const alternate = new Date(Date.parse(selected.date + "T00:00:00Z") + 2 * 86_400_000).toISOString().slice(0, 10);
  const fixtures: CalendarFixture[] = rows.map(row => ({
    matchId: row.match_id, editionId: row.edition_id, competitionId: row.competition_id,
    phaseId: row.phase_id, groupId: row.group_id, round: row.round_number,
    leg: row.round_number <= 3 ? 1 : 2, homeClubId: row.home_club_id, awayClubId: row.away_club_id,
    plannedDate: row.date, status: row.state, venueId: row.home_club_id,
    fixed: row.match_id !== selected.match_id,
    window: { startDate: row.date, endDate: row.match_id === selected.match_id ? alternate : row.date },
    ...(row.state === "confirmed" ? { effectiveDate: row.date, result: { homeGoals: row.home_goals!, awayGoals: row.away_goals! } } : {})
  }));
  const input: CalendarInput = {
    scope, worldDate: world.world_date, catalogVersion: world.source_sha256, fixtures,
    policy: { source: "synthetic-r4", version: "1", restDays: 0, allowPartial: true, searchBudget: 10_000 },
    venues: [...new Set(fixtures.map(row => row.homeClubId))].map(id => ({ id, physicalId: "physical-" + id }))
  };
  const match = { editionId: selected.edition_id, matchId: selected.match_id };
  return { world, selected, match, input, moved, alternate, originalTuples: rows };
}

async function setCalendarClock(scope: SaveContext, worldDate: string) {
  const connection = await admin.connect();
  try {
    await connection.query("BEGIN");
    await connection.query("UPDATE saves SET world_date=$3 WHERE account_id=$1 AND id=$2", [scope.accountId, scope.saveId, worldDate]);
    await connection.query("UPDATE save_worlds SET world_date=$3 WHERE account_id=$1 AND save_id=$2", [scope.accountId, scope.saveId, worldDate]);
    await connection.query("COMMIT");
  } catch (error) { await connection.query("ROLLBACK"); throw error; }
  finally { connection.release(); }
}

function traceCalendarRead(base: Pool) {
  const queries: Array<{ sql: string; rows: number; bytes: number }> = [];
  function monitoredQuery(target: PoolClient | Pool, value: (...args: never[]) => unknown) {
    return async (...args: unknown[]) => {
      const result = await Reflect.apply(value, target, args) as QueryResult;
      queries.push({ sql: String(args[0]), rows: result.rows.length, bytes: Buffer.byteLength(JSON.stringify(result.rows)) });
      return result;
    };
  }
  function trace(client: PoolClient): PoolClient {
    return new Proxy(client, { get(target, key) {
      const value: unknown = Reflect.get(target, key);
      if (typeof value !== "function") return value;
      return key === "query" ? monitoredQuery(target, value as (...args: never[]) => unknown) : value.bind(target);
    } });
  }
  const pool = new Proxy(base, { get(target, key) {
    if (key === "connect") return async () => trace(await target.connect());
    const value: unknown = Reflect.get(target, key);
    if (typeof value !== "function") return value;
    return key === "query" ? monitoredQuery(target, value as (...args: never[]) => unknown) : value.bind(target);
  } });
  return { queries, app: new CompetitionCalendarApplication(new PostgresCalendarStore(pool)) };
}

async function calendarStats(scope: SaveContext) {
  const objects = await admin.query<{ revisions: number; revision_bytes: number; plan_rows: number; plan_bytes: number; date_rows: number }>(
    `SELECT
      (SELECT count(*)::int FROM save_calendar_publications p WHERE account_id=$1 AND save_id=$2) plan_rows,
      (SELECT coalesce(sum(pg_column_size(p)),0)::int FROM save_calendar_publications p WHERE account_id=$1 AND save_id=$2) plan_bytes,
      (SELECT count(*)::int FROM save_calendar_revisions r WHERE account_id=$1 AND save_id=$2) revisions,
      (SELECT coalesce(sum(pg_column_size(r)),0)::int FROM save_calendar_revisions r WHERE account_id=$1 AND save_id=$2) revision_bytes,
      (SELECT count(*)::int FROM save_calendar_match_dates WHERE account_id=$1 AND save_id=$2) date_rows`, [scope.accountId, scope.saveId]);
  return objects.rows[0]!;
}

it("P01 P02 P05 P07 P08 P09 P14: lê calendário legado e remarcação após saída do escritor, replay e isolamento", async () => {
  const scope = await createCareer(1);
  const control = await createCareer(2, true);
  const fixture = await sources(scope);
  const legacy = await sources(control);
  const writer = await startProcess(), reader = await startProcess();
  expect(writer.pid).not.toBe(reader.pid);
  expect(fixture.world.storage_model).toBe("catalog_base_v2");
  expect(legacy.world.storage_model).toBe("snapshot_v1");
  const fromDb = await reader.call<CalendarView>({ operation: "query", scope: control, query: { year } });
  expect(fromDb?.scheduled.map(item => item.fixture.matchId) ?? []).toContain(legacy.match.matchId);

  const initial = await writer.call<CalendarCommandResult>({ operation: "publish", scope,
    command: { key: "initial", expectedRevision: 0, input: fixture.input } });
  expect(initial.status).toBe("published");
  const request: CalendarRescheduleCommand = {
    key: "rain", expectedRevision: 1, match: fixture.match, date: fixture.moved, reason: "chuva"
  };
  const published = await writer.call<CalendarCommandResult>({ operation: "reschedule", scope, command: request });
  expect(published).toMatchObject({ status: "published", revision: 2,
    changes: [{ match: fixture.match, previousDate: fixture.selected.date, proposedDate: fixture.moved, reason: "chuva" }] });
  expect(await reader.call<Appointment>({ operation: "next", scope, clubId: club, onOrAfter: fixture.selected.date }))
    .toMatchObject({ date: fixture.moved, fixture: fixture.match });
  const day = await reader.call<CalendarView>({ operation: "query", scope,
    query: { period: { startDate: fixture.selected.date, endDate: fixture.alternate }, clubId: club } });
  expect(day).toMatchObject({ revision: 2, scheduled: [{ date: fixture.moved, fixture: fixture.match }] });
  expect(await new PostgresWorldTimeStore(runtime).readNextMatch(scope, club, fixture.selected.date))
    .toEqual({ match_id: fixture.match.matchId, match_date: fixture.moved });

  await writer.finish({ operation: "stop" });
  await reader.finish({ operation: "stop" });
  const reopened = await startProcess();
  expect([writer.pid, reader.pid]).not.toContain(reopened.pid);
  expect(await reopened.call<Snapshot>({ operation: "snapshot", scope })).toMatchObject({
    revision: 2, history: [expect.objectContaining({ match: fixture.match, proposedDate: fixture.moved, reason: "chuva" })]
  });
  expect(await reopened.call<Appointment>({ operation: "next", scope: control, clubId: club, onOrAfter: legacy.selected.date }))
    .toMatchObject({ date: legacy.selected.date, fixture: legacy.match });
  const other = await reopened.call<CalendarView>({ operation: "query", scope: { ...scope, accountId: foreign } })
    .catch(error => ({ error: error instanceof Error ? error.message : String(error) }));
  if (other && "error" in other) expect(other.error).toMatch(/CALENDAR_SCOPE|SAVE_NOT_FOUND|CALENDAR_SAVE/);
  else expect(other).toBeNull();
  await expect(reopened.call({ operation: "reschedule", scope: { ...scope, accountId: foreign }, command: request })).rejects.toThrow();
  const noReply = { ...request, key: "response-lost", expectedRevision: 2, date: fixture.alternate, reason: "novo horário" };
  await reopened.finish({ operation: "reschedule", scope, command: noReply, loseResponse: true });
  const recovered = await startProcess();
  const afterLost = await recovered.call<Snapshot>({ operation: "snapshot", scope });
  expect(afterLost).toMatchObject({ revision: 3, history: [
    expect.objectContaining({ reason: "chuva" }), expect.objectContaining({ reason: "novo horário" })
  ] });
  expect(await recovered.call<CalendarCommandResult>({ operation: "reschedule", scope, command: request })).toEqual(published);
  expect(await recovered.call<CalendarCommandResult>({ operation: "reschedule", scope, command: noReply }))
    .toMatchObject({ revision: 3, status: "published" });
  await expect(recovered.call({ operation: "reschedule", scope, command: { ...request, date: null } })).rejects.toThrow(/RECEIPT_CONFLICT/);
  expect(await recovered.call<Snapshot>({ operation: "snapshot", scope })).toEqual(afterLost);
  const dayAfterBoth = new Date(Date.parse(fixture.alternate + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10);
  await setCalendarClock(scope, dayAfterBoth);
  const afterClock = await recovered.call<Appointment>({ operation: "next", scope, clubId: club, onOrAfter: fixture.selected.date });
  expect(afterClock?.date).not.toBe(fixture.alternate);
  if (afterClock) expect(afterClock.date >= dayAfterBoth).toBe(true);
  const legacyBaseAll = await recovered.call<CalendarView>({ operation: "query", scope: control });
  expect(legacyBaseAll?.scheduled).toHaveLength(legacy.originalTuples.length);
  const expectedNext = legacy.originalTuples.find(row => row.state === "scheduled" && row.match_id !== legacy.match.matchId &&
    (row.home_club_id === club || row.away_club_id === club));
  expect(expectedNext).toBeDefined();
  const focusedInput = { ...legacy.input, fixtures: legacy.input.fixtures.filter(row =>
    calendarMatchKey(row) === calendarMatchKey(legacy.match)).map(row => ({
      ...row, window: { startDate: row.window!.startDate, endDate: expectedNext!.date }
    })) };
  expect(focusedInput.fixtures).toHaveLength(1);
  expect(await recovered.call<CalendarCommandResult>({ operation: "publish", scope: control,
    command: { key: "control-persist", expectedRevision: 0, input: focusedInput } }))
    .toMatchObject({ status: "published", revision: 1 });
  const focused = await recovered.call<CalendarView>({ operation: "query", scope: control });
  expect(focused?.scheduled.map(row => [calendarMatchKey(row.fixture), row.date]))
    .toEqual(legacyBaseAll?.scheduled.map(row => [calendarMatchKey(row.fixture), row.date]));
  await expect(recovered.call<CalendarCommandResult>({ operation: "reschedule", scope: control,
    command: { key: "control-native-collision", expectedRevision: 1, match: legacy.match, date: expectedNext!.date, reason: "colisão em QA" }
  })).rejects.toThrow("CALENDAR_COLLISION_WITH_DURABLE_MATCH");
  expect(await recovered.call<CalendarView>({ operation: "query", scope: control })).toEqual(focused);
  await recovered.call<CalendarCommandResult>({ operation: "reschedule", scope: control,
    command: { key: "control-postpone", expectedRevision: 1, match: legacy.match, date: null, reason: "chuva em QA" } });
  const afterPause = await recovered.call<CalendarView>({ operation: "query", scope: control });
  expect(afterPause?.pending).toContainEqual(expect.objectContaining({ fixture: expect.objectContaining(legacy.match) }));
  expect(afterPause?.scheduled).toHaveLength(legacy.originalTuples.length - 1);
  const pauseInReadModel = await runtime.query<{ date: string | null; state: string }>(
    `SELECT match_date::text AS date, state FROM save_world_calendar_matches
     WHERE account_id=$1 AND save_id=$2 AND match_id=$3`, [control.accountId, control.saveId, legacy.match.matchId]
  );
  expect(pauseInReadModel.rows).toEqual([{ date: null, state: "scheduled" }]);
  expect(await new PostgresWorldTimeStore(runtime).readNextMatch(control, club, legacy.selected.date))
    .toEqual({ match_id: expectedNext?.match_id, match_date: expectedNext?.date });
  const controlBeforeDelete = await recovered.call<Snapshot>({ operation: "snapshot", scope: control });
  const save = await new PostgresWorldTimeStore(runtime).readSave(scope);
  expect(save?.lifecycle_state).toBe("ready");
  const removed = await composition.savesApplication.delete(scope, "qa-r4-delete", BigInt(save!.revision), true);
  expect(removed.result.status).toBe("deleted");
  expect(await calendarStats(scope)).toMatchObject({ revisions: 0, plan_rows: 0, date_rows: 0 });
  expect(await recovered.call<Snapshot>({ operation: "snapshot", scope: control })).toEqual(controlBeforeDelete);
  expect((await calendarStats(control)).plan_rows).toBe(1);
  console.info("AGENDA_R4_REOPEN " + JSON.stringify({ writer: writer.pid, reader: reader.pid, reopened: reopened.pid,
    recovered: recovered.pid, match: fixture.match.matchId, from: fixture.selected.date, to: fixture.moved, replayRevision: published.revision,
    currentRevision: afterLost?.revision }));
}, 35_000);

it("P09: o relógio reutiliza statements na mesma conexão e lê remarcação e adiamento confirmados", async () => {
  const scope = await createCareer(2, false, cupOwner);
  const fixture = await sources(scope);
  const scheduler = composition.competitionCalendarScheduler;
  const client = await runtime.connect();
  async function readClock(check: (clock: PostgresWorldTimeStore) => Promise<void>) {
    await client.query("BEGIN READ ONLY");
    const tx = new PostgresTransaction(client);
    try { await check(new PostgresWorldTimeStore(tx)); }
    finally { tx.markInactive(); await client.query("ROLLBACK"); }
  }
  try {
    for (let execution = 0; execution < 8; execution++) {
      await readClock(async clock => {
        expect(await clock.readNextMatch(scope, club, fixture.selected.date))
          .toEqual({ match_id: fixture.match.matchId, match_date: fixture.selected.date });
        expect(await clock.findMatchBarrier(scope, club, fixture.selected.date)).toEqual({ match_id: fixture.match.matchId });
        expect(await clock.findMatchOnDate(scope, club, fixture.selected.date)).toEqual({ match_id: fixture.match.matchId });
      });
    }
    const prepared = await client.query<{ name: string; executions: number }>(
      `SELECT name,(generic_plans+custom_plans)::int AS executions FROM pg_prepared_statements
       WHERE name=ANY($1::text[]) ORDER BY name`,
      [["world-calendar-next-v1", "world-calendar-barrier-v1", "world-calendar-day-v1"]]);
    expect(prepared.rows.map(row => row.name)).toEqual(["world-calendar-barrier-v1", "world-calendar-day-v1", "world-calendar-next-v1"]);
    expect(prepared.rows.every(row => row.executions >= 8)).toBe(true);
    expect(await scheduler.publish(scope, { key: "prepared-publish", expectedRevision: 0, input: fixture.input }))
      .toMatchObject({ status: "published", revision: 1 });
    expect(await scheduler.reschedule(scope, { key: "prepared-move", expectedRevision: 1, match: fixture.match,
      date: fixture.moved, reason: "chuva QA" })).toMatchObject({ status: "published", revision: 2 });
    await readClock(async clock => {
      expect(await clock.readNextMatch(scope, club, fixture.selected.date))
        .toEqual({ match_id: fixture.match.matchId, match_date: fixture.moved });
      expect(await clock.findMatchBarrier(scope, club, fixture.selected.date)).toBeNull();
      expect(await clock.findMatchOnDate(scope, club, fixture.selected.date)).toBeNull();
      expect(await clock.findMatchOnDate(scope, club, fixture.moved)).toEqual({ match_id: fixture.match.matchId });
      expect(await clock.readNextMatch({ ...scope, accountId: foreign }, club, fixture.selected.date)).toBeNull();
    });
    expect(await scheduler.reschedule(scope, { key: "prepared-postpone", expectedRevision: 2, match: fixture.match,
      date: null, reason: "campo indisponível" })).toMatchObject({ status: "published", revision: 3 });
    await readClock(async clock => {
      expect((await clock.readNextMatch(scope, club, fixture.selected.date))?.match_id).not.toBe(fixture.match.matchId);
      expect(await clock.findMatchOnDate(scope, club, fixture.moved)).toBeNull();
      expect(await clock.findMatchBarrier(scope, club, fixture.moved)).toBeNull();
    });
  } finally { client.release(); }
});

it("P06: mantém um efeito para a primeira publicação e só uma remarcação concorrente na revisão", async () => {
  const scope = await createCareer(3);
  const fixture = await sources(scope);
  const left = await startProcess(), right = await startProcess();
  const sameKey = { operation: "publish", scope, command: { key: "first", expectedRevision: 0, input: fixture.input } } as const;
  const first = await Promise.all([left.call<CalendarCommandResult>(sameKey), right.call<CalendarCommandResult>(sameKey)]);
  expect(first.map(result => result.revision)).toEqual([1, 1]);
  expect(first[0]).toEqual(first[1]);
  const contenders = await Promise.allSettled([
    left.call<CalendarCommandResult>({ operation: "reschedule", scope,
      command: { key: "left", expectedRevision: 1, match: fixture.match, date: fixture.moved, reason: "A" } }),
    right.call<CalendarCommandResult>({ operation: "reschedule", scope,
      command: { key: "right", expectedRevision: 1, match: fixture.match, date: fixture.alternate, reason: "B" } })
  ]);
  const winner = contenders.find(row => row.status === "fulfilled");
  const rejected = contenders.find(row => row.status === "rejected");
  expect(contenders.filter(row => row.status === "fulfilled")).toHaveLength(1);
  expect(winner?.value).toMatchObject({ status: "published", revision: 2 });
  expect(rejected?.reason).toMatchObject({ message: expect.stringMatching(/STALE_REVISION/) });
  const current = await left.call<Snapshot>({ operation: "snapshot", scope });
  expect(current).toMatchObject({ revision: 2, history: [expect.objectContaining({ revision: 2, match: fixture.match })] });
  expect(await right.call<Snapshot>({ operation: "snapshot", scope })).toEqual(current);
  const otherScope = await createCareer(5);
  const otherSources = await sources(otherScope);
  const firstDistinct = await Promise.allSettled(["unique-left", "unique-right"].map((key, index) =>
    (index ? right : left).call<CalendarCommandResult>({ operation: "publish", scope: otherScope,
      command: { key, expectedRevision: 0, input: otherSources.input } })));
  expect(firstDistinct.filter(row => row.status === "fulfilled")).toHaveLength(1);
  expect(firstDistinct.find(row => row.status === "rejected")?.reason)
    .toMatchObject({ message: expect.stringMatching(/STALE_REVISION/) });

  // Raise just before storing the receipt for this save. The adapter must roll back every table.
  const faultName = "qa_r4_calendar_" + randomUUID().replaceAll("-", "");
  const fault = (await admin.query<{ valid: boolean }>(`SELECT $1::uuid=$1::uuid AS valid`, [scope.saveId])).rows[0]?.valid;
  expect(fault).toBe(true);
  await admin.query(`CREATE FUNCTION ${faultName}() RETURNS trigger LANGUAGE plpgsql AS $qa_r4$
    BEGIN IF NEW.save_id = '${scope.saveId}'::uuid THEN RAISE EXCEPTION 'QA_R4_BEFORE_RECEIPT'; END IF; RETURN NEW; END;
    $qa_r4$`);
  const change = { key: "rollback-then-retry", expectedRevision: 2, match: fixture.match, date: null, reason: "chuva forte" };
  try {
    await admin.query(`CREATE TRIGGER ${faultName} BEFORE INSERT ON save_calendar_revisions
      FOR EACH ROW EXECUTE FUNCTION ${faultName}()`);
    await expect(left.call({ operation: "reschedule", scope, command: change })).rejects.toThrow("QA_R4_BEFORE_RECEIPT");
    expect(await right.call<Snapshot>({ operation: "snapshot", scope })).toEqual(current);
  } finally {
    await admin.query(`DROP TRIGGER IF EXISTS ${faultName} ON save_calendar_revisions`);
    await admin.query(`DROP FUNCTION ${faultName}()`);
  }
  expect(await right.call<CalendarCommandResult>({ operation: "reschedule", scope, command: change }))
    .toMatchObject({ revision: 3, status: "published", changes: [{ reason: "chuva forte", proposedDate: null }] });
  expect((await new PostgresWorldTimeStore(runtime).readNextMatch(scope, club, fixture.selected.date))?.match_id)
    .not.toBe(fixture.match.matchId);
}, 40_000);

it("P10: cópia real e leitura preservam remarcação e adiamento sem reescrever o original", async () => {
  const scope = await createCareer(4);
  const fixture = await sources(scope), process = await startProcess();
  const recovery = new PostgresSaveRecovery(admin);
  const destination = "qa-r4-" + scope.saveId, pendingCopy = destination + "-pending";
  for (const key of [destination, pendingCopy]) copies.add(key);
  expect(await process.call<CalendarCommandResult>({ operation: "publish", scope,
    command: { key: "first", expectedRevision: 0, input: fixture.input } })).toMatchObject({ status: "published", revision: 1 });
  const schedule = { key: "move", expectedRevision: 1, match: fixture.match, date: fixture.moved, reason: "chuva" };
  expect(await process.call<CalendarCommandResult>({ operation: "reschedule", scope, command: schedule }))
    .toMatchObject({ status: "published", revision: 2 });
  expect(await recovery.copy(scope.saveId, destination)).toMatchObject({ usable: true });
  const loaded = await recovery.loadCopy(destination);
  const serialized = JSON.stringify(loaded.tables);
  expect(serialized.includes(fixture.moved)).toBe(true);
  expect(serialized).toContain("chuva");

  const postpone = { ...schedule, key: "postpone", expectedRevision: 2, date: null, reason: "campo interditado" };
  expect(await process.call<CalendarCommandResult>({ operation: "reschedule", scope, command: postpone }))
    .toMatchObject({ status: "published", revision: 3, plan: { pending: [expect.objectContaining({ fixture: expect.objectContaining(fixture.match) })] } });
  await process.finish({ operation: "stop" });
  expect(await recovery.copy(scope.saveId, pendingCopy)).toMatchObject({ usable: true });
  const pending = await recovery.loadCopy(pendingCopy);
  expect(JSON.stringify(pending.tables)).toContain("campo interditado");
  expect(pending.tables.save_calendar_revisions).toHaveLength(3);
  expect(pending.tables.save_calendar_publications).toHaveLength(1);
  const damaged = await admin.query(`UPDATE save_recovery_copies SET snapshot=snapshot #- '{tables,save_calendar_revisions}'
    WHERE destination=$1 AND source_account_id=$2 AND storage_mode='inline'`, [pendingCopy, scope.accountId]);
  expect(damaged.rowCount).toBe(1);
  await expect(recovery.loadCopy(pendingCopy)).rejects.toThrow();
  const sourceDate = (await admin.query<{ date: string }>(
    "SELECT match_date::text AS date FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND match_id=$3",
    [scope.accountId, scope.saveId, fixture.match.matchId]
  )).rows[0]?.date;
  expect(sourceDate).toBe(fixture.selected.date);
  const reopened = await startProcess();
  const snapshot = await reopened.call<Snapshot>({ operation: "snapshot", scope });
  expect(snapshot).toMatchObject({ revision: 3, history: [
    expect.objectContaining({ reason: "chuva" }), expect.objectContaining({ reason: "campo interditado", proposedDate: null })
  ] });
}, 35_000);

it("P10: recupera um resultado de copa cujos clubes constam apenas na publicação", async () => {
  const document = JSON.parse(await readFile("backend/tests/fixtures/catalog/catalog-small-v1.json", "utf8"));
  document._fixture = { purpose: "qa-r4-copa-confirmada-recovery", synthetic: true };
  const bytes = Buffer.from(JSON.stringify(document), "utf8");
  const catalogVersion = createHash("sha256").update(bytes).digest("hex");
  const catalog = validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(admin, runtime, false)).execute({
    sourceSha256: catalogVersion, sourceFile: "integration-test/qa-r4-copa-confirmada", sourceBytes: bytes.length,
    format: catalog.document.formato
  }, catalog.document, false);
  await new PostgresIdentityReconciliationStore(admin).initializeAssignments(catalogVersion);
  await new PostgresWorldBasePreparation(admin).prepare(catalogVersion);
  const scope = await createCareer(5, false, foreign, "fixture-club-northvale", catalogVersion);
  const recovery = new PostgresSaveRecovery(admin);
  const baseline = "qa-r4-cup-base-" + scope.saveId;
  const destination = "qa-r4-cup-result-" + scope.saveId;
  copies.add(baseline);
  copies.add(destination);
  expect(await recovery.copy(scope.saveId, baseline)).toMatchObject({ usable: true });
  const original = await recovery.loadCopy(baseline);
  const homeClubId = "fixture-club-eastfield", awayClubId = "fixture-club-lakeside";
  expect(original.sharedWorldBase?.referencedCatalogClubIds).toEqual(["fixture-club-northvale"]);
  expect(original.tables.save_world_matches).toEqual([]);
  const worldDate = String(original.save.world_date);
  const fixture: CalendarFixture = { competitionId: "cup-recovery", editionId: "cup-recovery-2027", matchId: "final",
    phaseId: "final", round: 1, leg: 1, homeClubId, awayClubId, status: "confirmed", fixed: true,
    plannedDate: worldDate, effectiveDate: worldDate, result: { homeGoals: 2, awayGoals: 1 }, venueId: "cup-venue",
    window: { startDate: worldDate, endDate: worldDate } };
  const input: CalendarInput = { scope, catalogVersion, worldDate, fixtures: [fixture],
    venues: [{ id: "cup-venue", physicalId: "cup-physical-venue" }],
    policy: { version: "cup-recovery-v1", source: "qa", restDays: 0, allowPartial: false, searchBudget: 1000 } };
  const scheduler = composition.competitionCalendarScheduler;
  const command = { key: "cup-result", expectedRevision: 0, input };
  const unknownClubId = "qa-away-club-outside-catalog";
  await expect(scheduler.publish(scope, { ...command,
    input: { ...input, fixtures: [{ ...fixture, awayClubId: unknownClubId }] } }))
    .rejects.toThrow("CALENDAR_UNKNOWN_DURABLE_PARTICIPANT");
  expect(await scheduler.publish(scope, command)).toMatchObject({ status: "published", revision: 1 });
  expect(await calendarStats(scope)).toMatchObject({ plan_rows: 1, date_rows: 0, revisions: 1 });
  expect(await recovery.diagnose(scope.saveId)).toMatchObject({ usable: true, diagnostics: [] });
  expect(await recovery.copy(scope.saveId, destination)).toMatchObject({ usable: true, diagnostics: [] });
  const copy = await recovery.loadCopy(destination);
  expect(new Set(copy.sharedWorldBase?.referencedCatalogClubIds))
    .toEqual(new Set(["fixture-club-northvale", homeClubId, awayClubId]));
  expect(copy.tables.save_calendar_match_dates).toEqual([]);
  expect(copy.tables.save_calendar_publications).toMatchObject([{ revision: 1,
    plan: { scheduled: [{ date: worldDate, fixture }] } }]);

  // An ID asserted by the publication alone is insufficient without catalog membership.
  const changeClub = (id: string) => admin.query(`UPDATE save_calendar_publications
    SET source=jsonb_set(source,'{fixtures,0,awayClubId}',to_jsonb($3::text))
    WHERE account_id=$1 AND save_id=$2`, [scope.accountId, scope.saveId, id]);
  expect((await changeClub(unknownClubId)).rowCount).toBe(1);
  try {
    expect(await recovery.diagnose(scope.saveId))
      .toMatchObject({ usable: false, diagnostics: ["CALENDAR_RECOVERY_MATCH_INVALID"] });
  } finally { await changeClub(awayClubId); }

  expect(await composition.savesApplication.delete(scope, "delete-cup-source", BigInt(String(original.save.revision)), true))
    .toMatchObject({ result: { status: "deleted" } });
  expect(await scheduler.snapshot(scope)).toBeNull();
  await expect(scheduler.publish(scope, command)).rejects.toThrow("CALENDAR_SAVE_NOT_AVAILABLE");
  expect((await recovery.diagnose(scope.saveId)).usable).toBe(false);
  expect(await recovery.loadCopy(destination)).toEqual(copy);
}, 35_000);

it("P11 e P13: conserva 992 tuplas das edições aplicáveis no PostgreSQL e move só a data autorizada", async () => {
  const bundle = JSON.parse(await readFile("data/catalog/alignments/official-2027-v1.json", "utf8")) as {
    sourceCatalogSha256: string;
    editions: Array<{ divisionId: string; seasonLabel: string; definition: AlignmentDefinition }>;
  };
  const originalCatalog = await readCatalogJson("data/source/futebas_base_completa.json.gz");
  expect(originalCatalog.sourceSha256).toBe(bundle.sourceCatalogSha256);
  const divisionIds = new Set(bundle.editions.map(edition => edition.divisionId));
  const official = originalCatalog.document as Record<string, unknown> & {
    paises: Array<{ divisoes: Array<{ id: string }> }>;
  };
  const subset = {
    ...official,
    _fixture: { synthetic: true, purpose: "qa-r4-calendario-subconjunto-fonte-versionada" },
    paises: official.paises.map(country => ({
      ...country, divisoes: country.divisoes.filter(division => divisionIds.has(division.id))
    })).filter(country => country.divisoes.length > 0),
    jogadores_livres: []
  };
  const bytes = Buffer.from(JSON.stringify(subset), "utf8");
  const variant = createHash("sha256").update(bytes).digest("hex");
  const validated = validateCatalog(subset);
  expect(validated.counts.clubs).toBe(38);
  await new ImportCatalog(new PostgresCatalogStore(admin, runtime, false)).execute({
    sourceSha256: variant, sourceFile: "integration-test/qa-r4-alignment-subset", sourceBytes: bytes.length,
    format: validated.document.formato
  }, validated.document, false);
  await new PostgresIdentityReconciliationStore(admin).initializeAssignments(variant);
  for (const edition of bundle.editions) await admin.query(
    `INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition)
     VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
    [variant, edition.divisionId, edition.seasonLabel, JSON.stringify(edition.definition)]
  );
  await new PostgresWorldBasePreparation(admin).prepare(variant);
  const brazil = bundle.editions.find(edition => edition.definition.edition.id.startsWith("br-"))!;
  const germany = bundle.editions.find(edition => edition.definition.edition.id.startsWith("de-"))!;
  const brazilClub = brazil.definition.datedMatches![0]!.home;
  const germanClub = germany.definition.datedMatches![0]!.home;
  const annual = await createCareer(1, false, foreign, brazilClub, variant);
  const crossed = await createCareer(2, false, foreign, germanClub, variant);
  const fixture = await sources(annual, brazilClub);
  const later = await sources(crossed, germanClub);
  const expected = bundle.editions.flatMap(edition => edition.definition.datedMatches ?? []);
  expect(expected).toHaveLength(992);
  function keys<T extends { editionId: string; matchId: string }>(records: readonly T[]) {
    return new Set(records.map(calendarMatchKey));
  }
  const expectedByYear = Object.fromEntries([2026, 2027, 2028].map(civil =>
    [civil, expected.filter(row => row.date.startsWith(String(civil))).length]));
  expect(expectedByYear).toEqual({ 2026: 126, 2027: 695, 2028: 171 });
  const canonical = new Map(expected.map(row => [calendarMatchKey({ editionId: row.editionId, matchId: row.id }),
    [row.editionId, row.id, row.home, row.away, row.date]]));
  const tuples = (view: NonNullable<CalendarView>) => new Map(view.scheduled.map(row => [
    calendarMatchKey(row.fixture),
    [row.fixture.editionId, row.fixture.matchId, row.fixture.homeClubId, row.fixture.awayClubId, row.date]
  ]));
  const writer = await startProcess();
  const initial = new Map<string, string[]>();
  const initialBySave = new Map<string, Map<string, string[]>>();
  const perCareer = [[annual, fixture], [crossed, later]] as const;
  for (const [scope, check] of perCareer) {
    const byYear = new Map<string, string[]>();
    for (const civil of [2026, 2027, 2028]) {
      const view = await writer.call<CalendarView>({ operation: "query", scope, query: { year: civil } });
      expect(view).not.toBeNull();
      expect(view?.pending).toEqual([]);
      for (const [key, row] of tuples(view!)) byYear.set(key, row);
    }
    expect(new Set(byYear.keys())).toEqual(keys(check.input.fixtures));
    initialBySave.set(scope.saveId, byYear);
    for (const [key, row] of byYear) initial.set(key, row);
  }
  expect(initial).toEqual(canonical);
  const published = await writer.call<CalendarCommandResult>({ operation: "publish", scope: annual,
    command: { key: "reference-initial", expectedRevision: 0, input: fixture.input } });
  expect(published.status).toBe("published");
  const request = { key: "reference-rain", expectedRevision: 1, match: fixture.match, date: fixture.moved, reason: "chuva de QA" };
  expect(await writer.call<CalendarCommandResult>({ operation: "reschedule", scope: annual, command: request }))
    .toMatchObject({ status: "published", revision: 2 });
  await writer.finish({ operation: "stop" });
  const reader = await startProcess();
  const now = new Map<string, string[]>();
  const checkOrder = [crossed, annual];
  for (const scope of checkOrder) {
    const after = await reader.call<CalendarView>({ operation: "query", scope });
    expect(after?.pending).toEqual([]);
    const bySave = tuples(after!);
    if (scope.saveId === crossed.saveId) expect(bySave).toEqual(initialBySave.get(scope.saveId));
    for (const [key, row] of bySave) now.set(key, row);
  }
  const key = calendarMatchKey(fixture.match);
  expect(initial.has(key)).toBe(true);
  expect(now).toHaveProperty("size", 992);
  expect([...now].filter(([matchKey, value]) => JSON.stringify(value) !== JSON.stringify(initial.get(matchKey))))
    .toEqual([[key, [...initial.get(key)!.slice(0, -1), fixture.moved]]]);
  expect((await reader.call<CalendarView>({ operation: "query", scope: crossed }))?.scheduled.find(
    appointment => calendarMatchKey(appointment.fixture) === key)?.date).toBe(fixture.selected.date);
  const samples = new Map<number, Awaited<ReturnType<typeof calendarStats>>>();
  const timings: number[] = [];
  for (let n = 1; n <= 100; n++) {
    const started = performance.now();
    const result = await reader.call<CalendarCommandResult>({ operation: "reschedule", scope: annual, command: {
      ...request, key: "sample-" + n, reason: "alteração medida", expectedRevision: n + 1,
      date: n % 2 ? fixture.alternate : fixture.moved
    } });
    timings.push(performance.now() - started);
    expect(result).toMatchObject({ status: "published", revision: n + 2 });
    if ([1, 10, 100].includes(n)) samples.set(n, await calendarStats(annual));
  }
  const stable = await calendarStats(annual);
  expect(stable).toMatchObject({ plan_rows: 1, revisions: 102, date_rows: 1 });
  for (let n = 0; n < 100; n++) {
    expect(await reader.call<CalendarCommandResult>({ operation: "reschedule", scope: annual, command: request }))
      .toMatchObject({ status: "published", revision: 2 });
  }
  expect(await calendarStats(annual)).toEqual(stable);
  const startRead = performance.now();
  const next = await reader.call<Appointment>({ operation: "next", scope: annual, clubId: brazilClub,
    onOrAfter: fixture.selected.date });
  expect(next?.date).toBe(fixture.moved);
  const nextMs = performance.now() - startRead;
  const traced = traceCalendarRead(runtime);
  expect(await traced.app.next(annual, brazilClub, fixture.selected.date)).toEqual(next);
  expect(traced.queries.map(query => query.rows)).toEqual([1]);
  expect(traced.queries.every(query => !query.sql.includes("save_calendar_revisions"))).toBe(true);
  console.info("AGENDA_R4_STORAGE " + JSON.stringify({ matches: fixture.input.fixtures.length,
    samples: Object.fromEntries(samples), medianUpdateMs: timings.sort((left, right) => left - right)[50],
    nextMs, read: { queries: traced.queries.length, rows: traced.queries.reduce((sum, row) => sum + row.rows, 0),
      bytes: traced.queries.reduce((sum, row) => sum + row.bytes, 0) }, originalReplayRevisions: 100, currentRevision: stable.revisions }));
}, 75_000);

it.each([false, true])("QA-35: vigência invertida no leitor e na cópia sem editar original, snapshot=%s", async snapshot => {
  const scope = await createCareer(snapshot ? 4 : 3, snapshot, foreign);
  const worldTime = new PostgresWorldTimeStore(runtime);
  const payroll = await worldTime.readRosterContracts(scope, club);
  const before = payroll.find(contract => contract.startsOn && contract.endsOn && contract.monthlySalaryCents !== "0");
  expect(before).toBeDefined();
  const player = before!.occurrenceId;
  const data = JSON.stringify({ startsOn: "2027-12-31", endsOn: "2027-01-01" });
  const wrong = snapshot
    ? await admin.query(`UPDATE save_world_players SET base_state=jsonb_set(base_state,'{contractData}',$4::jsonb)
        WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [scope.accountId, scope.saveId, player, data])
    : await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
        VALUES($1,$2,$3,jsonb_build_object('contractData',$4::jsonb))`, [scope.accountId, scope.saveId, player, data]);
  expect(wrong.rowCount).toBe(1);
  const roster = await composition.worldStateReader.getRoster(scope, club);
  const field = roster.players.find(row => row.occurrenceId === player)?.contract;
  const profile = await composition.worldStateReader.getPlayerProfile(scope, player);
  expect(field?.monthlySalaryCents).toBe(before!.monthlySalaryCents);
  expect(field?.remaining).toMatchObject({ state: "unknown", text: "Prazo não informado" });
  expect(profile.contract).toMatchObject({ monthlySalaryCents: before!.monthlySalaryCents, remaining: field?.remaining });
  const until = await worldTime.readRosterContracts(scope, club);
  expect(until.find(row => row.occurrenceId === player)).toMatchObject({
    startsOn: null, endsOn: null, monthlySalaryCents: before!.monthlySalaryCents
  });

  const recovery = new PostgresSaveRecovery(admin);
  const destination = "qa-r4-invalid-contract-" + scope.saveId;
  copies.add(destination);
  const report = await recovery.copy(scope.saveId, destination);
  expect(report.usable).toBe(false);
  expect(report.diagnostics.some(entry => entry.includes("CONTRACT_DATES_INVALID"))).toBe(true);
  await expect(recovery.loadCopy(destination)).rejects.toThrow(/diagnóstico/);
  const fixtureValue = snapshot
    ? await admin.query<{ dates: unknown }>(`SELECT base_state->'contractData' AS dates FROM save_world_players
        WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [scope.accountId, scope.saveId, player])
    : await admin.query<{ dates: unknown }>(`SELECT state_overrides->'contractData' AS dates FROM save_world_player_overrides
        WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [scope.accountId, scope.saveId, player]);
  expect(fixtureValue.rows[0]?.dates).toEqual(JSON.parse(data));
}, 35_000);

const recoveryClub = "fixture-club-northvale";
const recoveryPlayer = "fixture-player-keeper";
const invalidDates = { startsOn: "2027-02-01", endsOn: "2027-01-01" };
const originalValidDates = { startsOn: "2027-01-01", endsOn: "2027-06-01" };
const overrideDates = { startsOn: "2027-02-01", endsOn: "2028-01-01" };

async function prepareCatalogContractFixture(purpose: string, dates: Record<string, string>): Promise<string> {
  const document = JSON.parse(await readFile("backend/tests/fixtures/catalog/catalog-small-v1.json", "utf8"));
  const selectedClub = document.paises[0].divisoes[0].clubes[0];
  const player = (selectedClub.jogadores as Array<{ id: string; contrato: Record<string, unknown> }>)
    .find(row => row.id === recoveryPlayer)!;
  Object.assign(player.contrato, dates);
  document._fixture = { purpose, synthetic: true };
  const bytes = Buffer.from(JSON.stringify(document), "utf8");
  const catalogVersion = createHash("sha256").update(bytes).digest("hex");
  const catalog = validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(admin, runtime, false)).execute({
    sourceSha256: catalogVersion, sourceFile: "integration-test/qa-r4-vigencia-catalogo", sourceBytes: bytes.length,
    format: catalog.document.formato
  }, catalog.document, false);
  await new PostgresIdentityReconciliationStore(admin).initializeAssignments(catalogVersion);
  await new PostgresWorldBasePreparation(admin).prepare(catalogVersion);
  return catalogVersion;
}

async function storeLegacyContractCopy(scope: SaveContext, original: string, destination: string): Promise<RecoverySnapshot> {
  copies.add(destination);
  const { rows } = await admin.query<{ snapshot: RecoverySnapshot }>(
    "SELECT snapshot FROM save_recovery_copies WHERE source_account_id=$1 AND source_save_id=$2 AND destination=$3 AND storage_mode='inline'",
    [scope.accountId, scope.saveId, original]);
  const oldFormat = rows[0]!.snapshot;
  oldFormat.formatVersion = 2;
  for (const table of calendarRecoveryTables) delete oldFormat.tables[table];
  if (oldFormat.sharedWorldBase) delete oldFormat.sharedWorldBase.invalidCatalogContractDates;
  const inserted = await admin.query(`INSERT INTO save_recovery_copies
    (id,destination,source_save_id,source_account_id,source_revision,source_format_version,catalog_version,status,diagnostics,snapshot)
    SELECT $4,$5,source_save_id,source_account_id,source_revision,source_format_version,catalog_version,'usable','[]',$6
      FROM save_recovery_copies WHERE source_account_id=$1 AND source_save_id=$2 AND destination=$3 AND storage_mode='inline'`,
  [scope.accountId, scope.saveId, original, randomUUID(), destination, JSON.stringify(oldFormat)]);
  expect(inserted.rowCount).toBe(1);
  return oldFormat;
}

it("QA-35: a vigência inicial inválida impede folha e recuperação com override ou corte posterior", async () => {
  const catalogVersion = await prepareCatalogContractFixture("qa-r4-vigencia-catálogo-recovery", invalidDates);
  const scope = await createCareer(3, false, cupOwner, recoveryClub, catalogVersion);
  const recovery = new PostgresSaveRecovery(admin);
  const invalid = "qa-r4-base-dates-" + scope.saveId;
  const overridden = invalid + "-override", released = invalid + "-released";
  for (const destination of [invalid, overridden, released]) copies.add(destination);
  const readsProfile = () => composition.worldStateReader.getPlayerProfile(scope, recoveryPlayer);
  const overview = () => composition.financeApplication.overview(scope, recoveryClub, "month", "summary");
  const storedFacts = [scope.accountId, scope.saveId, recoveryPlayer];
  const storedOverrides = () => admin.query(
    "SELECT state_overrides FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", storedFacts);
  expect((await storedOverrides()).rows).toEqual([]);
  expect((await readsProfile()).contract?.remaining.state).toBe("unknown");
  expect(await recovery.diagnose(scope.saveId)).toMatchObject({ usable: false, diagnostics: ["CONTRACT_DATES_INVALID"] });
  expect(await recovery.copy(scope.saveId, invalid)).toMatchObject({ usable: false, diagnostics: ["CONTRACT_DATES_INVALID"] });
  await expect(recovery.loadCopy(invalid)).rejects.toThrow(/diagnóstico/);
  const evidence = await admin.query(`SELECT snapshot#>>'{sharedWorldBase,invalidCatalogContractDates}' AS invalid_count
    FROM save_recovery_copies WHERE source_account_id=$1 AND destination=$2`, [scope.accountId, invalid]);
  expect(evidence.rows).toEqual([{ invalid_count: "1" }]);

  await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
    VALUES($1,$2,$3,jsonb_build_object('contractData',$4::jsonb))`, [...storedFacts, JSON.stringify(overrideDates)]);
  expect((await readsProfile()).contract?.remaining).toMatchObject(overrideDates);
  await expect(overview()).rejects.toThrow("FINANCE_RECURRING_CONTRACT_DATES_MISSING");
  expect(await recovery.diagnose(scope.saveId)).toMatchObject({ usable: false, diagnostics: ["CONTRACT_DATES_INVALID"] });
  expect(await recovery.copy(scope.saveId, overridden)).toMatchObject({ usable: false, diagnostics: ["CONTRACT_DATES_INVALID"] });
  await expect(recovery.loadCopy(overridden)).rejects.toThrow(/diagnóstico/);
  await storeLegacyContractCopy(scope, overridden, overridden + "-legacy");
  await expect(recovery.loadCopy(overridden + "-legacy")).rejects.toThrow("CONTRACT_DATES_INVALID");

  const roster = await composition.worldStateReader.getRoster(scope, recoveryClub);
  expect(await releaseFixturePlayers(admin, { ...scope, catalogVersion, clubId: recoveryClub, effectiveOn: roster.worldDate,
    remaining: roster.players.length - 1, selection: { releaseIds: [recoveryPlayer] } })).toBe(1);
  expect((await readsProfile()).contract).toBeNull();
  await expect(overview()).rejects.toThrow("FINANCE_RECURRING_CONTRACT_DATES_MISSING");
  expect(await recovery.copy(scope.saveId, released)).toMatchObject({ usable: false, diagnostics: ["CONTRACT_DATES_INVALID"] });
  await expect(recovery.loadCopy(released)).rejects.toThrow(/diagnóstico/);
  const baseDates = await admin.query("SELECT contract_data FROM catalog_players WHERE source_sha256=$1 AND id=$2", [catalogVersion, recoveryPlayer]);
  expect(baseDates.rows[0]?.contract_data).toMatchObject(invalidDates);
}, 35_000);

it("QA-35: a folha preserva a origem válida e a cópia preparada usa o override congelado", async () => {
  const catalogVersion = await prepareCatalogContractFixture("qa-r4-vigencia-catalogo-valida", originalValidDates);
  const scope = await createCareer(4, false, cupOwner, recoveryClub, catalogVersion);
  const recovery = new PostgresSaveRecovery(admin);
  const destination = "qa-r4-valid-dates-" + scope.saveId;
  const legacy = destination + "-legacy";
  copies.add(destination);
  const overview = () => composition.financeApplication.overview(scope, recoveryClub, "month", "full");
  const before = await overview();
  expect(before?.agenda).toContainEqual(expect.objectContaining({ date: "2027-01-31", category: "salario_jogadores",
    beneficiary: "Morgan Keeper", cents: "400000" }));
  const storedFacts = [scope.accountId, scope.saveId, recoveryPlayer];
  await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
    VALUES($1,$2,$3,jsonb_build_object('contractData',$4::jsonb))`, [...storedFacts, JSON.stringify(overrideDates)]);
  const profile = await composition.worldStateReader.getPlayerProfile(scope, recoveryPlayer);
  expect(profile.contract?.remaining).toMatchObject(overrideDates);
  expect(await overview()).toEqual(before);
  expect(await recovery.copy(scope.saveId, destination)).toMatchObject({ usable: true, diagnostics: [] });
  const copy = await recovery.loadCopy(destination);
  expect(copy.sharedWorldBase?.invalidCatalogContractDates).toBe(0);
  expect(copy.tables.catalog_players).toBeUndefined();
  expect(copy.tables.save_world_player_overrides).toMatchObject([{ occurrence_id: recoveryPlayer,
    state_overrides: { contractData: overrideDates } }]);
  const frozen = await storeLegacyContractCopy(scope, destination, legacy);
  await admin.query(`UPDATE save_world_player_overrides SET state_overrides=jsonb_build_object('contractData',$4::jsonb)
    WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [...storedFacts, JSON.stringify(invalidDates)]);
  expect(await recovery.diagnose(scope.saveId)).toMatchObject({ usable: false, diagnostics: ["CONTRACT_DATES_INVALID"] });
  expect(await recovery.loadCopy(destination)).toEqual(copy);
  expect(await recovery.loadCopy(legacy)).toEqual(frozen);
}, 35_000);

it("QA-35: snapshot_v1 preserva a fonte da folha após liberar o atleta", async () => {
  const catalogVersion = await prepareCatalogContractFixture("qa-r4-vigencia-catálogo-recovery", invalidDates);
  const scope = await createCareer(5, true, cupOwner, recoveryClub, catalogVersion);
  const recovery = new PostgresSaveRecovery(admin);
  const destination = "qa-r4-snapshot-v1-dates-" + scope.saveId;
  const released = destination + "-released";
  for (const name of [destination, released]) copies.add(name);
  const overview = () => composition.financeApplication.overview(scope, recoveryClub, "month", "summary");
  await expect(overview()).rejects.toThrow("FINANCE_RECURRING_CONTRACT_DATES_MISSING");
  const player = [scope.accountId, scope.saveId, recoveryPlayer];
  await admin.query(`UPDATE save_world_players SET base_state=jsonb_set(base_state,'{contractData}',$4::jsonb)
    WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [...player, JSON.stringify(originalValidDates)]);
  await overview();
  expect(await recovery.copy(scope.saveId, destination)).toMatchObject({ usable: true, diagnostics: [] });
  const old = await recovery.loadCopy(destination);
  expect(old.tables.save_worlds[0]?.storage_model).toBe("snapshot_v1");
  const client = await admin.connect();
  try {
    await client.query("BEGIN");
    expect((await client.query(`UPDATE save_world_players
      SET club_id=NULL,base_state=jsonb_set(base_state,'{contractData}',$4::jsonb)
      WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [...player, JSON.stringify(invalidDates)])).rowCount).toBe(1);
    expect((await client.query(`DELETE FROM save_world_player_contracts
      WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, player)).rowCount).toBe(1);
    await client.query(`INSERT INTO save_finance_salary_cuts(account_id,save_id,kind,subject_id,effective_on,source_type,source_id)
      VALUES($1,$2,'player',$3,$4,'qa.release',$3)`, [...player, String(old.save.world_date)]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
  await expect(overview()).rejects.toThrow("FINANCE_RECURRING_CONTRACT_DATES_MISSING");
  expect(await recovery.copy(scope.saveId, released)).toMatchObject({ usable: false, diagnostics: ["CONTRACT_DATES_INVALID"] });
  await expect(recovery.loadCopy(released)).rejects.toThrow(/diagnóstico/);
  expect(await recovery.loadCopy(destination)).toEqual(old);
  await admin.query(`UPDATE save_world_players SET base_state=jsonb_set(base_state,'{contractData}',$4::jsonb)
    WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [...player, JSON.stringify({ endsOn: old.save.world_date })]);
  await expect(overview()).rejects.toThrow("FINANCE_RECURRING_CONTRACT_DATES_MISSING");
  expect(await recovery.diagnose(scope.saveId)).toMatchObject({ usable: false, diagnostics: ["CONTRACT_DATES_INVALID"] });
}, 35_000);

it("P04: ida de copa segue pendente entre processos e a volta exige o placar efetivo", async () => {
  const scope = await createCareer(1, false, cupOwner);
  const competitionId = "qa-cup";
  const editionId = "qa-cup-2027";
  const phase: CompetitionPhase = {
    id: "final", name: "Final sintética", format: "knockout", groups: [],
    knockout: { legsPerTie: 2, extraTime: approved(false), penalties: approved(false), awayGoals: approved(false) }
  };
  function approved<T>(value: T): EvidenceClaim<T> {
    return { status: "approved", value, decisionRef: "QA-P04", rationale: "regulamento sintético" };
  }
  const template = alignmentDefinition("annual", 2027).edition;
  const edition = {
    ...template, id: editionId, competitionId, format: "knockout" as const, phases: [phase],
    calendar: { ...template.calendar,
      phasePeriods: approved([{ phaseId: phase.id, period: { startDate: "2027-08-10", endDate: "2027-08-18" } }])
    }
  };
  const clubs = [club, "alignment-0-1"];
  const engine = new CupEngine({
    scope: { ...scope, competitionId, editionId, rulesVersion: "qa-cup-v1" },
    phase, entrantClubIds: clubs, knownClubIds: new Set(clubs), seed: "qa-r4-p04",
    drawSource: () => clubs, returnLegHomePolicy: "reverse",
    fixtureSchedule: request => request.leg === 1 ? "2027-08-10" : "2027-08-13"
  });
  const [first, second] = engine.matches();
  expect(first).toBeDefined();
  expect(second).toBeDefined();
  await setCalendarClock(scope, "2027-08-08");
  const venues = clubs.map(id => ({ id, physicalId: "physical-" + id }));
  const input: Omit<CalendarInput, "scope" | "fixtures" | "waitingPhases"> = {
    catalogVersion: hash, worldDate: "2027-08-08", venues,
    policy: { version: "qa-r4-v1", source: "synthetic", restDays: 0, allowPartial: true, searchBudget: 2000 }
  };
  const producer = createBackendComposition("test");
  const sources = [{ kind: "cup" as const, engine, configuration: { edition,
    placement: (match: { homeClubId: string }) => ({ venueId: match.homeClubId })
  } }];
  const match = { editionId, matchId: first!.id };
  try {
    await producer.verifyRuntimeDatabase();
    const schedule = producer.competitionCalendarScheduler;
    expect(await schedule.handleSportingChange(scope, { key: "cup-first", expectedRevision: 0, input, sources }))
      .toMatchObject({ status: "published", revision: 1 });
    const pending = await schedule.reschedule(scope, { match, key: "cup-postpone", expectedRevision: 1, date: null, reason: "chuva" });
    expect(pending.plan.pending.map(row => [row.fixture.matchId, row.diagnostic.code]))
      .toEqual([[first!.id, "POSTPONED"], [second!.id, "DEPENDENCY_PENDING"]]);
  } finally { await producer.close(); }
  const reader = await startProcess();
  const before = await reader.call<CalendarView>({ operation: "query", scope, query: { editionId } });
  expect(before?.scheduled).toEqual([]);
  expect(before?.pending.map(row => [row.fixture.matchId, row.diagnostic.code, row.fixture.result ?? null]))
    .toEqual([[first!.id, "POSTPONED", null], [second!.id, "DEPENDENCY_PENDING", null]]);
  expect(engine.champion()).toBeNull();
  engine.applyResult({
    accountId: scope.accountId, saveId: scope.saveId, competitionId, editionId, rulesVersion: "qa-cup-v1",
    id: "p04-result", phaseId: phase.id, matchId: first!.id, tieId: first!.tieId, leg: first!.leg,
    homeClubId: first!.homeClubId, awayClubId: first!.awayClubId, date: "2027-08-16",
    regulation: { homeGoals: 2, awayGoals: 1 }
  });
  await setCalendarClock(scope, "2027-08-16");
  const afterReceipt = await composition.competitionCalendarScheduler.handleSportingChange(scope, {
    key: "cup-effective-date", expectedRevision: 2, input: { ...input, worldDate: "2027-08-16" }, sources
  });
  expect(afterReceipt).toMatchObject({ revision: 3, status: "published" });
  expect((await reader.call<CalendarView>({ operation: "query", scope, query: { editionId } }))?.scheduled.map(row =>
    [row.fixture.matchId, row.date, row.fixture.result]))
    .toEqual([[first!.id, "2027-08-16", { homeGoals: 2, awayGoals: 1 }], [second!.id, "2027-08-17", null]]);
  expect(engine.champion()).toBeNull();
}, 35_000);

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { catalogMoneyCents } from "../../src/modules/finance/domain/recurring-contracts.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { assignChosenClubContracts, drawOtherClubContractYears } from "../../src/modules/world-initialization/domain/initial-contracts.js";
import { calculatePlayerAgeAtWorldDate } from "../../src/modules/world-initialization/domain/player-age.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { nextCivilDay } from "../../src/modules/world-time/domain/calendar.js";
import { buildServer } from "../../src/presentation/http/server.js";
import { parseApiConfig } from "../../src/presentation/http/api-config.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { createBackendComposition } from "../../src/shared/composition.js";

/**
 * This regression deliberately uses catalog-small-v1, whose _fixture.kind is
 * synthetic-test-only. It proves the real HTTP/worker/ledger path for both
 * storage models with a small, explicitly synthetic catalog. It is not a
 * historical or official-catalog performance proof; TASK-024 C5 owns that.
 * Existing corrupted recovery-copy rejection remains covered by
 * controlled-club.integration.test.ts and is not weakened here.
 */
const trustedOrigin = "http://127.0.0.1:5173";
const syntheticFixturePath = resolve("backend/tests/fixtures/catalog/catalog-small-v1.json");
const sourceSpecificTables = [
  "catalog_import_versions", "catalog_root_data", "catalog_countries", "catalog_divisions", "catalog_clubs",
  "catalog_stadiums", "catalog_coaches", "catalog_players", "catalog_player_positions", "catalog_alignment_editions",
  "identity_occurrence_assignments", "catalog_world_base_versions", "catalog_world_player_base", "catalog_world_club_base",
  "catalog_world_calendar_templates", "catalog_world_edition_templates", "catalog_world_match_templates"
] as const;
const settings = readTestDatabaseSettings();
const runtimeUrl = new URL(settings.runtimeUrl);
const migratorUrl = new URL(settings.migratorUrl);
const expectedQaPort = Number(process.env.WORLD_TIME_EXPECTED_PORT);
const expectedQaCluster = process.env.WORLD_TIME_EXPECTED_CLUSTER;
const guardAbsent = process.env.WORLD_TIME_EXPECTED_PORT === undefined && expectedQaCluster === undefined;

if (!guardAbsent && (!Number.isInteger(expectedQaPort) || expectedQaPort < 1 ||
    expectedQaPort > 65_535 || !expectedQaCluster)) {
  throw new Error("TASK-024 HTTP-worker proof requires explicit WORLD_TIME_EXPECTED_PORT and WORLD_TIME_EXPECTED_CLUSTER guards.");
}
for (const url of guardAbsent ? [] : [runtimeUrl, migratorUrl]) {
  if (url.protocol !== "postgresql:" || url.hostname !== "127.0.0.1" || Number(url.port || "5432") !== expectedQaPort ||
      url.pathname !== "/gestor_futebol_test") {
    throw new Error("TASK-024 HTTP-worker proof requires the explicitly guarded local gestor_futebol_test cluster.");
  }
}
if (!guardAbsent && (runtimeUrl.username !== "futebas_app" || migratorUrl.username !== "futebas_migrator")) {
  throw new Error("TASK-024 HTTP-worker proof requires separate futebas_app and futebas_migrator roles.");
}

const adminPool = createPostgresPool(settings.migratorUrl, 3);
const runtimePool = createPostgresPool(settings.runtimeUrl, 4);
let composition: ReturnType<typeof createBackendComposition> | undefined;
let api: ReturnType<typeof buildServer> | undefined;
let sourceSha256: string | undefined;
let activeCatalogBefore: string | undefined;
let projectionVersion: number | undefined;
const ownedAccountIds = new Set<string>();

function app() {
  if (!composition) throw new Error("TASK-024 test composition is not initialized.");
  return composition;
}

async function assertDatabaseGuard(): Promise<void> {
  await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
  await verifyDatabaseIdentity(adminPool, "test", "futebas_migrator");
  const identity = await adminPool.query<{ cluster: string; port: number; db: string; role: string; owner: string; marker: string }>(
    `SELECT (SELECT system_identifier::text FROM pg_control_system()) cluster,
       inet_server_port() port,current_database() db,current_user role,
       pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
     FROM pg_database WHERE datname=current_database()`
  );
  expect(identity.rows[0]).toEqual({
    cluster: expectedQaCluster,
    port: expectedQaPort,
    db: "gestor_futebol_test",
    role: "futebas_migrator",
    owner: "futebas_migrator",
    marker: "futebas:task-004:test"
  });
  const runtimeRole = await runtimePool.query<{ role: string; db: string; port: number }>(
    "SELECT current_user role,current_database() db,inet_server_port() port"
  );
  expect(runtimeRole.rows[0]).toEqual({ role: "futebas_app", db: "gestor_futebol_test", port: expectedQaPort });
}

async function assertActiveCatalogUnchanged(): Promise<void> {
  if (!activeCatalogBefore) throw new Error("Active catalog baseline was not captured.");
  const active = await adminPool.query<{ source_sha256: string }>(
    "SELECT source_sha256 FROM catalog_import_versions WHERE is_active ORDER BY source_sha256"
  );
  expect(active.rows).toEqual([{ source_sha256: activeCatalogBefore }]);
}

async function assertSyntheticSourceAbsent(): Promise<void> {
  if (!sourceSha256) throw new Error("Synthetic catalog source was not recorded.");
  const remaining: Array<{ table: string; rows: number }> = [];
  for (const table of sourceSpecificTables) {
    const result = await adminPool.query<{ count: number }>(`SELECT count(*)::int count FROM ${table} WHERE source_sha256=$1`, [sourceSha256]);
    remaining.push({ table, rows: result.rows[0]?.count ?? -1 });
  }
  expect(remaining).toEqual(sourceSpecificTables.map(table => ({ table, rows: 0 })));
}

beforeAll(async () => {
  if (guardAbsent) return;
  composition = createBackendComposition("test");
  await assertDatabaseGuard();

  const active = await adminPool.query<{ source_sha256: string }>(
    "SELECT source_sha256 FROM catalog_import_versions WHERE is_active AND status='complete' ORDER BY source_sha256"
  );
  expect(active.rows).toHaveLength(1);
  activeCatalogBefore = active.rows[0]!.source_sha256;

  const migrations = await adminPool.query<{ present: boolean }>(
    "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version='0054_finance_validation_insert_settlement_coverage') present"
  );
  expect(migrations.rows[0]?.present).toBe(true);

  const sourceDocument = JSON.parse((await readFile(syntheticFixturePath)).toString("utf8")) as Record<string, unknown>;
  const fixture = sourceDocument._fixture as Record<string, unknown> | undefined;
  if (fixture?.kind !== "synthetic-test-only") {
    throw new Error("catalog-small-v1 must retain its explicit synthetic-test-only provenance.");
  }
  const countries = sourceDocument.paises as Array<Record<string, unknown>>;
  const testCountry = countries.find(country => country.pais === "Testland");
  const divisions = testCountry?.divisoes as Array<Record<string, unknown>> | undefined;
  const annualDivision = divisions?.find(division => division.id === "fixture-division-annual");
  const clubs = annualDivision?.clubes as Array<Record<string, unknown>> | undefined;
  const northvale = clubs?.find(club => club.id === "fixture-club-northvale");
  if (!clubs || !northvale) throw new Error("Synthetic race fixture could not find its annual Northvale club.");

  // Put sixteen empty clubs before Northvale in the worker's deterministic ID
  // order. The first legitimate finance-recurring batch is therefore a
  // cursor-only batch; the next batch reaches Northvale's synthetic sponsor.
  const dummyBase = structuredClone(northvale);
  for (let index = 0; index < 16; index += 1) {
    const suffix = String(index).padStart(2, "0");
    const id = `aaa-task024-cursor-${suffix}`;
    const dummy = structuredClone(dummyBase);
    dummy.id = id;
    dummy.clube = `TASK-024 Cursor Club ${suffix}`;
    dummy.jogadores = [];
    dummy.estadio = {
      ...(dummy.estadio as Record<string, unknown>),
      id: `fixture-stadium-${id}`,
      nome: `TASK-024 Ground ${suffix}`
    };
    dummy.perfil_treinador = {
      ...(dummy.perfil_treinador as Record<string, unknown>),
      id: `fixture-coach-${id}`,
      nome: `TASK-024 Coach ${suffix}`
    };
    clubs.push(dummy);
  }
  const northvaleFinance = northvale.financeiro as Record<string, unknown>;
  northvale.financeiro = {
    ...northvaleFinance,
    patrocinios_iniciais: [{
      categoria: "master",
      empresa: "TASK-024 synthetic cursor race",
      duracao_anos: 2,
      pagamento: "mensal",
      valor_anual: 1_200,
      valor_mensal: 100
    }]
  };
  sourceDocument._fixture = { ...fixture, variant: `task024-finance-http-worker-${randomUUID()}` };
  const bytes = Buffer.from(JSON.stringify(sourceDocument));
  sourceSha256 = createHash("sha256").update(bytes).digest("hex");
  const validated = validateCatalog(sourceDocument);
  await new ImportCatalog(new PostgresCatalogStore(adminPool, runtimePool, false)).execute({
    sourceSha256,
    sourceFile: "integration-test/TASK-024-finance-http-worker-synthetic.json",
    sourceBytes: bytes.byteLength,
    format: validated.document.formato
  }, validated.document, false);
  await assertActiveCatalogUnchanged();
  const importedVariant = await adminPool.query<{ status: string; is_active: boolean }>(
    "SELECT status,is_active FROM catalog_import_versions WHERE source_sha256=$1", [sourceSha256]
  );
  expect(importedVariant.rows).toEqual([{ status: "complete", is_active: false }]);
  await new PostgresIdentityReconciliationStore(adminPool).initializeAssignments(sourceSha256);
  const prepared = await new PostgresWorldBasePreparation(adminPool).prepare(sourceSha256);
  projectionVersion = prepared.projectionVersion;
  expect(prepared.playerCount).toBe(validated.counts.playerOccurrences);
  expect(prepared.clubCount).toBe(validated.counts.clubs);

  api = buildServer(
    parseApiConfig({ ...process.env, API_LOG_LEVEL: "silent", AUTH_ALLOWED_ORIGIN: trustedOrigin }),
    composition.application,
    composition.authApplication,
    composition.savesApplication,
    composition.catalogApplication,
    composition.worldStateReader,
    composition.tacticsApplication,
    composition.financeApplication,
    composition.worldAdvance
  );
  await api.ready();
}, 120_000);

afterAll(async () => {
  if (guardAbsent) {
    await Promise.all([runtimePool.end(), adminPool.end()]);
    return;
  }
  try {
    if (ownedAccountIds.size) {
      await assertDatabaseGuard();
      for (const accountId of ownedAccountIds) {
        const deleted = await adminPool.query<{ id: string }>("DELETE FROM accounts WHERE id=$1 RETURNING id", [accountId]);
        expect(deleted.rows).toEqual([{ id: accountId }]);
        const absent = await adminPool.query<{ account_present: boolean; saves: number; jobs: number }>(
          `SELECT EXISTS(SELECT 1 FROM accounts WHERE id=$1) account_present,
             (SELECT count(*)::int FROM saves WHERE account_id=$1) saves,
             (SELECT count(*)::int FROM save_world_advance_jobs WHERE account_id=$1) jobs`, [accountId]
        );
        expect(absent.rows).toEqual([{ account_present: false, saves: 0, jobs: 0 }]);
      }
    }
    if (sourceSha256) {
      await assertDatabaseGuard();
      for (const table of [
        "catalog_world_match_templates", "catalog_world_edition_templates", "catalog_world_calendar_templates",
        "catalog_world_club_base", "catalog_world_player_base"
      ]) await adminPool.query(`DELETE FROM ${table} WHERE source_sha256=$1`, [sourceSha256]);
      await adminPool.query("DELETE FROM catalog_world_base_versions WHERE source_sha256=$1", [sourceSha256]);
      await adminPool.query("DELETE FROM identity_occurrence_assignments WHERE source_sha256=$1", [sourceSha256]);
      for (const table of [
        "catalog_player_positions", "catalog_players", "catalog_clubs", "catalog_divisions", "catalog_countries",
        "catalog_stadiums", "catalog_coaches", "catalog_alignment_editions", "catalog_root_data"
      ]) await adminPool.query(`DELETE FROM ${table} WHERE source_sha256=$1`, [sourceSha256]);
      await adminPool.query("DELETE FROM catalog_import_versions WHERE source_sha256=$1 AND is_active=false", [sourceSha256]);
      await assertSyntheticSourceAbsent();
      await assertActiveCatalogUnchanged();
    }
  } finally {
    await Promise.all([
      api?.close(),
      composition?.close(),
      runtimePool.end(),
      adminPool.end()
    ]);
  }
}, 120_000);

interface Credentials {
  accountId: string;
  login: string;
  password: string;
}

async function createAccount(prefix: string): Promise<Credentials> {
  const login = `${prefix}_${randomUUID().replaceAll("-", "")}`;
  const password = `${randomBytes(24).toString("base64url")}A7!`;
  await app().authApplication.createInitialAccount(login, password);
  const result = await adminPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [login.toLocaleLowerCase("en-US")]
  );
  const accountId = result.rows[0]?.account_id;
  if (!accountId) throw new Error("Isolated TASK-024 account was not persisted.");
  ownedAccountIds.add(accountId);
  return { accountId, login, password };
}

async function login(credentials: Credentials): Promise<string> {
  if (!api) throw new Error("TASK-024 HTTP server is not initialized.");
  const response = await api.inject({
    method: "POST", url: "/auth/login", headers: { origin: trustedOrigin },
    payload: { login: credentials.login, password: credentials.password }
  });
  expect(response.statusCode, response.body).toBe(200);
  const cookie = response.headers["set-cookie"]?.toString().split(";", 1)[0] ?? "";
  if (!cookie) throw new Error("Authenticated TASK-024 HTTP session was not returned.");
  return cookie;
}

interface CareerRef {
  accountId: string;
  saveId: string;
  clubId: string;
}

async function createReadyCareer(accountId: string, slotNumber: number, label: string): Promise<CareerRef> {
  if (!sourceSha256) throw new Error("Synthetic catalog source is not ready.");
  const created = await app().savesApplication.create(accountId, randomUUID(), {
    managerName: `TASK-024 ${label}`,
    catalogVersion: sourceSha256,
    clubId: "fixture-club-northvale",
    slotNumber
  });
  const context = { accountId, saveId: created.save.id };
  for (let step = 0; step < 128; step += 1) {
    const view = await app().savesApplication.get(context);
    if (view?.status === "ready") return { ...context, clubId: "fixture-club-northvale" };
    if (!view || view.status === "failed") throw new Error(`Synthetic career initialization failed at step ${step}.`);
    await app().worldInitializationWorker.runStep({ saveId: context.saveId });
  }
  throw new Error("Synthetic career initialization exceeded 128 worker steps.");
}

interface CatalogPlayerForSnapshot {
  id: string;
  club_id: string | null;
  is_free: boolean;
  person_id: string;
  birth_date: string | null;
  base_age_2026: number | null;
  overall: number;
  primary_position: string;
  secondary_positions: string[];
  attributes: unknown;
  summary_attributes: unknown;
  overall_by_position: unknown;
  potential: unknown;
  profile: unknown;
  initial_state: unknown;
  financial_data: Record<string, unknown>;
  contract_data: unknown;
}

async function materializeSyntheticSnapshotV1(career: CareerRef): Promise<void> {
  if (!sourceSha256 || projectionVersion === undefined) throw new Error("Synthetic world base is not ready.");
  const save = await adminPool.query<{ seed: Buffer; world_date: string; base_version: number }>(
    `SELECT s.random_seed seed,w.world_date::text,
       s.world_base_version base_version
     FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
     WHERE s.account_id=$1 AND s.id=$2`, [career.accountId, career.saveId]
  );
  const saveRow = save.rows[0];
  if (!saveRow || saveRow.base_version !== projectionVersion) throw new Error("Synthetic base version mismatch before v1 materialization.");

  await adminPool.query(
    `INSERT INTO save_world_clubs(account_id,save_id,club_id,source_sha256,balance_cents)
     SELECT $1,$2,b.club_id,b.source_sha256,b.balance_cents
       FROM catalog_world_club_base b WHERE b.source_sha256=$3 AND b.projection_version=$4`,
    [career.accountId, career.saveId, sourceSha256, projectionVersion]
  );
  const catalogPlayers = await adminPool.query<CatalogPlayerForSnapshot>(
    `SELECT p.id,p.club_id,p.is_free,identity.person_id::text,p.birth_date::text,p.base_age_2026,
       p.overall,p.primary_position,p.secondary_positions,p.attributes,p.summary_attributes,p.overall_by_position,
       p.potential,p.profile,p.initial_state,p.financial_data,p.contract_data
     FROM catalog_players p JOIN identity_occurrence_assignments identity
       ON identity.source_sha256=p.source_sha256 AND identity.occurrence_id=p.id
     WHERE p.source_sha256=$1 ORDER BY p.id`, [sourceSha256]
  );
  const snapshotPlayers = catalogPlayers.rows.map(player => {
    const clubId = player.is_free ? null : player.club_id;
    const age = calculatePlayerAgeAtWorldDate(player.birth_date, player.base_age_2026, saveRow.world_date);
    return {
      occurrence_id: player.id,
      source_sha256: sourceSha256,
      person_id: player.person_id,
      club_id: clubId,
      age_years: age.ageYears,
      age_basis: age.basis,
      base_state: {
        birthDate: player.birth_date,
        baseAge2026: player.base_age_2026,
        overall: player.overall,
        primaryPosition: player.primary_position,
        secondaryPositions: player.secondary_positions,
        attributes: player.attributes,
        summaryAttributes: player.summary_attributes,
        overallByPosition: player.overall_by_position,
        potential: player.potential,
        profile: player.profile,
        initialState: player.initial_state,
        financialData: player.financial_data,
        contractData: player.contract_data
      },
      evolution_state: {}
    };
  });
  await adminPool.query(
    `INSERT INTO save_world_players(account_id,save_id,occurrence_id,source_sha256,person_id,club_id,
       age_years,age_basis,base_state,evolution_state)
     SELECT $1,$2,occurrence_id,source_sha256,person_id,club_id,age_years,age_basis,base_state,evolution_state
     FROM jsonb_to_recordset($3::jsonb) AS x(occurrence_id text,source_sha256 text,person_id uuid,club_id text,
       age_years integer,age_basis text,base_state jsonb,evolution_state jsonb)`,
    [career.accountId, career.saveId, JSON.stringify(snapshotPlayers)]
  );

  const seed = saveRow.seed.toString("hex");
  const chosenAssignments = new Map(assignChosenClubContracts(seed, career.clubId,
    catalogPlayers.rows.filter(player => !player.is_free && player.club_id === career.clubId).map(player => player.id))
    .map(assignment => [assignment.occurrenceId, assignment]));
  const contracts = catalogPlayers.rows.filter(player => !player.is_free && player.club_id !== null).map(player => {
    const selectedClub = player.club_id === career.clubId;
    const chosen = chosenAssignments.get(player.id);
    const years = selectedClub ? chosen?.yearsRemaining : drawOtherClubContractYears(seed, player.club_id!, player.id);
    const assignment = selectedClub ? chosen?.assignmentKind : "other-club-draw";
    if (years === undefined || assignment === undefined) throw new Error(`Synthetic v1 contract assignment missing for ${player.id}.`);
    return {
      occurrence_id: player.id,
      club_id: player.club_id,
      years_remaining: years,
      monthly_salary_cents: catalogMoneyCents(player.financial_data.salario_mensal),
      assignment_kind: assignment
    };
  });
  await adminPool.query(
    `INSERT INTO save_world_player_contracts(account_id,save_id,occurrence_id,club_id,years_remaining,
       monthly_salary_cents,assignment_kind)
     SELECT $1,$2,occurrence_id,club_id,years_remaining,monthly_salary_cents,assignment_kind
     FROM jsonb_to_recordset($3::jsonb) AS x(occurrence_id text,club_id text,years_remaining smallint,
       monthly_salary_cents bigint,assignment_kind text)`,
    [career.accountId, career.saveId, JSON.stringify(contracts)]
  );
  await adminPool.query("UPDATE saves SET world_model=1,world_base_version=0 WHERE account_id=$1 AND id=$2",
    [career.accountId, career.saveId]);
  await adminPool.query(
    "UPDATE save_worlds SET storage_model='snapshot_v1',world_base_version=NULL WHERE account_id=$1 AND save_id=$2",
    [career.accountId, career.saveId]
  );
  const materialized = await adminPool.query<{ world_model: number; storage_model: string; players: number; contracts: number }>(
    `SELECT s.world_model,w.storage_model,
       (SELECT count(*)::int FROM save_world_players p WHERE p.account_id=s.account_id AND p.save_id=s.id) players,
       (SELECT count(*)::int FROM save_world_player_contracts c WHERE c.account_id=s.account_id AND c.save_id=s.id) contracts
     FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
     WHERE s.account_id=$1 AND s.id=$2`, [career.accountId, career.saveId]
  );
  expect(materialized.rows[0]).toMatchObject({ world_model: 1, storage_model: "snapshot_v1",
    players: catalogPlayers.rowCount, contracts: contracts.length });
}

async function getWorldState(cookie: string, saveId: string) {
  if (!api) throw new Error("TASK-024 HTTP server is not initialized.");
  const response = await api.inject({ method: "GET", url: `/saves/${saveId}/world-time`, headers: { cookie } });
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as {
    worldDate: string;
    revision: string;
    job: { id: string; status: string; targetDate: string } | null;
    nextCommitment: { date: string; kind: string } | null;
  };
}

async function getFinanceOverview(cookie: string, career: CareerRef) {
  if (!api) throw new Error("TASK-024 HTTP server is not initialized.");
  const response = await api.inject({
    method: "GET",
    url: `/saves/${career.saveId}/finance/clubs/${career.clubId}/overview?view=summary`,
    headers: { cookie }
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().finance as { summary: { openingCents: string; cashCents: string } };
}

async function getFinanceLedger(cookie: string, career: CareerRef) {
  if (!api) throw new Error("TASK-024 HTTP server is not initialized.");
  const response = await api.inject({
    method: "GET", url: `/saves/${career.saveId}/finance/clubs/${career.clubId}`, headers: { cookie }
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().finance as { balanceCents: string; entries: unknown[] };
}

async function getObligations(cookie: string, career: CareerRef) {
  if (!api) throw new Error("TASK-024 HTTP server is not initialized.");
  const response = await api.inject({
    method: "GET",
    url: `/saves/${career.saveId}/finance/clubs/${career.clubId}/obligations?page=1&pageSize=100`,
    headers: { cookie }
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().financeObligations as {
    agenda: { obligations: Array<{ obligationId: string; state: string; amountCents: string }> };
  };
}

async function sourceOpeningCents(career: CareerRef, expectedStorageModel: "snapshot_v1" | "catalog_base_v2"): Promise<string> {
  const source = await adminPool.query<{ world_model: number; storage_model: string; model_matches: boolean;
    source_opening: string; persisted_opening: string | null }>(
    `SELECT s.world_model,w.storage_model,
       ((s.world_model=1 AND w.storage_model='snapshot_v1') OR (s.world_model=2 AND w.storage_model='catalog_base_v2')) model_matches,
       CASE WHEN s.world_model=1 THEN snapshot.balance_cents::text ELSE base.balance_cents::text END source_opening,
       opening.opening_balance_cents::text persisted_opening
     FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
     LEFT JOIN save_world_clubs snapshot ON snapshot.account_id=s.account_id AND snapshot.save_id=s.id AND snapshot.club_id=s.current_club_id
     LEFT JOIN catalog_world_club_base base ON base.source_sha256=s.catalog_version_sha256
       AND base.projection_version=s.world_base_version AND base.club_id=s.current_club_id
     LEFT JOIN save_finance_openings opening ON opening.account_id=s.account_id AND opening.save_id=s.id AND opening.club_id=s.current_club_id
     WHERE s.account_id=$1 AND s.id=$2 AND w.storage_model IN ('snapshot_v1','catalog_base_v2')`,
    [career.accountId, career.saveId]
  );
  const row = source.rows[0];
  if (!row) throw new Error("Source opening row is missing for the isolated save.");
  expect(row.storage_model).toBe(expectedStorageModel);
  expect(row.model_matches).toBe(true);
  if (row.persisted_opening !== null) expect(row.persisted_opening).toBe(row.source_opening);
  if (!row.source_opening || BigInt(row.source_opening) < 12_345n) {
    throw new Error("Synthetic source opening balance is too small for the independent-cent oracle.");
  }
  return row.source_opening;
}

async function proveOneCareer(cookie: string, career: CareerRef, label: "snapshot_v1" | "catalog_base_v2") {
  if (!api) throw new Error("TASK-024 HTTP server is not initialized.");
  const beforeWorld = await getWorldState(cookie, career.saveId);
  const beforeOverview = await getFinanceOverview(cookie, career);
  const beforeLedger = await getFinanceLedger(cookie, career);
  expect(beforeOverview.summary.cashCents).toBe(beforeOverview.summary.openingCents);
  expect(beforeLedger.balanceCents).toBe(beforeOverview.summary.openingCents);

  const openingCents = await sourceOpeningCents(career, label);
  expect(beforeOverview.summary.openingCents).toBe(openingCents);
  const dueDate = nextCivilDay(beforeWorld.worldDate);
  const sourceType = "task024.http-worker.synthetic-proof";
  const sourceId = `${label}-${randomUUID()}`;
  const created = await app().financeApplication.createObligation(
    { accountId: career.accountId, saveId: career.saveId }, randomUUID(), BigInt(beforeWorld.revision), {
      direction: "payable",
      clubId: career.clubId,
      counterpartyType: "organization",
      counterpartyId: null,
      counterpartyName: `QA sintético ${label}`,
      beneficiaryId: `task024-${label}`,
      beneficiaryName: `TASK-024 ${label}`,
      category: "TASK-024 synthetic proof",
      sourceType,
      sourceId,
      installmentNumber: 1,
      amountCents: "12345",
      dueDate,
      currency: "BRL"
    }
  );
  expect(created.duplicateOrigin).toBe(false);
  expect(created.obligation).toMatchObject({ state: "scheduled", amountCents: "12345", dueDate });

  const createReceipt = await adminPool.query<{ amount_cents: string; due_date: string; source_id: string }>(
    `SELECT o.amount_cents::text,o.due_date::text,o.source_id
       FROM command_receipts r JOIN save_finance_obligations o ON o.account_id=r.account_id AND o.save_id=r.save_id
         AND o.created_event_id=(r.result->'obligation'->>'createdEventId')::uuid
      WHERE r.account_id=$1 AND r.save_id=$2 AND r.command_id=$3 AND r.command_type='finance.obligation-create'`,
    [career.accountId, career.saveId, created.commandId]
  );
  expect(createReceipt.rows).toEqual([{ amount_cents: "12345", due_date: dueDate, source_id: sourceId }]);
  const expectedCashCents = (BigInt(openingCents) - BigInt(createReceipt.rows[0]!.amount_cents)).toString();

  const afterCreate = await getWorldState(cookie, career.saveId);
  expect(afterCreate.revision).toBe(created.revision);
  expect(afterCreate.nextCommitment).toMatchObject({ date: dueDate, kind: "finance" });
  const obligationsAfterCreate = await getObligations(cookie, career);
  expect(obligationsAfterCreate.agenda.obligations.find(row => row.obligationId === created.obligation.obligationId))
    .toMatchObject({ state: "scheduled", amountCents: "12345" });

  const advanceUrl = `/saves/${career.saveId}/world-time/continue`;
  const requestKey = `task024-${label}-${randomUUID()}`;
  const requestHeaders = { cookie, origin: trustedOrigin, "idempotency-key": requestKey };
  const accepted = await api.inject({ method: "POST", url: advanceUrl, headers: requestHeaders,
    payload: { expectedRevision: created.revision, expectedWorldDate: afterCreate.worldDate } });
  expect(accepted.statusCode, accepted.body).toBe(202);
  expect(accepted.headers["idempotency-replayed"]).toBe("false");
  const acceptedJob = accepted.json().job as { id: string; targetDate: string; status: string };
  expect(acceptedJob).toMatchObject({ targetDate: dueDate, status: "accepted" });

  const replay = await api.inject({ method: "POST", url: advanceUrl, headers: requestHeaders,
    payload: { expectedRevision: created.revision, expectedWorldDate: afterCreate.worldDate } });
  expect([200, 202]).toContain(replay.statusCode);
  expect(replay.headers["idempotency-replayed"]).toBe("true");
  expect(replay.json().job.id).toBe(acceptedJob.id);
  const legacyHash = nodePayloadHasher.hash({ commandType: "world.advance-request", schemaVersion: 1,
    expectedRevision: created.revision, payload: { testTarget: null } });
  const oldReceipt = await adminPool.query(
    `UPDATE command_receipts SET payload_hash=$4
     WHERE account_id=$1 AND save_id=$2 AND idempotency_key=$3
       AND command_type='world.advance-request'`,
    [career.accountId,career.saveId,requestKey,legacyHash]);
  expect(oldReceipt.rowCount).toBe(1);
  const upgradedReplay = await api.inject({ method: "POST", url: advanceUrl, headers: requestHeaders,
    payload: { expectedRevision: created.revision, expectedWorldDate: afterCreate.worldDate } });
  expect(upgradedReplay.statusCode, upgradedReplay.body).toBe(202);
  expect(upgradedReplay.headers["idempotency-replayed"]).toBe("true");
  expect(upgradedReplay.json().job.id).toBe(acceptedJob.id);
  const receiptsAfterReplay = await adminPool.query<{ count: number }>(
    `SELECT count(*)::int count FROM command_receipts
      WHERE account_id=$1 AND save_id=$2 AND idempotency_key=$3 AND command_type='world.advance-request'`,
    [career.accountId, career.saveId, requestKey]
  );
  expect(receiptsAfterReplay.rows[0]?.count).toBe(1);

  let durableState = afterCreate;
  for (let step = 0; step < 12; step += 1) {
    durableState = await getWorldState(cookie, career.saveId);
    if (durableState.job?.id === acceptedJob.id && durableState.job.status === "completed") break;
    const worker = await app().worldAdvance.runStep(career.saveId);
    expect(worker.claimed).toBe(true);
  }
  expect(durableState.job).toMatchObject({ id: acceptedJob.id, status: "completed", targetDate: dueDate });
  expect(durableState.worldDate).toBe(dueDate);
  expect(BigInt(durableState.revision)).toBeGreaterThan(BigInt(created.revision));

  const postCompletionReplay = await api.inject({ method: "POST", url: advanceUrl, headers: requestHeaders,
    payload: { expectedRevision: created.revision, expectedWorldDate: afterCreate.worldDate } });
  expect([200, 202]).toContain(postCompletionReplay.statusCode);
  expect(postCompletionReplay.headers["idempotency-replayed"]).toBe("true");
  expect(postCompletionReplay.json().job.id).toBe(acceptedJob.id);

  const finalOverview = await getFinanceOverview(cookie, career);
  const finalLedger = await getFinanceLedger(cookie, career);
  const finalObligations = await getObligations(cookie, career);
  expect(finalOverview.summary.openingCents).toBe(openingCents);
  expect(finalOverview.summary.cashCents).toBe(expectedCashCents);
  expect(finalLedger.balanceCents).toBe(expectedCashCents);
  expect(finalObligations.agenda.obligations.filter(row => row.obligationId === created.obligation.obligationId))
    .toEqual([expect.objectContaining({ state: "settled", amountCents: "12345" })]);

  const moneyAudit = await adminPool.query<{
    obligation_count: number; obligation_state: string; settled_date: string; amount_cents: string;
    transaction_count: number; entry_count: number; entry_sum: string; cash_delta: string;
    settlement_event_count: number; settlement_outbox_count: number; duplicate_origin_count: number;
    duplicate_settlement_count: number; opening_cents: string; source_opening_cents: string;
    world_date: string; revision: string; job_status: string;
  }>(
    `SELECT
       (SELECT count(*)::int FROM save_finance_obligations o WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=$3) obligation_count,
       o.state obligation_state,o.settled_game_date::text settled_date,o.amount_cents::text amount_cents,
       (SELECT count(*)::int FROM save_finance_transactions t WHERE t.account_id=$1 AND t.save_id=$2 AND t.transaction_id=o.settlement_transaction_id) transaction_count,
       (SELECT count(*)::int FROM save_finance_entries e WHERE e.account_id=$1 AND e.save_id=$2 AND e.transaction_id=o.settlement_transaction_id) entry_count,
       (SELECT coalesce(sum(e.amount_cents),0)::text FROM save_finance_entries e WHERE e.account_id=$1 AND e.save_id=$2 AND e.transaction_id=o.settlement_transaction_id) entry_sum,
       (SELECT coalesce(sum(e.amount_cents),0)::text FROM save_finance_entries e WHERE e.account_id=$1 AND e.save_id=$2 AND e.transaction_id=o.settlement_transaction_id AND e.account_code='cash') cash_delta,
       (SELECT count(*)::int FROM events e WHERE e.account_id=$1 AND e.save_id=$2 AND e.event_type='finance.obligation-settled' AND e.payload->>'obligationId'=$3::text) settlement_event_count,
       (SELECT count(*)::int FROM event_outbox outbox JOIN events e ON e.event_id=outbox.event_id
         WHERE e.account_id=$1 AND e.save_id=$2 AND e.event_type='finance.obligation-settled' AND e.payload->>'obligationId'=$3::text) settlement_outbox_count,
       (SELECT count(*)::int FROM save_finance_obligations origin WHERE origin.account_id=$1 AND origin.save_id=$2
         AND origin.source_type=$4 AND origin.source_id=$5 AND origin.installment_number=1) duplicate_origin_count,
       (SELECT count(*)::int FROM save_finance_transactions tx WHERE tx.account_id=$1 AND tx.save_id=$2
         AND tx.source_type='finance.obligation-settlement' AND tx.source_id=$3::text) duplicate_settlement_count,
       opening.opening_balance_cents::text opening_cents,
       CASE WHEN s.world_model=1 THEN snapshot.balance_cents::text ELSE base.balance_cents::text END source_opening_cents,
       s.world_date::text world_date,s.revision::text revision,j.status job_status
     FROM save_finance_obligations o
     JOIN saves s ON s.account_id=o.account_id AND s.id=o.save_id
     JOIN save_world_advance_jobs j ON j.account_id=o.account_id AND j.save_id=o.save_id AND j.id=$6
     JOIN save_finance_openings opening ON opening.account_id=o.account_id AND opening.save_id=o.save_id AND opening.club_id=o.club_id
     LEFT JOIN save_world_clubs snapshot ON snapshot.account_id=s.account_id AND snapshot.save_id=s.id AND snapshot.club_id=o.club_id
     LEFT JOIN catalog_world_club_base base ON base.source_sha256=s.catalog_version_sha256 AND base.projection_version=s.world_base_version AND base.club_id=o.club_id
     WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=$3`,
    [career.accountId, career.saveId, created.obligation.obligationId, sourceType, sourceId, acceptedJob.id]
  );
  expect(moneyAudit.rows).toEqual([{
    obligation_count: 1, obligation_state: "settled", settled_date: dueDate, amount_cents: "12345",
    transaction_count: 1, entry_count: 2, entry_sum: "0", cash_delta: "-12345",
    settlement_event_count: 1, settlement_outbox_count: 1, duplicate_origin_count: 1,
    duplicate_settlement_count: 1, opening_cents: openingCents, source_opening_cents: openingCents,
    world_date: dueDate, revision: durableState.revision, job_status: "completed"
  }]);

  const afterCounts = await adminPool.query<{ transactions: number; entries: number; finance_events: number; outbox: number; obligations: number }>(
    `SELECT
       (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions,
       (SELECT count(*)::int FROM save_finance_entries WHERE account_id=$1 AND save_id=$2) entries,
       (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2 AND event_type LIKE 'finance.%') finance_events,
       (SELECT count(*)::int FROM event_outbox ob JOIN events ev ON ev.event_id=ob.event_id
         WHERE ev.account_id=$1 AND ev.save_id=$2 AND ev.event_type LIKE 'finance.%') outbox,
       (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) obligations`,
    [career.accountId, career.saveId]
  );
  const noMoreWork = await app().worldAdvance.runStep(career.saveId);
  expect(noMoreWork.claimed).toBe(false);
  const afterNoMoreWork = await adminPool.query<{ transactions: number; entries: number; finance_events: number; outbox: number; obligations: number }>(
    `SELECT
       (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions,
       (SELECT count(*)::int FROM save_finance_entries WHERE account_id=$1 AND save_id=$2) entries,
       (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2 AND event_type LIKE 'finance.%') finance_events,
       (SELECT count(*)::int FROM event_outbox ob JOIN events ev ON ev.event_id=ob.event_id
         WHERE ev.account_id=$1 AND ev.save_id=$2 AND ev.event_type LIKE 'finance.%') outbox,
       (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) obligations`,
    [career.accountId, career.saveId]
  );
  expect(afterNoMoreWork.rows).toEqual(afterCounts.rows);
  expect(afterNoMoreWork.rows[0]?.outbox).toBe(afterNoMoreWork.rows[0]?.finance_events);
}

async function financialScopeSnapshot(career: CareerRef) {
  const result = await adminPool.query<{
    world_date: string;
    revision: string;
    active_jobs: number;
    obligations: number;
    transactions: number;
    entries: number;
    finance_events: number;
    finance_outbox: number;
  }>(
    `SELECT s.world_date::text world_date,s.revision::text revision,
       (SELECT count(*)::int FROM save_world_advance_jobs j WHERE j.account_id=s.account_id AND j.save_id=s.id
         AND j.status IN ('accepted','running','recoverable','diagnostic')) active_jobs,
       (SELECT count(*)::int FROM save_finance_obligations o WHERE o.account_id=s.account_id AND o.save_id=s.id) obligations,
       (SELECT count(*)::int FROM save_finance_transactions t WHERE t.account_id=s.account_id AND t.save_id=s.id) transactions,
       (SELECT count(*)::int FROM save_finance_entries e WHERE e.account_id=s.account_id AND e.save_id=s.id) entries,
       (SELECT count(*)::int FROM events ev WHERE ev.account_id=s.account_id AND ev.save_id=s.id AND ev.event_type LIKE 'finance.%') finance_events,
       (SELECT count(*)::int FROM event_outbox ob JOIN events ev ON ev.event_id=ob.event_id
         WHERE ev.account_id=s.account_id AND ev.save_id=s.id AND ev.event_type LIKE 'finance.%') finance_outbox
     FROM saves s WHERE s.account_id=$1 AND s.id=$2`, [career.accountId, career.saveId]
  );
  if (!result.rows[0]) throw new Error("Race fixture save disappeared.");
  return result.rows[0];
}

interface RecurringRaceProgress {
  revision: string;
  world_date: string;
  recurring_batches: number;
  schedule: { competence: string; cursor_club_id: string | null; completed: boolean } | null;
}

async function readRecurringRaceProgress(career: CareerRef): Promise<RecurringRaceProgress> {
  const result = await adminPool.query<RecurringRaceProgress>(
    `SELECT s.revision::text revision,s.world_date::text world_date,
       (SELECT count(*)::int FROM events e WHERE e.account_id=s.account_id AND e.save_id=s.id
         AND e.event_type='finance.recurring-batch-recorded') recurring_batches,
       (SELECT row_to_json(progress) FROM save_finance_recurring_schedule_progress progress
         WHERE progress.account_id=s.account_id AND progress.save_id=s.id) schedule
     FROM saves s WHERE s.account_id=$1 AND s.id=$2`, [career.accountId, career.saveId]
  );
  if (!result.rows[0]) throw new Error("Recurring race fixture save disappeared.");
  return result.rows[0];
}

async function proveRecurringRevisionRace(cookie: string, career: CareerRef): Promise<void> {
  if (!api) throw new Error("TASK-024 HTTP server is not initialized.");
  const before = await getWorldState(cookie, career.saveId);
  const openingCents = await sourceOpeningCents(career, "catalog_base_v2");
  const maxBatches = 6;
  const cursorOnlyBatches: RecurringRaceProgress[] = [];
  let productiveBatch: { obligations: number; progress: RecurringRaceProgress } | null = null;
  for (let attempt = 0; attempt < maxBatches; attempt += 1) {
    const progressBefore = await readRecurringRaceProgress(career);
    const recurring = await app().financeRecurringWorker.runStep({ saveId: career.saveId });
    expect(recurring.claimed, JSON.stringify({ attempt, recurring, progressBefore })).toBe(true);
    const obligationCount = recurring.obligations ?? 0;
    const progressAfter = await readRecurringRaceProgress(career);
    expect(progressAfter.world_date).toBe(before.worldDate);
    if (obligationCount === 0) {
      expect(progressAfter.revision).toBe(progressBefore.revision);
      expect(progressAfter.recurring_batches).toBe(progressBefore.recurring_batches);
      expect(progressAfter.schedule).not.toEqual(progressBefore.schedule);
      expect(progressAfter.schedule).toMatchObject({ competence: "2027-01-01", completed: false });
      cursorOnlyBatches.push(progressAfter);
      continue;
    }

    expect(obligationCount).toBeGreaterThan(0);
    expect(BigInt(progressAfter.revision)).toBeGreaterThan(BigInt(progressBefore.revision));
    expect(progressAfter.recurring_batches).toBe(progressBefore.recurring_batches + 1);
    const recorded = await adminPool.query<{ revision: string; count: string }>(
      `SELECT aggregate_revision::text revision,payload->>'count' count
         FROM events WHERE account_id=$1 AND save_id=$2 AND event_type='finance.recurring-batch-recorded'
         ORDER BY aggregate_revision DESC LIMIT 1`, [career.accountId, career.saveId]
    );
    expect(recorded.rows).toEqual([{
      revision: progressAfter.revision,
      count: String(obligationCount)
    }]);
    productiveBatch = { obligations: obligationCount, progress: progressAfter };
    break;
  }
  if (!productiveBatch) throw new Error(`No productive recurring batch after ${maxBatches} bounded real worker steps.`);
  expect(cursorOnlyBatches).toHaveLength(1);
  expect(cursorOnlyBatches[0]?.schedule?.cursor_club_id).toBe("aaa-task024-cursor-15");
  const afterRecurring = await getWorldState(cookie, career.saveId);
  expect(afterRecurring.worldDate).toBe(before.worldDate);
  expect(BigInt(afterRecurring.revision)).toBeGreaterThan(BigInt(before.revision));
  expect(afterRecurring.revision).toBe(productiveBatch.progress.revision);
  expect(afterRecurring.job).toBeNull();
  const beforeStaleRequest = await financialScopeSnapshot(career);
  expect(beforeStaleRequest.revision).toBe(afterRecurring.revision);
  expect(beforeStaleRequest.active_jobs).toBe(0);

  const staleRequestKey = `task024-stale-rebase-${randomUUID()}`;
  const staleRequestHeaders = { cookie, origin: trustedOrigin, "idempotency-key": staleRequestKey };
  const staleRequest = await api.inject({
    method: "POST",
    url: `/saves/${career.saveId}/world-time/continue`,
    headers: staleRequestHeaders,
    payload: { expectedRevision: before.revision, expectedWorldDate: before.worldDate }
  });
  expect(staleRequest.statusCode, staleRequest.body).toBe(202);
  expect(staleRequest.headers["idempotency-replayed"]).toBe("false");
  const rebasedJob = staleRequest.json().job as { id: string; status: string; originDate: string; targetDate: string; worldDate: string };
  const targetDate = nextCivilDay(before.worldDate);
  expect(rebasedJob).toMatchObject({
    status: "accepted", originDate: before.worldDate, targetDate, worldDate: before.worldDate
  });
  const acceptedState = await getWorldState(cookie, career.saveId);
  expect(acceptedState).toMatchObject({
    worldDate: before.worldDate,
    revision: afterRecurring.revision,
    job: { id: rebasedJob.id, status: "accepted", targetDate }
  });
  const jobsAfterAccept = await adminPool.query<{
    count: number; active: number; requested_revision: string; origin_date: string; target_date: string; status: string;
  }>(
    `SELECT count(*)::int count,
       count(*) FILTER (WHERE status IN ('accepted','running','recoverable','diagnostic'))::int active,
       min(requested_revision)::text requested_revision,min(origin_date)::text origin_date,
       min(target_date)::text target_date,min(status) status
     FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2`, [career.accountId, career.saveId]
  );
  expect(jobsAfterAccept.rows).toEqual([{
    count: 1, active: 1, requested_revision: afterRecurring.revision,
    origin_date: before.worldDate, target_date: targetDate, status: "accepted"
  }]);
  expect(await financialScopeSnapshot(career)).toEqual({ ...beforeStaleRequest, active_jobs: 1 });

  const staleReplay = await api.inject({
    method: "POST", url: `/saves/${career.saveId}/world-time/continue`, headers: staleRequestHeaders,
    payload: { expectedRevision: before.revision, expectedWorldDate: before.worldDate }
  });
  expect([200, 202]).toContain(staleReplay.statusCode);
  expect(staleReplay.headers["idempotency-replayed"]).toBe("true");
  expect(staleReplay.json().job.id).toBe(rebasedJob.id);
  expect(await adminPool.query<{ count: number }>(
    `SELECT count(*)::int count FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2`,
    [career.accountId, career.saveId]
  )).toMatchObject({ rows: [{ count: 1 }] });

  let durableState = acceptedState;
  for (let step = 0; step < 12; step += 1) {
    durableState = await getWorldState(cookie, career.saveId);
    if (durableState.job?.id === rebasedJob.id && durableState.job.status === "completed") break;
    const worker = await app().worldAdvance.runStep(career.saveId);
    expect(worker.claimed).toBe(true);
  }
  expect(durableState).toMatchObject({
    worldDate: targetDate, job: { id: rebasedJob.id, status: "completed", targetDate }
  });
  const completedScope = await financialScopeSnapshot(career);
  expect(completedScope).toMatchObject({
    world_date: targetDate, active_jobs: 0
  });
  expect(completedScope.obligations).toBeGreaterThanOrEqual(beforeStaleRequest.obligations);
  expect(completedScope.transactions).toBeGreaterThan(beforeStaleRequest.transactions);
  expect(completedScope.entries).toBe(completedScope.transactions * 2);
  const overview = await getFinanceOverview(cookie, career);
  const ledger = await getFinanceLedger(cookie, career);
  expect(overview.summary.openingCents).toBe(openingCents);
  expect(overview.summary.cashCents).toBe(ledger.balanceCents);
  expect((await getObligations(cookie, career)).agenda.obligations.length).toBeLessThanOrEqual(completedScope.obligations);

  // A real non-financial revision at the same world date must remain fail-closed.
  const beforeControlTransition = await getWorldState(cookie, career.saveId);
  const transitioned = await app().worldAdvance.transitionControlledClub(
    { accountId: career.accountId, saveId: career.saveId }, randomUUID(), BigInt(beforeControlTransition.revision),
    "fixture-club-eastfield"
  );
  expect(transitioned).toMatchObject({
    fromClubId: career.clubId, toClubId: "fixture-club-eastfield", replayed: false,
    revision: (BigInt(beforeControlTransition.revision) + 1n).toString()
  });
  const controlEvent = await adminPool.query<{ event_type: string; aggregate_revision: string; effective_game_date: string }>(
    `SELECT event_type,aggregate_revision::text,effective_game_date::text FROM events
      WHERE account_id=$1 AND save_id=$2 AND event_type='world.controlled-club-transitioned'
        AND aggregate_revision=$3::bigint`,
    [career.accountId, career.saveId, transitioned.revision]
  );
  expect(controlEvent.rows).toEqual([{
    event_type: "world.controlled-club-transitioned",
    aggregate_revision: transitioned.revision,
    effective_game_date: targetDate
  }]);
  const beforeFailClosed = await getWorldState(cookie, career.saveId);
  expect(beforeFailClosed).toMatchObject({
    worldDate: targetDate, revision: transitioned.revision,
    job: { id: rebasedJob.id, status: "completed", targetDate }
  });
  const failClosedScope = await financialScopeSnapshot(career);
  const staleAfterNonFinancial = await api.inject({
    method: "POST", url: `/saves/${career.saveId}/world-time/continue`,
    headers: { cookie, origin: trustedOrigin, "idempotency-key": `task024-stale-control-${randomUUID()}` },
    payload: { expectedRevision: beforeControlTransition.revision, expectedWorldDate: targetDate }
  });
  expect(staleAfterNonFinancial.statusCode, staleAfterNonFinancial.body).toBe(409);
  expect(staleAfterNonFinancial.json()).toMatchObject({ error: "career_changed" });
  expect(await getWorldState(cookie, career.saveId)).toMatchObject({
    worldDate: targetDate, revision: transitioned.revision,
    job: { id: rebasedJob.id, status: "completed", targetDate }
  });
  expect(await financialScopeSnapshot(career)).toEqual(failClosedScope);
  const jobsAfterFailClosed = await adminPool.query<{ count: number; active: number }>(
    `SELECT count(*)::int count,
       count(*) FILTER (WHERE status IN ('accepted','running','recoverable','diagnostic'))::int active
      FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2`, [career.accountId, career.saveId]
  );
  expect(jobsAfterFailClosed.rows).toEqual([{ count: 1, active: 0 }]);
}

(guardAbsent ? test.skip : test)("TASK-024: HTTP continue/replay and the real worker reconcile synthetic snapshot_v1 and catalog_base_v2 saves", async () => {
  await assertDatabaseGuard();
  const owner = await createAccount("task024_http_worker_owner");
  const other = await createAccount("task024_http_worker_other");
  const ownerCookie = await login(owner);
  const otherCookie = await login(other);

  const snapshot = await createReadyCareer(owner.accountId, 1, "snapshot v1");
  const prepared = await createReadyCareer(owner.accountId, 2, "catalog base v2");
  const control = await createReadyCareer(owner.accountId, 3, "control save");
  const race = await createReadyCareer(owner.accountId, 4, "stale revision race");
  await materializeSyntheticSnapshotV1(snapshot);

  const controlBefore = await getWorldState(ownerCookie, control.saveId);
  const controlCountsBefore = await financialScopeSnapshot(control);
  await proveOneCareer(ownerCookie, snapshot, "snapshot_v1");
  await proveOneCareer(ownerCookie, prepared, "catalog_base_v2");
  // Catalog revenue is now scheduled on its actual monthly due date. Keep this
  // synthetic race career at that date so the standalone worker has real work.
  await adminPool.query(`UPDATE saves SET world_date='2027-01-31'
    WHERE account_id=$1 AND id=$2`, [race.accountId, race.saveId]);
  await adminPool.query(`UPDATE save_worlds SET world_date='2027-01-31'
    WHERE account_id=$1 AND save_id=$2`, [race.accountId, race.saveId]);
  await proveRecurringRevisionRace(ownerCookie, race);
  const controlAfter = await getWorldState(ownerCookie, control.saveId);
  const controlCountsAfter = await financialScopeSnapshot(control);
  expect(controlAfter).toMatchObject({ worldDate: controlBefore.worldDate, revision: controlBefore.revision, job: controlBefore.job });
  expect(controlCountsAfter).toEqual(controlCountsBefore);
  expect(controlCountsAfter).toMatchObject({ active_jobs: 0, obligations: 0, transactions: 0, entries: 0, finance_events: 0, finance_outbox: 0 });

  for (const career of [snapshot, prepared, race]) {
    const foreignWorld = await api!.inject({ method: "GET", url: `/saves/${career.saveId}/world-time`, headers: { cookie: otherCookie } });
    const foreignFinance = await api!.inject({ method: "GET",
      url: `/saves/${career.saveId}/finance/clubs/${career.clubId}/overview`, headers: { cookie: otherCookie } });
    expect(foreignWorld.statusCode).toBe(404);
    expect(foreignFinance.statusCode).toBe(404);
  }
  // A second consecutive 409 from another real finance batch is intentionally
  // not claimed: this fixture's proof uses the first durable recurring batch.
  await assertDatabaseGuard();
}, 180_000);

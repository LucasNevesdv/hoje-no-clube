import { createHash, randomBytes, randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createAuthApplication } from "../../src/modules/auth/application/index.js";
import { nodeAuthCrypto, nodePasswordHasher } from "../../src/modules/auth/infrastructure/node-auth-crypto.js";
import { PostgresAuthStore } from "../../src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { createSaveContextApplication } from "../../src/modules/save-context/application/index.js";
import { createSaveLifecycleApplication } from "../../src/modules/save-context/application/use-cases/manage-saves.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { nodeIdGenerator, nodeIdempotentSaveIdGenerator, nodeInitializationSeedGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { PostgresWorldStateReader } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import { parseApiConfig } from "../../src/presentation/http/api-config.js";
import { buildServer } from "../../src/presentation/http/server.js";

const migrationDirectory = resolve("backend/migrations");
const fixturePath = resolve("backend/tests/fixtures/catalog/catalog-small-v1.json");
const fixtureClub = "fixture-club-northvale";
const fixtureOtherAnnualClub = "fixture-club-eastfield";
const fixtureCrossedClub = "fixture-club-lakeside";
const homonymA = "fixture-player-homonym-a";
const homonymB = "fixture-player-homonym-b";
const unknownAgePlayer = "fixture-player-keeper";
const estimatedAgePlayer = "fixture-player-crossed";
const accountIds: string[] = [];
const children: ChildProcess[] = [];
let runtimePool: Pool;
let migratorPool: Pool;
let catalogVersion = "";
let owner: { accountId: string; login: string; password: string; cookie: string };
let other: { accountId: string; login: string; password: string; cookie: string };
let saves: ReturnType<typeof createSaveLifecycleApplication>;
let reader: PostgresWorldStateReader;
let server: ReturnType<typeof buildServer>;
let apiBaseUrl = "";

async function startWorker(saveId: string): Promise<void> {
  const child = spawn(process.execPath, ["--import", "tsx", "backend/src/workers/main.ts", "--target=test", `--save-id=${saveId}`, "--once"], {
    cwd: process.cwd(), env: process.env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"]
  });
  children.push(child);
  let output = "";
  child.stdout?.on("data", (chunk) => output += String(chunk));
  child.stderr?.on("data", (chunk) => output += String(chunk));
  await new Promise<void>((resolvePromise, reject) => {
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolvePromise() : reject(new Error(`Worker terminou com ${String(code)}: ${output.slice(-1200)}`)));
  });
}

async function createAccount(login: string) {
  const password = `${randomBytes(24).toString("base64url")}A7!`;
  const creator = createAuthApplication(new PostgresAuthStore(migratorPool), nodePasswordHasher, nodeAuthCrypto,
    { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 });
  await creator.createInitialAccount(login, password);
  const credential = await migratorPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [login.toLocaleLowerCase("en-US")]
  );
  const accountId = credential.rows[0]?.account_id;
  if (!accountId) throw new Error("Conta de teste não foi criada.");
  accountIds.push(accountId);
  return { accountId, login, password };
}

async function login(input: { accountId: string; login: string; password: string }) {
  const response = await fetch(`${apiBaseUrl}/auth/login`, {
    method: "POST", headers: { origin: "http://127.0.0.1:5173", "content-type": "application/json" },
    body: JSON.stringify({ login: input.login, password: input.password })
  });
  if (!response.ok) throw new Error(`Login de fixture falhou: ${response.status}`);
  const header = response.headers.get("set-cookie");
  if (!header) throw new Error("Sessão HTTP de fixture não recebeu cookie.");
  return { ...input, cookie: header.split(";", 1)[0]! };
}

async function api(path: string, cookie?: string) {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  return fetch(`${apiBaseUrl}${path}`, { headers });
}

async function assertAgeAcrossViews(saveId: string, clubId: string, occurrenceId: string, namePrefix: string, age: number, basis: string) {
  const rosterResponse = await api(`/saves/${saveId}/world/roster?clubId=${encodeURIComponent(clubId)}`, owner.cookie);
  expect(rosterResponse.status).toBe(200);
  const roster = await rosterResponse.json() as { players: Array<{ occurrenceId: string; ageYears: number | null; ageBasis: string }> };
  expect(roster.players.find((player) => player.occurrenceId === occurrenceId)).toMatchObject({
    occurrenceId, ageYears: age, ageBasis: basis
  });

  const searchResponse = await api(
    `/saves/${saveId}/world/players?clubId=${encodeURIComponent(clubId)}&name=${encodeURIComponent(namePrefix)}&minimumAge=${age}&maximumAge=${age}`,
    owner.cookie
  );
  expect(searchResponse.status).toBe(200);
  const search = await searchResponse.json() as { items: Array<{ occurrenceId: string; ageYears: number | null; ageBasis: string }> };
  expect(search.items.find((player) => player.occurrenceId === occurrenceId)).toMatchObject({
    occurrenceId, ageYears: age, ageBasis: basis
  });

  const profileResponse = await api(`/saves/${saveId}/world/players/${occurrenceId}`, owner.cookie);
  expect(profileResponse.status).toBe(200);
  const profile = await profileResponse.json() as { ageYears: number | null; ageBasis: string };
  expect(profile).toMatchObject({ ageYears: age, ageBasis: basis });
  return { roster: age, filteredSearch: age, profile: profile.ageYears };
}

async function createCareer(accountId: string, name: string, slotNumber: number, legacy = false): Promise<string> {
  const created = await saves.create(accountId, `task016-${name}-${randomUUID()}`, {
    name, catalogVersion: catalogVersion, clubId: fixtureClub, slotNumber
  });
  if (legacy) await migratorPool.query("UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2", [accountId, created.save.id]);
  await startWorker(created.save.id);
  return created.save.id;
}

beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  runtimePool = createPostgresPool(settings.runtimeUrl, 8);
  migratorPool = createPostgresPool(settings.migratorUrl, 4);
  await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
  await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
  await runMigrations(migratorPool, "test", migrationDirectory);

  const document = JSON.parse((await readFile(fixturePath)).toString("utf8")) as Record<string, unknown>;
  const countries = document.paises as Array<{
    divisoes: Array<{ id: string; nome: string; clubes: Array<{ jogadores: Array<Record<string, unknown>> }> }>;
  }>;
  const divisions = countries.flatMap((country) => country.divisoes);
  const annualDivision = divisions.find((division) => division.id === "fixture-division-annual");
  const crossedDivision = divisions.find((division) => division.id === "fixture-division-crossed");
  if (!annualDivision || !crossedDivision) throw new Error("Divisões da fixture não foram encontradas.");
  annualDivision.nome = "serie_a";
  crossedDivision.nome = "Bundesliga";
  const players = divisions.flatMap((division) => division.clubes.flatMap((club) => club.jogadores));
  const keeper = players.find((player) => player.id === unknownAgePlayer);
  if (!keeper) throw new Error("Atleta de idade desconhecida não existe na fixture.");
  keeper.data_nascimento = null;
  keeper.idade_base_2026 = null;
  const estimated = players.find((player) => player.id === estimatedAgePlayer);
  if (!estimated) throw new Error("Atleta de idade estimada não existe na fixture.");
  estimated.data_nascimento = null;
  document._fixture = { ...(document._fixture as Record<string, unknown>), variant: `task016-${randomUUID()}` };
  const bytes = Buffer.from(JSON.stringify(document));
  catalogVersion = createHash("sha256").update(bytes).digest("hex");
  const validated = validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(migratorPool, runtimePool, false)).execute({
    sourceSha256: catalogVersion, sourceFile: "integration-test/task016-world-queries.json", sourceBytes: bytes.length,
    format: validated.document.formato
  }, validated.document, false);
  await new PostgresIdentityReconciliationStore(migratorPool).initializeAssignments(catalogVersion);
  await new PostgresWorldBasePreparation(migratorPool).prepare(catalogVersion);

  const authApplication = createAuthApplication(new PostgresAuthStore(runtimePool), nodePasswordHasher, nodeAuthCrypto,
    { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 });
  saves = createSaveLifecycleApplication(new PostgresUnitOfWork(runtimePool), {
    ids: nodeIdGenerator, saveIds: nodeIdempotentSaveIdGenerator, payloadHasher: nodePayloadHasher,
    initializationSeeds: nodeInitializationSeedGenerator
  });
  const saveContext = createSaveContextApplication(new PostgresUnitOfWork(runtimePool), { ids: nodeIdGenerator, payloadHasher: nodePayloadHasher });
  reader = new PostgresWorldStateReader(runtimePool);
  server = buildServer(parseApiConfig({ API_LOG_LEVEL: "silent" }), saveContext, authApplication, saves, undefined, reader);
  await server.listen({ host: "127.0.0.1", port: 0 });
  const address = server.addresses()[0];
  apiBaseUrl = typeof address === "string" ? (address.startsWith("http") ? address : `http://${address}`)
    : address ? `http://${address.address}:${address.port}` : "";
  if (!apiBaseUrl) throw new Error("Servidor HTTP de integração não iniciou.");

  owner = await login(await createAccount(`task016_owner_${randomUUID().replaceAll("-", "")}`));
  other = await login(await createAccount(`task016_other_${randomUUID().replaceAll("-", "")}`));
}, 60_000);

afterAll(async () => {
  if (server) await server.close();
  for (const child of children) if (child.exitCode === null && !child.killed) child.kill();
  if (migratorPool) {
    if (accountIds.length) {
      await migratorPool.query("DELETE FROM save_recovery_copies WHERE source_account_id=ANY($1::uuid[])", [accountIds]);
      await migratorPool.query("DELETE FROM accounts WHERE id=ANY($1::uuid[])", [accountIds]);
    }
    if (catalogVersion) {
      for (const table of ["catalog_world_match_templates", "catalog_world_edition_templates", "catalog_world_calendar_templates", "catalog_world_club_base", "catalog_world_player_base"]) {
        await migratorPool.query(`DELETE FROM ${table} WHERE source_sha256=$1`, [catalogVersion]);
      }
      await migratorPool.query("DELETE FROM catalog_world_base_versions WHERE source_sha256=$1", [catalogVersion]);
      await migratorPool.query("DELETE FROM catalog_players WHERE source_sha256=$1", [catalogVersion]);
      await migratorPool.query("DELETE FROM catalog_clubs WHERE source_sha256=$1", [catalogVersion]);
      await migratorPool.query("DELETE FROM catalog_divisions WHERE source_sha256=$1", [catalogVersion]);
      await migratorPool.query("DELETE FROM catalog_countries WHERE source_sha256=$1", [catalogVersion]);
      await migratorPool.query("DELETE FROM catalog_root_data WHERE source_sha256=$1", [catalogVersion]);
      await migratorPool.query("DELETE FROM catalog_import_versions WHERE source_sha256=$1 AND is_active=false", [catalogVersion]);
    }
  }
  await Promise.all([runtimePool?.end(), migratorPool?.end()]);
});

// Functional aggregate: three initialized worlds and 62 HTTP calls; this budget is not a latency SLA.
it("consulta clubes e jogadores pela sessão HTTP, aplica o estado efetivo e mantém a compatibilidade snapshot", async () => {
  const saveA = await createCareer(owner.accountId, "Career A", 1);
  const saveB = await createCareer(owner.accountId, "Career B", 2);
  const legacySave = await createCareer(owner.accountId, "Legacy", 3, true);
  const pending = await saves.create(owner.accountId, `task016-pending-${randomUUID()}`, {
    name: "Preparing", catalogVersion, clubId: fixtureClub, slotNumber: 4
  });

  const clubSearch = await api(`/saves/${saveA}/world/clubs?countryId=fixture-country-testland&divisionId=fixture-division-annual&name=northvale&page=1&pageSize=1`, owner.cookie);
  expect(clubSearch.status).toBe(200);
  const clubs = await clubSearch.json() as { total: number; page: number; pageSize: number; items: Array<{ id: string; name: string; divisionId: string; divisionName: string }> };
  expect(clubs).toMatchObject({ total: 1, page: 1, pageSize: 1 });
  expect(clubs.items[0]).toMatchObject({ id: fixtureClub, name: "Northvale FC", divisionId: "fixture-division-annual", divisionName: "Série A" });
  const clubProfile = await api(`/saves/${saveA}/world/clubs/${fixtureClub}`, owner.cookie);
  expect(clubProfile.status).toBe(200);
  const clubProfileValue = await clubProfile.json() as { id: string; divisionId: string; divisionName: string };
  expect(clubProfileValue).toMatchObject({ id: fixtureClub, divisionId: "fixture-division-annual", divisionName: "Série A",
    coach: { name: "Coach Northvale FC" }, stadium: { name: "Ground Northvale FC" } });
  const alreadyReadableDivision = await api(`/saves/${saveA}/world/clubs?divisionId=fixture-division-crossed&name=Lakeside`, owner.cookie);
  const displayReadyDivision = await alreadyReadableDivision.json() as { items: Array<{ id: string; divisionName: string }> };
  expect(displayReadyDivision).toMatchObject({ items: [{ id: fixtureCrossedClub, divisionName: "Bundesliga" }] });

  const beforeA = await reader.getRoster({ accountId: owner.accountId, saveId: saveA }, fixtureClub);
  const beforeB = await reader.getRoster({ accountId: owner.accountId, saveId: saveB }, fixtureClub);
  const athleteA = beforeA.players.find((player) => player.occurrenceId === homonymA)!;
  const athleteB = beforeB.players.find((player) => player.occurrenceId === homonymA)!;
  expect(athleteA.contract?.monthlySalaryCents).toBe("400000");
  await migratorPool.query(
    `INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id,state_overrides)
     VALUES($1,$2,$3,true,NULL,'{"overall":74}'::jsonb)`, [owner.accountId, saveA, homonymA]
  );
  await migratorPool.query(
    `INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id,state_overrides)
     VALUES($1,$2,$3,false,NULL,'{"birthDate":"2001-01-02"}'::jsonb)`, [owner.accountId, saveA, homonymB]
  );
  await migratorPool.query(
    `INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents)
     VALUES($1,$2,$3,'released',NULL,NULL,NULL)`, [owner.accountId, saveA, homonymA]
  );
  await migratorPool.query(
    `INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id,state_overrides)
     VALUES($1,$2,$3,false,NULL,'{"marketStatus":"listed_for_loan"}'::jsonb)`, [owner.accountId, saveB, "fixture-player-keeper"]
  );

  const released = await api(`/saves/${saveA}/world/players?marketStatus=free&minimumOverall=74&maximumOverall=74&position=RB`, owner.cookie);
  expect(released.status).toBe(200);
  const releasedPage = await released.json() as { total: number; items: Array<{ occurrenceId: string; club: unknown; contract: unknown; marketStatus: string }> };
  expect(releasedPage).toMatchObject({ total: 1, items: [{ occurrenceId: homonymA, club: null, contract: null, marketStatus: "free" }] });
  const freeRoster = await reader.getRoster({ accountId: owner.accountId, saveId: saveA }, null);
  expect(freeRoster.players.filter(player => player.occurrenceId === homonymA)).toHaveLength(1);
  expect(freeRoster.players.find(player => player.occurrenceId === homonymA)).toMatchObject({ clubId: null, contract: null, overall: 74 });
  expect((await reader.getRoster({ accountId: owner.accountId, saveId: saveA }, fixtureClub)).players.some(player => player.occurrenceId === homonymA)).toBe(false);
  expect((await reader.getRoster({ accountId: owner.accountId, saveId: saveB }, fixtureClub)).players.find(player => player.occurrenceId === homonymA)).toEqual(athleteB);
  const freeProfileResponse = await api(`/saves/${saveA}/world/players/${homonymA}`, owner.cookie);
  expect(freeProfileResponse.status).toBe(200);
  const freeProfile = await freeProfileResponse.json() as { ageYears: number; ageBasis: string; club: unknown; contract: unknown; potential: unknown; history: { preCareer: { status: string }; career: { status: string } } };
  expect(freeProfile).toMatchObject({ ageYears: 26, ageBasis: "birth_date", club: null, contract: null,
    potential: { status: "known", minimum: 60, maximum: 67, confidence: 0.5 },
    history: { preCareer: { status: "unknown" }, career: { status: "unknown" } } });

  const clubRosterA = await api(`/saves/${saveA}/world/players?clubId=${fixtureClub}&position=RB`, owner.cookie);
  const clubRosterB = await api(`/saves/${saveB}/world/players?clubId=${fixtureClub}&name=Alex%20Example`, owner.cookie);
  const freeAResponse = await api(`/saves/${saveA}/world/players?marketStatus=free&name=Alex%20Example`, owner.cookie);
  expect((await clubRosterA.json() as { items: Array<{ occurrenceId: string }> }).items.some((item) => item.occurrenceId === homonymA)).toBe(false);
  expect((await freeAResponse.json() as { items: Array<{ occurrenceId: string }> }).items.map((item) => item.occurrenceId)).toContain(homonymA);
  const bHomonym = await clubRosterB.json() as { items: Array<{ occurrenceId: string; contract: unknown }> };
  expect(bHomonym.items.map((item) => item.occurrenceId)).toContain(homonymA);
  const bProfileResponse = await api(`/saves/${saveB}/world/players/${homonymA}`, owner.cookie);
  const bProfile = await bProfileResponse.json() as { contract: { monthlySalaryCents: string; yearsRemaining: number } | null; club: { id: string; divisionName: string } | null };
  expect(bProfileResponse.status).toBe(200);
  expect(bProfile).toMatchObject({ club: { id: fixtureClub, divisionName: "Série A" }, contract: { monthlySalaryCents: athleteB.contract?.monthlySalaryCents, yearsRemaining: athleteB.contract?.yearsRemaining } });
  expect(bHomonym.items.find(item => item.occurrenceId === homonymA)?.contract).toEqual(bProfile.contract);

  const combinedPlayerFilters = await api(`/saves/${saveB}/world/players?countryId=fixture-country-testland&clubId=${fixtureClub}&name=Alex%20Example&minimumOverall=60&maximumOverall=60`, owner.cookie);
  const combinedPlayers = await combinedPlayerFilters.json() as { total: number; items: Array<{ occurrenceId?: string; club?: { divisionName: string } | null } & Record<string, unknown>> };
  expect(combinedPlayers.total).toBe(1);
  expect(combinedPlayers.items[0]?.occurrenceId).toBe(homonymA);
  expect(combinedPlayers.items[0]?.club?.divisionName).toBe("Série A");
  expect(combinedPlayers.items[0]).not.toHaveProperty("attributes");
  expect(combinedPlayers.items[0]).not.toHaveProperty("potential");

  const homonymsFirst = await api(`/saves/${saveB}/world/players?name=Alex%20Example&page=1&pageSize=1`, owner.cookie);
  const firstPage = await homonymsFirst.json() as { total: number; items: Array<{ occurrenceId: string; contract: unknown }> };
  const homonymsSecond = await api(`/saves/${saveB}/world/players?name=Alex%20Example&page=2&pageSize=1`, owner.cookie);
  const secondPage = await homonymsSecond.json() as { total: number; items: Array<{ occurrenceId: string; contract: unknown }> };
  const repeatedFirst = await api(`/saves/${saveB}/world/players?name=Alex%20Example&page=1&pageSize=1`, owner.cookie);
  expect(firstPage.total).toBe(2);
  expect(firstPage.items[0]?.occurrenceId).toBe(homonymA);
  expect(secondPage.items[0]?.occurrenceId).toBe(homonymB);
  expect((await repeatedFirst.json() as typeof firstPage).items).toEqual(firstPage.items);
  for (const id of [homonymA, homonymB]) {
    const profile = await api(`/saves/${saveB}/world/players/${id}`, owner.cookie);
    const body = await profile.json() as { occurrenceId: string; contract: unknown };
    expect(body.occurrenceId).toBe(id);
    expect((id === homonymA ? firstPage : secondPage).items[0]?.contract).toEqual(body.contract);
  }

  await migratorPool.query(
    `UPDATE save_world_players SET base_state=base_state-'birthDate'-'baseAge2026'
     WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [owner.accountId, legacySave, homonymA]
  );
  await migratorPool.query(
    `UPDATE save_world_players SET base_state=base_state || jsonb_build_object('birthDate','2001-01-02')
     WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [owner.accountId, legacySave, homonymB]
  );
  await migratorPool.query("UPDATE save_worlds SET world_date='2027-12-29' WHERE account_id=$1 AND save_id=$2", [owner.accountId, legacySave]);
  const snapshotAgeBefore = await assertAgeAcrossViews(legacySave, fixtureClub, homonymA, "Alex Example", 26, "birth_date");
  await migratorPool.query("UPDATE save_worlds SET world_date='2027-12-30' WHERE account_id=$1 AND save_id=$2", [owner.accountId, legacySave]);
  const snapshotAgeAfter = await assertAgeAcrossViews(legacySave, fixtureClub, homonymA, "Alex Example", 27, "birth_date");
  await migratorPool.query("UPDATE save_worlds SET world_date='2027-01-01' WHERE account_id=$1 AND save_id=$2", [owner.accountId, legacySave]);
  const snapshotOverrideBefore = await assertAgeAcrossViews(legacySave, fixtureOtherAnnualClub, homonymB, "Alex Example", 25, "birth_date");
  await migratorPool.query("UPDATE save_worlds SET world_date='2027-01-02' WHERE account_id=$1 AND save_id=$2", [owner.accountId, legacySave]);
  const snapshotOverrideAfter = await assertAgeAcrossViews(legacySave, fixtureOtherAnnualClub, homonymB, "Alex Example", 26, "birth_date");

  await migratorPool.query("UPDATE save_worlds SET world_date='2027-01-01' WHERE account_id=$1 AND save_id=ANY($2::uuid[])", [owner.accountId, [saveA, saveB]]);
  const preparedAgeABefore = await assertAgeAcrossViews(saveA, fixtureOtherAnnualClub, homonymB, "Alex Example", 25, "birth_date");
  const preparedAgeBBefore = await assertAgeAcrossViews(saveB, fixtureOtherAnnualClub, homonymB, "Alex Example", 26, "birth_date");
  await migratorPool.query("UPDATE save_worlds SET world_date='2027-01-02' WHERE account_id=$1 AND save_id=ANY($2::uuid[])", [owner.accountId, [saveA, saveB]]);
  const preparedAgeAAfter = await assertAgeAcrossViews(saveA, fixtureOtherAnnualClub, homonymB, "Alex Example", 26, "birth_date");
  const preparedAgeBAfter = await assertAgeAcrossViews(saveB, fixtureOtherAnnualClub, homonymB, "Alex Example", 27, "birth_date");

  await migratorPool.query(
    `UPDATE save_world_player_overrides SET state_overrides='{"birthDate":null}'::jsonb
     WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [owner.accountId, saveA, homonymB]
  );
  const removedBirthDateEstimate = await assertAgeAcrossViews(saveA, fixtureOtherAnnualClub, homonymB, "Alex Example", 27, "base_age_2026_estimate");
  await migratorPool.query(
    `UPDATE save_world_player_overrides SET state_overrides='{"birthDate":null,"baseAge2026":null}'::jsonb
     WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [owner.accountId, saveA, homonymB]
  );
  const explicitlyRemovedProfile = await api(`/saves/${saveA}/world/players/${homonymB}`, owner.cookie);
  expect(await explicitlyRemovedProfile.json()).toMatchObject({ ageYears: null, ageBasis: "unknown" });
  const explicitlyRemovedRoster = await api(`/saves/${saveA}/world/roster?clubId=${fixtureOtherAnnualClub}`, owner.cookie);
  const removedRoster = await explicitlyRemovedRoster.json() as { players: Array<{ occurrenceId: string; ageYears: number | null; ageBasis: string }> };
  expect(removedRoster.players.find((player) => player.occurrenceId === homonymB)).toMatchObject({ ageYears: null, ageBasis: "unknown" });
  const explicitlyRemovedSearch = await api(`/saves/${saveA}/world/players?clubId=${fixtureOtherAnnualClub}&name=Alex%20Example&minimumAge=0`, owner.cookie);
  expect((await explicitlyRemovedSearch.json() as { items: Array<{ occurrenceId: string }> }).items.map((player) => player.occurrenceId)).not.toContain(homonymB);

  const estimatedAge = await assertAgeAcrossViews(saveB, fixtureCrossedClub, estimatedAgePlayer, "Casey", 27, "base_age_2026_estimate");
  const unknownAge = await api(`/saves/${saveB}/world/players?name=Morgan%20Keeper&minimumAge=0`, owner.cookie);
  expect((await unknownAge.json() as { total: number }).total).toBe(0);
  const unknownProfile = await api(`/saves/${saveB}/world/players/${unknownAgePlayer}`, owner.cookie);
  expect(await unknownProfile.json()).toMatchObject({ ageYears: null, ageBasis: "unknown" });

  const loanList = await api(`/saves/${saveB}/world/players?marketStatus=listed_for_loan`, owner.cookie);
  const loanItems = await loanList.json() as { items: Array<{ occurrenceId: string; marketStatus: string }> };
  expect(loanItems.items.find((item) => item.occurrenceId === unknownAgePlayer)).toMatchObject({ occurrenceId: unknownAgePlayer, marketStatus: "listed_for_loan", ageYears: null, ageBasis: "unknown" });
  const loanProfile = await api(`/saves/${saveB}/world/players/${unknownAgePlayer}`, owner.cookie);
  expect(await loanProfile.json()).toMatchObject({ marketStatus: "listed_for_loan", contract: { monthlySalaryCents: "400000" } });

  const invalidRange = await api(`/saves/${saveA}/world/players?minimumOverall=80&maximumOverall=70`, owner.cookie);
  expect(invalidRange.status).toBe(400);
  const beyondLastPage = await api(`/saves/${saveB}/world/players?name=Alex%20Example&page=4&pageSize=1`, owner.cookie);
  expect(await beyondLastPage.json()).toMatchObject({ total: 2, items: [], page: 4, pageSize: 1 });
  const emptyPosition = await api(`/saves/${saveB}/world/players?position=ZZ`, owner.cookie);
  expect(await emptyPosition.json()).toMatchObject({ total: 0, items: [] });
  const missingPlayer = await api(`/saves/${saveA}/world/players/no-such-occurrence`, owner.cookie);
  expect(missingPlayer.status).toBe(404);

  const legacyList = await api(`/saves/${legacySave}/world/players?clubId=${fixtureClub}&name=Alex%20Example`, owner.cookie);
  expect(legacyList.status).toBe(200);
  const legacyPage = await legacyList.json() as { worldBaseVersion: number; items: Array<{ occurrenceId: string; marketStatus: string; contract: unknown }> };
  expect(legacyPage).toMatchObject({ worldBaseVersion: 0, items: [{ occurrenceId: homonymA, marketStatus: "contracted" }] });
  const legacyProfile = await api(`/saves/${legacySave}/world/players/${homonymA}`, owner.cookie);
  const legacyBody = await legacyProfile.json() as { contract: unknown };
  expect(legacyBody).toMatchObject({ worldBaseVersion: 0, club: { id: fixtureClub }, contract: { monthlySalaryCents: "400000" } });
  expect(legacyPage.items.find(item => item.occurrenceId === homonymA)?.contract).toEqual(legacyBody.contract);

  const missingSession = await api(`/saves/${saveA}/world/players`);
  expect(missingSession.status).toBe(401);
  const foreignList = await api(`/saves/${saveA}/world/players`, other.cookie);
  const foreignProfile = await api(`/saves/${saveA}/world/players/${homonymA}`, other.cookie);
  expect(foreignList.status).toBe(404);
  expect(await foreignList.json()).toEqual({ error: "save_not_found" });
  expect(foreignProfile.status).toBe(404);
  expect(await foreignProfile.json()).toEqual({ error: "save_not_found" });
  const preparing = await api(`/saves/${pending.save.id}/world/players`, owner.cookie);
  expect(preparing.status).toBe(409);
  expect(await preparing.json()).toEqual({ error: "career_world_not_ready" });

  expect((await reader.getFreeAgents({ accountId: owner.accountId, saveId: saveA })).players.find((player) => player.occurrenceId === homonymA)).toMatchObject({ clubId: null, contract: null });
  const report = {
    saveModel: "catalog_base_v2", legacyModel: "snapshot_v1", saveAReleased: homonymA,
    saveBContractSalaryCents: bProfile.contract?.monthlySalaryCents, homonyms: firstPage.items.concat(secondPage.items).map((item) => item.occurrenceId),
    explicitListing: loanItems.items.map((item) => item.occurrenceId), resultRows: { saveA: beforeA.players.length, saveB: beforeB.players.length },
    ageViews: {
      snapshot_v1: { beforeBirthday: snapshotAgeBefore, onBirthday: snapshotAgeAfter },
      snapshot_v1_precedence: { beforeBirthday: snapshotOverrideBefore, onBirthday: snapshotOverrideAfter },
      catalog_base_v2_saveA: { beforeBirthday: preparedAgeABefore, onBirthday: preparedAgeAAfter },
      catalog_base_v2_saveB: { beforeBirthday: preparedAgeBBefore, onBirthday: preparedAgeBAfter },
      birthDateRemovedEstimate: removedBirthDateEstimate, baseAgeEstimate: estimatedAge,
      birthDateAndBaseAgeRemoved: "unknown", noBirthData: "unknown"
    },
    divisionDisplay: {
      source: "serie_a", clubList: clubs.items[0]?.divisionName, clubProfile: clubProfileValue.divisionName,
      playerList: combinedPlayers.items[0]?.club?.divisionName, playerProfile: bProfile.club?.divisionName,
      alreadyReadable: displayReadyDivision.items[0]?.divisionName, freePlayerClub: freeProfile.club
    }
  };
  console.info(`TASK016_WORLD_QUERY_HTTP ${JSON.stringify(report)}`);
}, 30_000);

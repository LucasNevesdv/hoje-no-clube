import { createHash, randomBytes, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createAuthApplication } from "../../src/modules/auth/application/index.js";
import { PostgresAuthStore } from "../../src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../../src/modules/auth/infrastructure/node-auth-crypto.js";
import { createSaveContextApplication } from "../../src/modules/save-context/application/index.js";
import { createSaveLifecycleApplication } from "../../src/modules/save-context/application/use-cases/manage-saves.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { nodeIdGenerator, nodeIdempotentSaveIdGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { parseApiConfig } from "../../src/presentation/http/api-config.js";
import { buildServer } from "../../src/presentation/http/server.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";

const migrationDirectory = resolve(process.cwd(), "backend/migrations");
const trustedOrigin = "http://127.0.0.1:5173";
const createdAccounts: string[] = [];

interface TestUser {
  accountId: string;
  login: string;
  password: string;
  cookie: string;
}

interface SaveResponse {
  save: {
    id: string;
    name: string;
    status: "initializing" | "ready" | "failed" | "deleted";
    revision: string;
    worldDate: string | null;
    initializationCompletedAt: string | null;
    lastPersistedAt: string;
    failureCode: string | null;
    slotNumber: number | null;
    canLoadAsReady: boolean;
  };
}

interface ApiResult {
  response: Response;
  body: Record<string, unknown>;
}

let runtimePool: Pool;
let migratorPool: Pool;
let apiBaseUrl: string;
let fixtureCatalogVersion: string;
let accountCreator: ReturnType<typeof createAuthApplication>;
let savesApplication: ReturnType<typeof createSaveLifecycleApplication>;
let server: ReturnType<typeof buildServer>;

function randomPassword(): string {
  return `${randomBytes(24).toString("base64url")}A7!`;
}

async function createUser(): Promise<TestUser> {
  const login = `save_test_${randomUUID().replaceAll("-", "")}`;
  const password = randomPassword();
  await accountCreator.createInitialAccount(login, password);
  const accountResult = await migratorPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized = $1",
    [login.toLocaleLowerCase("en-US")]
  );
  const accountId = accountResult.rows[0]?.account_id;
  if (!accountId) throw new Error("A conta temporária da integração não foi criada.");
  createdAccounts.push(accountId);

  const loginResponse = await fetch(`${apiBaseUrl}/auth/login`, {
    method: "POST",
    headers: { origin: trustedOrigin, "content-type": "application/json" },
    body: JSON.stringify({ login, password })
  });
  if (!loginResponse.ok) throw new Error("A API não autenticou a conta temporária da integração.");
  const setCookie = loginResponse.headers.get("set-cookie");
  const cookie = setCookie?.split(";", 1)[0];
  if (!cookie) throw new Error("A API não devolveu cookie para a sessão temporária.");
  return { accountId, login, password, cookie };
}

async function callApi(
  user: TestUser | null,
  path: string,
  options: { method?: string; body?: unknown; idempotencyKey?: string; origin?: string } = {}
): Promise<ApiResult> {
  const headers = new Headers();
  if (options.origin !== "") headers.set("origin", options.origin ?? trustedOrigin);
  if (user) headers.set("cookie", user.cookie);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  if (options.idempotencyKey) headers.set("idempotency-key", options.idempotencyKey);
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {})
  });
  const bodyText = await response.text();
  const body = bodyText ? JSON.parse(bodyText) as Record<string, unknown> : {};
  return { response, body };
}

async function createSave(user: TestUser, index: number, idempotencyKey = `create-${index}`): Promise<ApiResult> {
  return callApi(user, "/saves", {
    method: "POST",
    idempotencyKey,
    body: {
      name: `Carreira de teste ${index}`,
      catalogVersion: fixtureCatalogVersion,
      clubId: "fixture-club-northvale"
    }
  });
}

beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  runtimePool = createPostgresPool(settings.runtimeUrl, 10);
  migratorPool = createPostgresPool(settings.migratorUrl, 3);
  await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
  await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
  await runMigrations(migratorPool, "test", migrationDirectory);

  const fixtureMarker = `TASK-011 PostgreSQL integration fixture ${randomUUID()}`;
  fixtureCatalogVersion = createHash("sha256").update(fixtureMarker).digest("hex");
  await migratorPool.query("BEGIN");
  try {
    await migratorPool.query(
      `INSERT INTO catalog_import_versions
        (source_sha256, source_file, source_bytes, format, status, is_active, expected_counts, imported_counts, completed_at)
       VALUES ($1, 'integration-test/task011-save-lifecycle.json', $2, 'futebas-paises-enriquecidos-v2', 'complete', false,
         '{"countries":1,"divisions":1,"clubs":1}'::jsonb, '{"countries":1,"divisions":1,"clubs":1}'::jsonb, clock_timestamp())`,
      [fixtureCatalogVersion, Buffer.byteLength(fixtureMarker)]
    );
    await migratorPool.query(
      `INSERT INTO catalog_countries
        (source_sha256, id, name, source_season, source_file, economic_parameters, extra_fields)
       VALUES ($1, 'task011-country', 'Save Testland', '2026', 'integration-test', '{}'::jsonb, '{}'::jsonb)`,
      [fixtureCatalogVersion]
    );
    await migratorPool.query(
      `INSERT INTO catalog_divisions
        (source_sha256, id, country_id, name, competition_season, pyramid_level, source_order, competition_financial_parameters, extra_fields)
       VALUES ($1, 'task011-division', 'task011-country', 'Save Test League', '2027', 1, 0, '{}'::jsonb, '{}'::jsonb)`,
      [fixtureCatalogVersion]
    );
    await migratorPool.query(
      `INSERT INTO catalog_clubs
        (source_sha256, id, country_id, division_id, name, source_order, reputation, top18_roster_strength, financial_data, initial_academy_data, extra_fields)
       VALUES ($1, 'fixture-club-northvale', 'task011-country', 'task011-division', 'Northvale FC', 0, NULL, NULL, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb)`,
      [fixtureCatalogVersion]
    );
    await migratorPool.query("COMMIT");
  } catch (error) {
    await migratorPool.query("ROLLBACK");
    throw error;
  }

  const authCrypto = createNodeAuthCrypto(settings.runtimeUrl);
  accountCreator = createAuthApplication(
    new PostgresAuthStore(migratorPool),
    nodePasswordHasher,
    authCrypto,
    { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 }
  );
  const unitOfWork = new PostgresUnitOfWork(runtimePool);
  const saveContextApplication = createSaveContextApplication(unitOfWork, {
    ids: nodeIdGenerator,
    payloadHasher: nodePayloadHasher
  });
  savesApplication = createSaveLifecycleApplication(unitOfWork, {
    ids: nodeIdGenerator,
    saveIds: nodeIdempotentSaveIdGenerator,
    payloadHasher: nodePayloadHasher
  });
  const authApplication = createAuthApplication(
    new PostgresAuthStore(runtimePool),
    nodePasswordHasher,
    authCrypto,
    { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 }
  );
  const config = parseApiConfig({ ...process.env, API_HOST: "127.0.0.1", API_LOG_LEVEL: "silent", AUTH_ALLOWED_ORIGIN: trustedOrigin });
  server = buildServer(config, saveContextApplication, authApplication, savesApplication);
  await server.listen({ host: "127.0.0.1", port: 0 });
  const address = server.server.address() as AddressInfo;
  apiBaseUrl = `http://127.0.0.1:${address.port}`;
}, 30_000);

afterEach(async () => {
  if (!createdAccounts.length) return;
  await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
  await migratorPool.query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [createdAccounts.splice(0)]);
});

afterAll(async () => {
  await server?.close();
  if (migratorPool && fixtureCatalogVersion) {
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    await migratorPool.query(
      "DELETE FROM catalog_import_versions WHERE source_sha256 = $1 AND source_file = 'integration-test/task011-save-lifecycle.json'",
      [fixtureCatalogVersion]
    );
  }
  await Promise.all([runtimePool?.end(), migratorPool?.end()]);
});

describe("API de ciclo de vida de saves no PostgreSQL", () => {
  it("serializa duas criações simultâneas no limite e repete a mesma criação idempotente", async () => {
    const user = await createUser();
    const unauthenticated = await callApi(null, "/saves", { origin: "" });
    expect(unauthenticated.response.status).toBe(401);
    const preflight = await fetch(`${apiBaseUrl}/saves`, {
      method: "OPTIONS",
      headers: {
        origin: trustedOrigin,
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type,idempotency-key"
      }
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toContain("PATCH");
    expect(preflight.headers.get("access-control-allow-headers")).toContain("idempotency-key");

    for (let index = 1; index <= 4; index += 1) {
      expect((await createSave(user, index)).response.status).toBe(201);
    }
    const simultaneousKeys = ["race-left", "race-right"];
    const outcomes = await Promise.all(simultaneousKeys.map((key, index) => createSave(user, index + 5, key)));
    expect(outcomes.map((result) => result.response.status).sort()).toEqual([201, 409]);
    const winnerIndex = outcomes.findIndex((result) => result.response.status === 201);
    const winner = outcomes[winnerIndex]!;
    const winnerKey = simultaneousKeys[winnerIndex]!;
    const winnerBody = winner.body as unknown as SaveResponse;
    const replay = await createSave(user, winnerIndex + 5, winnerKey);
    expect(replay.response.status).toBe(201);
    expect(replay.response.headers.get("idempotency-replayed")).toBe("true");
    expect((replay.body as unknown as SaveResponse).save.id).toBe(winnerBody.save.id);

    const listed = await callApi(user, "/saves");
    expect(listed.response.status).toBe(200);
    expect((listed.body.saves as unknown[])).toHaveLength(5);
    const occupied = await runtimePool.query<{ count: string }>(
      "SELECT count(*)::text FROM account_save_slots WHERE account_id = $1",
      [user.accountId]
    );
    expect(occupied.rows[0]?.count).toBe("5");
  }, 30_000);

  it("isola os limites por conta e recusa listar, carregar ou alterar saves alheios", async () => {
    const owner = await createUser();
    const other = await createUser();
    const ownerSaves: SaveResponse["save"][] = [];
    for (let index = 1; index <= 5; index += 1) {
      const result = await createSave(owner, index);
      expect(result.response.status).toBe(201);
      ownerSaves.push((result.body as unknown as SaveResponse).save);
    }
    expect((await createSave(owner, 6)).response.status).toBe(409);

    const otherSaves: SaveResponse["save"][] = [];
    for (let index = 1; index <= 5; index += 1) {
      const result = await createSave(other, index);
      expect(result.response.status).toBe(201);
      otherSaves.push((result.body as unknown as SaveResponse).save);
    }
    expect((await createSave(other, 6)).response.status).toBe(409);
    expect(((await callApi(owner, "/saves")).body.saves as unknown[])).toHaveLength(5);
    expect(((await callApi(other, "/saves")).body.saves as unknown[])).toHaveLength(5);

    const ownLoad = await callApi(owner, `/saves/${ownerSaves[0]!.id}`);
    expect(ownLoad.response.status).toBe(200);
    const foreignLoad = await callApi(other, `/saves/${ownerSaves[0]!.id}`);
    expect(foreignLoad.response.status).toBe(404);
    const foreignRename = await callApi(other, `/saves/${ownerSaves[0]!.id}`, {
      method: "PATCH", idempotencyKey: "foreign-rename",
      body: { name: "Alteração indevida", expectedRevision: ownerSaves[0]!.revision }
    });
    expect(foreignRename.response.status).toBe(404);
    const foreignDelete = await callApi(other, `/saves/${ownerSaves[0]!.id}`, {
      method: "DELETE", idempotencyKey: "foreign-delete",
      body: { confirm: true, expectedRevision: ownerSaves[0]!.revision }
    });
    expect(foreignDelete.response.status).toBe(404);
    const wrongOrigin = await callApi(owner, "/saves", {
      method: "POST", idempotencyKey: "bad-origin", origin: "http://example.invalid",
      body: { name: "Invalid origin", catalogVersion: fixtureCatalogVersion, clubId: "fixture-club-northvale" }
    });
    expect(wrongOrigin.response.status).toBe(403);

    const perAccountSlots = await runtimePool.query<{ account_id: string; count: string }>(
      "SELECT account_id, count(*)::text AS count FROM account_save_slots WHERE account_id = ANY($1::uuid[]) GROUP BY account_id ORDER BY account_id",
      [[owner.accountId, other.accountId]]
    );
    expect(perAccountSlots.rows).toHaveLength(2);
    expect(perAccountSlots.rows.map((row) => row.count)).toEqual(["5", "5"]);
  }, 30_000);

  it("registra inicialização, falha recuperável, retry, pronto, renomeação e exclusão confirmada", async () => {
    const user = await createUser();
    const created = await createSave(user, 1);
    const initial = (created.body as unknown as SaveResponse).save;
    expect(initial.status).toBe("initializing");
    expect(initial.canLoadAsReady).toBe(false);
    expect(initial.worldDate).toBeNull();
    expect(initial.initializationCompletedAt).toBeNull();
    expect(initial.slotNumber).not.toBeNull();
    const initialLoad = await callApi(user, `/saves/${initial.id}`);
    expect(initialLoad.response.status).toBe(200);
    expect((initialLoad.body.save as SaveResponse["save"]).status).toBe("initializing");
    const initializationRequest = await runtimePool.query<{ event_type: string; outbox_count: string }>(
      `SELECT e.event_type, (SELECT count(*)::text FROM event_outbox o WHERE o.event_id = e.event_id) AS outbox_count
       FROM events e WHERE e.account_id = $1 AND e.save_id = $2`,
      [user.accountId, initial.id]
    );
    expect(initializationRequest.rows).toEqual([
      { event_type: "save.initialization-requested", outbox_count: "1" }
    ]);

    const context = { accountId: user.accountId, saveId: initial.id };
    const failed = await savesApplication.markFailed(context, "init-failure", 1n, "WORLD_INIT_FAILED");
    expect(failed.result.status).toBe("failed");
    expect(failed.result.slotNumber).toBeNull();
    expect(failed.result.canLoadAsReady).toBe(false);
    const failedLoad = await callApi(user, `/saves/${initial.id}`);
    expect((failedLoad.body.save as SaveResponse["save"]).status).toBe("failed");
    let occupied = await runtimePool.query<{ count: string }>(
      "SELECT count(*)::text FROM account_save_slots WHERE account_id = $1",
      [user.accountId]
    );
    expect(occupied.rows[0]?.count).toBe("0");

    const retry = await callApi(user, `/saves/${initial.id}/retry`, {
      method: "POST", idempotencyKey: "retry-after-failure",
      body: { expectedRevision: failed.result.revision }
    });
    expect(retry.response.status).toBe(202);
    const retried = (retry.body as unknown as SaveResponse).save;
    expect(retried.status).toBe("initializing");
    expect(retried.worldDate).toBeNull();
    expect(retried.slotNumber).not.toBeNull();

    const ready = await savesApplication.markReady(context, "init-complete", BigInt(retried.revision), "2027-01-01");
    expect(ready.result.status).toBe("ready");
    expect(ready.result.canLoadAsReady).toBe(true);
    expect(ready.result.worldDate).toBe("2027-01-01");
    expect(ready.result.initializationCompletedAt).not.toBeNull();
    const readyLoad = await callApi(user, `/saves/${initial.id}`);
    expect((readyLoad.body.save as SaveResponse["save"]).canLoadAsReady).toBe(true);

    const renamed = await callApi(user, `/saves/${initial.id}`, {
      method: "PATCH", idempotencyKey: "rename-save",
      body: { name: "Carreira renomeada", expectedRevision: ready.result.revision }
    });
    expect(renamed.response.status).toBe(200);
    expect((renamed.body.save as { name: string }).name).toBe("Carreira renomeada");

    const unconfirmedDelete = await callApi(user, `/saves/${initial.id}`, {
      method: "DELETE", idempotencyKey: "delete-unconfirmed",
      body: { confirm: false, expectedRevision: (renamed.body.save as { revision: string }).revision }
    });
    expect(unconfirmedDelete.response.status).toBe(400);

    const deleted = await callApi(user, `/saves/${initial.id}`, {
      method: "DELETE", idempotencyKey: "delete-confirmed",
      body: { confirm: true, expectedRevision: (renamed.body.save as { revision: string }).revision }
    });
    expect(deleted.response.status).toBe(200);
    expect((deleted.body.save as { status: string }).status).toBe("deleted");
    occupied = await runtimePool.query<{ count: string }>(
      "SELECT count(*)::text FROM account_save_slots WHERE account_id = $1",
      [user.accountId]
    );
    expect(occupied.rows[0]?.count).toBe("0");
    expect((await callApi(user, `/saves/${initial.id}`)).response.status).toBe(404);
    expect(((await callApi(user, "/saves")).body.saves as unknown[])).toHaveLength(0);
  }, 30_000);

  it("valida a versão completa do catálogo e o clube de referência", async () => {
    const user = await createUser();
    const invalid = await callApi(user, "/saves", {
      method: "POST", idempotencyKey: "invalid-catalog-club",
      body: { name: "Invalid reference", catalogVersion: "0".repeat(64), clubId: "fixture-club-northvale" }
    });
    expect(invalid.response.status).toBe(422);
    const invalidClub = await callApi(user, "/saves", {
      method: "POST", idempotencyKey: "invalid-club-reference",
      body: { name: "Invalid club", catalogVersion: fixtureCatalogVersion, clubId: "missing-club" }
    });
    expect(invalidClub.response.status).toBe(422);
  }, 30_000);
});

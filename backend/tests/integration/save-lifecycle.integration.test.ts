import { createHash, randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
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
import { nodeIdGenerator, nodeIdempotentSaveIdGenerator, nodeInitializationSeedGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { parseApiConfig } from "../../src/presentation/http/api-config.js";
import { buildServer } from "../../src/presentation/http/server.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";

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
    managerName: string;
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
         '{"countries":1,"divisions":1,"clubs":1}'::jsonb, '{"countries":1,"divisions":1,"clubs":1,"playerOccurrences":0}'::jsonb, clock_timestamp())`,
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
       VALUES ($1, 'fixture-club-northvale', 'task011-country', 'task011-division', 'Northvale FC', 0, NULL, NULL, '{"caixa_inicial":"0"}'::jsonb, '{}'::jsonb, '{}'::jsonb)`,
      [fixtureCatalogVersion]
    );
    await migratorPool.query("COMMIT");
  } catch (error) {
    await migratorPool.query("ROLLBACK");
    throw error;
  }
  await new PostgresWorldBasePreparation(migratorPool).prepare(fixtureCatalogVersion);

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
    payloadHasher: nodePayloadHasher,
    initializationSeeds: nodeInitializationSeedGenerator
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
    for (const table of ["catalog_world_match_templates","catalog_world_edition_templates","catalog_world_calendar_templates","catalog_world_club_base","catalog_world_player_base"]) {
      await migratorPool.query(`DELETE FROM ${table} WHERE source_sha256=$1`,[fixtureCatalogVersion]);
    }
    await migratorPool.query("DELETE FROM catalog_world_base_versions WHERE source_sha256=$1",[fixtureCatalogVersion]);
    await migratorPool.query(
      "DELETE FROM catalog_import_versions WHERE source_sha256 = $1 AND source_file = 'integration-test/task011-save-lifecycle.json'",
      [fixtureCatalogVersion]
    );
  }
  await Promise.all([runtimePool?.end(), migratorPool?.end()]);
});

describe("API de ciclo de vida de saves no PostgreSQL", () => {
  it("mantém comandos após reinício, resposta perdida, disputa real e rollback entre escritas", async () => {
    const owner=await createUser(); const other=await createUser();
    const initial=(await createSave(owner,1)).body as unknown as SaveResponse;
    const saveId=initial.save.id;
    const originalBase=apiBaseUrl;
    const launch=async()=>{
      const child=spawn(process.execPath,["--env-file-if-exists=.env","--import","tsx","backend/tests/fixtures/save-api-process.ts"],{windowsHide:true,stdio:["ignore","pipe","pipe"]});
      let output="";
      const url=await new Promise<string>((resolve,reject)=>{
        const timer=setTimeout(()=>{child.kill();reject(new Error("Timeout da API filha"));},10000);
        child.once("error",error=>{clearTimeout(timer);reject(error);});
        child.stdout.on("data",(chunk:Buffer)=>{output+=chunk.toString();const match=/API_URL=(http:\/\/[^\s]+)/.exec(output);if(match){clearTimeout(timer);resolve(match[1]!);}});
        child.once("exit",code=>{clearTimeout(timer);reject(new Error(`API encerrou ${code}`));});
      });
      return {url,stop:async()=>{if(child.exitCode!==null)return;await new Promise<void>(resolve=>{child.once("exit",()=>resolve());child.kill();});}};
    };
    let processApi=await launch();apiBaseUrl=processApi.url;
    const persisted=async()=> (await runtimePool.query(`SELECT s.name,s.revision::text,
      (SELECT count(*)::int FROM command_receipts WHERE save_id=s.id) receipts,
      (SELECT count(*)::int FROM events WHERE save_id=s.id) events,
      (SELECT count(*)::int FROM event_outbox WHERE save_id=s.id) outbox
      FROM saves s WHERE s.account_id=$1 AND s.id=$2`,[owner.accountId,saveId])).rows[0];
    const patch=(name:string,revision:string,key:string)=>callApi(owner,`/saves/${saveId}`,{method:"PATCH",idempotencyKey:key,body:{name,expectedRevision:revision}});
    try {
      // Read success headers then deliberately discard the response body.
      const lost=await fetch(`${apiBaseUrl}/saves/${saveId}`,{method:"PATCH",headers:{origin:trustedOrigin,cookie:owner.cookie,"content-type":"application/json","idempotency-key":"lost"},body:JSON.stringify({name:"Confirmed",expectedRevision:"1"})});
      expect(lost.status).toBe(200);await lost.body?.cancel();
      const committed=await persisted();const replay=await patch("Confirmed","1","lost");
      expect(replay.response.status).toBe(200);expect(replay.response.headers.get("idempotency-replayed")).toBe("true");expect(await persisted()).toEqual(committed);
      expect((await patch("Later","2","later")).response.status).toBe(200);
      const old=await patch("Confirmed","1","lost");expect(old.body.save).toMatchObject({name:"Confirmed",revision:"2"});expect((await persisted()).revision).toBe("3");
      expect((await patch("Different","1","lost")).response.status).toBe(409);
      const race=await Promise.all([patch("Tab A","3","tab-a"),patch("Tab B","3","tab-b")]);
      expect(race.map(r=>r.response.status).sort()).toEqual([200,409]);
      const winner=race.find(r=>r.response.status===200)!.body.save as SaveResponse["save"];
      expect(await persisted()).toMatchObject({name:winner.name,revision:"4"});
      expect((await callApi(other,`/saves/${saveId}`)).response.status).toBe(404);
      expect((await callApi(other,`/saves/${saveId}`,{method:"PATCH",idempotencyKey:"lost",body:{name:"Confirmed",expectedRevision:"1"}})).response.status).toBe(404);
      const before=await persisted();
      const trigger=`test_fail_outbox_${randomUUID().replaceAll("-","")}`;
      await migratorPool.query(`CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.account_id='${owner.accountId}'::uuid THEN RAISE EXCEPTION 'deterministic fixture failure'; END IF; RETURN NEW; END $$`);
      await migratorPool.query(`CREATE TRIGGER ${trigger} BEFORE INSERT ON event_outbox FOR EACH ROW EXECUTE FUNCTION ${trigger}()`);
      try {expect((await patch("Atomic retry","4","rollback")).response.status).toBe(500);expect(await persisted()).toEqual(before);}
      finally {await migratorPool.query(`DROP TRIGGER ${trigger} ON event_outbox`);await migratorPool.query(`DROP FUNCTION ${trigger}()`);}
      expect((await patch("Atomic retry","4","rollback")).response.status).toBe(200);
      const last=await persisted();await processApi.stop();processApi=await launch();apiBaseUrl=processApi.url;
      const reopened=await callApi(owner,`/saves/${saveId}`);expect(reopened.response.status).toBe(200);expect(reopened.body.save).toMatchObject({name:"Atomic retry",revision:"5"});expect(await persisted()).toEqual(last);
      await migratorPool.query("UPDATE saves SET save_schema_version=999 WHERE id=$1",[saveId]);
      try {
        const incompatible=await callApi(owner,`/saves/${saveId}`);
        expect(incompatible.body.save).toMatchObject({saveSchemaVersion:999,canLoadAsReady:false});
        expect((incompatible.body.save as {compatibilityDiagnostic:string}).compatibilityDiagnostic).toContain("incompatível");
        expect((await patch("Unsupported","5","unsupported")).response.status).toBe(409);expect(await persisted()).toEqual(last);
      } finally {await migratorPool.query("UPDATE saves SET save_schema_version=2 WHERE id=$1",[saveId]);}
      console.info("TASK013_API: response lost replay unchanged; old receipt survived later revision; concurrent 200/409; full rollback then retry; fresh API process restored revision 5.");
    } finally {await processApi.stop();apiBaseUrl=originalBase;}
  },30000);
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

  it("reserva a vaga solicitada e inclui o slot e o nome do gestor na intenção idempotente", async () => {
    const user = await createUser();
    const body = {
      managerName: "Lucas",
      catalogVersion: fixtureCatalogVersion,
      clubId: "fixture-club-northvale",
      slotNumber: 4
    };
    const first = await callApi(user, "/saves", { method: "POST", idempotencyKey: "chosen-slot-4", body });
    expect(first.response.status).toBe(201);
    expect(first.body.save).toMatchObject({ managerName: "Lucas", name: "Lucas", slotNumber: 4 });
    const saveId = (first.body.save as SaveResponse["save"]).id;

    const replay = await callApi(user, "/saves", { method: "POST", idempotencyKey: "chosen-slot-4", body });
    expect(replay.response.status).toBe(201);
    expect(replay.response.headers.get("idempotency-replayed")).toBe("true");
    expect(replay.body.save).toMatchObject({ id: saveId, slotNumber: 4, managerName: "Lucas" });

    const changedSlot = await callApi(user, "/saves", {
      method: "POST", idempotencyKey: "chosen-slot-4",
      body: { ...body, slotNumber: 3 }
    });
    expect(changedSlot.response.status).toBe(409);
    expect(changedSlot.body).toMatchObject({ error: "idempotency_conflict" });

    const collision = await callApi(user, "/saves", {
      method: "POST", idempotencyKey: "chosen-slot-4-again",
      body: { ...body, managerName: "Outra tentativa" }
    });
    expect(collision.response.status).toBe(409);
    expect(collision.body).toMatchObject({ error: "save_slot_taken", slotNumber: 4 });
    const persisted = await runtimePool.query<{ manager_name: string; name: string; slot_number: number }>(
      `SELECT s.manager_name, s.name, slot.slot_number
       FROM saves s JOIN account_save_slots slot ON slot.account_id = s.account_id AND slot.save_id = s.id
       WHERE s.account_id = $1 AND s.id = $2`,
      [user.accountId, saveId]
    );
    expect(persisted.rows).toEqual([{ manager_name: "Lucas", name: "Lucas", slot_number: 4 }]);
  });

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
    expect(initial.worldDate).toBe("2027-01-01");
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
    expect(retried.worldDate).toBe("2027-01-01");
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

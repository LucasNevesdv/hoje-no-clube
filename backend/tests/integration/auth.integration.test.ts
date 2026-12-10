import { randomBytes, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuthApplication, type AuthApplication } from "../../src/modules/auth/application/index.js";
import { PostgresAuthStore } from "../../src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { nodeAuthCrypto, nodePasswordHasher } from "../../src/modules/auth/infrastructure/node-auth-crypto.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { createSaveContextApplication } from "../../src/modules/save-context/application/index.js";
import { nodeIdGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { parseApiConfig } from "../../src/presentation/http/api-config.js";
import { buildServer } from "../../src/presentation/http/server.js";
import { requireSaveAccess } from "../../src/presentation/http/auth-routes.js";

const migrationDirectory = resolve(process.cwd(), "backend/migrations");
const origin = "http://127.0.0.1:5173";
const accountIds: string[] = [];
const attemptKeyHashes = new Set<string>();
let runtimePool: Pool;
let migratorPool: Pool;
let accountCreator: AuthApplication;
let authApplication: AuthApplication;
let saveContextApplication: ReturnType<typeof createSaveContextApplication>;
let server: ReturnType<typeof buildServer>;
let apiBaseUrl: string;
let owner: { login: string; password: string; accountId: string; saveId: string };
let other: { login: string; password: string; accountId: string; saveId: string };

function randomPassword(): string {
  return `${randomBytes(24).toString("base64url")}A7!`;
}

function trackAttempt(login: string, remoteAddress: string): void {
  const key = login.normalize("NFC").trim().toLocaleLowerCase("en-US");
  attemptKeyHashes.add(nodeAuthCrypto.hashAttemptKey(key || "invalid-login", remoteAddress));
}

async function login(loginName: string, password: string, remoteAddress = "127.0.0.1") {
  trackAttempt(loginName, remoteAddress);
  return server.inject({
    method: "POST",
    url: "/auth/login",
    remoteAddress,
    headers: { origin, "content-type": "application/json" },
    payload: { login: loginName, password }
  });
}

function cookieFrom(response: { headers: import("node:http").OutgoingHttpHeaders }): string {
  const setCookie = response.headers["set-cookie"];
  const header = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  if (typeof header !== "string") {
    throw new Error("A resposta de login não definiu cookie.");
  }
  return header.split(";", 1)[0] ?? "";
}

function tokenFromCookie(cookie: string): string {
  const separator = cookie.indexOf("=");
  return cookie.slice(separator + 1);
}

async function createFixtureAccount(loginName: string) {
  const password = randomPassword();
  await accountCreator.createInitialAccount(loginName, password);
  const credential = await migratorPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized = $1",
    [loginName.toLocaleLowerCase("en-US")]
  );
  const accountId = credential.rows[0]?.account_id;
  if (!accountId) {
    throw new Error("A fixture de conta não foi criada.");
  }
  accountIds.push(accountId);
  const saveId = randomUUID();
  await migratorPool.query("INSERT INTO saves (id, account_id) VALUES ($1, $2)", [saveId, accountId]);
  return { login: loginName, password, accountId, saveId };
}

beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  runtimePool = createPostgresPool(settings.runtimeUrl, 5);
  migratorPool = createPostgresPool(settings.migratorUrl, 2);
  await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
  await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
  await runMigrations(migratorPool, "test", migrationDirectory);

  accountCreator = createAuthApplication(
    new PostgresAuthStore(migratorPool),
    nodePasswordHasher,
    nodeAuthCrypto,
    { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 }
  );
  authApplication = createAuthApplication(
    new PostgresAuthStore(runtimePool),
    nodePasswordHasher,
    nodeAuthCrypto,
    { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 }
  );
  saveContextApplication = createSaveContextApplication(new PostgresUnitOfWork(runtimePool), {
    ids: nodeIdGenerator,
    payloadHasher: nodePayloadHasher
  });
  owner = await createFixtureAccount(`owner_${randomUUID().replaceAll("-", "")}`);
  other = await createFixtureAccount(`other_${randomUUID().replaceAll("-", "")}`);

  const apiConfig = parseApiConfig({ API_LOG_LEVEL: "silent" });
  server = buildServer(apiConfig, saveContextApplication, authApplication);
  server.get<{ Params: { saveId: string } }>(
    "/__test/saves/:saveId/read",
    { preHandler: requireSaveAccess(authApplication, "read", apiConfig) },
    async (request) => ({ accountId: request.authorizedSaveContext?.accountId, saveId: request.authorizedSaveContext?.saveId })
  );
  server.post<{ Params: { saveId: string } }>(
    "/__test/saves/:saveId/mutate",
    { preHandler: requireSaveAccess(authApplication, "mutate", apiConfig) },
    async (request) => {
      const context = request.authorizedSaveContext;
      if (!context) {
        throw new Error("A guarda de save não forneceu o contexto autorizado.");
      }
      const revision = await saveContextApplication.advanceSaveRevision(context, 0n);
      return { accountId: context.accountId, saveId: context.saveId, revision: revision.toString() };
    }
  );
  await server.ready();
  apiBaseUrl = await server.listen({ host: "127.0.0.1", port: 0 });
});

afterAll(async () => {
  if (server) {
    await server.close();
  }
  if (migratorPool) {
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    if (attemptKeyHashes.size > 0) {
      await migratorPool.query(
        "DELETE FROM auth_login_attempts WHERE key_hash = ANY($1::text[])",
        [[...attemptKeyHashes]]
      );
    }
    if (accountIds.length > 0) {
      await migratorPool.query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [accountIds]);
    }
    await migratorPool.end();
  }
  if (runtimePool) {
    await runtimePool.end();
  }
});

describe("API de autenticação com PostgreSQL real", () => {
  it("serve login, sessão e logout por HTTP local real", async () => {
    trackAttempt(owner.login, "127.0.0.1");
    const loginResponse = await fetch(`${apiBaseUrl}/auth/login`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ login: owner.login, password: owner.password })
    });
    expect(loginResponse.status).toBe(200);
    const setCookie = loginResponse.headers.getSetCookie()[0];
    const cookie = setCookie?.split(";", 1)[0];
    expect(cookie).toBeTruthy();
    expect(setCookie).toContain("HttpOnly");

    const session = await fetch(`${apiBaseUrl}/auth/session`, { headers: { Cookie: cookie ?? "" } });
    expect(session.status).toBe(200);
    expect(await session.json()).toMatchObject({ accountId: owner.accountId, login: owner.login });

    const logout = await fetch(`${apiBaseUrl}/auth/logout`, {
      method: "POST",
      headers: { Origin: origin, Cookie: cookie ?? "" }
    });
    expect(logout.status).toBe(204);
    const reused = await fetch(`${apiBaseUrl}/auth/session`, { headers: { Cookie: cookie ?? "" } });
    expect(reused.status).toBe(401);
  });

  it("autentica credenciais válidas e oferece sessão com cookie protegido", async () => {
    const response = await login(owner.login, owner.password);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ accountId: owner.accountId, login: owner.login });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(String(response.headers["set-cookie"])).toContain("HttpOnly");
    expect(String(response.headers["set-cookie"])).toContain("SameSite=Strict");
    expect(String(response.headers["set-cookie"])).not.toContain("Secure");

    const cookie = cookieFrom(response);
    const session = await server.inject({ method: "GET", url: "/auth/session", headers: { cookie } });
    expect(session.statusCode).toBe(200);
    expect(session.json()).toMatchObject({ accountId: owner.accountId, login: owner.login });
  });

  it("não distingue login inexistente de senha incorreta e exige sessão", async () => {
    const wrongPassword = await login(owner.login, randomPassword(), "198.51.100.30");
    const missingLogin = await login(`absent_${randomUUID().replaceAll("-", "")}`, randomPassword(), "198.51.100.31");
    expect(wrongPassword.statusCode).toBe(401);
    expect(missingLogin.statusCode).toBe(401);
    expect(wrongPassword.json()).toEqual({ error: "invalid_credentials" });
    expect(missingLogin.json()).toEqual({ error: "invalid_credentials" });

    const privateSession = await server.inject({ method: "GET", url: "/auth/session" });
    expect(privateSession.statusCode).toBe(401);
    expect(privateSession.json()).toEqual({ error: "authentication_required" });
  });

  it("expira sessões no servidor, invalida logout e recusa reutilizar o cookie", async () => {
    const loginResponse = await login(owner.login, owner.password, "198.51.100.32");
    const expiredCookie = cookieFrom(loginResponse);
    const tokenHash = nodeAuthCrypto.hashToken(tokenFromCookie(expiredCookie));
    await migratorPool.query(
      "UPDATE auth_sessions SET created_at = clock_timestamp() - interval '2 minutes', expires_at = clock_timestamp() - interval '1 second' WHERE token_hash = $1",
      [tokenHash]
    );
    const expired = await server.inject({ method: "GET", url: "/auth/session", headers: { cookie: expiredCookie } });
    expect(expired.statusCode).toBe(401);

    const activeLogin = await login(owner.login, owner.password, "198.51.100.33");
    const cookie = cookieFrom(activeLogin);
    const logout = await server.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { origin, cookie }
    });
    expect(logout.statusCode).toBe(204);
    expect(String(logout.headers["set-cookie"])).toContain("Max-Age=0");
    const reused = await server.inject({ method: "GET", url: "/auth/session", headers: { cookie } });
    expect(reused.statusCode).toBe(401);
  });

  it("limita tentativas e exige origem confiável nas operações mutáveis", async () => {
    const preflight = await server.inject({
      method: "OPTIONS",
      url: "/auth/login",
      headers: {
        origin,
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type"
      }
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe(origin);
    expect(preflight.headers["access-control-allow-credentials"]).toBe("true");

    const throttledLogin = `throttle_${randomUUID().replaceAll("-", "")}`;
    const remoteAddress = "198.51.100.34";
    const responses = [];
    for (let index = 0; index < 8; index += 1) {
      responses.push(await login(throttledLogin, randomPassword(), remoteAddress));
    }
    expect(responses.slice(0, 7).every((response) => response.statusCode === 401)).toBe(true);
    expect(responses[7]?.statusCode).toBe(429);
    trackAttempt(owner.login, "198.51.100.35");
    const noOrigin = await server.inject({
      method: "POST",
      url: "/auth/login",
      remoteAddress: "198.51.100.35",
      headers: { "content-type": "application/json" },
      payload: { login: owner.login, password: owner.password }
    });
    expect(noOrigin.statusCode).toBe(403);
    const badOriginLogout = await server.inject({ method: "POST", url: "/auth/logout", headers: { origin: "https://attacker.example" } });
    expect(badOriginLogout.statusCode).toBe(403);
  });

  it("deriva autorização da sessão e bloqueia leitura e alteração de save alheio", async () => {
    const ownerLogin = await login(owner.login, owner.password, "198.51.100.36");
    const otherLogin = await login(other.login, other.password, "198.51.100.37");
    const ownerCookie = cookieFrom(ownerLogin);
    const otherCookie = cookieFrom(otherLogin);

    const anonymousRead = await server.inject({ method: "GET", url: `/__test/saves/${owner.saveId}/read` });
    const anonymousChange = await server.inject({
      method: "POST",
      url: `/__test/saves/${owner.saveId}/mutate`,
      headers: { origin },
      payload: {}
    });
    expect(anonymousRead.statusCode).toBe(401);
    expect(anonymousChange.statusCode).toBe(401);

    const ownRead = await server.inject({ method: "GET", url: `/__test/saves/${owner.saveId}/read`, headers: { cookie: ownerCookie } });
    const blockedChange = await server.inject({ method: "POST", url: `/__test/saves/${owner.saveId}/mutate`, headers: { cookie: ownerCookie }, payload: {} });
    const ownChange = await server.inject({ method: "POST", url: `/__test/saves/${owner.saveId}/mutate`, headers: { cookie: ownerCookie, origin }, payload: {} });
    expect(ownRead.statusCode).toBe(200);
    expect(blockedChange.statusCode).toBe(403);
    expect(ownChange.statusCode).toBe(200);
    expect(ownChange.json()).toMatchObject({ revision: "1" });
    expect(ownRead.json()).toMatchObject({ accountId: owner.accountId, saveId: owner.saveId });

    const foreignRead = await server.inject({ method: "GET", url: `/__test/saves/${other.saveId}/read`, headers: { cookie: ownerCookie } });
    const foreignChange = await server.inject({ method: "POST", url: `/__test/saves/${other.saveId}/mutate`, headers: { cookie: ownerCookie, origin }, payload: {} });
    expect(foreignRead.statusCode).toBe(404);
    expect(foreignChange.statusCode).toBe(404);
    expect(foreignRead.json()).toEqual({ error: "save_not_found" });
    expect(foreignChange.json()).toEqual({ error: "save_not_found" });

    const otherOwnRead = await server.inject({ method: "GET", url: `/__test/saves/${other.saveId}/read`, headers: { cookie: otherCookie } });
    expect(otherOwnRead.statusCode).toBe(200);
    const foreignRevision = await migratorPool.query<{ revision: string }>(
      "SELECT revision::text FROM saves WHERE account_id = $1 AND id = $2",
      [other.accountId, other.saveId]
    );
    expect(foreignRevision.rows[0]?.revision).toBe("0");
  });

  it("não sobrescreve o login existente nem sua senha", async () => {
    await expect(accountCreator.createInitialAccount(owner.login.toUpperCase(), randomPassword()))
      .rejects.toThrow("Esse login já está em uso.");
    const stored = await migratorPool.query<{ password_hash: string }>(
      "SELECT password_hash FROM account_credentials WHERE account_id = $1",
      [owner.accountId]
    );
    expect(stored.rows[0]?.password_hash).toMatch(/^\$scrypt\$32768\$8\$1\$/);
    const stillValid = await login(owner.login, owner.password, "198.51.100.38");
    expect(stillValid.statusCode).toBe(200);
  });
});

import { resolve } from "node:path";
import { createAuthApplication } from "../src/modules/auth/application/index.js";
import { nodePasswordHasher, createNodeAuthCrypto } from "../src/modules/auth/infrastructure/node-auth-crypto.js";
import { PostgresAuthStore } from "../src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createPostgresPool } from "../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { createSaveContextApplication } from "../src/modules/save-context/application/index.js";
import { nodeIdGenerator, nodePayloadHasher } from "../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { runMigrations, verifyDatabaseIdentity } from "../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { parseApiConfig } from "../src/presentation/http/api-config.js";
import { buildServer } from "../src/presentation/http/server.js";
import { readTestDatabaseSettings } from "../src/shared/config/database-config.js";

async function main(): Promise<void> {
  const settings = readTestDatabaseSettings();
  const migratorPool = createPostgresPool(settings.migratorUrl, 1);
  const runtimePool = createPostgresPool(settings.runtimeUrl, 5);
  let server: ReturnType<typeof buildServer> | undefined;

  try {
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
    await runMigrations(migratorPool, "test", resolve(process.cwd(), "backend/migrations"));

    const runtimeConfig = parseApiConfig({ ...process.env, API_LOG_LEVEL: "silent" });
    const authApplication = createAuthApplication(
      new PostgresAuthStore(runtimePool),
      nodePasswordHasher,
      createNodeAuthCrypto(settings.runtimeUrl),
      {
        sessionTtlSeconds: 12 * 60 * 60,
        loginWindowSeconds: 15 * 60,
        loginMaxFailures: 8
      }
    );
    const saveContextApplication = createSaveContextApplication(new PostgresUnitOfWork(runtimePool), {
      ids: nodeIdGenerator,
      payloadHasher: nodePayloadHasher
    });
    server = buildServer(runtimeConfig, saveContextApplication, authApplication);
    await server.listen({ host: runtimeConfig.host, port: runtimeConfig.port });
    await migratorPool.end();

    let closing = false;
    const close = async (signal: NodeJS.Signals) => {
      if (closing) {
        return;
      }
      closing = true;
      server?.log.info({ signal }, "Encerrando API de teste do navegador.");
      try {
        await server?.close();
      } finally {
        await runtimePool.end();
      }
    };
    process.once("SIGINT", () => void close("SIGINT"));
    process.once("SIGTERM", () => void close("SIGTERM"));
  } catch (error) {
    if (server) {
      await server.close();
    }
    await Promise.allSettled([migratorPool.end(), runtimePool.end()]);
    const message = error instanceof Error ? error.message : "Falha ao iniciar a API de teste.";
    console.error(message);
    process.exitCode = 1;
  }
}

void main();

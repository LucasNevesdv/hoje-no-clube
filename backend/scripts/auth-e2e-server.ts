import { resolve } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { ImportCatalog } from "../src/modules/catalog/application/index.js";
import { validateCatalog } from "../src/modules/catalog/domain/validate-catalog.js";
import { readCatalogJson } from "../src/modules/catalog/infrastructure/json/read-catalog-json.js";
import { PostgresCatalogStore } from "../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { PostgresIdentityReconciliationStore } from "../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { PostgresWorldBasePreparation } from "../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { createBackendComposition } from "../src/shared/composition.js";
import { createPostgresPool } from "../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { runMigrations, verifyDatabaseIdentity } from "../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { parseApiConfig } from "../src/presentation/http/api-config.js";
import { buildServer } from "../src/presentation/http/server.js";
import { readTestDatabaseSettings } from "../src/shared/config/database-config.js";

async function main(): Promise<void> {
  const settings = readTestDatabaseSettings();
  const migratorPool = createPostgresPool(settings.migratorUrl, 1);
  const catalogRuntimePool = createPostgresPool(settings.runtimeUrl, 2);
  const composition = createBackendComposition("test");
  let server: ReturnType<typeof buildServer> | undefined;
  let worker: ChildProcess | undefined;
  let closing = false;
  let previousCatalogVersion: string | null = null;
  let catalogActivationChanged = false;

  const restoreCatalog = async () => {
    if (!catalogActivationChanged) return;
    await migratorPool.query("UPDATE catalog_import_versions SET is_active = false WHERE is_active");
    if (previousCatalogVersion) {
      await migratorPool.query(
        "UPDATE catalog_import_versions SET is_active = true WHERE source_sha256 = $1 AND status = 'complete'",
        [previousCatalogVersion]
      );
    }
    catalogActivationChanged = false;
  };

  const close = async (signal: NodeJS.Signals) => {
    if (closing) return;
    closing = true;
    server?.log.info({ signal }, "Encerrando API E2E do navegador.");
    try {
      await server?.close();
    } finally {
      if (worker && worker.exitCode === null && worker.signalCode === null) {
        await new Promise<void>((resolveWorker) => {
          const timeout = setTimeout(() => {
            worker?.kill();
            resolveWorker();
          }, 5_000);
          worker?.once("exit", () => {
            clearTimeout(timeout);
            resolveWorker();
          });
          worker?.kill("SIGTERM");
        });
      }
      await restoreCatalog();
      await Promise.allSettled([composition.close(), catalogRuntimePool.end(), migratorPool.end()]);
    }
  };

  try {
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    await runMigrations(migratorPool, "test", resolve(process.cwd(), "backend/migrations"));
    await composition.verifyRuntimeDatabase();

    const active = await migratorPool.query<{ source_sha256: string }>(
      "SELECT source_sha256 FROM catalog_import_versions WHERE status = 'complete' AND is_active LIMIT 1"
    );
    previousCatalogVersion = active.rows[0]?.source_sha256 ?? null;
    catalogActivationChanged = true;
    const fixturePath = resolve(process.cwd(), "backend/tests/fixtures/catalog/catalog-small-v1.json");
    const fixture = await readCatalogJson(fixturePath);
    const validated = validateCatalog(fixture.document);
    const importStore = new PostgresCatalogStore(migratorPool, catalogRuntimePool);
    await new ImportCatalog(importStore).execute({
      sourceSha256: fixture.sourceSha256,
      sourceFile: "backend/tests/fixtures/catalog/catalog-small-v1.json",
      sourceBytes: fixture.sourceBytes,
      format: validated.document.formato
    }, validated.document, false);
    const fixtureHash = fixture.sourceSha256;
    await new PostgresIdentityReconciliationStore(migratorPool).initializeAssignments(fixtureHash);
    const preparedBase = await new PostgresWorldBasePreparation(migratorPool).prepare(fixtureHash);
    console.info(`Base de mundo E2E pronta: versão ${preparedBase.projectionVersion}; reutilizada=${preparedBase.reused}; atletas=${preparedBase.playerCount}.`);
    if (previousCatalogVersion !== fixtureHash) {
      await migratorPool.query("UPDATE catalog_import_versions SET is_active = false WHERE is_active");
      const activated = await migratorPool.query(
        "UPDATE catalog_import_versions SET is_active = true WHERE source_sha256 = $1 AND status = 'complete'",
        [fixtureHash]
      );
      if (activated.rowCount !== 1) throw new Error("Não foi possível ativar a fixture E2E no banco de teste.");
    }

    const runtimeConfig = parseApiConfig({ ...process.env, API_LOG_LEVEL: process.env.API_LOG_LEVEL ?? "silent" });
    server = buildServer(
      runtimeConfig,
      composition.application,
      composition.authApplication,
      composition.savesApplication,
      composition.catalogApplication,
      composition.worldStateReader,
      composition.tacticsApplication,
      composition.financeApplication
    );
    await server.listen({ host: runtimeConfig.host, port: runtimeConfig.port });
    worker = spawn(process.execPath, [
      "--env-file-if-exists=.env",
      "--import",
      "tsx",
      "backend/src/workers/main.ts",
      "--target=test"
    ], {
      cwd: process.cwd(),
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    worker.stdout?.on("data", (chunk: Buffer) => process.stdout.write(`[e2e-worker] ${chunk}`));
    worker.stderr?.on("data", (chunk: Buffer) => process.stderr.write(`[e2e-worker] ${chunk}`));
    worker.once("error", (error) => {
      console.error(`Não foi possível iniciar o worker E2E: ${error.message}`);
      process.exitCode = 1;
      void close("SIGTERM");
    });
    worker.once("exit", (code, signal) => {
      if (!closing) {
        console.error(`Worker E2E encerrou inesperadamente (código ${code ?? "n/a"}, sinal ${signal ?? "n/a"}).`);
        process.exitCode = 1;
        void close("SIGTERM");
      }
    });
    process.once("SIGINT", () => void close("SIGINT"));
    process.once("SIGTERM", () => void close("SIGTERM"));
  } catch (error) {
    if (server) {
      await server.close();
    }
    await restoreCatalog();
    await Promise.allSettled([migratorPool.end(), catalogRuntimePool.end(), composition.close()]);
    const message = error instanceof Error ? error.message : "Falha ao iniciar a API de teste.";
    console.error(message);
    process.exitCode = 1;
  }
}

void main();

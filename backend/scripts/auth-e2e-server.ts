import { dirname, resolve } from "node:path";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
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
  const useOfficialCatalog = process.env.E2E_USE_OFFICIAL_CATALOG === "1";
  const officialCatalogSha = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
  const settings = readTestDatabaseSettings();
  const migratorPool = createPostgresPool(settings.migratorUrl, 1);
  const catalogRuntimePool = createPostgresPool(settings.runtimeUrl, 2);
  const composition = createBackendComposition("test");
  let server: ReturnType<typeof buildServer> | undefined;
  let worker: ChildProcess | undefined;
  let closing = false;
  let flushStageWrites: (() => Promise<void>) | undefined;
  let waitWorkerOutputClose: (() => Promise<void>) | undefined;
  let previousCatalogVersion: string | null = null;
  let catalogActivationChanged = false;

  const restoreCatalog = async () => {
    if (useOfficialCatalog) return;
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
      await waitWorkerOutputClose?.();
      await flushStageWrites?.();
      await restoreCatalog();
      await Promise.allSettled([composition.close(), catalogRuntimePool.end(), migratorPool.end()]);
    }
  };

  try {
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    await runMigrations(migratorPool, "test", resolve(process.cwd(), "backend/migrations"));
    await composition.verifyRuntimeDatabase();

    if (useOfficialCatalog) {
      const official = await migratorPool.query<{
        active_sha: string | null;
        countries: number;
        divisions: number;
        clubs: number;
        players: number;
        matches: number;
        prepared_bases: number;
      }>(`SELECT
        (SELECT source_sha256 FROM catalog_import_versions WHERE status='complete' AND is_active LIMIT 1) active_sha,
        (SELECT count(*)::int FROM catalog_countries WHERE source_sha256=$1) countries,
        (SELECT count(*)::int FROM catalog_divisions WHERE source_sha256=$1) divisions,
        (SELECT count(*)::int FROM catalog_clubs WHERE source_sha256=$1) clubs,
        (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
        (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches,
        (SELECT count(*)::int FROM catalog_world_base_versions WHERE source_sha256=$1) prepared_bases`, [officialCatalogSha]);
      const actual = official.rows[0];
      const matchesOfficial = actual?.active_sha === officialCatalogSha && actual.countries === 96 &&
        actual.divisions === 200 && actual.clubs === 3326 && actual.players === 78405 &&
        actual.matches === 8232 && actual.prepared_bases > 0;
      if (!matchesOfficial) {
        throw new Error(`Modo de catálogo oficial recusado: SHA/contagens/base preparada divergentes (${JSON.stringify(actual)}).`);
      }
      console.info(`Catálogo oficial E2E verificado sem escrita: ${officialCatalogSha}; 96 países, 200 divisões, 3326 clubes, 78405 atletas e 8232 jogos-base.`);
    } else {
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
      composition.financeApplication,
      composition.worldAdvance,
      composition.sportsReader
    );
    const httpLogPath = process.env.FUTEBAS_E2E_HTTP_LOG;
    if (httpLogPath) {
      await writeFile(httpLogPath, "", { flag: "wx" });
      server.addHook("onSend", async (request, reply, payload) => {
        reply.header("x-futebas-e2e-request-id", request.id);
        if (reply.statusCode >= 500) {
          // A browser may cancel after the backend decided the status. Keep the server-side proof.
          const entry = { at: new Date().toISOString(), id: request.id, method: request.method,
            route: request.routeOptions.url ?? "<unresolved>", status: reply.statusCode };
          await appendFile(httpLogPath, JSON.stringify(entry) + "\n", "utf8");
        }
        return payload;
      });
    }
    await server.listen({ host: runtimeConfig.host, port: runtimeConfig.port });
    const configuredStageLogPath = process.env.E2E_C5_STAGE_LOG_PATH;
    const stageLogPath = configuredStageLogPath ? resolve(process.cwd(), configuredStageLogPath) : null;
    if (stageLogPath) {
      await mkdir(dirname(stageLogPath), { recursive: true });
      await writeFile(stageLogPath, "", { flag: "wx" });
      console.info(`Captura de etapas C5 habilitada: ${stageLogPath}`);
    }
    let stdoutRemainder = "";
    let stageWrites = Promise.resolve();
    let resolveStdoutClosed: (() => void) | undefined;
    const stdoutClosed = new Promise<void>((resolveClosed) => { resolveStdoutClosed = resolveClosed; });
    const c5StageMarkers = [
      "FUTEBAS_C5_JOB_ACCEPTED ", "FUTEBAS_C5_WORKER_RUN_START ", "FUTEBAS_C5_CLAIM_START ",
      "FUTEBAS_C5_CLAIM_END ", "FUTEBAS_C5_PHASE_START ", "FUTEBAS_C5_PHASE_END ",
      "FUTEBAS_C5_ATOMIC_START ", "FUTEBAS_C5_DAY_PRECOMMIT ", "FUTEBAS_C5_DAY_COMMIT ",
      "FUTEBAS_C5_ATOMIC_END ", "FUTEBAS_C5_QUEUE_SIGNAL "
    ];
    const queueStageLine = (line: string) => {
      if (!stageLogPath || !c5StageMarkers.some(marker => line.startsWith(marker))) return;
      stageWrites = stageWrites.then(() => appendFile(stageLogPath, `${line.trim()}\n`, "utf8")).catch((error: unknown) => {
        console.error(`Falha ao persistir etapa C5: ${error instanceof Error ? error.message : "erro desconhecido"}`);
      });
    };
    flushStageWrites = async () => { await stageWrites; };
    worker = spawn(process.execPath, [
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
    worker.stdout?.on("data", (chunk: Buffer) => {
      process.stdout.write(`[e2e-worker] ${chunk}`);
      if (!stageLogPath) return;
      stdoutRemainder += chunk.toString("utf8");
      const lines = stdoutRemainder.split(/\r?\n/);
      stdoutRemainder = lines.pop() ?? "";
      for (const line of lines) queueStageLine(line);
    });
    worker.stderr?.on("data", (chunk: Buffer) => process.stderr.write(`[e2e-worker] ${chunk}`));
    worker.stdout?.once("close", () => {
      if (stdoutRemainder) queueStageLine(stdoutRemainder);
      stdoutRemainder = "";
      resolveStdoutClosed?.();
    });
    if (!worker.stdout) resolveStdoutClosed?.();
    waitWorkerOutputClose = async () => {
      await new Promise<void>((resolveClosed) => {
        const timeout = setTimeout(resolveClosed, 5_000);
        void stdoutClosed.then(() => { clearTimeout(timeout); resolveClosed(); });
      });
    };
    worker.once("exit", () => {
      if (!worker?.stdout) resolveStdoutClosed?.();
    });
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

import { resolve } from "node:path";
import { createPostgresPool } from "../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { provisionProjectDatabases } from "../src/modules/save-context/infrastructure/postgres/database-provisioner.js";
import {
  runMigrations,
  verifyDatabaseIdentity
} from "../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import {
  readMigratorDatabaseUrl,
  readProvisionDatabaseSettings,
  readRuntimeDatabaseUrl,
  type DatabaseTarget
} from "../src/shared/config/database-config.js";

async function main(): Promise<void> {
  const [operation, ...flags] = process.argv.slice(2);
  const adoptEmptyPrecreatedDatabases = flags.includes("--adopt-empty-databases");
  if (flags.some((flag) => flag !== "--adopt-empty-databases")) {
    throw new Error("A operação recebeu uma opção desconhecida.");
  }

  if (operation === "provision") {
    const settings = readProvisionDatabaseSettings();
    const pool = createPostgresPool(settings.adminUrl, 1);
    try {
      await provisionProjectDatabases(pool, { adoptEmptyPrecreatedDatabases });
      console.info("Bancos dedicados FUTEBAS verificados.");
    } finally {
      await pool.end();
    }
    return;
  }

  if (adoptEmptyPrecreatedDatabases) {
    throw new Error("A opção de adoção só pode ser usada com provision.");
  }
  if (operation === "verify-dev") {
    const pool = createPostgresPool(readRuntimeDatabaseUrl("development"), 1);
    try {
      await verifyDatabaseIdentity(pool, "development", "futebas_app");
      await pool.query("SELECT 1");
      console.info("Conexão do papel de runtime ao banco de desenvolvimento verificada.");
    } finally {
      await pool.end();
    }
    return;
  }
  if (operation !== "dev" && operation !== "test") {
    throw new Error("Informe a operação provision, verify-dev, dev ou test.");
  }

  const target: DatabaseTarget = operation === "dev" ? "development" : "test";
  const pool = createPostgresPool(readMigratorDatabaseUrl(target), 2);
  try {
    const result = await runMigrations(
      pool,
      target,
      resolve(process.cwd(), "backend/migrations")
    );
    if (result.applied.length === 0) {
      console.info("Migrations já atualizadas: " + result.versions.join(", "));
    } else {
      console.info("Migrations aplicadas: " + result.applied.join(", "));
    }
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Falha de persistência.";
  console.error(message);
  process.exitCode = 1;
});

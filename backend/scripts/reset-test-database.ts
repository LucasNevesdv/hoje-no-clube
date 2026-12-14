import { createPostgresPool } from "../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readProvisionDatabaseSettings } from "../src/shared/config/database-config.js";

const databaseName = "gestor_futebol_test";
const databaseMarker = "futebas:task-004:test";

async function main(): Promise<void> {
  const settings = readProvisionDatabaseSettings();
  const pool = createPostgresPool(settings.adminUrl, 1);
  try {
    const database = await pool.query<{ owner_name: string; marker: string | null }>(
      "SELECT pg_get_userbyid(datdba) AS owner_name, shobj_description(oid, 'pg_database') AS marker FROM pg_database WHERE datname = $1",
      [databaseName]
    );
    const existing = database.rows[0];
    if (!existing || existing.owner_name !== "futebas_migrator" || existing.marker !== databaseMarker) {
      throw new Error("Reset recusado: o banco gestor_futebol_test nÃ£o tem identidade e proprietÃ¡rio FUTEBAS esperados.");
    }

    await pool.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
      [databaseName]
    );
    await pool.query("DROP DATABASE \"gestor_futebol_test\"");
    await pool.query("CREATE DATABASE \"gestor_futebol_test\" OWNER futebas_migrator ENCODING 'UTF8'");
    await pool.query("COMMENT ON DATABASE \"gestor_futebol_test\" IS 'futebas:task-004:test'");
    await pool.query("GRANT CONNECT ON DATABASE \"gestor_futebol_test\" TO futebas_app");
    console.info("Banco gestor_futebol_test recriado vazio com marcador FUTEBAS; pronto para migrations e E2E.");
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Falha ao recriar o banco E2E.");
  process.exitCode = 1;
});

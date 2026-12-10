import { readHidden, readLine } from "./terminal-prompts.js";
import { createPostgresPool } from "../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { createAuthApplication } from "../src/modules/auth/application/index.js";
import { PostgresAuthStore } from "../src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { nodeAuthCrypto, nodePasswordHasher } from "../src/modules/auth/infrastructure/node-auth-crypto.js";
import { readMigratorDatabaseUrl } from "../src/shared/config/database-config.js";
import { verifyDatabaseIdentity } from "../src/modules/save-context/infrastructure/postgres/migration-runner.js";

async function main(): Promise<void> {
  if (process.argv.length > 2) {
    throw new Error("Este comando não aceita argumentos. Informe login e senha nos prompts interativos.");
  }

  const login = await readLine("Login: ");
  const password = await readHidden("Senha (mínimo 12 caracteres): ");
  const confirmation = await readHidden("Confirme a senha: ");
  if (password !== confirmation) {
    throw new Error("As senhas não coincidem; nenhuma conta foi criada.");
  }

  const connectionString = readMigratorDatabaseUrl("development");
  const pool = createPostgresPool(connectionString, 1);
  try {
    await verifyDatabaseIdentity(pool, "development", "futebas_migrator");
    const application = createAuthApplication(
      new PostgresAuthStore(pool),
      nodePasswordHasher,
      nodeAuthCrypto,
      { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 }
    );
    await application.createInitialAccount(login, password);
    console.info("Conta criada em gestor_futebol_dev.");
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Falha ao criar a conta.";
  console.error(message);
  process.exitCode = 1;
});

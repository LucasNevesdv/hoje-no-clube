import { qaMatch } from "./match-simulation-qa-fixture.js";
import { createMatchRandom, simulateMatch } from "../../src/modules/match-simulation/domain/index.js";

const [action, first, second, third, fourth] = process.argv.slice(2);

if (action === "domain") {
  const input = qaMatch();
  console.info(JSON.stringify(simulateMatch(input, createMatchRandom(input.engineVersion, first!))));
} else if (action === "resume") {
  const { createMatchAttempts } = await import("../../src/modules/match-simulation/application/index.js");
  const { createPostgresPool } = await import("../../src/modules/save-context/infrastructure/postgres/database-pool.js");
  const { verifyDatabaseIdentity } = await import("../../src/modules/save-context/infrastructure/postgres/migration-runner.js");
  const { PostgresUnitOfWork } = await import("../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js");
  const { nodeIdGenerator, nodePayloadHasher } = await import("../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js");
  const { readTestDatabaseSettings } = await import("../../src/shared/config/database-config.js");

  const pool = createPostgresPool(readTestDatabaseSettings().runtimeUrl, 1);
  try {
    await verifyDatabaseIdentity(pool, "test", "futebas_app");
    const attempts = createMatchAttempts(new PostgresUnitOfWork(pool), nodeIdGenerator, nodePayloadHasher, {
      next: () => { throw new Error("Retomar não pode pedir outra semente."); }
    }, async () => { throw new Error("Retomar não pode recarregar as equipes."); });
    const result = await attempts.resume({ accountId: first!, saveId: second! }, { idempotencyKey: third!, attemptId: fourth! });
    console.info(JSON.stringify(result));
  } finally {
    await pool.end();
  }
} else {
  throw new Error("Acione domain ou resume");
}
import { createSaveContextApplication } from "../modules/save-context/application/index.js";
import { createAuthApplication } from "../modules/auth/application/index.js";
import { createPostgresPool } from "../modules/save-context/infrastructure/postgres/database-pool.js";
import { PostgresAuthStore } from "../modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../modules/auth/infrastructure/node-auth-crypto.js";
import {
  nodeIdGenerator,
  nodePayloadHasher
} from "../modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { readRuntimeDatabaseUrl } from "./config/database-config.js";

export function createBackendComposition() {
  const runtimeDatabaseUrl = readRuntimeDatabaseUrl();
  const pool = createPostgresPool(runtimeDatabaseUrl);
  const unitOfWork = new PostgresUnitOfWork(pool);
  const application = createSaveContextApplication(unitOfWork, {
    ids: nodeIdGenerator,
    payloadHasher: nodePayloadHasher
  });
  const authApplication = createAuthApplication(
    new PostgresAuthStore(pool),
    nodePasswordHasher,
    createNodeAuthCrypto(runtimeDatabaseUrl),
    {
      sessionTtlSeconds: 12 * 60 * 60,
      loginWindowSeconds: 15 * 60,
      loginMaxFailures: 8
    }
  );
  return {
    application,
    authApplication,
    close: () => pool.end()
  };
}

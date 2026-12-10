import { createSaveContextApplication } from "../modules/save-context/application/index.js";
import { createPostgresPool } from "../modules/save-context/infrastructure/postgres/database-pool.js";
import {
  nodeIdGenerator,
  nodePayloadHasher
} from "../modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { readRuntimeDatabaseUrl } from "./config/database-config.js";

export function createBackendComposition() {
  const pool = createPostgresPool(readRuntimeDatabaseUrl());
  const unitOfWork = new PostgresUnitOfWork(pool);
  const application = createSaveContextApplication(unitOfWork, {
    ids: nodeIdGenerator,
    payloadHasher: nodePayloadHasher
  });
  return {
    application,
    close: () => pool.end()
  };
}

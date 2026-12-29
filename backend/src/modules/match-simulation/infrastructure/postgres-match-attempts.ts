import { randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { nodeIdGenerator, nodePayloadHasher } from "../../save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresTransaction } from "../../save-context/infrastructure/postgres/postgres-transaction.js";
import { PostgresUnitOfWork } from "../../save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { PostgresTacticsStore } from "../../tactics/infrastructure/postgres-tactics-store.js";
import { PostgresWorldStateReader } from "../../world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import { createMatchAttempts, loadTacticsMatchInput, type MatchSeedSource } from "../application/index.js";

const nodeMatchSeeds: MatchSeedSource = {
  next() {
    for (;;) {
      const seed = randomBytes(16).toString("hex");
      if (!/^0+$/.test(seed)) return seed;
    }
  }
};

export function createPostgresMatchAttempts(pool: Pool) {
  const unit = new PostgresUnitOfWork(pool, client => {
    const transaction = new PostgresTransaction(client);
    return Object.assign(transaction, {
      tactics: new PostgresTacticsStore(transaction),
      world: new PostgresWorldStateReader(transaction)
    });
  });
  return createMatchAttempts(unit, nodeIdGenerator, nodePayloadHasher, nodeMatchSeeds, loadTacticsMatchInput);
}

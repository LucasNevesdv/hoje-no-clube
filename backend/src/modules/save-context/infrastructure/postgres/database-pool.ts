import { Pool } from "pg";

export function createPostgresPool(connectionString: string, max = 10): Pool {
  return new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    application_name: "gestor-de-futebol"
  });
}

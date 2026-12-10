import type { Pool } from "pg";
import type { SaveTransaction, UnitOfWork } from "../../application/ports.js";
import { PostgresTransaction } from "./postgres-transaction.js";

export class PostgresUnitOfWork implements UnitOfWork {
  constructor(private readonly pool: Pool) {}

  async execute<Result>(
    operation: (transaction: SaveTransaction) => Promise<Result>
  ): Promise<Result> {
    const client = await this.pool.connect();
    const transaction = new PostgresTransaction(client);
    let active = false;
    let destroyClient = false;

    try {
      await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      active = true;
      const result = await operation(transaction);
      await client.query("COMMIT");
      active = false;
      transaction.markInactive();
      return result;
    } catch (error) {
      if (active) {
        try {
          await client.query("ROLLBACK");
          active = false;
        } catch (rollbackError) {
          destroyClient = true;
          throw new AggregateError(
            [error, rollbackError],
            "A operação falhou e o rollback da transação também não pôde ser confirmado.",
            { cause: rollbackError }
          );
        }
      }
      throw error;
    } finally {
      transaction.markInactive();
      client.release(destroyClient);
    }
  }
}

import type { Pool, PoolClient } from "pg";
import type { UnitOfWork, UnitOfWorkOptions } from "../../application/ports.js";
import { PostgresTransaction } from "./postgres-transaction.js";

export class PostgresUnitOfWork<Transaction extends PostgresTransaction = PostgresTransaction> implements UnitOfWork<Transaction> {
  constructor(private readonly pool: Pool,private readonly factory:(client:PoolClient)=>Transaction = client=>new PostgresTransaction(client) as Transaction) {}

  async execute<Result>(
    operation: (transaction: Transaction) => Promise<Result>,
    options: UnitOfWorkOptions = {}
  ): Promise<Result> {
    const client = await this.pool.connect();
    const transaction = this.factory(client);
    let active = false;
    let destroyClient = false;

    try {
      const isolationLevel = options.isolationLevel ?? "READ COMMITTED";
      const readOnly = options.readOnly ? " READ ONLY" : "";
      await client.query(`BEGIN ISOLATION LEVEL ${isolationLevel}${readOnly}`);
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

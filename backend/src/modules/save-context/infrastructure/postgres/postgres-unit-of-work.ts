import type { Pool, PoolClient } from "pg";
import type { UnitOfWork, UnitOfWorkOptions } from "../../application/ports.js";
import { PostgresTransaction } from "./postgres-transaction.js";
import { profile } from "../../../../shared/perf-profile.js";

export class PostgresUnitOfWork<Transaction extends PostgresTransaction = PostgresTransaction> implements UnitOfWork<Transaction> {
  constructor(private readonly pool: Pool,
    private readonly factory:(client:PoolClient)=>Transaction = client=>new PostgresTransaction(client) as Transaction,
    private readonly workerWorkMemMb?: 32,
    private readonly qaAutoExplain = false) {}

  async execute<Result>(
    operation: (transaction: Transaction) => Promise<Result>,
    options: UnitOfWorkOptions = {}
  ): Promise<Result> {
    const client = await profile("uow.checkout", () => this.pool.connect());
    const transaction = this.factory(client);
    let active = false;
    let destroyClient = false;

    try {
      const isolationLevel = options.isolationLevel ?? "READ COMMITTED";
      const readOnly = options.readOnly ? " READ ONLY" : "";
      await profile("uow.begin", () => client.query(`BEGIN ISOLATION LEVEL ${isolationLevel}${readOnly}`));
      active = true;
      if (this.workerWorkMemMb === 32) await client.query("SET LOCAL work_mem = '32MB'");
      if (this.qaAutoExplain) {
        await client.query("SET LOCAL auto_explain.log_min_duration = '0'");
        await client.query("SET LOCAL auto_explain.log_nested_statements = 'on'");
        await client.query("SET LOCAL auto_explain.log_analyze = 'on'");
        await client.query("SET LOCAL auto_explain.log_buffers = 'on'");
        await client.query("SET LOCAL auto_explain.log_parameter_max_length = '0'");
      }
      const result = await profile("uow.body", () => operation(transaction));
      await profile("uow.commit", () => client.query("COMMIT"));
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

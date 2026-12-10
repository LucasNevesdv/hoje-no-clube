import type { PoolClient, QueryResult, QueryResultRow } from "pg";
import type {
  CommandReceiptStore,
  EventStore,
  SaveStore,
  SaveTransaction
} from "../../application/ports.js";
import { PostgresCommandReceiptStore } from "./repositories/postgres-command-receipt-store.js";
import { PostgresEventStore } from "./repositories/postgres-event-store.js";
import { PostgresSaveStore } from "./repositories/postgres-save-store.js";

export interface PostgresQueryExecutor {
  query<Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[]
  ): Promise<QueryResult<Row>>;
}

export class PostgresTransaction implements SaveTransaction, PostgresQueryExecutor {
  readonly saves: SaveStore;
  readonly commandReceipts: CommandReceiptStore;
  readonly events: EventStore;
  private active = true;

  constructor(private readonly client: PoolClient) {
    this.saves = new PostgresSaveStore(this);
    this.commandReceipts = new PostgresCommandReceiptStore(this);
    this.events = new PostgresEventStore(this);
  }

  async query<Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[]
  ): Promise<QueryResult<Row>> {
    this.assertActive();
    return this.client.query<Row>(text, values ? [...values] : undefined);
  }

  markInactive(): void {
    this.active = false;
  }

  private assertActive(): void {
    if (!this.active) {
      throw new Error("A transação PostgreSQL já foi encerrada.");
    }
  }
}

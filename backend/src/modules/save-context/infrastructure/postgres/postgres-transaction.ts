import type { PoolClient, QueryResult, QueryResultRow } from "pg";
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { from as copyFrom } from 'pg-copy-streams';
import type {
  CommandReceiptStore,
  EventStore,
  InitializationTransitionStore,
  SaveStore,
  SaveTransaction
} from "../../application/ports.js";
import { PostgresCommandReceiptStore } from "./repositories/postgres-command-receipt-store.js";
import { PostgresEventStore } from "./repositories/postgres-event-store.js";
import { PostgresSaveStore } from "./repositories/postgres-save-store.js";
import { PostgresSaveLifecycleStore } from "./repositories/postgres-save-lifecycle-store.js";
import { PostgresSaveSlotStore } from "./repositories/postgres-save-slot-store.js";
import { PostgresCatalogSaveReferenceStore } from "./repositories/postgres-catalog-save-reference-store.js";
import { PostgresWorldTimeStore } from "../../../world-time/infrastructure/postgres/postgres-world-time-store.js";
import type { WorldTimeStore } from "../../../world-time/application/ports.js";
import { profile } from "../../../../shared/perf-profile.js";

export interface PostgresQueryExecutor {
  query<Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[]
  ): Promise<QueryResult<Row>>;
  queryPrepared?<Row extends QueryResultRow = QueryResultRow>(
    name: string, text: string, values: readonly unknown[]
  ): Promise<QueryResult<Row>>;
  copyFromLines?(sql: string, lines: string): Promise<number>;
}

export class PostgresTransaction implements SaveTransaction, PostgresQueryExecutor {
  readonly saves: SaveStore;
  readonly lifecycle: PostgresSaveLifecycleStore;
  readonly slots: PostgresSaveSlotStore;
  readonly catalogReferences: PostgresCatalogSaveReferenceStore;
  readonly commandReceipts: CommandReceiptStore;
  readonly events: EventStore;
  readonly initialization: InitializationTransitionStore;
  readonly worldTime: WorldTimeStore;
  private active = true;

  constructor(private readonly client: PoolClient) {
    this.saves = new PostgresSaveStore(this);
    this.lifecycle = new PostgresSaveLifecycleStore(this);
    this.slots = new PostgresSaveSlotStore(this);
    this.catalogReferences = new PostgresCatalogSaveReferenceStore(this);
    this.commandReceipts = new PostgresCommandReceiptStore(this);
    this.events = new PostgresEventStore(this);
    this.worldTime = new PostgresWorldTimeStore(this);
    this.initialization = {
      publishReady: async (context, leaseOwner) => {
        const world = await this.query(
          `UPDATE save_worlds SET status = 'ready', initialized_at = clock_timestamp()
           WHERE account_id = $1 AND save_id = $2 AND status = 'building'`,
          [context.accountId, context.saveId]
        );
        if (world.rowCount !== 1) throw new Error("O snapshot do mundo não está building para publicação.");
        const job = await this.query(
          `UPDATE save_world_initializations SET status = 'completed', stage = 'done', cursor_id = NULL,
             failure_code = NULL, lease_owner = NULL, lease_expires_at = NULL, updated_at = clock_timestamp()
           WHERE account_id = $1 AND save_id = $2 AND lease_owner=$3 AND status='running' AND stage='publish' AND lease_expires_at>clock_timestamp()`,
          [context.accountId, context.saveId, leaseOwner]
        );
        if (job.rowCount !== 1) throw new Error("O job de inicialização não está disponível para concluir a publicação.");
      },
      recordFailure: async (context, failureCode, leaseOwner) => {
        const result = await this.query(
          `UPDATE save_world_initializations SET status = 'failed', failure_code = $3,
             lease_owner = NULL, lease_expires_at = NULL, updated_at = clock_timestamp()
           WHERE account_id = $1 AND save_id = $2 AND lease_owner=$4 AND status='running' AND lease_expires_at>clock_timestamp()`,
          [context.accountId, context.saveId, failureCode, leaseOwner]
        );
        if (result.rowCount !== 1) throw new Error("O job de inicialização não está disponível para registrar a falha.");
      }
    };
  }

  async query<Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[]
  ): Promise<QueryResult<Row>> {
    return this.runQuery(text, () => this.client.query<Row>(text, values ? [...values] : undefined));
  }

  async queryPrepared<Row extends QueryResultRow = QueryResultRow>(
    name: string, text: string, values: readonly unknown[]
  ): Promise<QueryResult<Row>> {
    return this.runQuery(text, () => this.client.query<Row>({ name, text, values: [...values] }));
  }

  private runQuery<Row extends QueryResultRow>(text: string, execute: () => Promise<QueryResult<Row>>): Promise<QueryResult<Row>> {
    this.assertActive();
    const operation = /^\s*(\w+)/.exec(text)?.[1]?.toUpperCase() ?? "OTHER";
    return profile(`uow.sql.${operation}`, execute);
  }

  async copyFromLines(sql: string, lines: string): Promise<number> {
    this.assertActive();
    const stream = this.client.query(copyFrom(sql));
    await profile('uow.sql.COPY', () => pipeline(Readable.from([lines]), stream));
    return stream.rowCount;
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

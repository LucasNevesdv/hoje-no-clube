import type {
  EventDraft,
  JsonValue,
  SaveContext,
  SaveRecord,
  StoredEvent
} from "../domain/model.js";

export interface CommandReceipt {
  commandId: string;
  commandType: string;
  schemaVersion: number;
  expectedRevision: bigint;
  payloadHash: string;
  result: JsonValue;
}

export interface NewCommandReceipt extends CommandReceipt {
  idempotencyKey: string;
}

export interface SaveStore {
  find(context: SaveContext): Promise<SaveRecord | null>;
  lockAndFind(context: SaveContext): Promise<SaveRecord | null>;
  advanceRevision(context: SaveContext, expectedRevision: bigint): Promise<bigint>;
}

export interface CommandReceiptStore {
  lockKey(context: SaveContext, idempotencyKey: string): Promise<void>;
  findByKey(context: SaveContext, idempotencyKey: string): Promise<CommandReceipt | null>;
  insert(context: SaveContext, receipt: NewCommandReceipt): Promise<void>;
  storeResult(context: SaveContext, commandId: string, result: JsonValue): Promise<void>;
}

export interface EventStore {
  append(context: SaveContext, event: EventDraft): Promise<string>;
  list(context: SaveContext): Promise<StoredEvent[]>;
}

export interface SaveTransaction {
  saves: SaveStore;
  commandReceipts: CommandReceiptStore;
  events: EventStore;
}

export interface UnitOfWork {
  execute<Result>(operation: (transaction: SaveTransaction) => Promise<Result>): Promise<Result>;
}

export interface IdGenerator {
  next(): string;
}

export interface PayloadHasher {
  hash(value: JsonValue): string;
}

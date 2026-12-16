import type {
  EventDraft,
  JsonValue,
  SaveContext,
  SaveLifecycleRecord,
  NewSaveLifecycleRecord,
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
  isWorldAdvanceProcessing(context: SaveContext): Promise<boolean>;
  advanceRevision(context: SaveContext, expectedRevision: bigint): Promise<bigint>;
}

export interface SaveLifecycleStore {
  insert(record: NewSaveLifecycleRecord): Promise<void>;
  find(context: SaveContext, includeDeleted?: boolean): Promise<SaveLifecycleRecord | null>;
  findForCareer(context: SaveContext): Promise<SaveLifecycleRecord | null>;
  list(accountId: string): Promise<SaveLifecycleRecord[]>;
  rename(context: SaveContext, name: string, revision: bigint): Promise<void>;
  markReady(context: SaveContext, worldDate: string, revision: bigint): Promise<void>;
  markFailed(context: SaveContext, failureCode: string, revision: bigint): Promise<void>;
  retry(context: SaveContext, revision: bigint): Promise<void>;
  markDeleted(context: SaveContext, revision: bigint): Promise<void>;
}

export interface SaveSlotStore {
  tryReserve(context: SaveContext, slotNumber: number): Promise<boolean>;
  release(context: SaveContext): Promise<boolean>;
  getSlotNumber(context: SaveContext): Promise<number | null>;
  count(accountId: string): Promise<number>;
}

export interface CatalogSaveReferenceStore {
  getWorldCreationContext(catalogVersion: string, clubId: string): Promise<{
    worldDate: string;
    worldBaseVersion: number;
    rulesVersion: number;
  } | null>;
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

export interface InitializationTransitionStore {
  publishReady(context: SaveContext, leaseOwner: string): Promise<void>;
  recordFailure(context: SaveContext, failureCode: string, leaseOwner: string): Promise<void>;
}

export interface SaveTransaction {
  saves: SaveStore;
  lifecycle: SaveLifecycleStore;
  slots: SaveSlotStore;
  catalogReferences: CatalogSaveReferenceStore;
  commandReceipts: CommandReceiptStore;
  events: EventStore;
  initialization: InitializationTransitionStore;
}

export interface UnitOfWork<Transaction extends SaveTransaction = SaveTransaction> {
  execute<Result>(
    operation: (transaction: Transaction) => Promise<Result>,
    options?: UnitOfWorkOptions
  ): Promise<Result>;
}

export interface UnitOfWorkOptions {
  isolationLevel?: "READ COMMITTED" | "REPEATABLE READ" | "SERIALIZABLE";
  readOnly?: boolean;
}

export interface IdGenerator {
  next(): string;
}

export interface IdempotentSaveIdGenerator {
  forAccountKey(accountId: string, idempotencyKey: string): string;
}

export interface PayloadHasher {
  hash(value: JsonValue): string;
}

export interface InitializationSeedGenerator {
  next(): Buffer;
}

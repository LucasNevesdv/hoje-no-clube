export interface SaveContext {
  accountId: string;
  saveId: string;
}

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export interface SaveRecord {
  accountId: string;
  saveId: string;
  revision: bigint;
}

export interface EventDraft {
  eventType: string;
  schemaVersion: number;
  correlationId: string;
  aggregateRevision: bigint;
  eventIndex: number;
  effectiveGameDate: string | null;
  payload: JsonValue;
  causationId: string;
}

export interface StoredEvent extends EventDraft {
  eventId: string;
  recordedAt: Date;
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertSaveContext(context: SaveContext): void {
  if (!uuidPattern.test(context.accountId) || !uuidPattern.test(context.saveId)) {
    throw new Error("O contexto de save precisa conter UUIDs válidos.");
  }
}

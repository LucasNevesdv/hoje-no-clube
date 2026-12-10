import { randomUUID } from "node:crypto";
import { SaveNotFoundError, SaveRevisionConflictError } from "../../../application/errors.js";
import type { EventStore } from "../../../application/ports.js";
import { assertSaveContext, type EventDraft, type SaveContext, type StoredEvent } from "../../../domain/model.js";
import type { PostgresQueryExecutor } from "../postgres-transaction.js";

interface EventRow {
  event_id: string;
  event_type: string;
  schema_version: number;
  correlation_id: string;
  aggregate_revision: string;
  event_index: number;
  effective_game_date: string | null;
  payload: StoredEvent["payload"];
  causation_id: string;
  recorded_at: Date;
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class PostgresEventStore implements EventStore {
  constructor(private readonly executor: PostgresQueryExecutor) {}

  async append(context: SaveContext, event: EventDraft): Promise<string> {
    assertSaveContext(context);
    if (
      event.eventType.length < 1 ||
      event.eventType.length > 200 ||
      !Number.isInteger(event.schemaVersion) ||
      event.schemaVersion < 1 ||
      event.schemaVersion > 32767 ||
      !uuidPattern.test(event.correlationId) ||
      event.aggregateRevision < 1n ||
      !Number.isInteger(event.eventIndex) ||
      event.eventIndex < 0
    ) {
      throw new Error("O envelope do evento está inválido.");
    }

    const save = await this.executor.query<{ revision: string }>(
      "SELECT revision FROM saves WHERE account_id = $1 AND id = $2",
      [context.accountId, context.saveId]
    );
    if (!save.rows[0]) {
      throw new SaveNotFoundError();
    }
    const actualRevision = BigInt(save.rows[0].revision);
    if (actualRevision !== event.aggregateRevision) {
      throw new SaveRevisionConflictError(
        event.aggregateRevision.toString(),
        actualRevision.toString()
      );
    }

    const command = await this.executor.query<{ command_id: string }>(
      "SELECT command_id FROM command_receipts WHERE account_id = $1 AND save_id = $2 AND command_id = $3",
      [context.accountId, context.saveId, event.causationId]
    );
    if (!command.rows[0]) {
      throw new Error("O evento precisa apontar para um comando da mesma conta e save.");
    }

    const eventId = randomUUID();
    await this.executor.query(
      "INSERT INTO events (event_id, account_id, save_id, command_id, correlation_id, aggregate_revision, event_index, event_type, schema_version, effective_game_date, payload) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)",
      [
        eventId,
        context.accountId,
        context.saveId,
        event.causationId,
        event.correlationId,
        event.aggregateRevision.toString(),
        event.eventIndex,
        event.eventType,
        event.schemaVersion,
        event.effectiveGameDate,
        JSON.stringify(event.payload)
      ]
    );
    await this.executor.query(
      "INSERT INTO event_outbox (event_id, account_id, save_id) VALUES ($1, $2, $3)",
      [eventId, context.accountId, context.saveId]
    );
    return eventId;
  }

  async list(context: SaveContext): Promise<StoredEvent[]> {
    assertSaveContext(context);
    const save = await this.executor.query<{ id: string }>(
      "SELECT id FROM saves WHERE account_id = $1 AND id = $2",
      [context.accountId, context.saveId]
    );
    if (!save.rows[0]) {
      throw new SaveNotFoundError();
    }

    const result = await this.executor.query<EventRow>(
      "SELECT event_id, event_type, schema_version, correlation_id, aggregate_revision, event_index, effective_game_date, payload, command_id AS causation_id, recorded_at FROM events WHERE account_id = $1 AND save_id = $2 ORDER BY aggregate_revision, event_index",
      [context.accountId, context.saveId]
    );
    return result.rows.map((row) => ({
      eventId: row.event_id,
      eventType: row.event_type,
      schemaVersion: row.schema_version,
      correlationId: row.correlation_id,
      aggregateRevision: BigInt(row.aggregate_revision),
      eventIndex: row.event_index,
      effectiveGameDate: row.effective_game_date,
      payload: row.payload,
      causationId: row.causation_id,
      recordedAt: row.recorded_at
    }));
  }
}

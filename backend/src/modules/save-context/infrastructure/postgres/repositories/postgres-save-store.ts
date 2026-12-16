import { assertSaveContext, type SaveContext, type SaveRecord } from "../../../domain/model.js";
import { SaveNotFoundError, SaveRevisionConflictError } from "../../../application/errors.js";
import type { SaveStore } from "../../../application/ports.js";
import type { PostgresQueryExecutor } from "../postgres-transaction.js";

interface SaveRow {
  account_id: string;
  id: string;
  revision: string;
}

export class PostgresSaveStore implements SaveStore {
  constructor(private readonly executor: PostgresQueryExecutor) {}

  async find(context: SaveContext): Promise<SaveRecord | null> {
    assertSaveContext(context);
    const result = await this.executor.query<SaveRow>(
      "SELECT account_id, id, revision FROM saves WHERE account_id = $1 AND id = $2",
      [context.accountId, context.saveId]
    );
    return result.rows[0] ? toSaveRecord(result.rows[0]) : null;
  }

  async lockAndFind(context: SaveContext): Promise<SaveRecord | null> {
    assertSaveContext(context);
    const result = await this.executor.query<SaveRow>(
      "SELECT account_id, id, revision FROM saves WHERE account_id = $1 AND id = $2 FOR UPDATE",
      [context.accountId, context.saveId]
    );
    return result.rows[0] ? toSaveRecord(result.rows[0]) : null;
  }

  async isWorldAdvanceProcessing(context: SaveContext): Promise<boolean> {
    assertSaveContext(context);
    const result = await this.executor.query<{ active: boolean }>(`SELECT EXISTS(SELECT 1 FROM save_world_advance_jobs
      WHERE account_id=$1 AND save_id=$2 AND processing_date IS NOT NULL
        AND status IN ('accepted','running','recoverable','diagnostic')) AS active`,
    [context.accountId,context.saveId]);
    return result.rows[0]?.active ?? false;
  }

  async advanceRevision(
    context: SaveContext,
    expectedRevision: bigint
  ): Promise<bigint> {
    assertSaveContext(context);
    const current = await this.lockAndFind(context);
    if (!current) {
      throw new SaveNotFoundError();
    }
    if (current.revision !== expectedRevision) {
      throw new SaveRevisionConflictError(
        expectedRevision.toString(),
        current.revision.toString()
      );
    }

    const result = await this.executor.query<{ revision: string }>(
      "UPDATE saves SET revision = revision + 1, last_persisted_at = clock_timestamp(), updated_at = clock_timestamp() WHERE account_id = $1 AND id = $2 AND revision = $3 RETURNING revision",
      [context.accountId, context.saveId, expectedRevision.toString()]
    );
    const updated = result.rows[0];
    if (!updated) {
      throw new SaveRevisionConflictError(
        expectedRevision.toString(),
        current.revision.toString()
      );
    }
    return BigInt(updated.revision);
  }
}

function toSaveRecord(row: SaveRow): SaveRecord {
  return {
    accountId: row.account_id,
    saveId: row.id,
    revision: BigInt(row.revision)
  };
}

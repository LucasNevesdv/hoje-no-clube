import type { JsonValue, SaveContext } from "../../../domain/model.js";
import type {
  CommandReceipt,
  CommandReceiptStore,
  NewCommandReceipt
} from "../../../application/ports.js";
import { canonicalJson } from "../../../application/canonical-json.js";
import type { PostgresQueryExecutor } from "../postgres-transaction.js";

interface CommandReceiptRow {
  command_id: string;
  command_type: string;
  schema_version: number;
  expected_revision: string;
  payload_hash: string;
  result: JsonValue;
}

export class PostgresCommandReceiptStore implements CommandReceiptStore {
  constructor(private readonly executor: PostgresQueryExecutor) {}

  async lockKey(context: SaveContext, idempotencyKey: string): Promise<void> {
    const lockIdentity =
      "futebas:idempotency:" + context.accountId + ":" + context.saveId + ":" + idempotencyKey;
    await this.executor.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
      lockIdentity
    ]);
  }

  async findByKey(context: SaveContext, idempotencyKey: string): Promise<CommandReceipt | null> {
    const result = await this.executor.query<CommandReceiptRow>(
      "SELECT command_id, command_type, schema_version, expected_revision, payload_hash, result FROM command_receipts WHERE account_id = $1 AND save_id = $2 AND idempotency_key = $3 FOR UPDATE",
      [context.accountId, context.saveId, idempotencyKey]
    );
    return result.rows[0] ? toCommandReceipt(result.rows[0]) : null;
  }

  async insert(context: SaveContext, receipt: NewCommandReceipt): Promise<void> {
    await this.executor.query(
      "INSERT INTO command_receipts (command_id, account_id, save_id, idempotency_key, command_type, schema_version, expected_revision, payload_hash, result) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)",
      [
        receipt.commandId,
        context.accountId,
        context.saveId,
        receipt.idempotencyKey,
        receipt.commandType,
        receipt.schemaVersion,
        receipt.expectedRevision.toString(),
        receipt.payloadHash,
        canonicalJson(receipt.result)
      ]
    );
  }

  async storeResult(
    context: SaveContext,
    commandId: string,
    result: JsonValue
  ): Promise<void> {
    await this.executor.query(
      "UPDATE command_receipts SET result = $1::jsonb WHERE account_id = $2 AND save_id = $3 AND command_id = $4",
      [canonicalJson(result), context.accountId, context.saveId, commandId]
    );
  }
}

function toCommandReceipt(row: CommandReceiptRow): CommandReceipt {
  return {
    commandId: row.command_id,
    commandType: row.command_type,
    schemaVersion: row.schema_version,
    expectedRevision: BigInt(row.expected_revision),
    payloadHash: row.payload_hash.trim(),
    result: row.result
  };
}

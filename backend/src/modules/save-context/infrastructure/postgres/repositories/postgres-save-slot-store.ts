import type { SaveContext } from "../../../domain/model.js";
import type { SaveSlotStore } from "../../../application/ports.js";
import type { PostgresQueryExecutor } from "../postgres-transaction.js";

export class PostgresSaveSlotStore implements SaveSlotStore {
  constructor(private readonly executor: PostgresQueryExecutor) {}

  async tryReserve(context: SaveContext, slotNumber: number): Promise<boolean> {
    const result = await this.executor.query(
      `INSERT INTO account_save_slots (account_id, slot_number, save_id)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING slot_number`,
      [context.accountId, slotNumber, context.saveId]
    );
    return result.rowCount === 1;
  }

  async release(context: SaveContext): Promise<boolean> {
    const result = await this.executor.query(
      "DELETE FROM account_save_slots WHERE account_id = $1 AND save_id = $2 RETURNING slot_number",
      [context.accountId, context.saveId]
    );
    return result.rowCount === 1;
  }

  async getSlotNumber(context: SaveContext): Promise<number | null> {
    const result = await this.executor.query<{ slot_number: number }>(
      "SELECT slot_number FROM account_save_slots WHERE account_id = $1 AND save_id = $2",
      [context.accountId, context.saveId]
    );
    return result.rows[0]?.slot_number ?? null;
  }

  async count(accountId: string): Promise<number> {
    const result = await this.executor.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM account_save_slots WHERE account_id = $1",
      [accountId]
    );
    return Number(result.rows[0]?.total ?? 0);
  }
}

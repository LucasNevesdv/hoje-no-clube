import { describe, expect, it, vi } from "vitest";
import { IdempotencyConflictError, SaveRevisionConflictError } from "../../src/modules/save-context/application/errors.js";
import { WorldAdvance } from "../../src/modules/world-time/application/world-advance.js";
import type { WorldAdvanceJobRecord, WorldAdvanceSaveRecord } from "../../src/modules/world-time/application/ports.js";
import { PostgresWorldTimeStore } from "../../src/modules/world-time/infrastructure/postgres/postgres-world-time-store.js";

const context = { accountId: "00000000-0000-4000-8000-000000000001", saveId: "00000000-0000-4000-8000-000000000002" };
const worldDate = "2027-01-01";

function fixture(options: { revision?: string; worldDate?: string; safeRange?: boolean; activeJob?: boolean } = {}) {
  const save: WorldAdvanceSaveRecord = { revision: options.revision ?? "17", world_date: options.worldDate ?? worldDate,
    lifecycle_state: "ready", club_id: "club-1" };
  const safeRange = vi.fn(async () => options.safeRange ?? false);
  const insertJob = vi.fn(async (_context: unknown, id: string, key: string, revision: string, from: string, target: string) => {
    job = { id, account_id: context.accountId, save_id: context.saveId, origin_date: from, target_date: target,
      cursor_date: from, processing_date: null, status: "accepted", stop_match_id: null, failure_code: null, steps: 0 };
    expect(key).toBe("click-key");
    insertedRevision = revision;
  });
  let insertedRevision: string | null = null;
  let job: WorldAdvanceJobRecord | null = null;
  let commandNumber = 0;
  const receipts = new Map<string, { commandId: string; commandType: string; schemaVersion: number;
    expectedRevision: bigint; payloadHash: string; result: unknown }>();
  const transaction = {
    saves: { lockAndFind: async () => ({ revision: save.revision }) },
    commandReceipts: {
      lockKey: async () => undefined,
      findByKey: async (_context: unknown, key: string) => receipts.get(key) ?? null,
      insert: async (_context: unknown, value: { commandId: string; idempotencyKey: string; commandType: string;
        schemaVersion: number; expectedRevision: bigint; payloadHash: string }) => receipts.set(value.idempotencyKey,
        { ...value, result: null }),
      storeResult: async (_context: unknown, commandId: string, result: unknown) => {
        const receipt = [...receipts.values()].find(value => value.commandId === commandId);
        if (receipt) receipt.result = result;
      }
    },
    worldTime: {
      readSave: async () => save,
      hasOnlyRecurringBatchEventsBetween: safeRange,
      hasActiveJob: async () => options.activeJob ?? false,
      readNextMatch: async () => null,
      readNextDueDate: async () => null,
      readRevenueProjection: async () => null,
      readRosterContracts: async () => [],
      readSalaryTerms: async () => [],
      insertJob,
      readJob: async (id: string) => job?.id === id ? job : null,
      readContractAlertReceiptDate: async () => worldDate
    }
  };
  const advance = new WorldAdvance({} as never,
    { execute: async (operation: (tx: typeof transaction) => Promise<unknown>) => operation(transaction) } as never,
    { next: () => `generated-${++commandNumber}` } as never,
    { hash: (value: unknown) => JSON.stringify(value) ?? "null" } as never, {} as never, {} as never);
  return { advance, safeRange, insertJob, receipts, get insertedRevision() { return insertedRevision; } };
}

describe("world advance stale revision rebase", () => {
  it("accepts only a same-day revision gap proven to contain recurring batches and inserts from current revision", async () => {
    const test = fixture({ revision: "17", safeRange: true });
    const result = await test.advance.request(context, "click-key", 4n, worldDate);
    expect(test.safeRange).toHaveBeenCalledWith(context, 4n, 17n);
    expect(test.insertedRevision).toBe("17");
    expect(result.job).toMatchObject({ originDate: worldDate, targetDate: "2027-01-02", status: "accepted" });
  });

  it("fails closed when any intermediate revision is not an allowed recurring batch", async () => {
    const test = fixture({ revision: "17", safeRange: false });
    await expect(test.advance.request(context, "click-key", 4n, worldDate)).rejects.toBeInstanceOf(SaveRevisionConflictError);
    expect(test.insertJob).not.toHaveBeenCalled();
  });

  it("rejects a changed world date before attempting to prove a revision rebase", async () => {
    const test = fixture({ revision: "17", worldDate: "2027-01-02", safeRange: true });
    await expect(test.advance.request(context, "click-key", 4n, worldDate)).rejects.toBeInstanceOf(SaveRevisionConflictError);
    expect(test.safeRange).not.toHaveBeenCalled();
    expect(test.insertJob).not.toHaveBeenCalled();
  });

  it("rejects an active job even when the stale revision gap is otherwise safe", async () => {
    const test = fixture({ revision: "17", safeRange: true, activeJob: true });
    await expect(test.advance.request(context, "click-key", 4n, worldDate)).rejects.toMatchObject({ code: "ADVANCE_ALREADY_RUNNING" });
    expect(test.insertJob).not.toHaveBeenCalled();
  });

  it("accepts legacy callers without a world date and retains the old receipt hash", async () => {
    const test = fixture({ revision: "4" });
    const first = await test.advance.request(context, "click-key", 4n);
    expect(first.job).toMatchObject({ originDate: worldDate, targetDate: "2027-01-02" });
    const replay = await test.advance.request(context, "click-key", 4n, worldDate);
    expect(replay.replayed).toBe(true);
    expect(replay.job?.id).toBe(first.job?.id);
    await expect(test.advance.request(context, "click-key", 4n, "2027-01-02"))
      .rejects.toBeInstanceOf(IdempotencyConflictError);
    expect(test.insertJob).toHaveBeenCalledTimes(1);
  });

  it("checks the recorded date when a legacy receipt returned only a contract alert", async () => {
    const test = fixture({ revision: "4" });
    test.receipts.set("alert-key", { commandId:"generated-alert", commandType:"world.advance-request",
      schemaVersion:1, expectedRevision:4n,
      payloadHash:JSON.stringify({commandType:"world.advance-request",schemaVersion:1,
        expectedRevision:"4",payload:{testTarget:null}}),
      result:{jobId:null,noCommitment:false,alertsUpdated:true} });
    expect((await test.advance.request(context,"alert-key",4n,worldDate)).alertsUpdated).toBe(true);
    await expect(test.advance.request(context,"alert-key",4n,"2027-01-02"))
      .rejects.toBeInstanceOf(IdempotencyConflictError);
    expect(test.insertJob).not.toHaveBeenCalled();
  });
});

describe("PostgreSQL recurring-batch revision proof", () => {
  it("scopes the full revision-range proof to the requested account and save", async () => {
    let sql = "";
    const query = vi.fn(async (statement: string) => {
      sql = statement;
      return { rows: [{ safe: true }] };
    });
    const store = new PostgresWorldTimeStore({ query } as never);
    expect(await store.hasOnlyRecurringBatchEventsBetween(context, 4n, 17n)).toBe(true);
    expect(query).toHaveBeenCalledWith(expect.any(String), [context.accountId, context.saveId, "4", "17"]);
    expect(sql).toContain("e.account_id=$1 AND e.save_id=$2");
    expect(sql).toContain("finance.recurring-batch-recorded");
    expect(sql).toContain("finance.obligation-recorded");
    expect(sql).toContain("command_type='finance.recurring-batch'");
    expect(sql).toContain("event_count=distinct_indexes");
  });

  it("does not issue SQL for an empty or reversed stale revision range", async () => {
    const query = vi.fn();
    const store = new PostgresWorldTimeStore({ query } as never);
    expect(await store.hasOnlyRecurringBatchEventsBetween(context, 4n, 4n)).toBe(false);
    expect(await store.hasOnlyRecurringBatchEventsBetween(context, 5n, 4n)).toBe(false);
    expect(query).not.toHaveBeenCalled();
  });
});

import { describe, expect, it } from "vitest";
import { WorldAdvance } from "../../src/modules/world-time/application/world-advance.js";
import type { WorldAdvanceJobRecord } from "../../src/modules/world-time/application/ports.js";

const accountId = "00000000-0000-4000-8000-000000000001";
const saveId = "00000000-0000-4000-8000-000000000002";
const otherAccountId = "00000000-0000-4000-8000-000000000003";
const baseJob = () => ({ id: "job-1", account_id: accountId, save_id: saveId, origin_date: "2027-01-01",
  target_date: "2027-01-31", cursor_date: "2027-01-29", processing_date: "2027-01-30",
  status: "recoverable", stop_match_id: null, failure_code: "temporary", steps: 28 });

function fixture(initial = baseJob()) {
  let job: WorldAdvanceJobRecord = { ...initial, status: initial.status as WorldAdvanceJobRecord["status"] };
  const receipts = new Map<string, { commandType: string; schemaVersion: number; expectedRevision: bigint; payloadHash: string; commandId: string; result: unknown }>();
  let requeueCalls = 0;
  const transaction = {
    saves: { lockAndFind: async () => ({ revision: "99" }) },
    commandReceipts: {
      lockKey: async () => undefined,
      findByKey: async (_context: unknown, key: string) => receipts.get(key) ?? null,
      insert: async (_context: unknown, value: { commandId: string; idempotencyKey: string; commandType: string; schemaVersion: number;
        expectedRevision: bigint; payloadHash: string }) => receipts.set(value.idempotencyKey, { commandId: value.commandId,
          commandType: value.commandType, schemaVersion: value.schemaVersion, expectedRevision: value.expectedRevision, payloadHash: value.payloadHash, result: null }),
      storeResult: async (_context: unknown, commandId: string, result: unknown) => {
        const prior = [...receipts.values()].find(value => value.commandId === commandId);
        if (prior) prior.result = result;
      }
    },
    worldTime: {
      retryRecoverableJob: async (context: { accountId: string; saveId: string }, id: string) => {
        requeueCalls += 1;
        if (id !== job.id || context.accountId !== job.account_id || context.saveId !== job.save_id) return null;
        if (job.status === "recoverable") job = { ...job, status: "accepted", failure_code: null };
        return { ...job };
      },
      readJob: async (id: string) => id === job.id ? { ...job } : null
    }
  };
  let sequence = 0;
  const advance = new WorldAdvance({} as never,
    { execute: async (operation: (tx: typeof transaction) => Promise<unknown>) => operation(transaction) } as never,
    { next: () => `id-${++sequence}` } as never, { hash: (value: unknown) => JSON.stringify(value) ?? "null" } as never,
    {} as never, {} as never);
  return { advance, context: { accountId, saveId }, get job() { return job; }, get requeueCalls() { return requeueCalls; } };
}

describe("retry idempotente do job diário", () => {
  it("retoma o mesmo job e preserva target, cursor, processing_date e passos", async () => {
    const test = fixture();
    const before = { ...test.job };
    const result = await test.advance.retry(test.context, "retry-1", "job-1");
    expect(result.job).toMatchObject({ id: before.id, status: "accepted", targetDate: before.target_date,
      worldDate: before.cursor_date, steps: before.steps });
    expect(test.job.processing_date).toBe(before.processing_date);
    expect(test.job.origin_date).toBe(before.origin_date);
    expect(test.requeueCalls).toBe(1);
  });

  it("rejeita job diagnostic sem alterar estado", async () => {
    const test = fixture({ ...baseJob(), status: "diagnostic" });
    await expect(test.advance.retry(test.context, "retry-diagnostic", "job-1")).rejects.toMatchObject({ code: "ADVANCE_DIAGNOSTIC" });
    expect(test.job.status).toBe("diagnostic");
  });

  it("isola job ausente ou pertencente a outro save", async () => {
    const test = fixture();
    await expect(test.advance.retry(test.context, "retry-foreign", "job-other")).rejects.toMatchObject({ code: "ADVANCE_JOB_NOT_FOUND" });
    await expect(test.advance.retry({ accountId: otherAccountId, saveId }, "retry-cross", "job-1"))
      .rejects.toMatchObject({ code: "ADVANCE_JOB_NOT_FOUND" });
  });

  it("replay da mesma chave e concorrente com outra chave devolvem o mesmo job sem reabrir o retry", async () => {
    const test = fixture();
    const first = await test.advance.retry(test.context, "retry-same", "job-1");
    const replay = await test.advance.retry(test.context, "retry-same", "job-1");
    const competitor = await test.advance.retry(test.context, "retry-other", "job-1");
    expect(replay).toMatchObject({ job: { id: first.job.id, status: "accepted" }, replayed: true });
    expect(competitor).toMatchObject({ job: { id: first.job.id, status: "accepted" }, replayed: false });
    expect(test.requeueCalls).toBe(2);
  });

  it("se o worker já avançou o estado, retorna o mesmo job sem reiniciar cursor", async () => {
    const test = fixture({ ...baseJob(), status: "running" });
    const result = await test.advance.retry(test.context, "retry-race", "job-1");
    expect(result.job).toMatchObject({ id: "job-1", status: "running", targetDate: "2027-01-31", worldDate: "2027-01-29" });
    expect(test.job.processing_date).toBe("2027-01-30");
  });
});

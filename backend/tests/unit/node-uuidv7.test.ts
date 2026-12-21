import { afterEach, expect, it, vi } from "vitest";
import { nodeIdGenerator, nodeIdempotentSaveIdGenerator } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";

afterEach(() => vi.restoreAllMocks());

it("generates unique, ordered UUIDv7 values at a fixed millisecond", () => {
  const at = Date.now() + 10_000;
  vi.spyOn(Date, "now").mockReturnValue(at);
  const ids = Array.from({ length: 20_000 }, () => nodeIdGenerator.next());
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toEqual([...ids].sort());
  expect(ids.every(id => /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id))).toBe(true);
  expect(Number.parseInt(ids[0]!.replaceAll("-", "").slice(0, 12), 16)).toBe(at);
});

it("keeps save IDs name-based UUIDv5 and idempotent", () => {
  const account = "12a72600-5dad-4f44-a158-a23d863849a1";
  const first = nodeIdempotentSaveIdGenerator.forAccountKey(account, "same-key");
  expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(nodeIdempotentSaveIdGenerator.forAccountKey(account, "same-key")).toBe(first);
});

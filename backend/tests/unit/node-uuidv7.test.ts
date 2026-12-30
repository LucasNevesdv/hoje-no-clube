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

it("preserves all timestamp and counter bits through carry and millisecond overflow", async () => {
  vi.resetModules();
  const samples = ["03fffffffffffffffffe", "0123456789abcdef0123"];
  vi.doMock("node:crypto", async importOriginal => ({
    ...await importOriginal<typeof import("node:crypto")>(),
    randomBytes: () => Buffer.from(samples.shift()!, "hex")
  }));
  try {
    vi.spyOn(Date, "now").mockReturnValue(0x123456789abc);
    const { nodeIdGenerator: ids } = await import("../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js");
    expect(ids.next()).toBe("12345678-9abc-7fff-bfff-fffffffffffe");
    expect(ids.next()).toBe("12345678-9abc-7fff-bfff-ffffffffffff");
    expect(ids.next()).toBe("12345678-9abd-748d-8567-89abcdef0123");
    expect(samples).toEqual([]);
  } finally {
    vi.doUnmock("node:crypto");
    vi.resetModules();
  }
});

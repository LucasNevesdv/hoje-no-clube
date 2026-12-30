import { describe, expect, it } from "vitest";
import { createOwnedJsonFactory, isOwnedJson } from "../../src/shared/owned-json.js";

describe("SQL JSON ownership", () => {
  it("parses once and certifies frozen descendants without adding properties or changing prototypes", () => {
    const factory = createOwnedJsonFactory();
    const value = factory.json<{ a: { b: number[] }; __proto__: { safe: boolean } }>('{"a":{"b":[1,null]},"__proto__":{"safe":true}}');
    for (const node of [value, value.a, value.a.b, value.__proto__]) { expect(Object.isFrozen(node)).toBe(true); expect(isOwnedJson(node)).toBe(true); }
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
    expect(Object.hasOwn(value, "__proto__")).toBe(true);
    expect(Object.hasOwn({}, "safe")).toBe(false);
    expect(Object.keys(value)).toEqual(["a", "__proto__"]);
    expect(factory.json(null)).toBeNull();
    expect(factory.json("null")).toBeNull();
    expect(() => factory.json("{")).toThrow(SyntaxError);
    let coercions = 0;
    expect(() => factory.json({ toString() { coercions++; return "{}"; } } as unknown as string)).toThrow("owned_json_data_type");
    expect(coercions).toBe(0);
    expect(isOwnedJson(Object.freeze({}))).toBe(false);
  });
  it("reuses certified children and copies external descendants with null prototypes, aliases, cycles and holes", () => {
    const factory = createOwnedJsonFactory(), certified = factory.json('{"rating":70}');
    const external = Object.assign(Object.create(null), { missing: undefined, nan: NaN, negativeZero: -0 });
    const cycle: { external: typeof external; alias: typeof external; self?: unknown; newField?: string } = { external, alias: external }; cycle.self = cycle;
    const holes = new Array(3); holes[1] = undefined; holes[2] = null;
    const record = factory.record({ certified, cycle, holes, proto: JSON.parse('{"__proto__":5}') });
    expect(record.certified).toBe(certified);
    expect(record.cycle).not.toBe(cycle);
    expect(record.cycle.self).toBe(record.cycle);
    expect(record.cycle.external).toBe(record.cycle.alias);
    expect(Object.getPrototypeOf(record.cycle.external)).toBeNull();
    expect(Object.is(record.cycle.external.negativeZero, -0)).toBe(true);
    expect(Number.isNaN(record.cycle.external.nan)).toBe(true);
    expect(Object.hasOwn(record.holes, 0)).toBe(false); expect(Object.hasOwn(record.holes, 1)).toBe(true);
    expect(Object.hasOwn(record.proto, "__proto__")).toBe(true);
    expect(factory.array([record, record])[0]).toBe(record);
    external.nan = 3; cycle.newField = "later";
    expect(Number.isNaN(record.cycle.external.nan)).toBe(true); expect(record.cycle).not.toHaveProperty("newField");
    for (const node of [record, record.cycle, record.cycle.external, record.holes, record.proto]) { expect(Object.isFrozen(node)).toBe(true); expect(isOwnedJson(node)).toBe(true); }
  });
  it("rejects unsupported external data twice without invoking getters/proxy traps or reusing a partial target", () => {
    const factory = createOwnedJsonFactory(); let calls = 0;
    const getter = Object.defineProperty({}, "x", { enumerable: true, get() { calls++; return 1; } });
    const arrayGetter = Object.defineProperty([], "0", { enumerable: true, get() { calls++; return 1; } });
    const proxy = new Proxy({}, { ownKeys() { calls++; return []; }, getPrototypeOf() { calls++; return Object.prototype; } });
    const bad = [proxy, getter, arrayGetter, Object.defineProperty({}, "hidden", { value: 1 }), { [Symbol("key")]: 1 },
      { value: Symbol("value") }, { value: () => 1 }, new Date(0), new Uint8Array([1]), Object.create({ inherited: 1 })];
    for (const value of bad) {
      const source = { validFirst: { nested: true }, invalidLast: value };
      for (let i = 0; i < 2; i++) expect(() => factory.record(source)).toThrow("qa_capture_data_type");
      expect(isOwnedJson(source)).toBe(false); expect(isOwnedJson(source.validFirst)).toBe(false);
    }
    expect(calls).toBe(0);
  });
});

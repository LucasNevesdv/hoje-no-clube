import { types } from "node:util";

const owned = new WeakSet<object>();
/** Ownership only: this conveys no save, fixture, revision or publication authority. */
export function isOwnedJson(value: unknown): boolean {
  return value !== null && typeof value === "object" && owned.has(value);
}

/** Each composition retains its aliases. Failed calls discard every partial copy before retry. */
export function createOwnedJsonFactory() {
  function own<T>(source: T): T {
    const copies = new WeakMap<object, unknown>();
    const inserted: object[] = [], completed: object[] = [];
    function clone(value: unknown): unknown {
      if (value === null || typeof value !== "object") {
        if (typeof value === "function" || typeof value === "symbol") throw new Error("qa_capture_data_type");
        return value;
      }
      if (owned.has(value)) return value;
      if (types.isProxy(value)) throw new Error("qa_capture_data_type");
      const previous = copies.get(value);
      if (previous !== undefined) return previous;
      const array = Array.isArray(value), prototype = Object.getPrototypeOf(value);
      if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) throw new Error("qa_capture_data_type");
      const target = (array ? new Array(value.length) : prototype === null ? Object.create(null) : {}) as Record<string, unknown>;
      copies.set(value, target); inserted.push(value);
      for (const key of Reflect.ownKeys(value)) {
        if (array && key === "length") continue;
        if (typeof key !== "string") throw new Error("qa_capture_data_type");
        const field = Object.getOwnPropertyDescriptor(value, key);
        if (!field?.enumerable || !Object.hasOwn(field, "value")) throw new Error("qa_capture_data_type");
        const copied = clone(field.value);
        if (key === "__proto__") Object.defineProperty(target, key, { value: copied, enumerable: true, writable: true, configurable: true });
        else target[key] = copied;
      }
      Object.freeze(target); completed.push(target);
      return target;
    }
    try {
      const result = clone(source) as T;
      for (const value of completed) owned.add(value);
      return result;
    } catch (error) {
      for (const value of inserted) copies.delete(value);
      throw error;
    }
  }
  function json<T = unknown>(text: string | null): T {
    if (text === null) return null as T;
    if (typeof text !== "string") throw new Error("owned_json_data_type");
    const value: unknown = JSON.parse(text);
    function freeze(node: unknown): void {
      if (node === null || typeof node !== "object") return;
      for (const child of Object.values(node)) freeze(child);
      Object.freeze(node); owned.add(node);
    }
    freeze(value);
    return value as T;
  }
  return { json, record: own, array: own };
}

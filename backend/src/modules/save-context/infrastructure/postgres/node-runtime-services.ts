import { createHash, randomBytes } from "node:crypto";
import { canonicalJson } from "../../application/canonical-json.js";
import type { IdGenerator, IdempotentSaveIdGenerator, InitializationSeedGenerator, PayloadHasher } from "../../application/ports.js";

const uuid7RandomMask = (1n << 74n) - 1n;
const uuid7TimestampLimit = 1n << 48n;
let lastUuid7Ms = -1n;
let lastUuid7Random = 0n;

function nextUuid7(): string {
  const now = BigInt(Date.now());
  if (now > lastUuid7Ms) {
    lastUuid7Ms = now;
    lastUuid7Random = BigInt(`0x${randomBytes(10).toString("hex")}`) & uuid7RandomMask;
  } else if (lastUuid7Random < uuid7RandomMask) {
    lastUuid7Random += 1n;
  } else {
    lastUuid7Ms += 1n;
    lastUuid7Random = BigInt(`0x${randomBytes(10).toString("hex")}`) & uuid7RandomMask;
  }
  if (lastUuid7Ms < 0n || lastUuid7Ms >= uuid7TimestampLimit) throw new Error("UUIDv7 timestamp out of range");
  const bytes = Buffer.alloc(16);
  let timestamp = lastUuid7Ms;
  for (let index = 5; index >= 0; index--) {
    bytes[index] = Number(timestamp & 0xffn);
    timestamp >>= 8n;
  }
  let random = lastUuid7Random;
  for (let index = 15; index >= 9; index--) {
    bytes[index] = Number(random & 0xffn);
    random >>= 8n;
  }
  bytes[8] = 0x80 | Number(random & 0x3fn);
  random >>= 6n;
  bytes[7] = Number(random & 0xffn);
  random >>= 8n;
  bytes[6] = 0x70 | Number(random & 0x0fn);
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const nodeIdGenerator: IdGenerator = { next: nextUuid7 };

export const nodePayloadHasher: PayloadHasher = {
  hash(value) {
    return createHash("sha256").update(canonicalJson(value)).digest("hex");
  }
};

export const nodeInitializationSeedGenerator: InitializationSeedGenerator = {
  next() {
    return randomBytes(32);
  }
};

export const nodeIdempotentSaveIdGenerator: IdempotentSaveIdGenerator = {
  forAccountKey(accountId, idempotencyKey) {
    const normalizedAccountId = accountId.toLowerCase();
    const namespaceHex = normalizedAccountId.replaceAll("-", "");
    if (!/^[0-9a-f]{32}$/.test(namespaceHex)) {
      throw new Error("A conta precisa ter um UUID para derivar a identidade idempotente do save.");
    }
    const namespace = Buffer.from(namespaceHex, "hex");
    const digest = createHash("sha1").update(namespace).update(idempotencyKey, "utf8").digest().subarray(0, 16);
    digest[6] = (digest[6]! & 0x0f) | 0x50;
    digest[8] = (digest[8]! & 0x3f) | 0x80;
    const hex = digest.toString("hex");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
};

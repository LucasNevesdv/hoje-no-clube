import { createHash, randomBytes } from "node:crypto";
import { canonicalJson } from "../../application/canonical-json.js";
import type { IdGenerator, IdempotentSaveIdGenerator, InitializationSeedGenerator, PayloadHasher } from "../../application/ports.js";

const uuid7RandomMask = (1n << 74n) - 1n;
const uuid7LowRandomMask = (1n << 62n) - 1n;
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
  const bytes = Buffer.allocUnsafe(16);
  // Network byte order: 48 timestamp bits, version 7, 12 high random bits,
  // then the RFC variant (10) and the remaining 62 random bits.
  bytes.writeBigUInt64BE((lastUuid7Ms << 16n) | 0x7000n | (lastUuid7Random >> 62n), 0);
  bytes.writeBigUInt64BE(0x8000_0000_0000_0000n | (lastUuid7Random & uuid7LowRandomMask), 8);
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

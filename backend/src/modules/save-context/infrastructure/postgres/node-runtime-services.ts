import { createHash, randomBytes, randomUUID } from "node:crypto";
import { canonicalJson } from "../../application/canonical-json.js";
import type { IdGenerator, IdempotentSaveIdGenerator, InitializationSeedGenerator, PayloadHasher } from "../../application/ports.js";

export const nodeIdGenerator: IdGenerator = {
  next: randomUUID
};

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

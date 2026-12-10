import { createHash, randomUUID } from "node:crypto";
import { canonicalJson } from "../../application/canonical-json.js";
import type { IdGenerator, PayloadHasher } from "../../application/ports.js";

export const nodeIdGenerator: IdGenerator = {
  next: randomUUID
};

export const nodePayloadHasher: PayloadHasher = {
  hash(value) {
    return createHash("sha256").update(canonicalJson(value)).digest("hex");
  }
};

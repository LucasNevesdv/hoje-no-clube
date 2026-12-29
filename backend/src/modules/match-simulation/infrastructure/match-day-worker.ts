import { parentPort, workerData } from "node:worker_threads";
import { createHash } from "node:crypto";
import { runMatchDayBlock, type MatchDayBlockRequest, type MatchDayBlockResult } from "../application/match-day-execution.js";
import { MatchLineupCache } from "../application/match-lineup-cache.js";
import { MatchSimulationError } from "../domain/model.js";

export interface MatchWorkerRequest {
  readonly id: number;
  readonly block: MatchDayBlockRequest;
}

export type MatchWorkerReply = { readonly id: number; readonly result: MatchDayBlockResult } |
  { readonly id: number; readonly error: { code: string; message: string } };

if (parentPort) {
  const port = parentPort;
  const cache = new MatchLineupCache(workerData.cacheEntries, workerData.cacheBytes, 120_000,
    material => createHash("sha256").update(material).digest("hex"));
  port.on("message", ({ id, block }: MatchWorkerRequest) => {
    try {
      const result = runMatchDayBlock(block, cache, workerData.maxBlockBytes);
      port.postMessage({ id, result } satisfies MatchWorkerReply, [result.compact]);
    } catch (error) {
      port.postMessage({ id, error: {
        code: error instanceof MatchSimulationError ? error.code : "match_day_worker_error",
        message: error instanceof Error ? error.message : "Erro na execução do bloco diário."
      } } satisfies MatchWorkerReply);
    }
  });
}

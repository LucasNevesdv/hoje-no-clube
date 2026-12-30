import { parentPort, workerData } from "node:worker_threads";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { deserialize } from "node:v8";
import { runMatchDayBlock, type MatchDayBlockRequest, type MatchDayBlockResult, type MatchDayLineVerifier }
  from "../application/match-day-execution.js";
import { MatchLineupCache } from "../application/match-lineup-cache.js";
import { MatchSimulationError } from "../domain/model.js";
import { consolidateMatch } from "../domain/statistics.js";
import { decodeMatchTimeline } from "../domain/timeline-codec.js";
import { deriveMatchRosterDigest, validateMatchRosterData } from "./match-roster-digest.js";
import { encodeMatchAggregate } from "../domain/aggregate-codec.js";

export interface MatchWorkerRequest {
  readonly id: number;
  readonly snapshot: Uint8Array;
  readonly attestSnapshot?: boolean;
}

export type MatchWorkerReply = { readonly id: number; readonly result: MatchDayBlockResult;
  readonly summariesInCompact?: boolean;
  readonly validatedDigest?: string; readonly rosterDigest?: string; readonly snapshotDigest?: string } |
  { readonly id: number; readonly error: { code: string; message: string; details?: unknown } };

const verifyLine: MatchDayLineVerifier = (line, input, summary, eventCount) => {
  const wire = JSON.parse(line) as Record<string, unknown>;
  const { attemptId, editionId, matchId, ...payload } = summary;
  if ("scorers" in payload) {
    const { engineVersion, parametersVersion } = input;
    const aggregate = encodeMatchAggregate({ engineVersion, parametersVersion }, payload);
    if (!isDeepStrictEqual(wire, { attemptId, editionId, matchId, eventCount, aggregate })) {
      throw new MatchSimulationError("match_day_wire_validation_failed", "O agregado serializado diverge dos fatos produzidos pelo motor.");
    }
    return;
  }
  const decoded = decodeMatchTimeline(wire.timeline, input);
  const consolidated = consolidateMatch(decoded);
  const { events, ...facts } = consolidated;
  if (wire.attemptId !== attemptId || wire.editionId !== editionId || wire.matchId !== matchId ||
      wire.eventCount !== events.length || events.length !== eventCount ||
      !isDeepStrictEqual({ ...facts, attemptId, editionId, matchId }, summary)) {
    throw new MatchSimulationError("match_day_wire_validation_failed", "A cronologia serializada diverge dos fatos produzidos pelo motor.");
  }
};

if (parentPort) {
  const port = parentPort;
  const cache = new MatchLineupCache(workerData.cacheEntries, workerData.cacheBytes, 120_000,
    material => createHash("sha256").update(material).digest("hex"));
  port.on("message", ({ id, snapshot, attestSnapshot }: MatchWorkerRequest) => {
    try {
      const snapshotDigest = attestSnapshot ? createHash("sha256").update(snapshot).digest("hex") : undefined;
      const block = deserialize(snapshot) as MatchDayBlockRequest;
      let rosterDigest: string | undefined;
      if (!block.preload) {
        const fixtures = block.jobs.map(job => job.fixture);
        if (attestSnapshot) validateMatchRosterData(block.roster, fixtures);
        else rosterDigest = deriveMatchRosterDigest(block.roster, fixtures);
      }
      const result = runMatchDayBlock(block, cache, workerData.maxBlockBytes, verifyLine);
      const validatedDigest = block.preload ? undefined : createHash("sha256").update(new Uint8Array(result.compact)).digest("hex");
      // The attested buffer carries every fact; do not clone expanded health facts a second time through IPC.
      port.postMessage({ id, result: { ...result, summaries: [] }, summariesInCompact: true, validatedDigest, rosterDigest, snapshotDigest } satisfies MatchWorkerReply, [result.compact]);
    } catch (error) {
      port.postMessage({ id, error: {
        code: error instanceof MatchSimulationError ? error.code : "match_day_worker_error",
        message: error instanceof Error ? error.message : "Erro na execução do bloco diário.",
        ...(error instanceof MatchSimulationError && error.details !== undefined && { details: error.details })
      } } satisfies MatchWorkerReply);
    }
  });
}

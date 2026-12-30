import { Worker, type WorkerOptions } from "node:worker_threads";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { deserialize, serialize } from "node:v8";
import { DEFAULT_MATCH_BLOCK_BYTES, copyDayMatchAttempt, matchDayOutputFormat, type MatchBlockExecutor,
  type MatchDayBlockRequest, type MatchDayBlockResult, type MatchDayOutputFormat } from "../application/match-day-execution.js";
import type { MatchDayIdentity } from "../application/match-day-preparation.js";
import type { MatchRosterSnapshot } from "../application/load-tactics-match-input.js";
import { MATCH_ENGINE_VERSION, MATCH_PARAMETERS_VERSION, MatchSimulationError, type MatchFixture, type MatchInput } from "../domain/model.js";
import type { MatchWorkerReply, MatchWorkerRequest } from "./match-day-worker.js";

import { deriveMatchRosterDigest } from "./match-roster-digest.js";
import { decodeMatchAggregate, type CompactMatchAggregate } from "../domain/aggregate-codec.js";
import { decodeMatchTimeline } from "../domain/timeline-codec.js";
import { consolidateMatch } from "../domain/statistics.js";

export { deriveMatchRosterDigest };

interface MatchWorkerPoolOptions {
  readonly workers: number;
  readonly maxBlockBytes?: number;
  readonly cacheEntries?: number;
  readonly cacheBytes?: number;
  readonly reserveManagerWorker?: boolean;
  readonly retainSubmittedRoster?: boolean;
  readonly affinity?: "dynamic" | "participants";
  readonly workerFactory?: (url: URL, options: WorkerOptions) => Worker;
}

interface PendingBlock {
  readonly id: number;
  readonly key: string;
  readonly snapshot: Uint8Array;
  readonly snapshotDigest?: string;
  readonly manager: boolean;
  readonly format: MatchDayOutputFormat;
  readonly preload: boolean;
  readonly resolve: (value: MatchDayBlockResult) => void;
  readonly reject: (error: unknown) => void;
  readonly signal?: AbortSignal;
  readonly received: number;
  readonly lane?: number;
  readonly provenance?: WorkerProvenance;
  readonly roster?: MatchRosterSnapshot;
  started?: number;
  cancel?: () => void;
  failures: number;
}

type WorkerJobIdentity = Pick<MatchInput, "engineVersion" | "parametersVersion" | "attemptId"> & {
  readonly fixture: MatchFixture;
  readonly seedHex: string;
};

interface WorkerProvenance {
  readonly day: MatchDayIdentity;
  readonly jobs: readonly WorkerJobIdentity[];
  readonly manager: boolean;
  readonly format: MatchDayOutputFormat;
}

interface WorkerWitness extends WorkerProvenance {
  readonly size: number;
  readonly digest: string;
  rosterDigest?: string;
  rosterSnapshot?: Uint8Array;
  readonly summaries: MatchDayBlockResult["summaries"];
  readonly eventCount: number;
}

const workerWitnesses = new WeakMap<MatchDayBlockResult, WorkerWitness>();
const submittedRosters = new WeakMap<MatchDayBlockResult, MatchRosterSnapshot>();

function summariesFromCompact(compact: ArrayBuffer, format: MatchDayOutputFormat): MatchDayBlockResult["summaries"] {
  const lines = new TextDecoder().decode(compact);
  if (!lines) return [];
  return lines.split("\n").map(line => {
    const item = JSON.parse(line) as { attemptId: string; editionId: string; matchId: string; eventCount: number; aggregate: CompactMatchAggregate; timeline: unknown };
    const facts = format === "aggregate" ? decodeMatchAggregate(item.aggregate) : (() => {
      const { events, ...summary } = consolidateMatch(decodeMatchTimeline(item.timeline));
      if (events.length !== item.eventCount) throw new MatchSimulationError("match_day_worker_protocol", "A contagem da cronologia diverge do envelope.");
      return summary;
    })();
    return { ...facts, attemptId: item.attemptId, editionId: item.editionId, matchId: item.matchId };
  });
}

/** Identifies the actual references serialized for a validated worker reply.
 * Only a consumer that owns an immutable capture may use this as a content check.
 * Mutable records can retain their identity even when their fields change. */
export function hasSubmittedMatchRoster(block: MatchDayBlockResult, expected: MatchRosterSnapshot,
  fixtures: readonly MatchFixture[]): boolean {
  const sent = submittedRosters.get(block);
  if (!sent || sent.worldDate !== expected.worldDate || sent.origin !== expected.origin) return false;
  for (const { homeClubId, awayClubId } of fixtures) {
    for (const id of [homeClubId, awayClubId]) {
      if (!sent.clubs.has(id) || sent.clubs.get(id) !== expected.clubs.get(id) ||
          sent.confirmed.has(id) !== expected.confirmed.has(id) || sent.confirmed.get(id) !== expected.confirmed.get(id)) return false;
    }
  }
  return true;
}

/** The caller consumes only the isolated byte copy and metadata verified by the trusted worker. */
export function copyValidatedMatchWorkerBlock(block: MatchDayBlockResult):
  (WorkerProvenance & Pick<WorkerWitness, "summaries" | "eventCount"> & { readonly rosterDigest: string; readonly bytes: Buffer }) | undefined {
  const witness = workerWitnesses.get(block);
  if (!witness) return undefined;
  const source = block.compact;
  if (!(source instanceof ArrayBuffer) || source.byteLength !== witness.size ||
      block.manager !== witness.manager || block.format !== witness.format || block.metrics?.eventCount !== witness.eventCount ||
      !isDeepStrictEqual(block.summaries, witness.summaries)) {
    throw new MatchSimulationError("match_day_wire_witness_invalid", "O bloco mudou depois de ser validado pelo worker.");
  }
  const bytes = Buffer.from(new Uint8Array(source));
  if (createHash("sha256").update(bytes).digest("hex") !== witness.digest) {
    throw new MatchSimulationError("match_day_wire_witness_invalid", "Os bytes do bloco divergem da validação do worker.");
  }
  return {
    bytes, manager: witness.manager, format: witness.format, eventCount: witness.eventCount,
    // Independent captures can compare canonical content. Read the exact submitted
    // bytes if needed, never the possibly mutable references supplied by the caller.
    get rosterDigest() {
      if (witness.rosterDigest === undefined) {
        const block = deserialize(witness.rosterSnapshot!) as MatchDayBlockRequest;
        witness.rosterDigest = deriveMatchRosterDigest(block.roster, block.jobs.map(job => job.fixture));
        witness.rosterSnapshot = undefined;
      }
      return witness.rosterDigest;
    },
    ...structuredClone({ day: witness.day, jobs: witness.jobs, summaries: witness.summaries })
  };
}

function provenanceOf(request: MatchDayBlockRequest): WorkerProvenance | undefined {
  if (request.preload) return undefined;
  const jobs = request.jobs.map(({ fixture, attempt }) => ({
    fixture, attemptId: attempt.attemptId, seedHex: attempt.seedHex,
    engineVersion: attempt.versions?.engineVersion ?? MATCH_ENGINE_VERSION,
    parametersVersion: attempt.versions?.parametersVersion ?? MATCH_PARAMETERS_VERSION
  }));
  return { day: request.day, jobs, manager: request.manager, format: matchDayOutputFormat(request) };
}

function bounded(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function validDigest(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

export function createMatchWorkerPool(options: MatchWorkerPoolOptions): MatchBlockExecutor & { startWorkers(): void; close(): Promise<void> } {
  const { workers, maxBlockBytes = DEFAULT_MATCH_BLOCK_BYTES, cacheBytes = 16 * 1024 * 1024,
    cacheEntries = 1536, reserveManagerWorker = true, affinity = "dynamic", workerFactory } = options;
  if (!bounded(workers, 1, 4) || !bounded(maxBlockBytes, 1024, 16 * 1024 * 1024) ||
      !bounded(cacheEntries, 0, 4096) || !bounded(cacheBytes, 0, 32 * 1024 * 1024)) {
    throw new MatchSimulationError("match_day_batch_limits_invalid", "Configuração do executor diário inválida.");
  }
  const ts = import.meta.url.endsWith(".ts");
  const url = new URL(ts ? "./match-day-worker.ts" : "./match-day-worker.js", import.meta.url);
  const wait: PendingBlock[] = [];
  const slots: Array<{ worker?: Worker; running?: PendingBlock }> = Array.from({ length: workers }, () => ({}));
  let lastScope: string | undefined;
  let sequence = 0;
  let closed = false;

  function release(job: PendingBlock): void {
    if (job.cancel) job.signal?.removeEventListener("abort", job.cancel);
  }

  function workerFor(slot: typeof slots[number]): Worker {
    const config = { execArgv: ts ? ["--import", "tsx"] : [], workerData: { maxBlockBytes, cacheEntries, cacheBytes } };
    const worker = workerFactory ? workerFactory(url, config) : new Worker(url, config);
    slot.worker = worker;
    worker.on("message", (reply: MatchWorkerReply) => {
      if (slot.worker !== worker) return;
      const job = slot.running;
      if (!job || reply.id !== job.id) {
        recover(new MatchSimulationError("match_day_worker_protocol", "A resposta do worker diverge do bloco em execução."));
        return;
      }
      slot.running = undefined;
      release(job);
      if (job.signal?.aborted) {
        job.reject(job.signal.reason);
        dispatch();
        return;
      }
      const ended = performance.now();
      if ("error" in reply) job.reject(new MatchSimulationError(reply.error.code, reply.error.message, reply.error.details));
      else {
        const { compact, manager, format, metrics } = reply.result;
        let summaries = reply.result.summaries;
        try {
          if (reply.summariesInCompact) {
            if (!(compact instanceof ArrayBuffer) || compact.byteLength > maxBlockBytes) throw new Error("Invalid compact result");
            summaries = summariesFromCompact(compact, format);
          }
        } catch {
          job.reject(new MatchSimulationError("match_day_worker_protocol", "O agregado não permite reconstituir o resumo atestado."));
          dispatch();
          return;
        }
        const expectedIds = job.provenance?.jobs ?? [];
        if (!(compact instanceof ArrayBuffer) || compact.byteLength > maxBlockBytes || manager !== job.manager || format !== job.format ||
            !Array.isArray(summaries) || summaries.length !== expectedIds.length ||
            summaries.some((summary, index) => {
              const expected = expectedIds[index]!;
              return summary.attemptId !== expected.attemptId || summary.matchId !== expected.fixture.matchId ||
                summary.editionId !== expected.fixture.editionId;
            })) job.reject(new MatchSimulationError("match_day_worker_protocol", "Os resultados do worker divergem dos confrontos do bloco."));
        else if (!workerFactory && job.provenance && (!validDigest(reply.validatedDigest) || (job.snapshotDigest === undefined
          ? !validDigest(reply.rosterDigest) : reply.snapshotDigest !== job.snapshotDigest))) {
          job.reject(new MatchSimulationError("match_day_worker_protocol", "O worker não atestou a validação do bloco."));
        } else {
          const delivered = { ...reply.result, summaries, metrics: { ...metrics, queueMs: job.started! - job.received, elapsedMs: ended - job.received } };
          if (!workerFactory && job.provenance) {
            workerWitnesses.set(delivered, { ...job.provenance, size: compact.byteLength,
              digest: reply.validatedDigest!, ...(job.snapshotDigest === undefined
                ? { rosterDigest: reply.rosterDigest! } : { rosterSnapshot: job.snapshot }),
              summaries: structuredClone(summaries), eventCount: metrics.eventCount });
            if (job.roster) submittedRosters.set(delivered, job.roster);
          }
          job.resolve(delivered);
        }
      }
      dispatch();
    });
    const recover = (error: Error) => {
      if (slot.worker !== worker) return;
      const job = slot.running;
      slot.worker = undefined;
      slot.running = undefined;
      void worker.terminate();
      if (job) {
        if (++job.failures < 2 && !closed && !job.signal?.aborted) wait.unshift(job);
        else {
          release(job);
          job.reject(new MatchSimulationError("match_day_worker_interrupted", "O worker foi interrompido durante o bloco.", error.message));
        }
      }
      dispatch();
    };
    worker.on("error", recover);
    worker.on("exit", code => recover(new Error(`Worker de partida encerrado (${code}).`)));
    return worker;
  }

  function dispatch(): void {
    if (closed) return;
    for (const [index, slot] of slots.entries()) {
      if (slot.running || !wait.length) continue;
      let next = wait.findIndex(job => job.manager && job.key !== lastScope);
      if (next < 0) next = wait.findIndex(job => job.manager);
      const managerLane = reserveManagerWorker && workers > 1 && index === 0 && !slots.slice(1).some(item => item.running?.manager);
      if (next < 0 && managerLane) continue;
      const laneMatches = (job: PendingBlock) => job.lane === undefined || job.lane === index;
      if (next < 0) next = wait.findIndex(job => laneMatches(job) && !job.preload && job.key !== lastScope);
      if (next < 0) next = wait.findIndex(job => laneMatches(job) && !job.preload);
      if (next < 0) next = wait.findIndex(laneMatches);
      if (next < 0) continue;
      const [job] = wait.splice(next, 1);
      lastScope = job!.key;
      slot.running = job;
      job!.started = performance.now();
      try {
        const snapshot = workerFactory ? new Uint8Array(job!.snapshot) : job!.snapshot;
        (slot.worker ?? workerFor(slot)).postMessage({ id: job!.id, snapshot,
          attestSnapshot: job!.snapshotDigest !== undefined } satisfies MatchWorkerRequest);
      } catch (error) {
        slot.running = undefined;
        release(job!);
        job!.reject(error);
        if (wait.length) queueMicrotask(dispatch);
      }
    }
  }

  return {
    parallelism: workers,
    overlapsConsumer: true,
    startWorkers() {
      if (closed) throw new MatchSimulationError("match_day_worker_pool_closed", "Executor de partidas encerrado.");
      for (const slot of slots) if (!slot.worker) workerFor(slot);
    },
    submit(request, signal) {
      return new Promise((resolve, reject) => {
        if (closed) return reject(new MatchSimulationError("match_day_worker_pool_closed", "Executor de partidas encerrado."));
        if (signal?.aborted) return reject(signal.reason);
        const running = slots.filter(slot => slot.running !== undefined).length;
        const reservation = reserveManagerWorker && workers > 1 && !request.manager &&
          !slots.some(slot => slot.running?.manager) && !wait.some(job => job.manager) ? 1 : 0;
        if (wait.length + running >= workers * 2 - reservation) {
          return reject(new MatchSimulationError("match_day_worker_busy", "A fila do executor de partidas atingiu o limite."));
        }
        const key = JSON.stringify([request.day.scope.accountId, request.day.scope.saveId]);
        const firstPair = request.jobs[0]?.fixture;
        const firstLane = reserveManagerWorker && workers > 1 ? 1 : 0;
        let lane: number | undefined;
        if (affinity === "participants" && !request.manager && firstPair) {
          let hash = 2166136261;
          for (const char of [firstPair.homeClubId, firstPair.awayClubId].sort().join("\u001f")) {
            hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
          }
          lane = firstLane + ((hash >>> 0) % (workers - firstLane));
        }
        const received = performance.now();
        // Copy the maps before serialization. The witness retains only these
        // private memberships and the values actually sent in the retry snapshot.
        const retainRoster = options.retainSubmittedRoster && !request.preload && !workerFactory;
        // Preparation-only consequence provenance must never cross the sporting worker boundary.
        const roster = { worldDate: request.roster.worldDate, origin: request.roster.origin,
          clubs: retainRoster ? new Map(request.roster.clubs) : request.roster.clubs,
          confirmed: retainRoster ? new Map(request.roster.confirmed) : request.roster.confirmed };
        const { scope, date, worldDate, saveRevision, calendarRevision, catalogVersion, managerClubId } = request.day;
        const day = { scope, date, worldDate, saveRevision, calendarRevision, catalogVersion, managerClubId };
        const fixed = request.preload ? { ...request, roster, day } : {
          ...request, roster, day: structuredClone(day), jobs: request.jobs.map(({ fixture, attempt }) =>
            ({ fixture: structuredClone(fixture), attempt: copyDayMatchAttempt(attempt) }))
        };
        const provenance = provenanceOf(fixed);
        // Capture the full input once. Queued work and retries carry the same serialized bytes.
        const snapshot = serialize(fixed);
        const snapshotDigest = retainRoster ? createHash("sha256").update(snapshot).digest("hex") : undefined;
        const job: PendingBlock = { id: ++sequence, key, snapshot, snapshotDigest, ...(retainRoster && { roster }), manager: fixed.manager, format: matchDayOutputFormat(fixed), preload: Boolean(fixed.preload),
          resolve, reject, signal, received, failures: 0, lane, provenance };
        if (signal) {
          job.cancel = () => {
            const queued = wait.indexOf(job);
            if (queued >= 0) wait.splice(queued, 1);
            reject(signal.reason);
          };
          signal.addEventListener("abort", job.cancel, { once: true });
        }
        wait.push(job);
        dispatch();
      });
    },
    async close() {
      if (closed) return;
      closed = true;
      const stopped = new MatchSimulationError("match_day_worker_pool_closed", "Executor de partidas encerrado.");
      for (const job of [...wait, ...slots.flatMap(slot => slot.running ? [slot.running] : [])]) {
        release(job);
        job.reject(stopped);
      }
      await Promise.all(slots.map(async slot => {
        const worker = slot.worker;
        slot.worker = undefined;
        if (worker) await worker.terminate();
      }));
    }
  };
}

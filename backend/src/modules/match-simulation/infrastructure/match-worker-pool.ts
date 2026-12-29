import { Worker, type WorkerOptions } from "node:worker_threads";
import { DEFAULT_MATCH_BLOCK_BYTES, type MatchBlockExecutor,
  type MatchDayBlockRequest, type MatchDayBlockResult } from "../application/match-day-execution.js";
import { MatchSimulationError } from "../domain/model.js";
import type { MatchWorkerReply, MatchWorkerRequest } from "./match-day-worker.js";

interface MatchWorkerPoolOptions {
  readonly workers: number;
  readonly maxBlockBytes?: number;
  readonly cacheEntries?: number;
  readonly cacheBytes?: number;
  readonly reserveManagerWorker?: boolean;
  readonly affinity?: "dynamic" | "participants";
  readonly workerFactory?: (url: URL, options: WorkerOptions) => Worker;
}

interface PendingBlock {
  readonly id: number;
  readonly key: string;
  readonly request: MatchDayBlockRequest;
  readonly resolve: (value: MatchDayBlockResult) => void;
  readonly reject: (error: unknown) => void;
  readonly signal?: AbortSignal;
  readonly received: number;
  readonly lane?: number;
  started?: number;
  cancel?: () => void;
  failures: number;
}

function bounded(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

export function createMatchWorkerPool(options: MatchWorkerPoolOptions): MatchBlockExecutor & { close(): Promise<void> } {
  const { workers, maxBlockBytes = DEFAULT_MATCH_BLOCK_BYTES, cacheBytes = 16 * 1024 * 1024,
    cacheEntries = 1536, reserveManagerWorker = true, affinity = "dynamic", workerFactory = (url, config) => new Worker(url, config) } = options;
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
    const worker = workerFactory(url, { execArgv: ts ? ["--import", "tsx"] : [],
      workerData: { maxBlockBytes, cacheEntries, cacheBytes } });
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
      const ended = performance.now();
      if ("error" in reply) job.reject(new MatchSimulationError(reply.error.code, reply.error.message));
      else {
        const { compact, manager, summaries, metrics } = reply.result;
        const expectedJobs = job.request.preload ? [] : job.request.jobs;
        if (compact.byteLength > maxBlockBytes || manager !== job.request.manager || summaries.length !== expectedJobs.length ||
            summaries.some((summary, index) => {
              const expected = expectedJobs[index]!;
              return summary.attemptId !== expected.attempt.attemptId || summary.matchId !== expected.fixture.matchId ||
                summary.editionId !== expected.fixture.editionId;
            })) job.reject(new MatchSimulationError("match_day_worker_protocol", "Os resultados do worker divergem dos confrontos do bloco."));
        else job.resolve({ ...reply.result, metrics: { ...metrics, queueMs: job.started! - job.received, elapsedMs: ended - job.received } });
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
      let next = wait.findIndex(job => job.request.manager && job.key !== lastScope);
      if (next < 0) next = wait.findIndex(job => job.request.manager);
      const managerLane = reserveManagerWorker && workers > 1 && index === 0 && !slots.slice(1).some(item => item.running?.request.manager);
      if (next < 0 && managerLane) continue;
      const laneMatches = (job: PendingBlock) => job.lane === undefined || job.lane === index;
      if (next < 0) next = wait.findIndex(job => laneMatches(job) && !job.request.preload && job.key !== lastScope);
      if (next < 0) next = wait.findIndex(job => laneMatches(job) && !job.request.preload);
      if (next < 0) next = wait.findIndex(laneMatches);
      if (next < 0) continue;
      const [job] = wait.splice(next, 1);
      lastScope = job!.key;
      slot.running = job;
      job!.started = performance.now();
      try {
        (slot.worker ?? workerFor(slot)).postMessage({ id: job!.id, block: job!.request } satisfies MatchWorkerRequest);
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
    submit(request, signal) {
      return new Promise((resolve, reject) => {
        if (closed) return reject(new MatchSimulationError("match_day_worker_pool_closed", "Executor de partidas encerrado."));
        if (signal?.aborted) return reject(signal.reason);
        const running = slots.filter(slot => slot.running !== undefined).length;
        const reservation = reserveManagerWorker && workers > 1 && !request.manager &&
          !slots.some(slot => slot.running?.request.manager) && !wait.some(job => job.request.manager) ? 1 : 0;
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
        const job: PendingBlock = { id: ++sequence, key, request, resolve, reject, signal, received: performance.now(), failures: 0, lane };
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

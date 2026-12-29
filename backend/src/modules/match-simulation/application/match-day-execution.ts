import { calendarMatchKey } from "../../competition-catalog/domain/calendar/model.js";
import type { ConfirmedLineup } from "../../tactics/application/ports.js";
import type { WorldMatchClubData } from "../../world-initialization/application/world-state-reader.js";
import { MATCH_ENGINE_VERSION, MATCH_PARAMETERS_VERSION, MatchSimulationError,
  type MatchFixture, type MatchInput, type MatchResult } from "../domain/model.js";
import { assertMatchSeed } from "../domain/random.js";
import { encodeMatchTimeline } from "../domain/timeline-codec.js";
import { buildMatchTeams, matchParticipantIds, type MatchRosterSnapshot } from "./load-tactics-match-input.js";
import { simulateSeededMatch } from "./match-execution.js";
import type { MatchDayIdentity, MatchDayPreparer, MatchDayRequest, PreparedMatchDay } from "./match-day-preparation.js";
import { MatchLineupCache, type MatchLineupCacheMetrics } from "./match-lineup-cache.js";

export interface DayMatchAttempt {
  readonly attemptId: string;
  readonly seedHex: string;
  readonly versions?: Pick<MatchInput, "engineVersion" | "parametersVersion">;
}

interface DayBlockJob {
  readonly fixture: MatchFixture;
  readonly attempt: DayMatchAttempt;
}

export type MatchDayBlockRequest = {
  readonly day: MatchDayIdentity;
  readonly manager: boolean;
  readonly roster: MatchRosterSnapshot;
} & ({ readonly preload?: false; readonly jobs: readonly DayBlockJob[] } |
  { readonly preload: true; readonly jobs: readonly { readonly fixture: MatchFixture }[] });

type MatchDayResult = Omit<MatchResult, "events" | "diagnostics"> & {
  readonly attemptId: string; readonly editionId: string; readonly matchId: string;
};

export interface MatchDayBlockResult {
  readonly manager: boolean;
  readonly compact: ArrayBuffer;
  readonly summaries: readonly MatchDayResult[];
  readonly metrics: MatchLineupCacheMetrics & {
    readonly preparationMs: number; readonly simulationMs: number; readonly packingMs: number; readonly eventCount: number;
    readonly queueMs?: number; readonly elapsedMs?: number;
  };
}

export interface MatchBlockExecutor {
  readonly parallelism: number;
  submit(request: MatchDayBlockRequest, signal?: AbortSignal): Promise<MatchDayBlockResult>;
}

const defaultVersions = { engineVersion: MATCH_ENGINE_VERSION, parametersVersion: MATCH_PARAMETERS_VERSION } as const;
export const DEFAULT_MATCH_BLOCK_BYTES = 4 * 1024 * 1024;

/** Per worker, prepare and execute one fixture at a time. The wire is NDJSON in request order. */
export function runMatchDayBlock(request: MatchDayBlockRequest, cache: MatchLineupCache,
  maxBytes = DEFAULT_MATCH_BLOCK_BYTES): MatchDayBlockResult {
  const counts: MatchLineupCacheMetrics = { recommendations: 0, hits: 0, invalidated: 0, adaptations: 0, adaptationHits: 0 };
  let preparationMs = 0, simulationMs = 0, packingMs = 0, eventCount = 0;
  const summaries: MatchDayResult[] = [];
  const packed: string[] = [];
  let characters = 0;
  for (const job of request.jobs) {
    const { fixture } = job;
    const attempt = "attempt" in job ? job.attempt : undefined;
    const versions = attempt?.versions ?? defaultVersions;
    const t0 = performance.now();
    const selection = cache.selector(request.day, `${versions.engineVersion}/${versions.parametersVersion}`, counts);
    const teams = buildMatchTeams(request.roster, fixture, selection);
    const t1 = performance.now();
    preparationMs += t1 - t0;
    if (!attempt) continue;
    const input = { ...teams, ...versions, attemptId: attempt.attemptId, fixture };
    const timeline = simulateSeededMatch({ input, seedHex: attempt.seedHex });
    const t2 = performance.now();
    const { events, ...summary } = timeline;
    const { attemptId } = attempt;
    const { editionId, matchId } = fixture;
    const line = JSON.stringify({ attemptId, editionId, matchId, eventCount: events.length, timeline: encodeMatchTimeline(versions, timeline) });
    characters += line.length + 1;
    if (characters > maxBytes) throw new MatchSimulationError("match_day_block_bytes_exceeded", "O bloco excede o limite de transporte.");
    packed.push(line);
    summaries.push({ ...summary, attemptId, editionId, matchId });
    eventCount += events.length;
    simulationMs += t2 - t1;
    packingMs += performance.now() - t2;
  }
  const t0 = performance.now();
  const compact = new TextEncoder().encode(packed.join("\n")).buffer;
  if (compact.byteLength > maxBytes) throw new MatchSimulationError("match_day_block_bytes_exceeded", "O bloco excede o limite de transporte.");
  packingMs += performance.now() - t0;
  return { compact, manager: request.manager, summaries, metrics: { ...counts, preparationMs, simulationMs, packingMs, eventCount } };
}

export function createDirectMatchBlockExecutor(cache = new MatchLineupCache(0)): MatchBlockExecutor {
  return { parallelism: 1, async submit(request, signal) { signal?.throwIfAborted(); return runMatchDayBlock(request, cache); } };
}

interface MatchDayExecutionOptions {
  readonly attempts: ReadonlyMap<string, DayMatchAttempt>;
  readonly blockSize?: number;
  readonly signal?: AbortSignal;
}

function blockRoster(roster: MatchRosterSnapshot, jobs: readonly { readonly fixture: MatchFixture }[]): MatchRosterSnapshot {
  const clubs = new Map<string, WorldMatchClubData>(), confirmed = new Map<string, ConfirmedLineup>();
  for (const id of matchParticipantIds(jobs.map(job => job.fixture))) {
    const club = roster.clubs.get(id);
    if (!club) throw new MatchSimulationError("match_team_invalid", "Clube ausente na preparação do lote.", id);
    clubs.set(id, club);
    const choice = roster.confirmed.get(id);
    if (choice) confirmed.set(id, choice);
  }
  return { worldDate: roster.worldDate, origin: roster.origin, clubs, confirmed };
}

/** Delivers independently completed blocks. Pausing the consumer also stops submitting new blocks. */
async function* executePreparedMatchDay(prepared: PreparedMatchDay, options: MatchDayExecutionOptions,
  executor: MatchBlockExecutor, startedManager?: Promise<MatchDayBlockResult>): AsyncGenerator<MatchDayBlockResult> {
  const { roster, fixtures, scope, date, worldDate, catalogVersion, saveRevision, calendarRevision, managerClubId } = prepared;
  const day = { scope, date, worldDate, catalogVersion, saveRevision, calendarRevision, managerClubId };
  const blockSize = options.blockSize ?? 32;
  if (!Number.isSafeInteger(blockSize) || blockSize < 1 || blockSize > 64 ||
      !Number.isSafeInteger(executor.parallelism) || executor.parallelism < 1 || executor.parallelism > 4) {
    throw new MatchSimulationError("match_day_batch_limits_invalid", "Limites do lote diário inválidos.");
  }
  options.signal?.throwIfAborted();
  const expected = new Set<string>(), attemptIds = new Set<string>();
  const world: DayBlockJob[] = [];
  let managed: DayBlockJob | undefined;
  for (const fixture of fixtures) {
    const key = calendarMatchKey(fixture);
    const attempt = options.attempts.get(key);
    if (expected.has(key) || !attempt || !attempt.attemptId || attemptIds.has(attempt.attemptId)) {
      throw new MatchSimulationError("match_day_attempts_invalid", "Cada confronto exige uma tentativa única.", key);
    }
    expected.add(key);
    attemptIds.add(attempt.attemptId);
    assertMatchSeed(attempt.seedHex);
    const job = { fixture, attempt: structuredClone(attempt) };
    if (fixture.homeClubId === day.managerClubId || fixture.awayClubId === day.managerClubId) {
      if (managed) throw new MatchSimulationError("match_day_manager_conflict", "Mais de um confronto do gestor está liberado para a data.");
      managed = job;
    } else world.push(job);
  }
  if (options.attempts.size !== expected.size || (expected.size !== 0 && !roster)) {
    throw new MatchSimulationError("match_day_attempts_invalid", "O conjunto de tentativas diverge dos confrontos liberados.");
  }
  if (!roster) return;
  const abort = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, abort.signal]) : abort.signal;
  const active = new Map<number, Promise<{ id: number; block: MatchDayBlockResult }>>();
  let cursor = 0, sequence = 0;
  const queue = (jobs: DayBlockJob[], manager: boolean) => {
    const id = ++sequence;
    const promise = (manager && startedManager ? startedManager : executor.submit({ day, manager, jobs, roster: blockRoster(roster, jobs) }, signal))
      .then(block => {
        if (block.manager !== manager || block.summaries.length !== jobs.length || block.summaries.some((summary, index) => {
          const job = jobs[index]!;
          return summary.attemptId !== job.attempt.attemptId || summary.editionId !== job.fixture.editionId || summary.matchId !== job.fixture.matchId;
        })) throw new MatchSimulationError("match_day_worker_protocol", "Os resultados do worker divergem dos confrontos do bloco.");
        return { id, block };
      });
    // Another block can fail while the consumer is persisting the current one.
    void promise.catch(() => undefined);
    active.set(id, promise);
    return id;
  };
  try {
    let priorityId = managed ? queue([managed], true) : undefined;
    while (active.size || cursor < world.length) {
      signal.throwIfAborted();
      while (active.size < executor.parallelism && cursor < world.length) {
        queue(world.slice(cursor, cursor + blockSize), false);
        cursor += blockSize;
      }
      const { id, block } = priorityId === undefined ? await Promise.race(active.values()) : await active.get(priorityId)!;
      priorityId = undefined;
      active.delete(id);
      yield block;
    }
  } finally {
    abort.abort();
  }
}

export function executeMatchDay(prepared: PreparedMatchDay, options: MatchDayExecutionOptions,
  executor: MatchBlockExecutor): AsyncIterable<MatchDayBlockResult> {
  return executePreparedMatchDay(prepared, options, executor);
}

/** Optional low-priority work for derived position scores and recommendations. */
export async function* prewarmMatchDay(prepared: PreparedMatchDay, executor: MatchBlockExecutor,
  signal?: AbortSignal): AsyncIterable<MatchLineupCacheMetrics> {
  const { roster, fixtures, scope, date, worldDate, catalogVersion, saveRevision, calendarRevision, managerClubId } = prepared;
  if (!roster) return;
  const day = { scope, date, worldDate, catalogVersion, saveRevision, calendarRevision, managerClubId };
  for (let offset = 0; offset < fixtures.length; offset += 16) {
    signal?.throwIfAborted();
    const jobs = fixtures.slice(offset, offset + 16).map(fixture => ({ fixture }));
    yield (await executor.submit({ day, preload: true, manager: false, jobs, roster: blockRoster(roster, jobs) }, signal)).metrics;
  }
}

/** Begins the manager block as soon as the two teams are read from the same snapshot as the world. */
export function startMatchDay(preparer: MatchDayPreparer, request: MatchDayRequest, options: MatchDayExecutionOptions,
  executor: MatchBlockExecutor) {
  const abort = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, abort.signal]) : abort.signal;
  const attempts = new Map([...options.attempts].map(([key, attempt]) => [key, structuredClone(attempt)]));
  let resolveManager!: (block: MatchDayBlockResult | null) => void;
  let rejectManager!: (error: unknown) => void;
  const manager = new Promise<MatchDayBlockResult | null>((resolve, reject) => {
    resolveManager = resolve;
    rejectManager = reject;
  });
  void manager.catch(() => undefined);
  let startedManager: Promise<MatchDayBlockResult> | undefined;
  const prepared = preparer.prepare(request, {
    signal,
    onManagerPrepared(day) {
      const fixture = day.fixtures[0]!;
      const key = calendarMatchKey(fixture);
      const attempt = attempts.get(key);
      const match = executePreparedMatchDay(day, { ...options, signal, attempts: new Map(attempt ? [[key, attempt]] : []) }, executor);
      startedManager = match.next().then(result => {
        if (!result.value) throw new MatchSimulationError("match_day_attempts_invalid", "Tentativa do gestor não produzida.");
        return result.value;
      }).finally(() => match.return(undefined));
      startedManager.then(resolveManager, rejectManager);
    }
  });
  const execution = prepared.then(day => {
    if (!startedManager) resolveManager(null);
    const blocks = executePreparedMatchDay(day, { ...options, attempts, signal }, executor, startedManager);
    const first = blocks.next();
    void first.catch(() => undefined);
    return { blocks, first };
  });
  void execution.catch(rejectManager);
  async function* receive() {
    const { blocks, first } = await execution;
    try {
      const item = await first;
      if (!item.done) {
        yield item.value;
        yield* blocks;
      }
    } finally {
      await blocks.return(undefined);
    }
  }
  return { prepared, manager, blocks: receive(), cancel: () => abort.abort() };
}

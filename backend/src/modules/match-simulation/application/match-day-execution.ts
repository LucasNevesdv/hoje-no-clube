import { calendarMatchKey } from "../../competition-catalog/domain/calendar/model.js";
import type { ConfirmedLineup } from "../../tactics/application/ports.js";
import type { WorldMatchClubData } from "../../world-initialization/application/world-state-reader.js";
import { MATCH_ENGINE_VERSION, MATCH_PARAMETERS_VERSION, MatchSimulationError, supportedMatchVersions,
  type MatchAggregate, type MatchFixture, type MatchInput, type MatchResult } from "../domain/model.js";
import { assertMatchSeed } from "../domain/random.js";
import { encodeMatchTimeline } from "../domain/timeline-codec.js";
import { buildMatchTeams, createMatchEligibility, type MatchRosterSnapshot } from "./load-tactics-match-input.js";
import { simulateSeededMatch, simulateSeededMatchAggregate } from "./match-execution.js";
import type { MatchDayIdentity, MatchDayPreparer, MatchDayRequest, PreparedMatchDay } from "./match-day-preparation.js";
import { MatchLineupCache, type MatchLineupCacheMetrics } from "./match-lineup-cache.js";
import { validateMatchFixture } from "../domain/validate-input.js";
import { encodeMatchAggregate } from "../domain/aggregate-codec.js";

export interface DayMatchAttempt {
  readonly attemptId: string;
  readonly seedHex: string;
  readonly versions?: Pick<MatchInput, "engineVersion" | "parametersVersion">;
}

export function copyDayMatchAttempt({ attemptId, seedHex, versions }: DayMatchAttempt): DayMatchAttempt {
  return { attemptId, seedHex, ...(versions != null && { versions: {
    engineVersion: versions.engineVersion, parametersVersion: versions.parametersVersion
  } }) };
}

interface DayBlockJob {
  readonly fixture: MatchFixture;
  readonly attempt: DayMatchAttempt;
}

export type MatchDayOutputFormat = "timeline" | "aggregate";
export const MATCH_AGGREGATE_SCHEMA_VERSION = 2;

export type MatchDayBlockRequest = {
  readonly day: MatchDayIdentity;
  readonly manager: boolean;
  readonly roster: MatchRosterSnapshot;
  readonly worldOutput?: "timeline";
} & ({ readonly preload?: false; readonly jobs: readonly DayBlockJob[] } |
  { readonly preload: true; readonly jobs: readonly { readonly fixture: MatchFixture }[] });

export function matchDayOutputFormat({ manager, worldOutput }: Pick<MatchDayBlockRequest, "manager" | "worldOutput">): MatchDayOutputFormat {
  return manager || worldOutput === "timeline" ? "timeline" : "aggregate";
}

type MatchDayResult = (Omit<MatchResult, "events" | "diagnostics"> | MatchAggregate) & {
  readonly attemptId: string; readonly editionId: string; readonly matchId: string;
};

export type MatchDayLineVerifier = (line: string, input: MatchInput, summary: MatchDayResult, eventCount: number) => void;

export interface MatchDayBlockResult {
  readonly manager: boolean;
  readonly format: MatchDayOutputFormat;
  readonly compact: ArrayBuffer;
  readonly summaries: readonly MatchDayResult[];
  readonly metrics: MatchLineupCacheMetrics & {
    readonly preparationMs: number; readonly simulationMs: number; readonly packingMs: number; readonly eventCount: number;
    readonly queueMs?: number; readonly elapsedMs?: number; readonly validationMs?: number;
  };
}

export interface MatchBlockExecutor {
  readonly parallelism: number;
  readonly overlapsConsumer?: boolean;
  submit(request: MatchDayBlockRequest, signal?: AbortSignal): Promise<MatchDayBlockResult>;
}

const defaultVersions = { engineVersion: MATCH_ENGINE_VERSION, parametersVersion: MATCH_PARAMETERS_VERSION } as const;
export const DEFAULT_MATCH_BLOCK_BYTES = 4 * 1024 * 1024;

/** Per worker, prepare and execute one fixture at a time. The wire is NDJSON in request order. */
export function runMatchDayBlock(request: MatchDayBlockRequest, cache: MatchLineupCache,
  maxBytes = DEFAULT_MATCH_BLOCK_BYTES, verifyLine?: MatchDayLineVerifier): MatchDayBlockResult {
  const format = matchDayOutputFormat(request);
  const counts: MatchLineupCacheMetrics = { recommendations: 0, hits: 0, invalidated: 0, adaptations: 0, adaptationHits: 0 };
  let preparationMs = 0, simulationMs = 0, packingMs = 0, validationMs = 0, eventCount = 0;
  const summaries: MatchDayResult[] = [];
  const packed: string[] = [];
  const evaluate = createMatchEligibility(request.roster.origin);
  let characters = 0;
  for (const job of request.jobs) {
    const { fixture } = job;
    const attempt = "attempt" in job ? job.attempt : undefined;
    const versions = attempt?.versions ?? defaultVersions;
    const t0 = performance.now();
    const selection = cache.selector(request.day, `${versions.engineVersion}/${versions.parametersVersion}`, counts);
    const { home, away } = buildMatchTeams(request.roster, fixture, selection, evaluate);
    const t1 = performance.now();
    preparationMs += t1 - t0;
    if (!attempt) continue;
    const input: MatchInput = { home, away, fixture, attemptId: attempt.attemptId,
      engineVersion: versions.engineVersion, parametersVersion: versions.parametersVersion };
    const { attemptId } = attempt;
    const { editionId, matchId } = fixture;
    const identity = { attemptId, editionId, matchId };
    const simulation = { input, seedHex: attempt.seedHex };
    const completed = format === "timeline" ? { timeline: simulateSeededMatch(simulation) } :
      { aggregate: simulateSeededMatchAggregate(simulation) };
    const t2 = performance.now();
    const detail = completed.timeline === undefined ? packAggregate(input, completed.aggregate) : packTimeline(input, completed.timeline);
    const summarized = { ...detail.summary, ...identity };
    const line = JSON.stringify({ ...identity, eventCount: detail.eventCount, ...detail.payload });
    characters += line.length + 1;
    if (characters > maxBytes) throw new MatchSimulationError("match_day_block_bytes_exceeded", "O bloco excede o limite de transporte.");
    const t3 = performance.now();
    if (verifyLine) verifyLine(line, input, summarized, detail.eventCount);
    const t4 = performance.now();
    validationMs += t4 - t3;
    packed.push(line);
    summaries.push(summarized);
    eventCount += detail.eventCount;
    simulationMs += t2 - t1;
    packingMs += t3 - t2 + performance.now() - t4;
  }
  const t0 = performance.now();
  const compact = new TextEncoder().encode(packed.join("\n")).buffer;
  if (compact.byteLength > maxBytes) throw new MatchSimulationError("match_day_block_bytes_exceeded", "O bloco excede o limite de transporte.");
  packingMs += performance.now() - t0;
  return { compact, manager: request.manager, format, summaries,
    metrics: { ...counts, preparationMs, simulationMs, packingMs, eventCount, ...(verifyLine && { validationMs }) } };
}

function packTimeline(input: MatchInput, result: MatchResult) {
  const { events, ...summary } = result;
  return { summary, eventCount: events.length, payload: { timeline: encodeMatchTimeline(input, result) } };
}

function packAggregate({ engineVersion, parametersVersion }: MatchInput, summary: MatchAggregate) {
  const count = (goals: Readonly<Record<string, number>>) =>
    Object.values(goals).reduce((total, goalsByAthlete) => total + goalsByAthlete, 0);
  return { summary, eventCount: count(summary.scorers.home) + count(summary.scorers.away) + summary.cards.length + summary.injuries.length,
    payload: { aggregate: encodeMatchAggregate({ engineVersion, parametersVersion }, summary) } };
}

export function createDirectMatchBlockExecutor(cache = new MatchLineupCache(0)): MatchBlockExecutor {
  return { parallelism: 1, async submit(request, signal) { signal?.throwIfAborted(); return runMatchDayBlock(request, cache); } };
}

interface MatchDayExecutionOptions {
  readonly attempts: ReadonlyMap<string, DayMatchAttempt>;
  readonly blockSize?: number;
  readonly signal?: AbortSignal;
  /** Allows QA to compare the same non-managed fixtures with the journey reserved for the manager. */
  readonly worldOutput?: "timeline";
}

function blockRoster(roster: MatchRosterSnapshot, jobs: readonly { readonly fixture: MatchFixture }[]): MatchRosterSnapshot {
  const clubs = new Map<string, WorldMatchClubData>(), confirmed = new Map<string, ConfirmedLineup>();
  const ids = new Set<string>();
  for (const { fixture } of jobs) {
    ids.add(fixture.homeClubId);
    ids.add(fixture.awayClubId);
  }
  for (const id of ids) {
    const club = roster.clubs.get(id);
    if (!club) throw new MatchSimulationError("match_team_invalid", "Clube ausente na preparação do lote.", id);
    clubs.set(id, club);
    const choice = roster.confirmed.get(id);
    if (choice) confirmed.set(id, choice);
  }
  return { worldDate: roster.worldDate, origin: roster.origin, clubs, confirmed };
}

function identityOf({ scope, date, worldDate, catalogVersion, saveRevision, calendarRevision, managerClubId }: MatchDayIdentity): MatchDayIdentity {
  return { scope, date, worldDate, catalogVersion, saveRevision, calendarRevision, managerClubId };
}

function executionPlan(day: MatchDayIdentity, fixtures: readonly MatchFixture[], options: MatchDayExecutionOptions,
  executor: MatchBlockExecutor) {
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
    validateMatchFixture(fixture);
    const key = calendarMatchKey(fixture);
    const supplied = options.attempts.get(key);
    const attempt = supplied && copyDayMatchAttempt(supplied);
    if (fixture.date !== day.date || expected.has(key) || !attempt || typeof attempt.attemptId !== "string" ||
        attempt.attemptId.length === 0 || attempt.attemptId.length > 200 || attempt.attemptId.trim() !== attempt.attemptId ||
        attemptIds.has(attempt.attemptId)) {
      throw new MatchSimulationError("match_day_attempts_invalid", "Cada confronto exige uma tentativa única.", key);
    }
    expected.add(key);
    attemptIds.add(attempt.attemptId);
    assertMatchSeed(attempt.seedHex);
    const versions = attempt.versions ?? defaultVersions;
    if (!supportedMatchVersions(versions.engineVersion, versions.parametersVersion)) {
      throw new MatchSimulationError("match_version_unsupported", "A tentativa exige versões conhecidas do motor e dos parâmetros.", key);
    }
    const job = { fixture: structuredClone(fixture), attempt };
    if (fixture.homeClubId === day.managerClubId || fixture.awayClubId === day.managerClubId) {
      if (managed) throw new MatchSimulationError("match_day_manager_conflict", "Mais de um confronto do gestor está liberado para a data.");
      managed = job;
    } else world.push(job);
  }
  if (options.attempts.size !== expected.size) {
    throw new MatchSimulationError("match_day_attempts_invalid", "O conjunto de tentativas diverge dos confrontos liberados.");
  }
  return { blockSize, managed, world };
}

function verifyBlock(block: MatchDayBlockResult, jobs: readonly DayBlockJob[], manager: boolean, worldOutput?: "timeline"): MatchDayBlockResult {
  if (block.manager !== manager || block.format !== matchDayOutputFormat({ manager, worldOutput }) ||
      block.summaries.length !== jobs.length || block.summaries.some((summary, index) => {
    const job = jobs[index]!;
    return summary.attemptId !== job.attempt.attemptId || summary.editionId !== job.fixture.editionId || summary.matchId !== job.fixture.matchId;
  })) throw new MatchSimulationError("match_day_worker_protocol", "Os resultados do worker divergem dos confrontos do bloco.");
  return block;
}

/** Holds at most one delivered block plus the executor's bounded window of outstanding blocks. */
async function* executePreparedMatchDay(prepared: PreparedMatchDay, options: MatchDayExecutionOptions,
  executor: MatchBlockExecutor, plan?: ReturnType<typeof executionPlan>,
  startedManager?: Promise<MatchDayBlockResult>): AsyncGenerator<MatchDayBlockResult> {
  const { roster } = prepared;
  const day = identityOf(prepared);
  const { blockSize, managed, world } = plan ?? executionPlan(prepared, prepared.fixtures, options, executor);
  if (!roster && (managed || world.length > 0)) {
    throw new MatchSimulationError("match_day_attempts_invalid", "Elencos indisponíveis para os confrontos autorizados.");
  }
  if (!roster) return;
  const abort = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, abort.signal]) : abort.signal;
  const active = new Map<number, Promise<{ id: number; block: MatchDayBlockResult }>>();
  let cursor = 0, sequence = 0;
  const queue = (jobs: DayBlockJob[], manager: boolean) => {
    const id = ++sequence;
    const { worldOutput } = options;
    const promise = (manager && startedManager ? startedManager : executor.submit({
      day, manager, worldOutput, jobs, roster: blockRoster(roster, jobs)
    }, signal)).then(block => ({ id, block: verifyBlock(block, jobs, manager, worldOutput) }));
    // Another block can fail while the consumer is persisting the current one.
    void promise.catch(() => undefined);
    active.set(id, promise);
    return id;
  };
  const fillWindow = () => {
    while (active.size < executor.parallelism && cursor < world.length) {
      signal.throwIfAborted();
      queue(world.slice(cursor, cursor + blockSize), false);
      cursor += blockSize;
    }
  };
  try {
    let priorityId = managed ? queue([managed], true) : undefined;
    while (active.size || cursor < world.length) {
      signal.throwIfAborted();
      fillWindow();
      const { id, block } = priorityId === undefined ? await Promise.race(active.values()) : await active.get(priorityId)!;
      priorityId = undefined;
      active.delete(id);
      signal.throwIfAborted();
      if (executor.overlapsConsumer) fillWindow();
      signal.throwIfAborted();
      yield block;
      signal.throwIfAborted();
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
  const attempts = new Map([...options.attempts].map(([key, attempt]) => [key, copyDayMatchAttempt(attempt)]));
  let resolveManager!: (block: MatchDayBlockResult | null) => void;
  let rejectManager!: (error: unknown) => void;
  const manager = new Promise<MatchDayBlockResult | null>((resolve, reject) => {
    resolveManager = resolve;
    rejectManager = reject;
  });
  void manager.catch(() => undefined);
  let startedManager: Promise<MatchDayBlockResult> | undefined;
  let plan: ReturnType<typeof executionPlan> | undefined;
  let initialSchedule: string | undefined;
  let initialIdentity: MatchDayIdentity | undefined;
  const confirmed = (day: PreparedMatchDay, job: DayBlockJob): Promise<MatchDayBlockResult> => {
    if (!day.roster) throw new MatchSimulationError("match_day_attempts_invalid", "Elenco indisponível para o confronto do gestor.");
    return executor.submit({ day: identityOf(day), manager: true, jobs: [job], roster: blockRoster(day.roster, [job]) }, signal)
      .then(block => verifyBlock(block, [job], true));
  };
  const batchOptions = { ...options, attempts, signal };
  const prepared = preparer.prepare(request, {
    signal,
    onManagerPrepared(day, authorizedFixtures) {
      if (!authorizedFixtures) return;
      if (plan) throw new MatchSimulationError("match_day_worker_protocol", "O preparo do gestor foi repetido no mesmo lote.");
      plan = executionPlan(day, authorizedFixtures, batchOptions, executor);
      if (!plan.managed || day.fixtures.length !== 1 || JSON.stringify(day.fixtures[0]) !== JSON.stringify(plan.managed.fixture)) {
        throw new MatchSimulationError("match_day_worker_protocol", "O preparo antecipado diverge da agenda autorizada.");
      }
      initialSchedule = JSON.stringify(authorizedFixtures);
      initialIdentity = structuredClone(identityOf(day));
      startedManager = confirmed(day, plan.managed);
      void startedManager.catch(() => undefined);
    }
  }).then(day => {
    signal.throwIfAborted();
    if (initialIdentity && (initialSchedule !== JSON.stringify(day.fixtures) || initialIdentity.scope.accountId !== day.scope.accountId ||
        initialIdentity.scope.saveId !== day.scope.saveId || initialIdentity.date !== day.date || initialIdentity.worldDate !== day.worldDate ||
        initialIdentity.saveRevision !== day.saveRevision || initialIdentity.calendarRevision !== day.calendarRevision ||
        initialIdentity.catalogVersion !== day.catalogVersion || initialIdentity.managerClubId !== day.managerClubId)) {
      throw new MatchSimulationError("match_day_revision_conflict", "A revisão do save ou da agenda mudou durante a preparação.");
    }
    plan ??= executionPlan(day, day.fixtures, batchOptions, executor);
    if (!day.roster && (plan.managed || plan.world.length > 0)) {
      throw new MatchSimulationError("match_day_attempts_invalid", "Elencos indisponíveis para os confrontos autorizados.");
    }
    if (!startedManager && plan.managed) startedManager = confirmed(day, plan.managed);
    if (startedManager) startedManager.then(resolveManager, rejectManager);
    else resolveManager(null);
    return day;
  }).catch(error => {
    abort.abort(error);
    rejectManager(error);
    throw error;
  });
  const execution = prepared.then(day => {
    const blocks = executePreparedMatchDay(day, batchOptions, executor, plan!, startedManager);
    const first = blocks.next();
    void first.catch(() => undefined);
    return { blocks, first };
  });
  void execution.catch(rejectManager);
  async function* receive() {
    const { blocks, first } = await execution;
    try {
      signal.throwIfAborted();
      const item = await first;
      signal.throwIfAborted();
      if (!item.done) {
        yield item.value;
        signal.throwIfAborted();
        yield* blocks;
        signal.throwIfAborted();
      }
    } finally {
      await blocks.return(undefined);
    }
  }
  return { prepared, manager, blocks: receive(), cancel: () => abort.abort() };
}

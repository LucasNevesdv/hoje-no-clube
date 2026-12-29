import type { MatchInput, MatchResult } from "../domain/model.js";
import { createMatchRandom } from "../domain/random.js";
import { simulateMatch } from "../domain/simulate-match.js";

export interface MatchSimulationJob {
  readonly input: MatchInput;
  readonly seedHex: string;
}

export interface MatchBatchOptions {
  readonly includeTimeline?: boolean;
  readonly diagnostics?: boolean;
}

type MatchBatchResult = Omit<MatchResult, "events"> & {
  readonly attemptId: string;
  readonly editionId: string;
  readonly matchId: string;
};

export type MatchBatchSummary = MatchBatchResult & { readonly events?: never };
export type MatchBatchItem = MatchBatchResult & Pick<MatchResult, "events">;

export function simulateSeededMatch(job: MatchSimulationJob, options: { diagnostics?: boolean } = {}): MatchResult {
  const { input, seedHex } = job;
  return simulateMatch(input, createMatchRandom(input.engineVersion, seedHex), options);
}

function batchItem(job: MatchSimulationJob, includeTimeline: boolean, diagnostics: boolean): MatchBatchSummary | MatchBatchItem {
  const { events, ...result } = simulateSeededMatch(job, { diagnostics });
  const summary = {
    attemptId: job.input.attemptId,
    editionId: job.input.fixture.editionId,
    matchId: job.input.fixture.matchId,
    ...result
  };
  return includeTimeline ? { ...summary, events } : summary;
}

/** Reads one frozen input per pull and never retains the preceding result. */
export function simulateMatchBatch(
  jobs: Iterable<MatchSimulationJob>, options?: MatchBatchOptions & { includeTimeline?: true }
): IterableIterator<MatchBatchItem>;
/** Use without a timeline for measurements or summaries, where there is no sporting record. */
export function simulateMatchBatch(
  jobs: Iterable<MatchSimulationJob>, options: MatchBatchOptions & { includeTimeline: false }
): IterableIterator<MatchBatchSummary>;
export function simulateMatchBatch(
  jobs: Iterable<MatchSimulationJob>, options: MatchBatchOptions
): IterableIterator<MatchBatchSummary | MatchBatchItem>;
export function* simulateMatchBatch(
  jobs: Iterable<MatchSimulationJob>,
  { includeTimeline = true, diagnostics = false }: MatchBatchOptions = {}
): IterableIterator<MatchBatchSummary | MatchBatchItem> {
  for (const job of jobs) yield batchItem(job, includeTimeline, diagnostics);
}

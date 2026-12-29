import type { MatchAggregate, MatchInput, MatchResult, MatchTimeline } from "../domain/model.js";
import { createMatchRandom } from "../domain/random.js";
import { generateMatchEvents, simulateMatchAggregate } from "../domain/simulate-match.js";
import { consolidateMatch } from "../domain/statistics.js";
import { encodeMatchTimeline, type CompactMatchTimeline } from "../domain/timeline-codec.js";

export interface MatchSimulationJob {
  readonly input: MatchInput;
  readonly seedHex: string;
}

export interface MatchBatchOptions {
  readonly includeTimeline?: boolean | "compact";
  readonly diagnostics?: boolean;
}

type MatchBatchResult = Omit<MatchResult, "events"> & {
  readonly attemptId: string;
  readonly editionId: string;
  readonly matchId: string;
};

export type MatchBatchSummary = MatchBatchResult & { readonly events?: never };
export type MatchBatchItem = MatchBatchResult & Pick<MatchResult, "events">;
export type CompactMatchBatchItem = MatchBatchSummary & { readonly compactTimeline: CompactMatchTimeline };

type MatchBatchOutput = MatchBatchSummary | MatchBatchItem | CompactMatchBatchItem;

export function generateSeededMatchEvents(job: MatchSimulationJob, options: { diagnostics?: boolean } = {}): MatchTimeline {
  const { input, seedHex } = job;
  return generateMatchEvents(input, createMatchRandom(input.engineVersion, seedHex), options);
}

export function simulateSeededMatch(job: MatchSimulationJob, options: { diagnostics?: boolean } = {}): MatchResult {
  return consolidateMatch(generateSeededMatchEvents(job, options));
}

export function simulateSeededMatchAggregate({ input, seedHex }: MatchSimulationJob): MatchAggregate {
  return simulateMatchAggregate(input, createMatchRandom(input.engineVersion, seedHex));
}

function batchItem(job: MatchSimulationJob, includeTimeline: boolean | "compact", diagnostics: boolean): MatchBatchOutput {
  const match = simulateSeededMatch(job, { diagnostics });
  const { events, ...result } = match;
  const summary = {
    attemptId: job.input.attemptId,
    editionId: job.input.fixture.editionId,
    matchId: job.input.fixture.matchId,
    ...result
  };
  if (includeTimeline === "compact") {
    return { ...summary, compactTimeline: encodeMatchTimeline(job.input, match) };
  }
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
  jobs: Iterable<MatchSimulationJob>, options: MatchBatchOptions & { includeTimeline: "compact" }
): IterableIterator<CompactMatchBatchItem>;
export function simulateMatchBatch(
  jobs: Iterable<MatchSimulationJob>, options: MatchBatchOptions
): IterableIterator<MatchBatchOutput>;
export function* simulateMatchBatch(
  jobs: Iterable<MatchSimulationJob>,
  { includeTimeline = true, diagnostics = false }: MatchBatchOptions = {}
): IterableIterator<MatchBatchOutput> {
  for (const job of jobs) yield batchItem(job, includeTimeline, diagnostics);
}

import { MatchSimulationError } from "../../backend/src/modules/match-simulation/domain/model.ts";
import { distribution } from "./statistics.mjs";

/** Only this known diagnostic is recoverable for evidence collection; it is never a completed result. */
export function simulateAttempt(job, simulate) {
  try { return { status: "completed", match: simulate(job) }; }
  catch (error) {
    if (!(job.input.engineVersion >= 4 && error instanceof MatchSimulationError && error.code === "match_abandonment_rule_missing")) throw error;
    const { attemptId, engineVersion, parametersVersion, fixture } = job.input;
    return { status: "diagnostic", diagnostic: {
      code: error.code, message: error.message, ...(error.details !== undefined && { details: error.details }),
      context: { attemptId, engineVersion, parametersVersion, matchId: fixture.matchId,
        competitionId: fixture.competitionId, editionId: fixture.editionId, phaseId: fixture.phaseId, date: fixture.date }
    } };
  }
}

/** A missing attempt must not become a fictitious adjacency, run or paired observation. */
export function completedDistribution(scores, incomplete) {
  if (scores.length < 2) return null;
  const result = distribution(scores);
  if (incomplete) for (const key of ["equalNeighbors", "consecutive21", "expectedSameNeighborsIID", "transitions", "scoreRuns", "resultRuns", "conditionalStreakRisk", "lagMargin"]) result[key] = null;
  return result;
}

export function completedSegments(indices, start) {
  const segments = [];
  for (const index of indices) {
    const absolute = start + index, last = segments.at(-1);
    if (last?.toExclusive === absolute) { last.toExclusive++; last.completed++; }
    else segments.push({ from: absolute, toExclusive: absolute + 1, completed: 1 });
  }
  return segments;
}

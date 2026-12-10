import type {
  CandidateFilters,
  CatalogIdentitySnapshot,
  IdentityCandidateDraft,
  IdentityOccurrence,
  RecordIdentityDecisionInput
} from "../domain/model.js";

export interface IdentityCandidateSummary {
  candidateId: string;
  normalizedName: string | null;
  matchingReasons: string[];
  signals: Record<string, unknown>;
  left: IdentityOccurrence;
  right: IdentityOccurrence;
  latestDecision: Record<string, unknown> | null;
}

export interface IdentityCandidatePage {
  items: IdentityCandidateSummary[];
  page: number;
  pageSize: number;
  total: number;
  sourceSha256: string;
}

export interface IdentityDecisionResult {
  decisionId: string;
  revision: number;
  decision: string;
  alreadyApplied: boolean;
}

export interface ReconciledIdentityResult {
  sourceSha256: string;
  personId: string;
  occurrences: Array<IdentityOccurrence & { personId: string; sourceLink: Record<string, unknown> }>;
  linkResolutions: Array<Record<string, unknown>>;
  latestDecisions: Array<Record<string, unknown>>;
}

export interface IdentityReconciliationStore {
  loadActiveOccurrences(filters?: Pick<CandidateFilters, "countryId" | "clubId">): Promise<{
    snapshot: CatalogIdentitySnapshot;
    occurrences: IdentityOccurrence[];
  }>;
  initializeAssignments(sourceSha256: string): Promise<number>;
  upsertCandidates(sourceSha256: string, candidates: IdentityCandidateDraft[]): Promise<number>;
  listCandidates(filters: CandidateFilters): Promise<IdentityCandidatePage>;
  getCandidate(candidateId: string): Promise<IdentityCandidateSummary | null>;
  recordDecision(input: RecordIdentityDecisionInput): Promise<IdentityDecisionResult>;
  getResult(occurrenceId: string): Promise<ReconciledIdentityResult | null>;
  listDecisionHistory(candidateId: string): Promise<Array<Record<string, unknown>>>;
}

import { validateIdentityDecision } from "../../domain/model.js";
import type {
  CandidateFilters,
  RecordIdentityDecisionInput
} from "../../domain/model.js";
import type { IdentityReconciliationStore } from "../ports.js";

const decisionStatuses = new Set([
  "same_person",
  "different_people",
  "incorrect_reference",
  "pending_evidence",
  "undecided"
]);

function positiveInteger(value: number | undefined, fallback: number, label: string): number {
  const parsed = value ?? fallback;
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`${label} precisa ser positivo.`);
  return parsed;
}

export class ManageIdentityReconciliation {
  constructor(private readonly store: IdentityReconciliationStore) {}

  listCandidates(filters: Omit<CandidateFilters, "page" | "pageSize"> & {
    page?: number;
    pageSize?: number;
  }) {
    if (filters.status && !decisionStatuses.has(filters.status)) {
      throw new Error("status precisa ser same_person, different_people, incorrect_reference, pending_evidence ou undecided.");
    }
    const page = positiveInteger(filters.page, 1, "page");
    const pageSize = positiveInteger(filters.pageSize, 25, "pageSize");
    if (pageSize > 100) throw new Error("pageSize não pode exceder 100.");
    return this.store.listCandidates({ ...filters, page, pageSize });
  }

  getCandidate(candidateId: string) {
    if (!candidateId.trim()) throw new Error("candidateId é obrigatório.");
    return this.store.getCandidate(candidateId);
  }

  async recordDecision(input: RecordIdentityDecisionInput) {
    validateIdentityDecision(input);
    return this.store.recordDecision(input);
  }

  getResult(occurrenceId: string) {
    if (!occurrenceId.trim()) throw new Error("occurrenceId é obrigatório.");
    return this.store.getResult(occurrenceId);
  }

  listDecisionHistory(candidateId: string) {
    if (!candidateId.trim()) throw new Error("candidateId é obrigatório.");
    return this.store.listDecisionHistory(candidateId);
  }
}

import {
  buildIdentityCandidates,
  type IdentityReferenceGroup
} from "../../domain/model.js";
import type { IdentityReconciliationStore } from "../ports.js";

export class DetectIdentityCandidates {
  constructor(private readonly store: IdentityReconciliationStore) {}

  async execute(
    filters: { countryId?: string; clubId?: string } = {},
    referenceGroups: IdentityReferenceGroup[] = []
  ) {
    const { snapshot, occurrences } = await this.store.loadActiveOccurrences();
    if (filters.countryId && !occurrences.some((occurrence) => occurrence.countryId === filters.countryId)) {
      throw new Error(`countryId não encontrado no catálogo ativo: ${filters.countryId}`);
    }
    if (filters.clubId && !occurrences.some((occurrence) =>
      occurrence.clubId === filters.clubId || occurrence.previousClubId === filters.clubId
    )) {
      throw new Error(`clubId não encontrado no catálogo ativo: ${filters.clubId}`);
    }
    const initializedOccurrences = await this.store.initializeAssignments(snapshot.sourceSha256);
    const candidates = buildIdentityCandidates(occurrences, filters, referenceGroups);
    const storedCandidates = await this.store.upsertCandidates(snapshot.sourceSha256, candidates);
    return {
      sourceSha256: snapshot.sourceSha256,
      sourceFile: snapshot.sourceFile,
      occurrenceCount: snapshot.occurrenceCount,
      initializedOccurrences,
      detectedCandidates: candidates.length,
      candidateNameGroups: new Set(candidates
        .map((candidate) => candidate.normalizedName)
        .filter((name): name is string => name !== null)).size,
      referenceCandidatePairs: candidates.filter((candidate) =>
        candidate.candidateSources.includes("reused_audit_reference")
      ).length,
      auditReferenceGroupsProvided: referenceGroups.length,
      storedCandidates
    };
  }
}

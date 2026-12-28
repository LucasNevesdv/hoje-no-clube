import type { ParticipantRoute } from "../model.js";

export interface CupCatalogClubIdentity {
  id: string;
  countryId: string;
  sourceDivisionRecordIds: readonly string[];
  /** Display labels are never used as identity; equal names may have distinct catalog IDs. */
  displayName?: string;
}

/** A resolved fact from an earlier competition/phase, not a caller-supplied entrant list. */
export interface CupQualificationFact {
  routeId: string;
  clubId: string;
  sourceCompetitionId: string;
  sourceEditionId: string;
  sourcePhaseId?: string;
  position?: number;
  finish?: "winner" | "finalist" | "semifinalist";
}

export type CupParticipantResolution =
  | { status: "resolved"; entrantClubIds: string[]; routeClubIds: Array<{ routeId: string; clubIds: string[] }> }
  | { status: "pending"; reasonCodes: string[] };

export interface ResolveCupParticipantsInput {
  routes: readonly ParticipantRoute[];
  /** Required to scope all_country_catalog_clubs to the competition edition's country. */
  editionCountryId?: string;
  catalogClubs: readonly CupCatalogClubIdentity[];
  qualificationFacts?: readonly CupQualificationFact[];
}

function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values)].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
}
function exactSource(route: ParticipantRoute, fact: CupQualificationFact): boolean {
  const source = route.source;
  if (source.kind === "competition_winner") return fact.sourceCompetitionId === source.sourceCompetitionId &&
    fact.sourceEditionId === source.sourceEditionId;
  if (source.kind === "league_positions" || source.kind === "phase_finishers") {
    return fact.sourceCompetitionId === source.sourceCompetitionId &&
      fact.sourceEditionId === source.sourceEditionId && fact.sourcePhaseId === source.sourcePhaseId;
  }
  return false;
}

/**
 * Resolve catalog and prior-phase participant routes without guessing selection or replacement rules.
 * Overlapping catalog divisions are aliases for the same club and are deduplicated. Duplicate
 * qualification slots remain pending because the contract has no vice/replacement policy.
 */
export function resolveCupParticipants(input: ResolveCupParticipantsInput): CupParticipantResolution {
  const reasons = new Set<string>();
  const routeIds = new Set<string>();
  for (const route of input.routes) {
    if (!route.id?.trim() || routeIds.has(route.id)) reasons.add("CUP_ROUTE_ID_INVALID_OR_DUPLICATE");
    routeIds.add(route.id);
    if (route.slots !== "all" && (!Number.isSafeInteger(route.slots) || route.slots < 1)) {
      reasons.add("CUP_ROUTE_SLOT_COUNT_INVALID");
    }
  }

  const catalog = new Map<string, CupCatalogClubIdentity>();
  for (const club of input.catalogClubs) {
    if (!club.id?.trim() || !club.countryId?.trim()) {
      reasons.add("CUP_CATALOG_CLUB_IDENTITY_INVALID");
      continue;
    }
    const existing = catalog.get(club.id);
    if (existing && existing.countryId !== club.countryId) {
      reasons.add("CUP_CATALOG_CLUB_COUNTRY_CONFLICT");
      continue;
    }
    catalog.set(club.id, { id: club.id, countryId: club.countryId,
      sourceDivisionRecordIds: uniqueSorted([...(existing?.sourceDivisionRecordIds ?? []),
        ...club.sourceDivisionRecordIds]) });
  }

  const resolvedRoutes: Array<{ route: ParticipantRoute; clubIds: string[]; catalogOverlap: boolean }> = [];
  for (const route of input.routes) {
    let clubIds: string[] = [];
    let catalogOverlap = false;
    const source = route.source;
    if (source.kind === "catalog_division") {
      catalogOverlap = true;
      clubIds = [...catalog.values()].filter(club => club.sourceDivisionRecordIds.includes(source.sourceDivisionRecordId))
        .map(club => club.id).sort();
      if (route.slots !== "all") reasons.add("CUP_CATALOG_SELECTION_PENDING");
    } else if (source.kind === "all_country_catalog_clubs") {
      catalogOverlap = true;
      if (!input.editionCountryId || input.editionCountryId !== source.countryId) {
        reasons.add("CUP_COUNTRY_SCOPE_MISMATCH");
      } else if (source.approvalRef !== "official-scope-19.1") {
        reasons.add("CUP_COUNTRY_ROUTE_NOT_APPROVED");
      } else {
        clubIds = [...catalog.values()].filter(club => club.countryId === source.countryId)
          .map(club => club.id).sort();
      }
      if (route.slots !== "all") reasons.add("CUP_COUNTRY_ROUTE_SLOT_SELECTION_PENDING");
    } else if (source.kind === "club_ids") {
      clubIds = [...source.clubIds];
      if (new Set(clubIds).size !== clubIds.length) reasons.add("CUP_DUPLICATE_CLUB_IN_ROUTE");
      if (clubIds.some(id => !catalog.has(id))) reasons.add("CUP_ROUTE_CLUB_UNKNOWN");
      if (route.slots !== "all" && route.slots !== clubIds.length) reasons.add("CUP_ROUTE_SLOT_COUNT_MISMATCH");
    } else {
      const facts = (input.qualificationFacts ?? []).filter(fact => fact.routeId === route.id && exactSource(route, fact));
      if (facts.some(fact => !catalog.has(fact.clubId))) reasons.add("CUP_QUALIFICATION_CLUB_UNKNOWN");
      const exactFacts = new Set(facts.map(fact => JSON.stringify([fact.clubId, fact.position, fact.finish,
        fact.sourceCompetitionId, fact.sourceEditionId, fact.sourcePhaseId])));
      if (exactFacts.size !== facts.length) reasons.add("CUP_DUPLICATE_QUALIFICATION_FACT");
      if (source.kind === "competition_winner") {
        const winners = facts.filter(fact => fact.finish === "winner");
        if (winners.length !== 1 || route.slots !== 1) reasons.add("CUP_COMPETITION_WINNER_PENDING");
        clubIds = winners.map(fact => fact.clubId);
      } else if (source.kind === "league_positions") {
        const positions = source.positions;
        if (new Set(positions).size !== positions.length || positions.some(position => !Number.isSafeInteger(position) || position < 1)) {
          reasons.add("CUP_LEAGUE_POSITIONS_INVALID");
        }
        clubIds = positions.flatMap(position => {
          const rows = facts.filter(fact => fact.position === position);
          if (rows.length !== 1) reasons.add("CUP_LEAGUE_POSITION_PENDING");
          return rows.map(row => row.clubId);
        });
        if (route.slots !== positions.length) reasons.add("CUP_ROUTE_SLOT_COUNT_MISMATCH");
      } else {
        // One requested slot per occurrence, one lookup per distinct placement.
        const selected = [...new Set(source.finishes)].flatMap(finish => {
          const requested = source.finishes.filter(item => item === finish).length;
          const rows = facts.filter(fact => fact.finish === finish);
          const expected = finish === "semifinalist" ? 2 : 1;
          if (requested !== expected || rows.length !== expected) reasons.add("CUP_PHASE_FINISHER_PENDING");
          return rows.map(row => row.clubId);
        });
        clubIds = selected;
        if (route.slots !== source.finishes.length || route.slots !== selected.length ||
            new Set(clubIds).size !== clubIds.length) {
          reasons.add("CUP_ROUTE_SLOT_COUNT_MISMATCH");
        }
      }
    }
    if (new Set(clubIds).size !== clubIds.length && !catalogOverlap) reasons.add("CUP_DUPLICATE_CLUB_IN_ROUTE");
    resolvedRoutes.push({ route, clubIds: uniqueSorted(clubIds), catalogOverlap });
  }

  const ownerByClub = new Map<string, { routeId: string; catalogOverlap: boolean }>();
  const entrantClubIds: string[] = [];
  for (const { route, clubIds, catalogOverlap } of resolvedRoutes) {
    for (const clubId of clubIds) {
      const prior = ownerByClub.get(clubId);
      if (!prior) {
        ownerByClub.set(clubId, { routeId: route.id, catalogOverlap });
        entrantClubIds.push(clubId);
      } else if (prior.catalogOverlap && catalogOverlap) {
        // Multiple division references can point to one canonical club identity.
        continue;
      } else {
        reasons.add("CUP_DUPLICATE_QUALIFICATION_SLOT");
      }
    }
  }
  if (entrantClubIds.length < 2) reasons.add("CUP_ENTRANTS_REQUIRED");
  if (reasons.size) return { status: "pending", reasonCodes: [...reasons].sort() };
  return { status: "resolved", entrantClubIds,
    routeClubIds: resolvedRoutes.map(({ route, clubIds }) => ({ routeId: route.id, clubIds })) };
}

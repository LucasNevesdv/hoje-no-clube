export const SPORTS_CATALOG_SCHEMA_VERSION = "futebas-sports-catalog-v1" as const;

export type ConfidenceLevel = "high" | "medium" | "low";
export type DataTaskId = `DAT-${string}` | `CON-${string}`;

export interface SourceCitation {
  url: string;
  edition: string;
  consultedAt: string;
  confidence: ConfidenceLevel;
}

export type EvidenceClaim<T> =
  | { status: "confirmed"; value: T; sources: [SourceCitation, ...SourceCitation[]] }
  | { status: "approved"; value: T; decisionRef: string; rationale: string }
  | { status: "adapted"; value: T; decisionRef: string; rationale: string }
  | { status: "pending"; ownerTask: DataTaskId; missing: string }
  | { status: "unknown"; reason: string };

export interface ConfederationRecord {
  id: string;
  name: string;
  evidence: EvidenceClaim<"real">;
}

export interface AssociationRecord {
  id: string;
  name: string;
  confederationId: EvidenceClaim<string>;
  memberCountryIds: EvidenceClaim<string[]>;
  sources: SourceCitation[];
}

export interface CountryAssociationMapping {
  countryId: string;
  associationId: EvidenceClaim<string>;
}

export type CompetitionScope = "national" | "continental" | "intercontinental";
export type CompetitionKind =
  | "league"
  | "national_cup"
  | "league_cup"
  | "super_cup"
  | "continental_main"
  | "continental_secondary"
  | "intercontinental";

export interface CompetitionRecord {
  id: string;
  name: string;
  scope: CompetitionScope;
  kind: CompetitionKind;
  countryId?: string;
  associationId: EvidenceClaim<string>;
  confederationId: EvidenceClaim<string>;
  existence: EvidenceClaim<"real" | "approved_game_adaptation">;
}

export interface PyramidLevelReference {
  countryId: string;
  pyramidLevel: number;
  /** Multiple source records may represent parallel groups at one level. */
  sourceDivisionRecordIds: string[];
}

export type ParticipantSource =
  | { kind: "catalog_division"; sourceDivisionRecordId: string }
  | {
      kind: "all_country_catalog_clubs";
      countryId: string;
      approvalRef: "official-scope-19.1";
    }
  | { kind: "club_ids"; clubIds: string[] }
  | { kind: "competition_winner"; sourceCompetitionId: string; sourceEditionId: string }
  | {
      kind: "league_positions";
      sourceCompetitionId: string;
      sourceEditionId: string;
      sourcePhaseId: string;
      positions: number[];
    }
  | {
      kind: "phase_finishers";
      sourceCompetitionId: string;
      sourceEditionId: string;
      sourcePhaseId: string;
      finishes: Array<"winner" | "finalist" | "semifinalist">;
    };

export interface ParticipantRoute {
  id: string;
  slots: number | "all";
  source: ParticipantSource;
}

export const LEAGUE_TIEBREAKERS = [
  "wins", "goal_difference", "goals_for", "away_goals", "head_to_head_points",
  "head_to_head_goal_difference", "head_to_head_goals_for", "head_to_head_away_goals",
  "red_cards", "yellow_cards", "fair_play", "playoff_match", "draw_lots", "other_configured"
] as const;
export type Tiebreaker = (typeof LEAGUE_TIEBREAKERS)[number];

export interface CompetitionGroup {
  id: string;
  name: string;
  parentGroupId?: string;
  sourceDivisionRecordIds?: string[];
  participantClubIds?: string[];
}

export interface RoundRobinFormat {
  legsPerPairing: number;
  pointsForWin: number;
  pointsForDraw: number;
  pointsForLoss: number;
  tiebreakers: Tiebreaker[];
  headToHeadPolicy?: "all_tied_clubs" | "exactly_two_clubs";
  incompleteHeadToHead?: "continue_other_tiebreakers" | "share_position_after_preceding";
  returnHomePolicy?: "reverse" | "as_published";
}

export interface KnockoutFormat {
  legsPerTie: number;
  extraTime: EvidenceClaim<boolean>;
  penalties: EvidenceClaim<boolean>;
  awayGoals: EvidenceClaim<boolean>;
}

export interface CompetitionPhase {
  id: string;
  name: string;
  format: "round_robin" | "knockout";
  groups: CompetitionGroup[];
  roundRobin?: RoundRobinFormat;
  knockout?: KnockoutFormat;
}

export type PhaseAdvancement =
  | { kind: "table_positions"; positions: number[] }
  | { kind: "group_winners"; includeRunnersUp: boolean }
  | { kind: "phase_winners" }
  | { kind: "phase_finishers"; finishes: Array<"winner" | "finalist" | "semifinalist"> };

export interface PhaseTransition {
  fromPhaseId: string;
  toPhaseId: string;
  advancingEntrants: number;
  selection: PhaseAdvancement;
}

export type QualificationSource =
  | { kind: "competition_winner"; sourceCompetitionId: string; sourceEditionId: string }
  | {
      kind: "league_positions";
      sourceCompetitionId: string;
      sourceEditionId: string;
      sourcePhaseId: string;
      positions: number[];
    }
  | {
      kind: "phase_finishers";
      sourceCompetitionId: string;
      sourceEditionId: string;
      sourcePhaseId: string;
      finishes: Array<"winner" | "finalist" | "semifinalist">;
    };

export interface QualificationSlot {
  targetCompetitionId: string;
  slots: number;
  source: QualificationSource;
}

export interface DateRange {
  startDate: string;
  endDate: string;
}

export interface TransferWindow extends DateRange {
  name: string;
}

export interface SeasonCalendar {
  kind: "annual" | "cross_year";
  startYear: number;
  endYear: number;
  officialStart: EvidenceClaim<string>;
  officialEnd: EvidenceClaim<string>;
  transferWindows: EvidenceClaim<TransferWindow[]>;
  phasePeriods: EvidenceClaim<Array<{ phaseId: string; period: DateRange }>>;
}

export interface MoneyAmount {
  currency: string;
  /** Integer minor units (for example, cents); floating point amounts are invalid. */
  minorUnits: number;
}

export interface LeagueAwards {
  paymentTiming: "edition_end";
  byFinalPosition: EvidenceClaim<Array<{ position: number; amount: MoneyAmount }>>;
}

export interface CupAwards {
  perWin: EvidenceClaim<MoneyAmount>;
  byPhaseAdvance: EvidenceClaim<Array<{ phaseId: string; amount: MoneyAmount }>>;
}

export interface DisciplinePolicy {
  yellowCardsForSuspension: 3;
  redCardSuspensionMatches: 1;
  secondYellowDismissalSuspensionMatches: 1;
  suspensionCompetitionScope: "same_competition";
  secondYellowDismissalCountsTowardAggregate: false;
  secondYellowDismissalPreservesPriorBalance: true;
  directRedPreservesPriorYellowBalance: true;
  resetYellowCountWhenThresholdReached: true;
  resetAtEditionStart: true;
  resetAtPhaseChange: false;
  approvedBy: "D01";
}

export interface SubstitutionPolicy {
  regularTimeSubstitutions: number;
  regularTimeWindows: number;
  extraTimeSubstitutions: number;
  extraTimeWindow: boolean;
}

export type MovementSelector =
  | { kind: "regular_table_places"; places: number[] }
  | { kind: "annual_aggregate_places"; places: number[] }
  | { kind: "semifinalists"; phaseId: string }
  | { kind: "configured_group_comparison"; criteria: Tiebreaker[] };

export type MovementEvidence =
  | { status: "confirmed"; sources: [SourceCitation, ...SourceCitation[]] }
  | {
      status: "approved_closed_interface_adaptation";
      decisionRef: "D03";
      closedInterface: true;
    }
  | { status: "pending"; ownerTask: DataTaskId; missing: string };

export interface PromotionRelegationRule {
  direction: "promotion" | "relegation";
  from: PyramidLevelReference;
  to: PyramidLevelReference;
  count: number;
  selector: MovementSelector;
  evidence: MovementEvidence;
}

export interface CompetitionEdition {
  id: string;
  competitionId: string;
  seasonLabel: string;
  calendar: SeasonCalendar;
  divisionLevel?: PyramidLevelReference;
  participantRoutes: ParticipantRoute[];
  format: "round_robin" | "knockout" | "mixed";
  phases: CompetitionPhase[];
  transitions: PhaseTransition[];
  qualifications: QualificationSlot[];
  promotionRelegation: PromotionRelegationRule[];
  leagueAwards?: LeagueAwards;
  cupAwards?: CupAwards;
  discipline: DisciplinePolicy;
  substitutions: EvidenceClaim<SubstitutionPolicy>;
  sources: SourceCitation[];
}

export type HistoricalFact<T> =
  | { status: "known"; value: T; sources: [SourceCitation, ...SourceCitation[]] }
  | { status: "unknown"; reason: string }
  | { status: "simulated"; value: T; saveId: string; eventId?: string };

export type HistorySubject =
  | { kind: "club"; clubId: string }
  | { kind: "player"; occurrenceId: string; personId?: string };

export interface HistoricalRecord {
  id: string;
  subject: HistorySubject;
  metric: "title" | "appearances" | "minutes" | "goals" | "assists" | "cards" | "injuries" | "other";
  seasonLabel?: string;
  competitionId?: string;
  fact: HistoricalFact<number | string | Record<string, unknown>>;
}

export interface SportsCatalogDocument {
  schemaVersion: typeof SPORTS_CATALOG_SCHEMA_VERSION;
  sourceCatalogSha256: string;
  confederations: ConfederationRecord[];
  associations: AssociationRecord[];
  countryAssociationMappings: CountryAssociationMapping[];
  competitions: CompetitionRecord[];
  editions: CompetitionEdition[];
  history: HistoricalRecord[];
}

export interface CatalogReferenceIndex {
  countries: ReadonlyMap<string, { name: string }>;
  divisions: ReadonlyMap<string, { countryId: string; pyramidLevel: number }>;
  clubs: ReadonlyMap<string, { countryId: string; divisionId: string }>;
  playerOccurrences: ReadonlySet<string>;
  personIds: ReadonlySet<string>;
  associations: ReadonlySet<string>;
  confederations: ReadonlySet<string>;
}

export interface ValidationIssue {
  path: string;
  code: string;
  message: string;
}

export interface CoverageSourceClub {
  id: string;
  name: string;
}

export interface CoverageSourceDivision {
  id: string;
  name: string;
  competitionSeason: string | number;
  pyramidLevel: number;
  sourceOrder: number;
  financeParametersStatus: string | null;
  clubs: CoverageSourceClub[];
}

export interface CoverageSourceCountry {
  id: string;
  name: string;
  sourceSeason: string | number;
  sourceFile: string;
  divisions: CoverageSourceDivision[];
}

export interface ActiveCatalogCoverageSnapshot {
  databaseName: string;
  sourceSha256: string;
  sourceFile: string;
  format: string;
  countries: CoverageSourceCountry[];
}

export interface ActiveCatalogReferenceSnapshot {
  sourceSha256: string;
  references: CatalogReferenceIndex;
}

export interface CoverageDivisionRecord {
  catalogDivisionId: string;
  name: string;
  competitionSeason: string | number;
  sourceOrder: number;
  clubCount: number;
  clubIds: string[];
  financeParametersStatus: string | null;
}

export interface CoveragePyramidLevel {
  levelId: string;
  pyramidLevel: number;
  sourceRecordRelationship: "single_source_record" | "multiple_source_records_same_level";
  competitionTopology: "not_applicable" | "requires_DAT_confirmation";
  sourceRecords: CoverageDivisionRecord[];
}

export interface CountryCompetitionCoverage {
  countryId: string;
  name: string;
  sourceSeason: string | number;
  sourceFile: string;
  associationId: null;
  associationStatus: "not_present_in_imported_catalog";
  confederationId: null;
  confederationStatus: "resolve_through_association_membership";
  pyramidLevels: CoveragePyramidLevel[];
}

export interface CatalogCoverageInventory {
  schemaVersion: "futebas-catalog-coverage-v1";
  databaseName: string;
  sourceCatalogSha256: string;
  sourceFile: string;
  format: string;
  counts: {
    countries: number;
    sourceDivisionRecords: number;
    distinctPyramidLevels: number;
    levelsWithMultipleSourceRecords: number;
    recordsAtLevelsWithMultipleSourceRecords: number;
    clubsReferenced: number;
  };
  regulatoryFieldCoverage: {
    countryAndDivisionIdentifiers: "available_in_imported_catalog";
    countrySourceSeason: "available_in_imported_catalog";
    pyramidLevelAndSourceOrder: "available_in_imported_catalog";
    sourceClubMembership: "available_in_imported_catalog";
    financeCalibration: "available_but_not_a_regulation";
    sportingAssociation: "to_be_filled_by_DAT";
    confederationByAssociationMembership: "to_be_filled_by_DAT_and_CON";
    competitionExistenceAndCategory: "partial_reference_pending_validation";
    editionDatesAndCalendar: "to_be_filled_by_DAT_or_CON";
    phasesGroupsAndTiebreakers: "to_be_filled_by_DAT_or_CON";
    promotionRelegationAndEligibility: "to_be_filled_by_DAT_or_CON";
    continentalQualification: "to_be_filled_by_CON";
    transferWindowsAndSubstitutionLimits: "to_be_filled_by_DAT_or_CON";
    prizeAmounts: "finance_calibration_pending";
  };
  regulationReference: {
    path: "docs/futebas/referencias/FUTEBAS_Regulamentos_96_Paises.md";
    status: "partial_reference_not_a_fully_validated_catalog";
  };
  countries: CountryCompetitionCoverage[];
}

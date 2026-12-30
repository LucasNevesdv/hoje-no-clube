import type { SaveContext } from "../../save-context/domain/model.js";
import type { CareerOrigin } from "../../tactics/domain/contract-dates.js";
import type { WorldPlayerMarketStatus } from "../domain/world-state-resolution.js";
export type { WorldPlayerMarketStatus } from "../domain/world-state-resolution.js";

export class WorldQueryError extends Error {
  constructor(readonly code: string) { super(code); }
}

export interface WorldRosterPlayer {
  occurrenceId: string;
  personId: string;
  name: string;
  clubId: string | null;
  ageYears: number | null;
  ageBasis: string;
  overall: number;
  primaryPosition: string;
  secondaryPositions: string[];
  attributes: unknown;
  summaryAttributes: unknown;
  overallByPosition: unknown;
  potential: unknown;
  profile: unknown;
  initialState: unknown;
  financialData: unknown;
  contractData: unknown;
  contract: { yearsRemaining: number; monthlySalaryCents: string; assignmentKind: string; remaining: import("../../tactics/domain/contract-dates.js").ContractRemaining; precontractEligible: boolean } | null;
}

export interface WorldRosterResult {
  saveId: string;
  clubId: string | null;
  worldDate: string;
  catalogVersion: string;
  worldBaseVersion: number;
  rulesVersion: number;
  players: WorldRosterPlayer[];
}

export interface WorldMatchClubData {
  readonly id: string;
  readonly name: string;
  readonly coachStyle: string | null;
  readonly coachFormation: string | null;
  readonly players: readonly WorldMatchRosterPlayer[];
}

export type WorldMatchRosterPlayer = Pick<WorldRosterPlayer, "occurrenceId" | "personId" | "name" | "clubId" | "overall" |
  "primaryPosition" | "secondaryPositions" | "attributes" | "overallByPosition" | "initialState" | "contractData"> & {
  contract: Pick<NonNullable<WorldRosterPlayer["contract"]>, "yearsRemaining" | "assignmentKind"> | null;
};

export type WorldContractMembership = Pick<WorldMatchRosterPlayer, "occurrenceId" | "personId" | "clubId" | "contractData" | "contract">;
export interface WorldContractMembershipData {
  readonly origin: CareerOrigin | null;
  readonly players: ReadonlyMap<string, WorldContractMembership>;
}

export interface WorldConsequenceSource {
  readonly initialState: unknown;
  readonly health: unknown;
  readonly discipline: readonly unknown[];
}
export interface WorldMatchPreparationData {
  readonly worldDate: string;
  readonly origin: CareerOrigin | null;
  readonly clubs: ReadonlyMap<string, WorldMatchClubData>;
  /** Internal preparation provenance, never a public roster or sporting worker input. */
  readonly consequenceSourceMap?: ReadonlyMap<string, WorldConsequenceSource>;
}

export interface WorldStandingsResult {
  saveId: string;
  divisionId: string;
  worldDate: string;
  available: boolean;
  reason: "alignment_data_missing" | "calendar_unconfigured" | null;
  missing: string[];
  tables: Array<{ editionId: string; phaseId: string; groupId: string; rows: unknown[] }>;
}

export interface WorldPage<T> {
  saveId: string;
  worldDate: string;
  catalogVersion: string;
  worldBaseVersion: number;
  rulesVersion: number;
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface WorldClubSearchFilters {
  countryId?: string;
  divisionId?: string;
  name?: string;
  page?: number;
  pageSize?: number;
}

export interface WorldPlayerSearchFilters {
  /** Internal batch lookup (not exposed by the public search route). */
  occurrenceIds?: string[];
  countryId?: string;
  clubId?: string;
  name?: string;
  position?: string;
  minimumOverall?: number;
  maximumOverall?: number;
  minimumAge?: number;
  maximumAge?: number;
  marketStatus?: WorldPlayerMarketStatus;
  page?: number;
  pageSize?: number;
}

export interface WorldClubSummary {
  id: string;
  name: string;
  countryId: string;
  countryName: string;
  divisionId: string;
  divisionName: string;
}

export interface WorldClubProfile extends WorldClubSummary {
  saveId: string;
  worldDate: string;
  catalogVersion: string;
  coach: {
    name: string;
    overall: number;
    stars: number;
    preferredStyle: string;
    preferredFormation: string;
    attributes: unknown;
  } | null;
  stadium: {
    name: string;
    estimatedCapacity: number;
    comfort: number | null;
    estimatedBaseOccupancy: number | null;
  } | null;
}

export interface WorldPlayerSummary {
  occurrenceId: string;
  personId: string;
  name: string;
  club: { id: string; name: string; countryId: string; countryName: string; divisionId: string; divisionName: string } | null;
  ageYears: number | null;
  ageBasis: string;
  primaryPosition: string;
  overall: number;
  marketStatus: WorldPlayerMarketStatus;
  contract: WorldPlayerContract | null;
}

export interface WorldPlayerContract {
  clubId: string;
  yearsRemaining: number;
  monthlySalaryCents: string;
  assignmentKind: string;
  remaining: import("../../tactics/domain/contract-dates.js").ContractRemaining;
  precontractEligible: boolean;
}

export interface WorldPotentialEstimate {
  status: "known" | "unknown";
  minimum: number | null;
  maximum: number | null;
  dynamic: boolean | null;
  confidence: number | null;
  reason?: string;
}

export interface WorldPlayerHistoryFact {
  status: "unknown";
  reason: string;
}

export interface WorldPlayerProfile extends WorldPlayerSummary {
  saveId: string;
  worldDate: string;
  catalogVersion: string;
  worldBaseVersion: number;
  rulesVersion: number;
  secondaryPositions: string[];
  attributes: unknown;
  summaryAttributes: unknown;
  overallByPosition: unknown;
  potential: WorldPotentialEstimate;
  history: { preCareer: WorldPlayerHistoryFact; career: WorldPlayerHistoryFact };
}

export interface WorldStateReader {
  getRoster(context: SaveContext, clubId: string | null): Promise<WorldRosterResult>;
  getFreeAgents(context: SaveContext): Promise<WorldRosterResult>;
  getStandings(context: SaveContext, divisionId: string): Promise<WorldStandingsResult>;
  searchClubs(context: SaveContext, filters: WorldClubSearchFilters): Promise<WorldPage<WorldClubSummary>>;
  getClubProfile(context: SaveContext, clubId: string): Promise<WorldClubProfile>;
  searchPlayers(context: SaveContext, filters: WorldPlayerSearchFilters): Promise<WorldPage<WorldPlayerSummary>>;
  getPlayerProfile(context: SaveContext, occurrenceId: string): Promise<WorldPlayerProfile>;
}

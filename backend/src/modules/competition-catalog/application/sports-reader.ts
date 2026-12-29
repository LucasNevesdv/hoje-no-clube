import type { SaveContext } from "../../save-context/domain/model.js";
import type { CompetitionScope } from "../domain/model.js";

export class SportsQueryError extends Error {
  constructor(readonly code: "save_not_found" | "career_world_not_ready" | "career_world_reference_mismatch" |
    "career_calendar_processing" | "sports_snapshot_changed" | "sports_edition_not_found" |
    "sports_match_not_found" | "invalid_sports_filter") {
    super(code);
  }
}

export interface SportsContext {
  saveId: string;
  worldDate: string;
  saveRevision: string;
  calendarRevision: number;
  catalogVersion: string;
  snapshot: string;
  club: { id: string; name: string };
}

export interface SportsClub {
  id: string;
  name: string | null;
}

export type SportsStatus = "confirmed" | "today" | "upcoming" | "overdue" | "postponed" | "awaiting-opponent";
export type SportsVenue = "home" | "away" | "neutral";
export type SportsStateFilter = SportsStatus | "rescheduled";

export interface SportsScore {
  homeGoals: number;
  awayGoals: number;
}

export interface SportsMatch {
  id: string;
  editionId: string;
  competitionId: string;
  competitionName: string;
  phaseId: string;
  phaseName: string | null;
  groupId: string | null;
  round: number | null;
  leg: number | null;
  legKind?: "single" | "first" | "second" | null;
  date: string | null;
  previousDate: string | null;
  reason: string | null;
  status: SportsStatus;
  rescheduled: boolean;
  venue: SportsVenue | null;
  home: SportsClub | null;
  away: SportsClub | null;
  result: (SportsScore & { penalties?: SportsScore; extraTime?: SportsScore }) | null;
}

export interface SportsStanding {
  position: number | null;
  club: SportsClub;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

export interface SportsTable {
  phaseId: string;
  groupId: string;
  groupName: string | null;
  rows: SportsStanding[];
}

export interface SportsTie {
  matches: SportsMatch[];
  aggregate: { first: SportsClub; second: SportsClub; firstGoals: number; secondGoals: number } | null;
  winner: SportsClub | null;
  pending: boolean;
}

export type CompetitionAvailability = "available" | "partial" | "calendar_unconfigured" | "alignment_data_missing";
export interface SportsCompetition {
  competitionId: string;
  editionId: string | null;
  name: string;
  editionName: string | null;
  scope: CompetitionScope | null;
  countryId: string | null;
  region: string | null;
  kind: "league" | "cup" | null;
  availability: CompetitionAvailability;
}

export interface SportsPhase {
  id: string;
  name: string | null;
  kind: "round_robin" | "knockout" | null;
  groups: { id: string; name: string | null }[];
  rounds: number[];
  waitingFor: string[];
  advancesTo: { phaseId: string; entrants: number }[];
}

interface PageQuery {
  page?: number;
  pageSize?: number;
  snapshot?: string;
}

export interface CalendarQuery extends PageQuery {
  year?: number;
  month?: number;
  clubId?: string;
  state?: SportsStateFilter;
  venue?: SportsVenue;
  editionId?: string;
  competitionId?: string;
  pendingPage?: number;
}

export interface CompetitionsQuery extends PageQuery {
  scope?: CompetitionScope;
  countryId?: string;
  region?: string;
  q?: string;
}

export interface EditionQuery extends PageQuery {
  phaseId?: string;
  groupId?: string;
  round?: number;
  pendingPage?: number;
}

export interface SportsPage<T> {
  context: SportsContext;
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface MatchPage extends SportsPage<SportsMatch> {
  pending: SportsMatch[];
  pendingTotal: number;
  pendingPage: number;
}

export interface CalendarResponse extends MatchPage {
  competitions: { id: string; name: string }[];
}

export interface CompetitionsResponse extends SportsPage<SportsCompetition> {
  countries: { id: string; name: string }[];
  regions: string[];
}

export interface EditionResponse extends MatchPage {
  relatedEditions: SportsCompetition[];
  competition: SportsCompetition;
  phases: SportsPhase[];
  selectedPhaseId: string | null;
  tables: SportsTable[];
  ties: SportsTie[];
}

export interface MatchResponse {
  context: SportsContext;
  competition: SportsCompetition;
  match: SportsMatch;
  tie: SportsTie | null;
}

export type SportsPreview =
  | { kind: "table"; competition: SportsCompetition; phaseId: string; groupId: string; rows: SportsStanding[] }
  | { kind: "tie"; competition: SportsCompetition; match: SportsMatch }
  | { kind: "unavailable" };

export interface SportsSummary {
  context: SportsContext;
  club: SportsClub;
  nextMatch: SportsMatch | null;
  overdueMatch: SportsMatch | null;
  pendingMatch: SportsMatch | null;
  preview: SportsPreview;
}

export interface SportsReader {
  summary(scope: SaveContext): Promise<SportsSummary>;
  calendar(scope: SaveContext, query: CalendarQuery): Promise<CalendarResponse>;
  competitions(scope: SaveContext, query: CompetitionsQuery): Promise<CompetitionsResponse>;
  edition(scope: SaveContext, editionId: string, query: EditionQuery): Promise<EditionResponse>;
  match(scope: SaveContext, editionId: string, matchId: string, snapshot?: string): Promise<MatchResponse>;
}

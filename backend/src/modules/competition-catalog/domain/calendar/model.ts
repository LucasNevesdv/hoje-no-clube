import type { SaveContext } from "../../../save-context/domain/model.js";
import type { DateRange } from "../model.js";

export interface CalendarMatchRef {
  editionId: string;
  matchId: string;
}

export interface CalendarDependency extends CalendarMatchRef {
  required: "scheduled" | "confirmed";
  /** Days between the prerequisite and its successor. Omission requires the following day or later. */
  minDays?: number;
}

export interface CalendarScore {
  homeGoals: number;
  awayGoals: number;
}

export interface CalendarResult extends CalendarScore {
  extraTime?: CalendarScore;
  penalties?: CalendarScore;
}

export interface CalendarFixture extends CalendarMatchRef {
  competitionId: string;
  phaseId: string;
  rulesVersion?: string;
  groupId?: string;
  round: number;
  leg: number | null;
  homeClubId: string;
  awayClubId: string;
  venueId: string | null;
  /** The intersection of the approved competition and phase windows, when known. */
  window: DateRange | null;
  /** Effective lower bound established when a predecessor phase opened this phase. */
  notBefore?: string;
  candidateDates?: readonly string[];
  /** Original date reported by the sporting source. A calendar decision never rewrites it. */
  plannedDate: string | null;
  effectiveDate?: string | null;
  status: "scheduled" | "confirmed" | "postponed" | "unconfirmed";
  fixed?: boolean;
  result?: CalendarResult | null;
  dependencies?: readonly CalendarDependency[];
}

export interface CalendarVenue {
  id: string;
  /** A linked physical resource. Never derive this from the display name. */
  physicalId: string | null;
}

export interface CalendarBlock extends DateRange {
  kind: "club" | "venue";
  /** For a venue block this identifies the physical resource. */
  resourceId: string;
  source: string;
}

export interface CalendarPolicy {
  version: string;
  source: string;
  /** Number of complete civil days free between two games of a club. */
  restDays: number | null;
  /** Larger values have priority. An entry of zero is an explicit priority. */
  priorities?: Readonly<Record<string, number>>;
  allowPartial: boolean;
  /** Bound on date exploration and search decisions per connected component. */
  searchBudget: number;
}

export interface CalendarWaitingPhase {
  editionId: string;
  phaseId: string;
  predecessorPhaseIds: readonly string[];
}

export interface CalendarInput {
  scope: SaveContext;
  catalogVersion: string;
  worldDate: string;
  policy: CalendarPolicy;
  fixtures: readonly CalendarFixture[];
  venues: readonly CalendarVenue[];
  blocks?: readonly CalendarBlock[];
  waitingPhases?: readonly CalendarWaitingPhase[];
}

export type CalendarDiagnosticCode =
  | "FIXED_CONFLICT"
  | "NO_VALID_DATE"
  | "MISSING_PRIORITY"
  | "PRIORITY_CONFLICT"
  | "SEARCH_BUDGET"
  | "MISSING_VENUE"
  | "MISSING_REST_POLICY"
  | "INVALID_INPUT"
  | "DEPENDENCY_CYCLE"
  | "DEPENDENCY_PENDING"
  | "POSTPONED";

export interface CalendarDiagnostic {
  code: CalendarDiagnosticCode;
  matchKeys: string[];
  resources: string[];
  period: DateRange | null;
  policyVersion: string;
  detail: string;
}

export interface CalendarAppointment {
  fixture: CalendarFixture;
  date: string;
  physicalVenueId: string | null;
  /** Kept from the prior publication when a new version of its component could not be validated. */
  retained?: boolean;
  retainedFrom?: { catalogVersion: string; policyVersion: string; policySource: string };
}

export interface CalendarPending {
  fixture: CalendarFixture;
  diagnostic: CalendarDiagnostic;
}

export interface CalendarPlan {
  scope: SaveContext;
  catalogVersion: string;
  worldDate: string;
  policyVersion: string;
  policySource: string;
  scheduled: CalendarAppointment[];
  pending: CalendarPending[];
  waitingPhases: CalendarWaitingPhase[];
  diagnostics: CalendarDiagnostic[];
  publishable: boolean;
}

export function calendarMatchKey(ref: CalendarMatchRef): string {
  return JSON.stringify([ref.editionId, ref.matchId]);
}

export function compareCalendarId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

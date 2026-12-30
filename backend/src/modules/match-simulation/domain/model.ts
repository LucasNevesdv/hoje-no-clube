import type { CalendarResult } from "../../competition-catalog/domain/calendar/model.js";
import type { CupLegScore, CupMatchDecision, CupScore } from "../../competition-catalog/domain/cup/tie-resolution.js";
import type { KnockoutFormat } from "../../competition-catalog/domain/model.js";
import type { Position, TacticalChoice } from "../../tactics/domain/lineup.js";

export const LEGACY_MATCH_VERSION = 1;
export const MATCH_ENGINE_VERSION = 4;
export const MATCH_PARAMETERS_VERSION = 4;

export function supportedMatchVersions(engineVersion: unknown, parametersVersion: unknown): boolean {
  return (engineVersion === LEGACY_MATCH_VERSION && parametersVersion === LEGACY_MATCH_VERSION) ||
    (engineVersion === 2 && parametersVersion === 2) ||
    (engineVersion === 3 && parametersVersion === 3) ||
    (engineVersion === MATCH_ENGINE_VERSION && parametersVersion === MATCH_PARAMETERS_VERSION);
}

export type Side = "home" | "away";
export type Zone = "left" | "center" | "right";

export type MatchRules =
  | { readonly kind: "league" }
  | { readonly kind: "cup-single" | "cup-first-leg"; readonly format: KnockoutFormat }
  | {
    readonly kind: "cup-second-leg";
    readonly format: KnockoutFormat;
    readonly firstLeg: CupLegScore;
    readonly awayGoalsAfterExtraTime?: boolean;
  };

export interface MatchFixture {
  readonly matchId: string;
  readonly competitionId: string;
  readonly editionId: string;
  readonly phaseId: string;
  readonly date: string;
  readonly homeClubId: string;
  readonly awayClubId: string;
  readonly venue: "home" | "neutral";
  readonly rules: MatchRules;
}

export interface MatchPlayer {
  readonly occurrenceId: string;
  readonly personId?: string;
  readonly health?: import("../../player-health/domain/model.js").HealthState;
  /** Provenance of the frozen condition; a neutral migration baseline is not an observed UI value. */
  readonly healthSource?: "persisted" | "legacy_condition" | "estimated_neutral";
  readonly clubId: string;
  readonly name?: string;
  readonly overall: number;
  readonly primaryPosition: string;
  readonly secondaryPositions: readonly string[];
  readonly attributes: Readonly<Record<string, number | null>>;
  readonly overallByPosition?: Readonly<Partial<Record<Position, number | null>>>;
  readonly eligible: boolean;
}

export interface MatchSlot {
  readonly occurrenceId: string | null;
  readonly position: Position;
  readonly x: number;
  readonly y: number;
  readonly roleId?: string;
}

export interface MatchTeam {
  readonly clubId: string;
  readonly name?: string;
  readonly formation: string;
  readonly tactic: Readonly<TacticalChoice>;
  readonly coachStyle?: string | null;
  readonly starters: readonly MatchSlot[];
  readonly reserves: readonly string[];
  readonly players: readonly MatchPlayer[];
}

export type FieldChange = {
  readonly minute: number;
  readonly side: Side;
  readonly outOccurrenceId: string;
} & (
  | { readonly reason: "injected_removal"; readonly inOccurrenceId?: never }
  | { readonly reason: "injected_substitution"; readonly inOccurrenceId: string }
);

export interface MatchInput {
  readonly engineVersion: typeof LEGACY_MATCH_VERSION | 2 | 3 | typeof MATCH_ENGINE_VERSION;
  readonly parametersVersion: typeof LEGACY_MATCH_VERSION | 2 | 3 | typeof MATCH_PARAMETERS_VERSION;
  readonly attemptId: string;
  readonly fixture: MatchFixture;
  readonly home: MatchTeam;
  readonly away: MatchTeam;
  readonly changes?: readonly FieldChange[];
}

export type Period = "first_half" | "second_half" | "extra_first_half" | "extra_second_half" | "shootout";

export type PossessionSource = "restart" | "retained" | "recovered";
export type ShotOutcome = "off_target" | "saved" | "goal";

export type EventDetail =
  | { type: "foul"; side: Side; playerId: string; victimId: string; cause: "late_challenge" }
  | { type: "card"; side: Side; playerId: string; card: "yellow" | "second_yellow" | "red"; causeSequence: number }
  | { type: "injury"; side: Side; playerId: string; injury: import("../../player-health/domain/model.js").PlayerInjury }
  | { type: "player_removed"; side: Side; playerId: string; reason: "injury" | "second_yellow" | "red" }
  | { type: "period_start" | "period_end" }
  | ({ type: "field_change" } & Omit<FieldChange, "minute">)
  | { type: "keeper_reassigned"; side: Side; playerId: string }
  | { type: "possession"; side: Side; seconds: number; source: PossessionSource }
  | { type: "progression"; side: Side; passerId: string; receiverId: string; zone: Zone }
  | { type: "turnover"; side: Side; playerId: string; recoveredById: string }
  | { type: "chance"; side: Side; playerId: string; quality: number }
  | {
    type: "shot"; side: Side; playerId: string; keeperId: string | null;
    outcome: ShotOutcome; assistId: string | null; chanceSequence: number;
  }
  | { type: "penalty"; side: Side; playerId: string; keeperId: string | null; outcome: ShotOutcome };

export type MatchEvent = Readonly<EventDetail & {
  sequence: number;
  minute: number;
  second: number;
  period: Period;
}>;

export interface TeamStatistics {
  possessionSeconds: number;
  chances: number;
  shots: number;
  shotsOnTarget: number;
  saves: number;
  goals: number;
  playerGoals: Record<string, number>;
  playerAssists: Record<string, number>;
}

export interface PossessionDiagnostic {
  readonly side: Side;
  readonly minute: number;
  readonly sequence: number;
  readonly scoreBefore: Readonly<CupScore>;
  readonly activePlayers: number;
  readonly oppositionPlayers: number;
  readonly effectiveAttack: number;
  readonly oppositionExposure: number;
  readonly homePossessionProbability: number | null;
  readonly progressionProbability: number;
  readonly chanceProbability: number | null;
  readonly shotProbability: number | null;
  readonly onTargetProbability: number | null;
  readonly goalOnTargetProbability: number | null;
  readonly coachAlignment: "aligned" | "different_choice" | "unknown";
  /** Probabilities before clipping; null denotes an unplayed or forced stage. */
  readonly preClipping?: Readonly<Record<"possession" | "progression" | "chance" | "shot" | "onTarget" | "goal", number | null>>;
}

export interface MatchScoreSummary {
  readonly regulation: Readonly<CupScore>;
  readonly extraTime?: Readonly<CupScore>;
  readonly penalties?: Readonly<CupScore>;
  readonly decision?: Readonly<CupMatchDecision>;
}

export interface MatchTimeline extends MatchScoreSummary {
  readonly events: readonly MatchEvent[];
  readonly diagnostics?: readonly PossessionDiagnostic[];
  readonly physicalEffects?: readonly MatchPhysicalEffect[];
}

export interface MatchPhysicalEffect {
  readonly side: Side;
  readonly occurrenceId: string;
  readonly personId: string;
  /** Exact active exposure, excluding the shootout. Period-end closes its 60 seconds. */
  readonly participationSeconds: number;
  /** Completed exposure minutes, floor of elapsed time; minute 1/second 0 is kickoff (0).
   * Period-end includes its final minute. Shootout adds no exposure. */
  readonly minutes: number;
  readonly exposure: import("../../player-health/domain/model.js").PhysicalExposure;
  readonly injury?: import("../../player-health/domain/model.js").PlayerInjury;
}

export interface MatchResult extends MatchTimeline {
  readonly statistics: Readonly<Record<Side, TeamStatistics>>;
}

export interface MatchAggregateCard {
  readonly side: Side;
  readonly playerId: string;
  readonly card: "yellow" | "second_yellow" | "red";
  readonly minute?: number;
  readonly sequence?: number;
}

export interface MatchAggregateInjury {
  readonly side: Side;
  readonly playerId: string;
  readonly minute?: number;
  readonly injury?: import("../../player-health/domain/model.js").PlayerInjury;
}

export interface MatchAggregate extends MatchScoreSummary {
  /** Goals during regulation and extra time, by player occurrence and side. */
  readonly scorers: Readonly<Record<Side, Readonly<Record<string, number>>>>;
  readonly cards: readonly MatchAggregateCard[];
  readonly injuries: readonly MatchAggregateInjury[];
  readonly physicalEffects?: readonly MatchPhysicalEffect[];
}

export function toCalendarResult(result: MatchScoreSummary): CalendarResult {
  return {
    ...result.regulation,
    ...(result.extraTime && { extraTime: { ...result.extraTime } }),
    ...(result.penalties && { penalties: { ...result.penalties } })
  };
}

export class MatchSimulationError extends Error {
  constructor(readonly code: string, message: string, readonly details?: unknown) {
    super(message);
    this.name = "MatchSimulationError";
  }
}

export function opposite(side: Side): Side {
  return side === "home" ? "away" : "home";
}

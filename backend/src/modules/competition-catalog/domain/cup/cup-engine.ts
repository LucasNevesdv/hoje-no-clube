import type { CompetitionPhase } from "../model.js";
import { isDateOnly } from "../validate.js";
import {
  createCupBracket, type CupBracketDraw, type CupDrawSource, type CupScope
} from "./bracket.js";
import { resolveSingleMatch, resolveTwoLegTie, type CupLegScore, type CupScore } from "./tie-resolution.js";
import type { CupParticipantResolution } from "./participants.js";

export interface CupMatch extends CupScope {
  id: string;
  phaseId: string;
  tieId: string;
  round: number;
  position: number;
  leg: number;
  homeClubId: string;
  awayClubId: string;
  status: "scheduled" | "confirmed";
  /** Planned schedule is independent from the actual date in the result receipt. */
  plannedDate: string | null;
  effectiveDate: string | null;
  result: CupScore | null;
}

export interface CupMatchResult extends CupScope {
  id: string;
  phaseId: string;
  tieId: string;
  matchId: string;
  leg: number;
  homeClubId: string;
  awayClubId: string;
  /** The actual played date. It does not overwrite the planned fixture date. */
  date: string;
  regulation: CupScore;
  extraTime?: CupScore;
  penalties?: CupScore;
}

export interface CupFixtureScheduleRequest extends CupScope {
  phaseId: string;
  round: number;
  position: number;
  leg: number;
  homeClubId: string;
  awayClubId: string;
}

export type CupFixtureSchedule = (request: CupFixtureScheduleRequest) => string | null;

export interface CupPublishedFixtureSchedule {
  round: number;
  position: number;
  leg: number;
  homeClubId: string;
  awayClubId: string;
  plannedDate: string | null;
}

interface CupBaseEvent extends CupScope {
  id: string;
  phaseId: string;
  effectiveDate: string | null;
}

export type CupEvent =
  | (CupBaseEvent & { type: "cup.bracket-drawn"; seed: string; slots: Array<string | null> })
  | (CupBaseEvent & { type: "cup.bye-advanced"; clubId: string; round: number })
  | (CupBaseEvent & { type: "cup.match-result-confirmed"; matchId: string; tieId: string; leg: number;
      regulation: CupScore; extraTime: CupScore | null; penalties: CupScore | null })
  | (CupBaseEvent & { type: "cup.match-won"; matchId: string; tieId: string; leg: number; winnerClubId: string;
      reason: "regulation" | "extra_time" })
  | (CupBaseEvent & { type: "cup.tie-resolved"; tieId: string; winnerClubId: string; loserClubId: string;
      reason: "regulation" | "aggregate" | "away_goals" | "extra_time" | "penalties" })
  | (CupBaseEvent & { type: "cup.round-advanced"; round: number; advancingClubIds: string[] })
  | (CupBaseEvent & { type: "cup.edition-completed"; championClubId: string; finalTieId: string });

export interface CupEngineConfig {
  scope: CupScope;
  phase: CompetitionPhase;
  entrantClubIds?: readonly string[];
  /** Use output from resolveCupParticipants for catalog-backed competition routes. */
  participants?: CupParticipantResolution;
  knownClubIds: ReadonlySet<string>;
  seed: string;
  drawSource?: CupDrawSource;
  publishedDraw?: CupBracketDraw;
  /** Two-leg fixtures require a catalogued policy; this engine does not guess the return host. */
  returnLegHomePolicy?: "reverse";
  fixtureSchedule?: CupFixtureSchedule;
  /** Previously materialized planned dates win over a provider that may have changed on replay. */
  publishedFixtureSchedule?: readonly CupPublishedFixtureSchedule[];
  /** When enabled, away-goal treatment after extra time must be supplied explicitly. */
  awayGoalsAfterExtraTime?: boolean;
  /** Composite orchestration emits one edition title after all terminal phases finish. */
  emitEditionCompletion?: boolean;
  /** Lower bound inherited from completed predecessor phases. */
  minimumResultDate?: string | null;
}

interface MatchState { match: CupMatch; result?: CupMatchResult }
interface TieState {
  id: string;
  position: number;
  entrants: [string, string];
  matches: MatchState[];
  winnerClubId?: string;
  decisionReason?: "regulation" | "aggregate" | "away_goals" | "extra_time" | "penalties";
  effectiveDate?: string;
}
interface RoundState {
  number: number;
  positions: number;
  minimumDate: string | null;
  ties: Map<number, TieState>;
  byes: Map<number, string>;
  advancingClubIds?: string[];
  effectiveDate?: string;
}

const requireId: (value: unknown) => asserts value is string = value => {
  if (typeof value !== "string" || !value.trim()) throw new Error("CUP_ID_REQUIRED");
};
const sameValue = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
const compareId = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
const fixtureScheduleKey = (fixture: Pick<CupPublishedFixtureSchedule,
  "round" | "position" | "leg" | "homeClubId" | "awayClubId">) => JSON.stringify([
  fixture.round, fixture.position, fixture.leg, fixture.homeClubId, fixture.awayClubId
]);

function sameScore(left: unknown, right: unknown): boolean {
  if (left === undefined || right === undefined) return left === right;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  const a = left as CupScore;
  const b = right as CupScore;
  return a.homeGoals === b.homeGoals && a.awayGoals === b.awayGoals;
}

/** Compare only receipt fields that affect scope, fixture identity, played date, or decision. */
export function sameCupMatchResult(left: CupMatchResult, right: CupMatchResult): boolean {
  const scalarFields: Array<keyof CupMatchResult> = ["id", "accountId", "saveId", "competitionId", "editionId",
    "rulesVersion", "phaseId", "tieId", "matchId", "leg", "homeClubId", "awayClubId", "date"];
  return scalarFields.every(field => left[field] === right[field]) &&
    sameScore(left.regulation, right.regulation) && sameScore(left.extraTime, right.extraTime) &&
    sameScore(left.penalties, right.penalties);
}

function eventId(type: CupEvent["type"], scope: CupScope, phaseId: string, drawIdentity: string,
  ...parts: unknown[]): string {
  return JSON.stringify(["cup-event", scope.accountId, scope.saveId, scope.rulesVersion,
    scope.competitionId, scope.editionId, phaseId, drawIdentity, type, ...parts]);
}
function matchId(scope: CupScope, phaseId: string, drawIdentity: string, round: number, position: number, leg: number): string {
  return JSON.stringify(["cup-match", scope.accountId, scope.saveId, scope.rulesVersion,
    scope.competitionId, scope.editionId, phaseId, drawIdentity, round, position, leg]);
}
function tieId(scope: CupScope, phaseId: string, drawIdentity: string, round: number, position: number): string {
  return JSON.stringify(["cup-tie", scope.accountId, scope.saveId, scope.rulesVersion,
    scope.competitionId, scope.editionId, phaseId, drawIdentity, round, position]);
}
function validScore(value: unknown): value is CupScore {
  if (!value || typeof value !== "object") return false;
  const score = value as CupScore;
  return Number.isSafeInteger(score.homeGoals) && score.homeGoals >= 0 &&
    Number.isSafeInteger(score.awayGoals) && score.awayGoals >= 0;
}
function dateOrNull(value: unknown): string | null {
  if (value === null) return null;
  if (!isDateOnly(value)) throw new Error("CUP_INVALID_SCHEDULE_DATE");
  return value;
}
function latestDate(dates: readonly string[]): string | undefined {
  return [...dates].sort(compareId).at(-1);
}

export class CupEngine {
  private readonly scope: CupScope;
  private readonly phase: CompetitionPhase;
  private readonly receipts = new Map<string, CupMatchResult>();
  private readonly resultsByMatch = new Map<string, CupMatchResult>();
  private readonly emittedEvents = new Map<string, CupEvent>();
  private readonly rounds: RoundState[] = [];
  private readonly draws: CupBracketDraw[] = [];
  private readonly publishedSchedules = new Map<string, CupPublishedFixtureSchedule>();
  private drawIdentity = "";
  private readonly schedule?: CupFixtureSchedule;
  private readonly awayGoalsAfterExtraTime?: boolean;
  private readonly emitEditionCompletion: boolean;
  private championClubId: string | null = null;

  constructor(config: CupEngineConfig) {
    this.scope = { ...config.scope };
    this.phase = structuredClone(config.phase);
    this.schedule = config.fixtureSchedule;
    this.awayGoalsAfterExtraTime = config.awayGoalsAfterExtraTime;
    this.emitEditionCompletion = config.emitEditionCompletion ?? true;
    for (const value of [this.scope.accountId, this.scope.saveId, this.scope.competitionId,
      this.scope.editionId, this.scope.rulesVersion, this.phase.id]) requireId(value);
    if (this.phase.format !== "knockout" || !this.phase.knockout) throw new Error("CUP_KNOCKOUT_PHASE_REQUIRED");
    if (config.minimumResultDate !== undefined && config.minimumResultDate !== null && !isDateOnly(config.minimumResultDate)) {
      throw new Error("CUP_INVALID_MINIMUM_DATE");
    }
    if (this.phase.knockout.legsPerTie === 2 && config.returnLegHomePolicy !== "reverse") {
      throw new Error("CUP_RETURN_LEG_POLICY_PENDING");
    }
    for (const schedule of config.publishedFixtureSchedule ?? []) {
      if (!Number.isSafeInteger(schedule.round) || schedule.round < 1 ||
          !Number.isSafeInteger(schedule.position) || schedule.position < 0 ||
          !Number.isSafeInteger(schedule.leg) || schedule.leg < 1 ||
          typeof schedule.homeClubId !== "string" || !schedule.homeClubId.trim() ||
          typeof schedule.awayClubId !== "string" || !schedule.awayClubId.trim() ||
          schedule.homeClubId === schedule.awayClubId ||
          (schedule.plannedDate !== null && !isDateOnly(schedule.plannedDate))) {
        throw new Error("CUP_INVALID_PUBLISHED_SCHEDULE");
      }
      const key = fixtureScheduleKey(schedule);
      if (this.publishedSchedules.has(key)) throw new Error("CUP_DUPLICATE_PUBLISHED_SCHEDULE");
      this.publishedSchedules.set(key, structuredClone(schedule));
    }
    if (config.participants?.status === "pending") {
      throw new Error(`CUP_PARTICIPANTS_PENDING:${config.participants.reasonCodes.join(",")}`);
    }
    const routedEntrants = config.participants?.status === "resolved"
      ? config.participants.entrantClubIds : undefined;
    if (routedEntrants && config.entrantClubIds && !sameValue(routedEntrants, config.entrantClubIds)) {
      throw new Error("CUP_PARTICIPANT_INPUT_CONFLICT");
    }
    const entrantClubIds = routedEntrants ?? config.entrantClubIds;
    if (!entrantClubIds) throw new Error("CUP_PARTICIPANTS_REQUIRED");
    const bracket = createCupBracket({ scope: this.scope, phase: this.phase,
      entrantClubIds, knownClubIds: config.knownClubIds,
      seed: config.seed, drawSource: config.drawSource, publishedDraw: config.publishedDraw });
    this.drawIdentity = JSON.stringify([bracket.draw.seed, bracket.draw.slots]);
    this.draws.push(structuredClone(bracket.draw));
    this.emit({ ...this.eventBase("cup.bracket-drawn", this.phase.id, null, bracket.draw.seed),
      type: "cup.bracket-drawn", seed: bracket.draw.seed, slots: [...bracket.draw.slots] });

    const positions = bracket.draw.slots.length / 2;
    const ties = new Map<number, TieState>();
    const byes = new Map<number, string>();
    for (let position = 0; position < positions; position++) {
      const home = bracket.draw.slots[position * 2]!;
      const away = bracket.draw.slots[position * 2 + 1]!;
      if (home === null || away === null) {
        const clubId = home ?? away;
        if (clubId === null) throw new Error("CUP_DOUBLE_BYE");
        byes.set(position, clubId);
        this.emit({ ...this.eventBase("cup.bye-advanced", this.phase.id, null, 1, position, clubId),
          type: "cup.bye-advanced", clubId, round: 1 });
        continue;
      }
      ties.set(position, this.makeTie(1, position, [home, away], config.minimumResultDate ?? null));
    }
    this.rounds.push({ number: 1, positions, minimumDate: config.minimumResultDate ?? null, ties, byes });
  }

  private eventBase(type: CupEvent["type"], phaseId: string, effectiveDate: string | null, ...parts: unknown[]) {
    return { ...this.scope, id: eventId(type, this.scope, phaseId, this.drawIdentity, ...parts), phaseId, effectiveDate };
  }
  private emit(event: CupEvent): void {
    if (!this.emittedEvents.has(event.id)) this.emittedEvents.set(event.id, structuredClone(event));
  }
  private makeTie(round: number, position: number, entrants: [string, string], minimumDate: string | null): TieState {
    const id = tieId(this.scope, this.phase.id, this.drawIdentity, round, position);
    const legCount = this.phase.knockout!.legsPerTie;
    const matches: MatchState[] = [];
    for (let leg = 1; leg <= legCount; leg++) {
      const homeClubId = leg === 2 ? entrants[1] : entrants[0];
      const awayClubId = leg === 2 ? entrants[0] : entrants[1];
      const request: CupFixtureScheduleRequest = { ...this.scope, phaseId: this.phase.id,
        round, position, leg, homeClubId, awayClubId };
      const publishedKey = fixtureScheduleKey({ round, position, leg, homeClubId, awayClubId });
      const published = this.publishedSchedules.get(publishedKey);
      const plannedDate = published ? published.plannedDate : dateOrNull(this.schedule?.(request) ?? null);
      if (plannedDate && minimumDate && plannedDate < minimumDate) {
        throw new Error("CUP_SCHEDULE_BEFORE_PHASE_MINIMUM_DATE");
      }
      const fixtureId = matchId(this.scope, this.phase.id, this.drawIdentity, round, position, leg);
      matches.push({ match: { ...this.scope, id: fixtureId, phaseId: this.phase.id, tieId: id,
        round, position, leg, homeClubId, awayClubId, status: "scheduled", plannedDate,
        effectiveDate: null, result: null } });
    }
    return { id, position, entrants, matches };
  }

  bracketDraws(): CupBracketDraw[] { return structuredClone(this.draws); }
  currentMatches(): CupMatch[] {
    const current = this.rounds.at(-1);
    if (!current) return [];
    const matches: CupMatch[] = [];
    for (const tie of current.ties.values()) {
      const pending = tie.matches.find(state => !state.result);
      if (pending) matches.push(structuredClone(pending.match));
    }
    return matches.sort((a, b) => a.position - b.position || a.leg - b.leg);
  }
  matches(): CupMatch[] {
    return structuredClone(this.rounds.flatMap(round => [...round.ties.values()]
      .flatMap(tie => tie.matches.map(state => state.match))));
  }
  /** Date floors used by result validation, including rounds with no planned dates yet. */
  calendarMinimumDates(): Array<{ round: number; date: string }> {
    return this.rounds.flatMap(round => round.minimumDate ? [{ round: round.number, date: round.minimumDate }] : []);
  }
  events(): CupEvent[] { return structuredClone([...this.emittedEvents.values()]); }
  champion(): string | null { return this.championClubId; }
  finishers(): { winnerClubIds: string[]; finalistClubIds: string[]; semifinalistClubIds: string[] } {
    if (!this.championClubId) return { winnerClubIds: [], finalistClubIds: [], semifinalistClubIds: [] };
    const finalRound = this.rounds.at(-1)!;
    const finalTie = [...finalRound.ties.values()][0]!;
    const finalistClubId = finalTie.entrants.find(clubId => clubId !== this.championClubId);
    if (!finalistClubId) throw new Error("CUP_FINAL_STATE_INVALID");
    const semifinalistClubIds = this.rounds.length < 2 ? [] : [...this.rounds.at(-2)!.ties.values()]
      .flatMap(tie => tie.entrants.filter(clubId => clubId !== tie.winnerClubId));
    return { winnerClubIds: [this.championClubId], finalistClubIds: [finalistClubId],
      semifinalistClubIds: semifinalistClubIds.sort(compareId) };
  }

  applyResult(result: CupMatchResult): CupEvent[] {
    requireId(result.id);
    if (result.accountId !== this.scope.accountId || result.saveId !== this.scope.saveId ||
        result.competitionId !== this.scope.competitionId || result.editionId !== this.scope.editionId ||
        result.rulesVersion !== this.scope.rulesVersion || result.phaseId !== this.phase.id) {
      throw new Error("CUP_RESULT_SCOPE_MISMATCH");
    }
    const priorReceipt = this.receipts.get(result.id);
    if (priorReceipt) {
      if (sameCupMatchResult(priorReceipt, result)) return [];
      throw new Error("CUP_EVENT_CONFLICT");
    }
    if (this.resultsByMatch.has(result.matchId)) throw new Error("CUP_MATCH_ALREADY_CONFIRMED");
    const current = this.rounds.at(-1);
    const tie = current && [...current.ties.values()].find(candidate => candidate.id === result.tieId);
    const state = tie?.matches.find(candidate => candidate.match.id === result.matchId);
    if (!state || state.match.leg !== result.leg || state.match.homeClubId !== result.homeClubId ||
        state.match.awayClubId !== result.awayClubId || state.result) throw new Error("CUP_RESULT_MATCH_MISMATCH");
    if (!isDateOnly(result.date) || (state.match.plannedDate && result.date < state.match.plannedDate)) {
      throw new Error("CUP_INVALID_RESULT_DATE");
    }
    if (current?.minimumDate && result.date < current.minimumDate) {
      throw new Error("CUP_RESULT_BEFORE_PHASE_MINIMUM_DATE");
    }
    if (result.leg === 2 && tie?.matches[0]?.result && result.date < tie.matches[0].result.date) {
      throw new Error("CUP_INVALID_RESULT_DATE");
    }
    if (!validScore(result.regulation) || (result.extraTime !== undefined && !validScore(result.extraTime)) ||
        (result.penalties !== undefined && !validScore(result.penalties))) throw new Error("CUP_INVALID_SCORE");

    const twoLeg = this.phase.knockout!.legsPerTie === 2;
    let tieDecision: ReturnType<typeof resolveSingleMatch> | ReturnType<typeof resolveTwoLegTie> | undefined;
    if (!twoLeg) {
      tieDecision = resolveSingleMatch({ regulation: result.regulation, extraTime: result.extraTime,
        penalties: result.penalties, format: this.phase.knockout! });
    } else if (result.leg === 1) {
      if (result.extraTime || result.penalties) throw new Error("CUP_DECIDER_NOT_ALLOWED_ON_FIRST_LEG");
    } else {
      const first = tie!.matches[0]!.result;
      if (!first) throw new Error("CUP_FIRST_LEG_REQUIRED");
      const legs: CupLegScore[] = [first, result].map((leg, index) => ({
        leg: index + 1, homeClubId: leg.homeClubId, awayClubId: leg.awayClubId,
        homeGoals: leg.regulation.homeGoals, awayGoals: leg.regulation.awayGoals
      }));
      tieDecision = resolveTwoLegTie({ legs, extraTime: result.extraTime, penalties: result.penalties,
        format: this.phase.knockout!, awayGoalsAfterExtraTime: this.awayGoalsAfterExtraTime });
    }

    const matchWin = this.matchWin(result);
    const normalized = structuredClone(result);
    const finishTie = tieDecision !== undefined;
    const prospectiveWinner = finishTie
      ? (twoLeg ? tieDecision!.winnerClubId : tieDecision!.winnerClubId === "home"
        ? result.homeClubId : result.awayClubId)
      : undefined;
    // Prepare any following-round fixtures before changing in-memory receipts/events. A schedule
    // provider failure therefore leaves this result unapplied and can be retried safely.
    let nextRound: RoundState | undefined;
    let roundWinners: string[] | undefined;
    let projectedRoundEffectiveDate: string | undefined;
    const willFinishRound = finishTie && [...current!.ties.values()].every(candidate => candidate === tie || candidate.winnerClubId);
    if (willFinishRound) {
      roundWinners = this.collectWinners(current!, tie!, prospectiveWinner!);
      const currentTieDates = tie!.matches.flatMap(match => match.result ? [match.result.date] : []);
      currentTieDates.push(result.date);
      const otherTieDates = [...current!.ties.values()].filter(candidate => candidate !== tie)
        .flatMap(candidate => candidate.effectiveDate ? [candidate.effectiveDate] : []);
      projectedRoundEffectiveDate = latestDate([...otherTieDates, ...currentTieDates]);
      if (roundWinners.length > 1) {
        nextRound = this.makeRound(current!.number + 1, roundWinners, projectedRoundEffectiveDate ?? null);
      }
    }
    const loser = finishTie ? tie!.entrants.find(clubId => clubId !== prospectiveWinner) : undefined;
    if (finishTie && !loser) throw new Error("CUP_TIE_WINNER_INVALID");

    const eventStart = this.emittedEvents.size;
    state.result = normalized;
    state.match.status = "confirmed";
    state.match.effectiveDate = result.date;
    state.match.result = { ...result.regulation };
    this.resultsByMatch.set(result.matchId, normalized);
    this.receipts.set(result.id, normalized);
    this.emit({ ...this.eventBase("cup.match-result-confirmed", this.phase.id, result.date,
      tie!.id, result.leg, result.matchId), type: "cup.match-result-confirmed", matchId: result.matchId,
      tieId: tie!.id, leg: result.leg, regulation: { ...result.regulation },
      extraTime: result.extraTime ? { ...result.extraTime } : null,
      penalties: result.penalties ? { ...result.penalties } : null });
    if (matchWin) {
      this.emit({ ...this.eventBase("cup.match-won", this.phase.id, result.date, tie!.id, result.leg),
        type: "cup.match-won", matchId: result.matchId, tieId: tie!.id, leg: result.leg,
        winnerClubId: matchWin.clubId, reason: matchWin.reason });
    }
    if (tieDecision) {
      tie!.winnerClubId = prospectiveWinner;
      tie!.decisionReason = tieDecision.reason;
      tie!.effectiveDate = latestDate(tie!.matches.flatMap(match => match.result ? [match.result.date] : []));
      this.emit({ ...this.eventBase("cup.tie-resolved", this.phase.id, tie!.effectiveDate ?? result.date, tie!.id),
        type: "cup.tie-resolved", tieId: tie!.id, winnerClubId: prospectiveWinner!, loserClubId: loser!,
        reason: tieDecision.reason });
      if (willFinishRound) this.commitRoundCompletion(current!, nextRound, roundWinners!);
    }
    return structuredClone([...this.emittedEvents.values()].slice(eventStart));
  }

  private matchWin(result: CupMatchResult): { clubId: string; reason: "regulation" | "extra_time" } | undefined {
    const regulation = result.regulation;
    if (!result.extraTime) {
      if (regulation.homeGoals === regulation.awayGoals) return undefined;
      return { clubId: regulation.homeGoals > regulation.awayGoals ? result.homeClubId : result.awayClubId,
        reason: "regulation" };
    }
    const home = regulation.homeGoals + result.extraTime.homeGoals;
    const away = regulation.awayGoals + result.extraTime.awayGoals;
    if (!Number.isSafeInteger(home) || !Number.isSafeInteger(away)) throw new Error("CUP_SCORE_OVERFLOW");
    if (home === away) return undefined;
    return { clubId: home > away ? result.homeClubId : result.awayClubId, reason: "extra_time" };
  }

  private collectWinners(round: RoundState, completingTie: TieState, winner: string): string[] {
    const winners: string[] = [];
    for (let position = 0; position < round.positions; position++) {
      const bye = round.byes.get(position);
      const tie = round.ties.get(position);
      if (bye) winners.push(bye);
      else if (tie === completingTie) winners.push(winner);
      else if (tie?.winnerClubId) winners.push(tie.winnerClubId);
      else throw new Error("CUP_ROUND_STATE_INVALID");
    }
    return winners;
  }

  private makeRound(number: number, entrants: string[], minimumDate: string | null): RoundState {
    if (entrants.length < 2 || entrants.length % 2 !== 0) throw new Error("CUP_ROUND_STATE_INVALID");
    const ties = new Map<number, TieState>();
    for (let position = 0; position < entrants.length / 2; position++) {
      ties.set(position, this.makeTie(number, position,
        [entrants[position * 2]!, entrants[position * 2 + 1]!], minimumDate));
    }
    return { number, positions: ties.size, minimumDate, ties, byes: new Map() };
  }

  private commitRoundCompletion(round: RoundState, next: RoundState | undefined, winners: string[]): void {
    round.advancingClubIds = winners;
    round.effectiveDate = latestDate([...round.ties.values()].flatMap(tie => tie.effectiveDate ? [tie.effectiveDate] : []));
    if (winners.length === 1) {
      this.championClubId = winners[0]!;
      const finalTie = [...round.ties.values()][0]!;
      if (this.emitEditionCompletion) {
        this.emit({ ...this.eventBase("cup.edition-completed", this.phase.id, round.effectiveDate ?? null, finalTie.id),
          type: "cup.edition-completed", championClubId: this.championClubId, finalTieId: finalTie.id });
      }
      return;
    }
    if (!next) throw new Error("CUP_NEXT_ROUND_REQUIRED");
    this.rounds.push(next);
    const event: CupEvent = { ...this.eventBase("cup.round-advanced", this.phase.id,
      round.effectiveDate ?? null, next.number), type: "cup.round-advanced", round: next.number,
      advancingClubIds: [...winners] };
    this.emit(event);
  }
}

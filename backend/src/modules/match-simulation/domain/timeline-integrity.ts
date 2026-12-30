import type { CupMatchDecision, CupScore } from "../../competition-catalog/domain/cup/tie-resolution.js";
import { MatchSimulationError, opposite, type MatchEvent, type MatchInput, type MatchTimeline, type Period, type Side } from "./model.js";
import { resolveSport } from "./resolve-sport.js";
import { trackTimelineParticipants } from "./timeline-participants.js";
import { validateMatchInput } from "./validate-input.js";
import { initialHealth, validateHealth } from "../../player-health/domain/model.js";
import { checkPhysicalEffects } from "./physical-effects.js";

export function malformedTimeline(): never {
  throw new MatchSimulationError("match_timeline_invalid", "A cronologia compacta tem fatos ou referências inválidas.");
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isAthleteId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 200 && value.trim() === value;
}

function readScore(value: unknown): CupScore {
  if (!isRecord(value) || Object.keys(value).length !== 2) malformedTimeline();
  const { homeGoals, awayGoals } = value;
  if (typeof homeGoals !== "number" || !Number.isSafeInteger(homeGoals) || homeGoals < 0 ||
      typeof awayGoals !== "number" || !Number.isSafeInteger(awayGoals) || awayGoals < 0) malformedTimeline();
  return { homeGoals, awayGoals };
}

function sameScore(a?: CupScore, b?: CupScore): boolean {
  return a?.homeGoals === b?.homeGoals && a?.awayGoals === b?.awayGoals;
}

function readDecision(value: unknown): CupMatchDecision {
  if (!isRecord(value)) malformedTimeline();
  const { winnerClubId, reason, regulation, extraTime, penalties } = value;
  if (!isAthleteId(winnerClubId) ||
      (reason !== "regulation" && reason !== "aggregate" && reason !== "away_goals" && reason !== "extra_time" && reason !== "penalties") ||
      Object.keys(value).length !== 3 + Number(extraTime !== undefined) + Number(penalties !== undefined)) malformedTimeline();
  return {
    winnerClubId, reason, regulation: readScore(regulation),
    ...(extraTime !== undefined && { extraTime: readScore(extraTime) }),
    ...(penalties !== undefined && { penalties: readScore(penalties) })
  };
}

type ScoreClaims = Omit<MatchTimeline, "events" | "diagnostics">;

/** Shared score/decision validation for the detailed and compact aggregate codecs. */
export function readMatchScoreSummary(value: unknown, input?: MatchInput): ScoreClaims {
  if (!isRecord(value)) malformedTimeline();
  const regulation = readScore(value.regulation);
  const extraTime = value.extraTime === undefined ? undefined : readScore(value.extraTime);
  const penalties = value.penalties === undefined ? undefined : readScore(value.penalties);
  const decision = value.decision === undefined ? undefined : readDecision(value.decision);
  const scores = { regulation, ...(extraTime && { extraTime }), ...(penalties && { penalties }), ...(decision && { decision }) };
  checkDecision(scores, input);
  return scores;
}

function checkDecision({ regulation, extraTime, penalties, decision }: ScoreClaims, input?: MatchInput): void {
  const regulationTied = decision?.regulation.homeGoals === decision?.regulation.awayGoals;
  const extraTimeTied = extraTime?.homeGoals === extraTime?.awayGoals;
  if ((decision && (!sameScore(decision.extraTime, extraTime) || !sameScore(decision.penalties, penalties) ||
      (decision.reason === "penalties") !== (penalties !== undefined) ||
      (decision.reason === "regulation" && (!sameScore(decision.regulation, regulation) || regulationTied || extraTime)) ||
      (decision.reason === "aggregate" && (regulationTied || extraTime)) ||
      (decision.reason === "extra_time" && (!regulationTied || extraTimeTied)) ||
      ((decision.reason === "penalties" || decision.reason === "away_goals") && (!regulationTied || !extraTimeTied)))) ||
      (!decision && (extraTime || penalties))) malformedTimeline();
  if (!input) return;
  try {
    const actual = resolveSport(input.fixture, regulation, () => extraTime ?? malformedTimeline(), () => penalties ?? malformedTimeline());
    if (actual.decision?.winnerClubId !== decision?.winnerClubId || actual.decision?.reason !== decision?.reason ||
        !sameScore(actual.decision?.regulation, decision?.regulation) ||
        !sameScore(actual.extraTime, extraTime) || !sameScore(actual.penalties, penalties)) malformedTimeline();
  } catch {
    malformedTimeline();
  }
}

type Possession = Extract<MatchEvent, { type: "possession" }>;
type Progression = Extract<MatchEvent, { type: "progression" }>;
type Chance = Extract<MatchEvent, { type: "chance" }>;

function sportingPeriod(
  events: readonly MatchEvent[], start: number, period: Period, first: number, last: number, score: CupScore,
  participants: ReturnType<typeof trackTimelineParticipants>, legacy: boolean, kickoffSide?: Side
): { cursor: number; kickoff: Side } {
  const opening = events[start];
  if (opening?.type !== "period_start" || opening.period !== period || opening.minute !== (first === 1 ? 0 : first) ||
      opening.second !== 0) malformedTimeline();
  let nextSecond = first * 60;
  let lastClock = opening.minute * 60;
  let possession: Possession | undefined;
  let progression: Progression | undefined;
  let chance: Chance | undefined;
  let ended = false;
  let kickoff: Side | undefined;
  let forced: { side?: Side; source: "restart" | "recovered" } | undefined = { side: kickoffSide, source: "restart" };
  const reassigned = new Set<Side>();
  let reassignmentMinute = 0;
  const yellows = new Set(events.slice(0, start).flatMap(event => event.type === "card" && event.card === "yellow" ? [event.playerId] : []));
  let pendingRemoval: { id: string; side: Side; reason: "injury" | "second_yellow" | "red" } | undefined;
  for (let index = start + 1; index < events.length; index++) {
    const event = events[index]!;
    const clock = event.minute * 60 + event.second;
    if (event.period !== period || event.minute < first || event.minute > last ||
        event.second < 0 || event.second > 59 || clock < lastClock || !participants.check(event)) malformedTimeline();
    lastClock = clock;
    if (pendingRemoval && event.type !== "player_removed") malformedTimeline();
    switch (event.type) {
      case "foul":
        if (!possession || progression || ended || event.side === possession.side || event.minute !== possession.minute ||
            event.second !== possession.second + 1 || event.cause !== "late_challenge") malformedTimeline();
        ended = true;
        forced = { side: opposite(event.side), source: "restart" };
        break;
      case "card": {
        const cause = events[index - 1];
        if (cause?.type !== "foul" || cause.sequence !== event.causeSequence || cause.playerId !== event.playerId ||
            cause.side !== event.side || cause.minute !== event.minute || cause.second !== event.second ||
            !["yellow", "second_yellow", "red"].includes(event.card)) malformedTimeline();
        if (event.card === "yellow") {
          if (yellows.has(event.playerId)) malformedTimeline();
          yellows.add(event.playerId);
        } else {
          if (event.card === "second_yellow" && !yellows.has(event.playerId)) malformedTimeline();
          pendingRemoval = { id: event.playerId, side: event.side, reason: event.card };
        }
        break;
      }
      case "injury":
        if (event.second !== 0 || clock !== nextSecond) malformedTimeline();
        try { validateHealth({ ...initialHealth(event.playerId, event.injury.startedOn), injury: event.injury }); } catch { malformedTimeline(); }
        pendingRemoval = { id: event.playerId, side: event.side, reason: "injury" };
        break;
      case "player_removed":
        if (!pendingRemoval || pendingRemoval.id !== event.playerId || pendingRemoval.side !== event.side || pendingRemoval.reason !== event.reason) malformedTimeline();
        pendingRemoval = undefined;
        break;
      case "period_end":
        if (!kickoff || event.minute !== last || event.second !== 59 || nextSecond !== (last + 1) * 60 ||
            (possession && (!progression || chance) && !ended)) malformedTimeline();
        return { cursor: index + 1, kickoff };
      case "field_change":
      case "keeper_reassigned":
        if (event.type === "field_change" ? event.second !== 0 || nextSecond !== clock :
          events[index - 1]?.type !== "player_removed" && (event.second !== 0 || nextSecond !== clock)) malformedTimeline();
        if (reassignmentMinute !== event.minute) reassigned.clear();
        reassignmentMinute = event.minute;
        if (reassigned.has(event.side)) malformedTimeline();
        if (event.type === "keeper_reassigned") reassigned.add(event.side);
        break;
      case "possession":
        if (!Number.isSafeInteger(event.seconds) || event.seconds < 1 || event.second + event.seconds > 60 ||
            clock !== nextSecond ||
            (possession && (!progression || chance) && !ended)) malformedTimeline();
        if (forced ? event.source !== forced.source || (forced.side !== undefined && event.side !== forced.side) :
          event.source !== (event.side === possession?.side ? "retained" : "recovered")) malformedTimeline();
        kickoff ??= event.side;
        forced = undefined;
        nextSecond += event.seconds;
        possession = event;
        progression = undefined;
        chance = undefined;
        ended = false;
        break;
      case "progression":
        if (!possession || ended || progression || possession.side !== event.side || event.minute !== possession.minute ||
            event.second !== possession.second + 3 || clock >= nextSecond ||
            (event.zone !== "left" && event.zone !== "center" && event.zone !== "right")) malformedTimeline();
        progression = event;
        break;
      case "turnover":
        if (!possession || ended || possession.side !== event.side || event.minute !== possession.minute || clock >= nextSecond ||
            (progression ? chance?.playerId !== event.playerId || clock !== nextSecond - 1 :
              event.second !== possession.second + 3)) malformedTimeline();
        ended = true;
        forced = { side: opposite(event.side), source: "recovered" };
        break;
      case "chance":
        if (!possession || ended || !progression || chance || event.side !== possession.side || event.minute !== possession.minute ||
            event.second !== possession.second + Math.floor(possession.seconds / 2) || clock >= nextSecond ||
            event.playerId !== progression.receiverId || !Number.isFinite(event.quality) ||
            event.quality < 0 || event.quality > 1) malformedTimeline();
        chance = event;
        break;
      case "shot":
        if (!possession || ended || !chance || event.side !== possession.side || event.minute !== possession.minute ||
            clock !== nextSecond - 1 || event.chanceSequence !== chance.sequence || event.playerId !== chance.playerId ||
            (event.assistId !== null && event.assistId !== progression?.passerId)) malformedTimeline();
        countShot(event, score, legacy);
        ended = true;
        forced = { side: opposite(event.side), source: "restart" };
        break;
      default:
        malformedTimeline();
    }
  }
  return malformedTimeline();
}

function countShot(event: Extract<MatchEvent, { type: "shot" | "penalty" }>, score: CupScore, legacy: boolean): void {
  if ((event.outcome !== "off_target" && event.outcome !== "saved" && event.outcome !== "goal") ||
      (event.keeperId === null && (!legacy || event.outcome === "saved"))) malformedTimeline();
  if (event.outcome === "goal") score[event.side === "home" ? "homeGoals" : "awayGoals"]++;
}

function shootoutPeriod(events: readonly MatchEvent[], start: number, minute: number, score: CupScore,
  participants: ReturnType<typeof trackTimelineParticipants>, legacy: boolean): number {
  const starts = events[start];
  if (starts?.type !== "period_start" || starts.period !== "shootout" || starts.minute !== minute || starts.second !== 59) malformedTimeline();
  const kicks = { home: 0, away: 0 };
  let expectedSide: Side | undefined;
  let decided = false;
  for (let index = start + 1; index < events.length; index++) {
    const event = events[index]!;
    if (event.period !== "shootout" || event.minute !== minute || event.second !== 59) malformedTimeline();
    if (event.type === "period_end" && decided) return index + 1;
    if (event.type !== "penalty" || decided || (expectedSide && expectedSide !== event.side) ||
        kicks[event.side] >= 1000 || !participants.checkPenalty(event, kicks[event.side]++)) malformedTimeline();
    countShot(event, score, legacy);
    expectedSide = opposite(event.side);
    const { homeGoals, awayGoals } = score;
    decided = kicks.home >= 5 && kicks.away >= 5 ? kicks.home === kicks.away && homeGoals !== awayGoals :
      homeGoals - awayGoals > 5 - kicks.away || awayGoals - homeGoals > 5 - kicks.home;
  }
  return malformedTimeline();
}

export function checkTimelineIntegrity(compact: Record<string, unknown>, events: MatchEvent[], legacy: boolean,
  input?: MatchInput): MatchTimeline {
  if (input) {
    try {
      validateMatchInput(input);
    } catch {
      malformedTimeline();
    }
  }
  const regulation = readScore(compact.regulation);
  const extraTime = compact.extraTime === undefined ? undefined : readScore(compact.extraTime);
  const penalties = compact.penalties === undefined ? undefined : readScore(compact.penalties);
  const decision = compact.decision === undefined ? undefined : readDecision(compact.decision);
  const participants = trackTimelineParticipants(legacy, input);
  const regulationFacts = { homeGoals: 0, awayGoals: 0 };
  const extraTimeFacts = { homeGoals: 0, awayGoals: 0 };
  const penaltiesFacts = { homeGoals: 0, awayGoals: 0 };
  const firstHalf = sportingPeriod(events, 0, "first_half", 1, 45, regulationFacts, participants, legacy);
  let { cursor } = sportingPeriod(events, firstHalf.cursor, "second_half", 46, 90, regulationFacts, participants, legacy,
    opposite(firstHalf.kickoff));
  if (extraTime) {
    const firstExtra = sportingPeriod(events, cursor, "extra_first_half", 91, 105, extraTimeFacts, participants, legacy);
    ({ cursor } = sportingPeriod(events, firstExtra.cursor, "extra_second_half", 106, 120, extraTimeFacts, participants, legacy,
      opposite(firstExtra.kickoff)));
  }
  const finalMinute = extraTime ? 120 : 90;
  if (penalties) cursor = shootoutPeriod(events, cursor, finalMinute, penaltiesFacts, participants, legacy);
  if (cursor !== events.length || !participants.completed(finalMinute) || !sameScore(regulationFacts, regulation) ||
      (extraTime && !sameScore(extraTimeFacts, extraTime)) || (penalties && !sameScore(penaltiesFacts, penalties))) malformedTimeline();
  const scores = { regulation, ...(extraTime && { extraTime }), ...(penalties && { penalties }), ...(decision && { decision }) };
  checkDecision(scores, input);
  const physicalEffects = compact.engineVersion === 4 ? checkPhysicalEffects(compact.physicalEffects, events, finalMinute, input) : undefined;
  if (compact.engineVersion !== 4 && compact.physicalEffects !== undefined) malformedTimeline();
  return { events, ...scores, ...(physicalEffects && { physicalEffects }) };
}

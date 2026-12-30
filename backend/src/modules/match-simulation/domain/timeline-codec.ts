import {
  LEGACY_MATCH_VERSION, MatchSimulationError, supportedMatchVersions, type MatchEvent, type MatchInput,
  type MatchTimeline, type Period, type PossessionSource, type ShotOutcome, type Side, type Zone
} from "./model.js";
import { checkTimelineIntegrity, isAthleteId, isRecord, malformedTimeline as malformed } from "./timeline-integrity.js";

export const MATCH_TIMELINE_SCHEMA_VERSION = 3;

type Versions = Pick<MatchInput, "engineVersion" | "parametersVersion">;
type SideCode = 0 | 1;
type PeriodCode = 0 | 1 | 2 | 3 | 4;
type Clock = [minute: number, second: number, period: PeriodCode];
type Athlete = number;

type CompactEvent =
  | readonly [type: 0 | 1, ...Clock]
  | readonly [type: 2, ...Clock, side: SideCode, removed: Athlete, replacement?: Athlete]
  | readonly [type: 3, ...Clock, side: SideCode, seconds: number, source: PossessionSource]
  | readonly [type: 4, ...Clock, side: SideCode, passer: Athlete, receiver: Athlete, zone: Zone]
  | readonly [type: 5, ...Clock, side: SideCode, player: Athlete, recoveredBy: Athlete]
  | readonly [type: 6, ...Clock, side: SideCode, player: Athlete, quality: number]
  | readonly [type: 7, ...Clock, side: SideCode, player: Athlete, keeper: Athlete | null, outcome: ShotOutcome,
    assist: Athlete | null, chanceSequence: number]
  | readonly [type: 8, ...Clock, side: SideCode, player: Athlete, keeper: Athlete | null, outcome: ShotOutcome]
  | readonly [type: 9, ...Clock, side: SideCode, player: Athlete]
  | readonly [type: 10, ...Clock, side: SideCode, player: Athlete, victim: Athlete]
  | readonly [type: 11, ...Clock, side: SideCode, player: Athlete, card: "yellow" | "second_yellow" | "red", cause: number]
  | readonly [type: 12, ...Clock, side: SideCode, player: Athlete, injury: import("../../player-health/domain/model.js").PlayerInjury]
  | readonly [type: 13, ...Clock, side: SideCode, player: Athlete, reason: "injury" | "second_yellow" | "red"];

export interface CompactMatchTimeline extends Versions, Omit<MatchTimeline, "events" | "diagnostics"> {
  readonly schemaVersion: 1 | 2 | typeof MATCH_TIMELINE_SCHEMA_VERSION;
  readonly athletes: readonly string[];
  /** Event sequence is its one-based array index. Athlete references are zero-based. */
  readonly events: readonly CompactEvent[];
}

const periods = ["first_half", "second_half", "extra_first_half", "extra_second_half", "shootout"] as const;
const periodCode: Readonly<Record<Period, PeriodCode>> = {
  first_half: 0, second_half: 1, extra_first_half: 2, extra_second_half: 3, shootout: 4
};

function unsupportedVersion(): never {
  throw new MatchSimulationError("match_timeline_version_unsupported", "Versão da cronologia compacta não suportada.");
}

function checkVersions({ engineVersion, parametersVersion }: Versions): void {
  if (!supportedMatchVersions(engineVersion, parametersVersion)) unsupportedVersion();
}

function encodeEvent(event: MatchEvent, athlete: (id: string) => Athlete): CompactEvent {
  const clock: Clock = [event.minute, event.second, periodCode[event.period]];
  const side = (value: Side): SideCode => value === "home" ? 0 : 1;
  const actor = (id: string | null): Athlete | null => id === null ? null : athlete(id);

  switch (event.type) {
    case "foul": return [10, ...clock, side(event.side), athlete(event.playerId), athlete(event.victimId)];
    case "card": return [11, ...clock, side(event.side), athlete(event.playerId), event.card, event.causeSequence];
    case "injury": return [12, ...clock, side(event.side), athlete(event.playerId), event.injury];
    case "player_removed": return [13, ...clock, side(event.side), athlete(event.playerId), event.reason];
    case "period_start": return [0, ...clock];
    case "period_end": return [1, ...clock];
    case "field_change": {
      const change = [2, ...clock, side(event.side), athlete(event.outOccurrenceId)] as const;
      if (event.reason === "injected_removal" && event.inOccurrenceId === undefined) return change;
      if (event.reason === "injected_substitution" && event.inOccurrenceId !== undefined) {
        return [...change, athlete(event.inOccurrenceId)];
      }
      return malformed();
    }
    case "possession": return [3, ...clock, side(event.side), event.seconds, event.source];
    case "progression": return [4, ...clock, side(event.side), athlete(event.passerId), athlete(event.receiverId), event.zone];
    case "turnover": return [5, ...clock, side(event.side), athlete(event.playerId), athlete(event.recoveredById)];
    case "chance": return [6, ...clock, side(event.side), athlete(event.playerId), event.quality];
    case "shot": return [7, ...clock, side(event.side), athlete(event.playerId), actor(event.keeperId), event.outcome,
      actor(event.assistId), event.chanceSequence];
    case "penalty": return [8, ...clock, side(event.side), athlete(event.playerId), actor(event.keeperId), event.outcome];
    case "keeper_reassigned": return [9, ...clock, side(event.side), athlete(event.playerId)];
  }
}

/** The presentation-independent sporting history, including every generated sporting event. */
export function encodeMatchTimeline(versions: Versions, timeline: MatchTimeline): CompactMatchTimeline {
  checkVersions(versions);
  const athletes: string[] = [];
  const indexById = new Map<string, Athlete>();
  const athlete = (id: string) => {
    const found = indexById.get(id);
    if (found !== undefined) return found;
    const index = athletes.length;
    athletes.push(id);
    indexById.set(id, index);
    return index;
  };
  const events = timeline.events.map((event, index) => {
    if (event.sequence !== index + 1) malformed();
    return encodeEvent(event, athlete);
  });
  const { regulation, extraTime, penalties, decision } = timeline;
  return {
    schemaVersion: versions.engineVersion === LEGACY_MATCH_VERSION ? 1 : versions.engineVersion < 4 ? 2 : MATCH_TIMELINE_SCHEMA_VERSION,
    engineVersion: versions.engineVersion, parametersVersion: versions.parametersVersion,
    regulation, ...(extraTime && { extraTime }), ...(penalties && { penalties }), ...(decision && { decision }),
    athletes, events, ...(timeline.physicalEffects && { physicalEffects: timeline.physicalEffects })
  };
}

function decodeEvent(row: CompactEvent, sequence: number, athlete: (id: Athlete) => string): MatchEvent {
  const period = periods[row[3]];
  if (!period) malformed();
  const clock = { sequence, minute: row[1], second: row[2], period };
  const side = (code: SideCode): Side => code === 0 ? "home" : code === 1 ? "away" : malformed();
  const actor = (id: Athlete | null): string | null => id === null ? null : athlete(id);

  switch (row[0]) {
    case 10: return { type: "foul", side: side(row[4]), playerId: athlete(row[5]), victimId: athlete(row[6]), cause: "late_challenge", ...clock };
    case 11: return { type: "card", side: side(row[4]), playerId: athlete(row[5]), card: row[6], causeSequence: row[7], ...clock };
    case 12: return { type: "injury", side: side(row[4]), playerId: athlete(row[5]), injury: row[6], ...clock };
    case 13: return { type: "player_removed", side: side(row[4]), playerId: athlete(row[5]), reason: row[6], ...clock };
    case 0: return { type: "period_start", ...clock };
    case 1: return { type: "period_end", ...clock };
    case 2: return {
      type: "field_change", side: side(row[4]), outOccurrenceId: athlete(row[5]),
      ...(row[6] === undefined
        ? { reason: "injected_removal" as const }
        : { reason: "injected_substitution" as const, inOccurrenceId: athlete(row[6]) }),
      ...clock
    };
    case 3: return { type: "possession", side: side(row[4]), seconds: row[5], source: row[6], ...clock };
    case 4: return { type: "progression", side: side(row[4]), passerId: athlete(row[5]), receiverId: athlete(row[6]), zone: row[7], ...clock };
    case 5: return { type: "turnover", side: side(row[4]), playerId: athlete(row[5]), recoveredById: athlete(row[6]), ...clock };
    case 6: return { type: "chance", side: side(row[4]), playerId: athlete(row[5]), quality: row[6], ...clock };
    case 7: return {
      type: "shot", side: side(row[4]), playerId: athlete(row[5]), keeperId: actor(row[6]), outcome: row[7],
      assistId: actor(row[8]), chanceSequence: row[9], ...clock
    };
    case 8: return { type: "penalty", side: side(row[4]), playerId: athlete(row[5]), keeperId: actor(row[6]), outcome: row[7], ...clock };
    case 9: return { type: "keeper_reassigned", side: side(row[4]), playerId: athlete(row[5]), ...clock };
    default: return malformed();
  }
}

const eventLengths = [4, 4, 6, 7, 8, 7, 7, 10, 8, 6, 7, 8, 7, 7];

function checkRow(row: unknown, legacy: boolean): asserts row is CompactEvent {
  if (!Array.isArray(row) || !Number.isInteger(row[0]) || row[0] < 0 || row[0] >= eventLengths.length ||
      (row.length !== eventLengths[row[0]] && !(row[0] === 2 && row.length === 7 && row[6] !== undefined)) ||
      !Number.isInteger(row[1]) || !Number.isInteger(row[2]) || !Number.isInteger(row[3]) ||
      row[3] < 0 || row[3] >= periods.length || (legacy && row[0] === 9)) malformed();
}

export function decodeMatchTimeline(compact: unknown, input?: MatchInput): MatchTimeline {
  if (!isRecord(compact)) malformed();
  const { schemaVersion, engineVersion, parametersVersion, athletes, events } = compact;
  if (!supportedMatchVersions(engineVersion, parametersVersion) ||
      schemaVersion !== (engineVersion === LEGACY_MATCH_VERSION ? 1 : Number(engineVersion) < 4 ? 2 : MATCH_TIMELINE_SCHEMA_VERSION)) unsupportedVersion();
  if (!Array.isArray(athletes) || !Array.isArray(events)) malformed();
  if (new Set(athletes).size !== athletes.length) malformed();
  for (const id of athletes) if (!isAthleteId(id)) malformed();
  const athlete = (index: Athlete) => {
    if (!Number.isSafeInteger(index) || index < 0 || index >= athletes.length) malformed();
    return athletes[index] as string;
  };
  const legacy = engineVersion === LEGACY_MATCH_VERSION;
  const decoded: MatchEvent[] = [];
  for (const row of events) {
    checkRow(row, legacy);
    if (engineVersion !== 4 && row[0] >= 10) malformed();
    decoded.push(decodeEvent(row, decoded.length + 1, athlete));
  }
  if (input && (input.engineVersion !== engineVersion || input.parametersVersion !== parametersVersion)) malformed();
  return checkTimelineIntegrity(compact, decoded, legacy, input);
}

import {
  MATCH_ENGINE_VERSION, MATCH_PARAMETERS_VERSION, MatchSimulationError, type MatchEvent, type MatchInput,
  type MatchTimeline, type Period, type PossessionSource, type ShotOutcome, type Side, type Zone
} from "./model.js";

export const MATCH_TIMELINE_SCHEMA_VERSION = 1;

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
  | readonly [type: 8, ...Clock, side: SideCode, player: Athlete, keeper: Athlete | null, outcome: ShotOutcome];

export interface CompactMatchTimeline extends Versions, Omit<MatchTimeline, "events" | "diagnostics"> {
  readonly schemaVersion: typeof MATCH_TIMELINE_SCHEMA_VERSION;
  readonly athletes: readonly string[];
  /** Event sequence is its one-based array index. Athlete references are zero-based. */
  readonly events: readonly CompactEvent[];
}

const periods = ["first_half", "second_half", "extra_first_half", "extra_second_half", "shootout"] as const;
const periodCode: Readonly<Record<Period, PeriodCode>> = {
  first_half: 0, second_half: 1, extra_first_half: 2, extra_second_half: 3, shootout: 4
};

function malformed(): never {
  throw new MatchSimulationError("match_timeline_invalid", "A cronologia compacta tem fatos ou referências inválidas.");
}

function checkVersions({ engineVersion, parametersVersion }: Versions): void {
  if (engineVersion !== MATCH_ENGINE_VERSION || parametersVersion !== MATCH_PARAMETERS_VERSION) {
    throw new MatchSimulationError("match_timeline_version_unsupported", "O motor e os parâmetros da cronologia precisam ser reconhecidos.");
  }
}

function encodeEvent(event: MatchEvent, athlete: (id: string) => Athlete): CompactEvent {
  const clock: Clock = [event.minute, event.second, periodCode[event.period]];
  const side = (value: Side): SideCode => value === "home" ? 0 : 1;
  const actor = (id: string | null): Athlete | null => id === null ? null : athlete(id);

  switch (event.type) {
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
    schemaVersion: MATCH_TIMELINE_SCHEMA_VERSION,
    engineVersion: versions.engineVersion, parametersVersion: versions.parametersVersion,
    regulation, ...(extraTime && { extraTime }), ...(penalties && { penalties }), ...(decision && { decision }),
    athletes, events
  };
}

function decodeEvent(row: CompactEvent, sequence: number, athlete: (id: Athlete) => string): MatchEvent {
  const period = periods[row[3]];
  if (!period) malformed();
  const clock = { sequence, minute: row[1], second: row[2], period };
  const side = (code: SideCode): Side => code === 0 ? "home" : code === 1 ? "away" : malformed();
  const actor = (id: Athlete | null): string | null => id === null ? null : athlete(id);

  switch (row[0]) {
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
    default: return malformed();
  }
}

export function decodeMatchTimeline(compact: CompactMatchTimeline): MatchTimeline {
  if (compact.schemaVersion !== MATCH_TIMELINE_SCHEMA_VERSION) {
    throw new MatchSimulationError("match_timeline_version_unsupported", "Versão da cronologia compacta não suportada.");
  }
  checkVersions(compact);
  const athlete = (index: Athlete) => {
    const id = compact.athletes[index];
    if (typeof id !== "string") malformed();
    return id;
  };
  const { regulation, extraTime, penalties, decision } = compact;
  return {
    events: compact.events.map((row, index) => decodeEvent(row, index + 1, athlete)),
    regulation, ...(extraTime && { extraTime }), ...(penalties && { penalties }), ...(decision && { decision })
  };
}

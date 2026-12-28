import type { SaveContext } from "../../save-context/domain/model.js";
import type { CompetitionEdition, DateRange } from "../domain/model.js";
import type { CupCompetitionEngine } from "../domain/cup/competition-engine.js";
import type { CupEngine, CupEvent, CupMatch } from "../domain/cup/cup-engine.js";
import type { LeagueEngine } from "../domain/league/league-engine.js";
import type {
  CalendarDependency, CalendarFixture, CalendarWaitingPhase
} from "../domain/calendar/model.js";

interface SourceMatch {
  editionId: string;
  matchId: string;
  phaseId: string;
  homeClubId: string;
  awayClubId: string;
}

export interface CalendarSourceConfiguration {
  scope: SaveContext;
  edition: CompetitionEdition;
  /** Version used to construct a LeagueEngine for the server-resolved career. */
  rulesVersion?: string;
  placement?: (match: Readonly<SourceMatch>) => {
    venueId: string | null;
    fixed?: boolean;
    candidateDates?: readonly string[];
    dependencies?: readonly CalendarDependency[];
  };
}

export interface CompetitionCalendarSource {
  fixtures: CalendarFixture[];
  waitingPhases: CalendarWaitingPhase[];
}

function approvedWindow(edition: CompetitionEdition, phaseId: string): DateRange | null {
  const { officialStart, officialEnd, phasePeriods } = edition.calendar;
  if (!("value" in officialStart) || !("value" in officialEnd) || !("value" in phasePeriods)) return null;
  const phase = phasePeriods.value.find(entry => entry.phaseId === phaseId)?.period;
  return {
    startDate: phase && phase.startDate > officialStart.value ? phase.startDate : officialStart.value,
    endDate: phase && phase.endDate < officialEnd.value ? phase.endDate : officialEnd.value
  };
}

function requireScope(config: CalendarSourceConfiguration, source: SaveContext & { editionId: string; competitionId?: string }) {
  if (source.accountId !== config.scope.accountId || source.saveId !== config.scope.saveId ||
      source.editionId !== config.edition.id ||
      (source.competitionId !== undefined && source.competitionId !== config.edition.competitionId)) {
    throw new Error("CALENDAR_SPORTING_SOURCE_SCOPE_MISMATCH");
  }
}

type LeagueMatch = ReturnType<LeagueEngine["matches"]>[number];
function leagueFixture(match: LeagueMatch, config: CalendarSourceConfiguration, notBefore?: string): CalendarFixture {
  if (match.editionId !== config.edition.id) throw new Error("CALENDAR_SPORTING_SOURCE_SCOPE_MISMATCH");
  if (match.result) requireScope(config, match.result);
  const ref = { editionId: match.editionId, matchId: match.id, phaseId: match.phaseId,
    homeClubId: match.home, awayClubId: match.away };
  const placement = config.placement?.(ref);
  return {
    ...ref, competitionId: config.edition.competitionId, groupId: match.groupId, round: match.round, leg: match.leg,
    ...(config.rulesVersion ? { rulesVersion: config.rulesVersion } : {}),
    venueId: placement?.venueId ?? null, fixed: placement?.fixed,
    candidateDates: placement?.candidateDates, dependencies: placement?.dependencies,
    window: approvedWindow(config.edition, match.phaseId), notBefore, plannedDate: match.date ?? null,
    status: match.status, effectiveDate: match.result?.date ?? null,
    result: match.result ? { homeGoals: match.result.homeGoals, awayGoals: match.result.awayGoals } : null
  };
}

/** Only the worker's scoped league instance enters this adapter. Confirmed results repeat that scope. */
export function fromLeague(engine: LeagueEngine, config: CalendarSourceConfiguration): CompetitionCalendarSource {
  const provenance = engine.calendarProvenance();
  requireScope(config, provenance);
  if (config.rulesVersion !== undefined && config.rulesVersion !== provenance.rulesVersion) {
    throw new Error("CALENDAR_SPORTING_SOURCE_RULES_MISMATCH");
  }
  const source = { ...config, rulesVersion: provenance.rulesVersion };
  const fixtures = config.edition.phases.filter(phase => phase.format === "round_robin").flatMap(phase => {
    const parents = new Set(phase.groups.map(group => group.parentGroupId));
    return phase.groups.filter(group => !parents.has(group.id) || Boolean(group.participantClubIds?.length))
      .flatMap(group => engine.matches(phase.id, group.id).map(match => leagueFixture(match, source)));
  });
  return { fixtures, waitingPhases: [] };
}

type CupReceipt = Extract<CupEvent, { type: "cup.match-result-confirmed" }>;
function cupFixtures(matches: readonly CupMatch[], events: readonly CupReceipt[],
  config: CalendarSourceConfiguration, notBefore: (match: CupMatch) => string | undefined): CalendarFixture[] {
  const firstLeg = new Map(matches.filter(match => match.leg === 1).map(match => [match.tieId, match.id]));
  const byMatch = new Map(events.map(event => [event.matchId, event]));
  return matches.map(match => {
    requireScope(config, match);
    const ref = { editionId: match.editionId, matchId: match.id, phaseId: match.phaseId,
      homeClubId: match.homeClubId, awayClubId: match.awayClubId };
    const placement = config.placement?.(ref);
    const predecessor = match.leg === 2 ? firstLeg.get(match.tieId) : undefined;
    if (match.leg === 2 && !predecessor) throw new Error("CALENDAR_CUP_FIRST_LEG_MISSING");
    const dependencies = [...placement?.dependencies ?? []];
    if (predecessor && !dependencies.some(item => item.editionId === match.editionId && item.matchId === predecessor && item.required === "confirmed")) {
      dependencies.push({ editionId: match.editionId, matchId: predecessor, required: "confirmed" });
    }
    const receipt = byMatch.get(match.id);
    if (match.status === "confirmed" && !receipt) throw new Error("CALENDAR_CUP_RESULT_RECEIPT_MISSING");
    return {
      ...ref, competitionId: match.competitionId, rulesVersion: match.rulesVersion, round: match.round, leg: match.leg,
      venueId: placement?.venueId ?? null, fixed: placement?.fixed, candidateDates: placement?.candidateDates,
      dependencies, window: approvedWindow(config.edition, match.phaseId), notBefore: notBefore(match),
      plannedDate: match.plannedDate, status: match.status, effectiveDate: match.effectiveDate,
      result: receipt ? { ...receipt.regulation,
        ...(receipt.extraTime ? { extraTime: receipt.extraTime } : {}),
        ...(receipt.penalties ? { penalties: receipt.penalties } : {}) } : null
    };
  });
}

export function fromCup(engine: CupEngine, config: CalendarSourceConfiguration): CompetitionCalendarSource {
  const floors = new Map(engine.calendarMinimumDates().map(({ round, date }) => [round, date]));
  return {
    fixtures: cupFixtures(engine.matches(), engine.events().filter(event => event.type === "cup.match-result-confirmed"),
      config, match => floors.get(match.round)),
    waitingPhases: []
  };
}

export function fromCupCompetition(engine: CupCompetitionEngine, config: CalendarSourceConfiguration): CompetitionCalendarSource {
  const snapshot = engine.calendarSnapshot();
  requireScope(config, snapshot.scope);
  const minimumDates = new Map(snapshot.minimumDates.map(entry => [entry.phaseId, entry.date]));
  const roundKey = (phaseId: string, round: number) => JSON.stringify([phaseId, round]);
  const roundFloors = new Map(snapshot.roundMinimumDates.map(entry => [roundKey(entry.phaseId, entry.round), entry.date]));
  const cupFloor = (match: CupMatch) => {
    const phase = minimumDates.get(match.phaseId);
    const round = roundFloors.get(roundKey(match.phaseId, match.round));
    return phase && round ? (phase > round ? phase : round) : phase ?? round;
  };
  const leagueSource = { ...config, rulesVersion: snapshot.scope.rulesVersion };
  return {
    fixtures: [
      ...snapshot.league.map(match => leagueFixture(match, leagueSource, minimumDates.get(match.phaseId))),
      ...cupFixtures(snapshot.cup,
        engine.events().filter(event => event.type === "cup.match-result-confirmed"), config, cupFloor)
    ],
    waitingPhases: snapshot.waiting.map(phase => ({ editionId: config.edition.id, ...phase }))
  };
}

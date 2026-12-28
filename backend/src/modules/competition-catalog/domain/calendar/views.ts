import { isDateOnly } from "../validate.js";
import type { DateRange } from "../model.js";
import type { CalendarAppointment, CalendarPending, CalendarPlan, CalendarWaitingPhase } from "./model.js";

export interface CalendarQuery {
  year?: number;
  editionId?: string;
  clubId?: string;
  /** Civil interval with exclusive end, including in the annual view. */
  period?: DateRange;
}

export interface CalendarView {
  scheduled: CalendarAppointment[];
  pending: CalendarPending[];
  waitingPhases: CalendarWaitingPhase[];
}

export function queryCompetitionCalendar(plan: CalendarPlan, query: CalendarQuery = {}): CalendarView {
  let annual: DateRange | undefined;
  if (query.year !== undefined) {
    if (!Number.isInteger(query.year) || query.year < 1 || query.year > 9998) throw new Error("CALENDAR_INVALID_YEAR");
    const year = (number: number) => String(number).padStart(4, "0");
    annual = { startDate: year(query.year) + "-01-01", endDate: year(query.year + 1) + "-01-01" };
  }
  const { period } = query;
  if (period && (!isDateOnly(period.startDate) || !isDateOnly(period.endDate) ||
    period.startDate >= period.endDate)) throw new Error("CALENDAR_INVALID_PERIOD");
  // Pending windows may span years. Compare with the intersection of the filters.
  const interval = annual && period ? {
    startDate: annual.startDate > period.startDate ? annual.startDate : period.startDate,
    endDate: annual.endDate < period.endDate ? annual.endDate : period.endDate
  } : annual ?? period;
  if (interval && interval.startDate >= interval.endDate) return { scheduled: [], pending: [], waitingPhases: [] };
  const matches = ({ fixture }: CalendarAppointment | CalendarPending) =>
    (query.editionId === undefined || fixture.editionId === query.editionId) &&
    (query.clubId === undefined || fixture.homeClubId === query.clubId || fixture.awayClubId === query.clubId);
  return structuredClone({
    scheduled: plan.scheduled.filter(entry => matches(entry) &&
      (!interval || (entry.date >= interval.startDate && entry.date < interval.endDate))),
    pending: plan.pending.filter(entry => {
      const range = entry.fixture.window;
      return matches(entry) && (!range || !interval ||
        (range.endDate >= interval.startDate && range.startDate < interval.endDate));
    }),
    // Waiting phases have no clubs; a club filter cannot attribute an unfilled position.
    waitingPhases: query.clubId === undefined ? plan.waitingPhases.filter(phase =>
      query.editionId === undefined || phase.editionId === query.editionId) : []
  });
}

export function nextCompetitionAppointment(plan: CalendarPlan, clubId: string,
  onOrAfter = plan.worldDate): CalendarAppointment | null {
  if (!isDateOnly(onOrAfter)) throw new Error("CALENDAR_INVALID_DATE");
  const lowerBound = onOrAfter < plan.worldDate ? plan.worldDate : onOrAfter;
  const next = plan.scheduled.find(entry => entry.date >= lowerBound && entry.fixture.status !== "confirmed" &&
    (entry.fixture.homeClubId === clubId || entry.fixture.awayClubId === clubId));
  return next ? structuredClone(next) : null;
}

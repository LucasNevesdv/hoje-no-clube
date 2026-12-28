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
  const windows: DateRange[] = [];
  if (query.year !== undefined) {
    if (!Number.isInteger(query.year) || query.year < 1 || query.year > 9998) throw new Error("CALENDAR_INVALID_YEAR");
    const year = (number: number) => String(number).padStart(4, "0");
    windows.push({ startDate: year(query.year) + "-01-01", endDate: year(query.year + 1) + "-01-01" });
  }
  if (query.period) {
    if (!isDateOnly(query.period.startDate) || !isDateOnly(query.period.endDate) ||
      query.period.startDate >= query.period.endDate) throw new Error("CALENDAR_INVALID_PERIOD");
    windows.push(query.period);
  }
  const matches = ({ fixture }: CalendarAppointment | CalendarPending) =>
    (query.editionId === undefined || fixture.editionId === query.editionId) &&
    (query.clubId === undefined || fixture.homeClubId === query.clubId || fixture.awayClubId === query.clubId);
  return structuredClone({
    scheduled: plan.scheduled.filter(entry => matches(entry) &&
      windows.every(window => entry.date >= window.startDate && entry.date < window.endDate)),
    pending: plan.pending.filter(entry => {
      const range = entry.fixture.window;
      return matches(entry) && (!range || windows.every(window =>
        range.endDate >= window.startDate && range.startDate < window.endDate));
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

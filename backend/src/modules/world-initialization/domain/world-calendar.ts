import { normalizeCompetitionSeason } from "../../catalog/domain/calendar-season.js";

export type CalendarType = "annual" | "crossed" | "unknown";
export type DivisionTemporalState = "upcoming" | "in_progress" | "completed" | "unconfigured";
export interface CalendarReference {
  competitionSeason: string;
  extraFields: Record<string, unknown>;
}
export interface CalendarReferenceInput {
  competitionSeason: unknown;
  extraFields?: unknown;
}
export interface DivisionCalendar {
  type: CalendarType;
  startDate: string | null;
  endDate: string | null;
  endYear: number | null;
  seasonLabel: string | null;
  startMonth: number | null;
  monthOrigin: "informed" | "game_convention" | "unknown";
}

/** Source season labels identify provenance; career entry is always in 2027. */
export function normalizeCalendarReference(reference: CalendarReferenceInput): CalendarReference {
  const extraFields = reference.extraFields ?? {};
  if (typeof extraFields !== "object" || extraFields === null || Array.isArray(extraFields)) {
    throw new Error("CALENDAR_METADATA_INVALID");
  }
  return {
    competitionSeason: normalizeCompetitionSeason(reference.competitionSeason),
    extraFields: extraFields as Record<string, unknown>
  };
}

export function describeDivisionCalendar(reference: CalendarReferenceInput, worldDate = "2027-07-01"): DivisionCalendar {
  const normalized = normalizeCalendarReference(reference);
  const hint = normalized.extraFields.tipo_calendario_teste ?? normalized.extraFields.calendar_type;
  const crossedSeason = /^\d{4}\s*[/-]\s*(\d{2}|\d{4})$/.test(normalized.competitionSeason);
  const annualSeason = /^\d{4}$/.test(normalized.competitionSeason);
  const crossed = hint === "crossed" || (hint !== "annual" && crossedSeason);
  const annual = !crossed && annualSeason;
  if (!crossed && !annual) return {
    type: "unknown", startDate: null, endDate: null, endYear: null,
    seasonLabel: null, startMonth: null, monthOrigin: "unknown"
  };
  const supplied = normalized.extraFields.mes_inicio_temporada ?? normalized.extraFields.calendar_start_month;
  const month = supplied === undefined || supplied === null ? null : Number(supplied);
  if (month !== null && (!Number.isInteger(month) || month < 1 || month > 12)) {
    throw new Error("CALENDAR_START_MONTH_INVALID");
  }
  const startMonth = crossed ? month ?? 7 : 1;
  const worldYear = Number(worldDate.slice(0, 4));
  const startYear = worldYear - (crossed && worldDate < date(worldYear, startMonth, 1) ? 1 : 0);
  const endYear = startYear + (crossed ? 1 : 0);
  const endSource = normalized.extraFields.calendar_end_date ?? normalized.extraFields.data_fim_temporada;
  let endDate: string | null = null;
  if (typeof endSource === "string" && /^\d{4}-\d{2}-\d{2}$/.test(endSource)) {
    const endMonth = Number(endSource.slice(5, 7));
    const year = crossed && endMonth < startMonth ? endYear : startYear;
    endDate = `${year}${endSource.slice(4)}`;
    const parsed = new Date(`${endDate}T00:00:00Z`);
    if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== endDate) throw new Error("CALENDAR_END_DATE_INVALID");
  }
  return {
    type: crossed ? "crossed" : "annual",
    startDate: date(startYear, startMonth, 1), endDate, endYear,
    seasonLabel: crossed ? `${startYear}/${String(endYear).slice(-2)}` : String(startYear),
    startMonth, monthOrigin: crossed && month !== null ? "informed" : "game_convention"
  };
}

export function resolveSelectedWorldDate(reference: CalendarReferenceInput): string {
  const calendar = describeDivisionCalendar(reference);
  if (calendar.type === "unknown") throw new Error("CALENDAR_TYPE_UNSUPPORTED");
  return date(2027, calendar.startMonth!, 1);
}

export function divisionTemporalState(reference: CalendarReferenceInput, worldDate: string): {
  calendar: DivisionCalendar; temporalState: DivisionTemporalState
} {
  const calendar = describeDivisionCalendar(reference, worldDate);
  const temporalState = !calendar.startDate ? "unconfigured"
    : worldDate < calendar.startDate ? "upcoming"
      : calendar.endDate && worldDate > calendar.endDate ? "completed" : "in_progress";
  return { calendar, temporalState };
}

function date(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

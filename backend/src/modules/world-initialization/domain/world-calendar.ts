export type CalendarType = "annual" | "crossed" | "unknown";
export type DivisionTemporalState = "upcoming" | "in_progress" | "unconfigured";

export interface CalendarReference {
  competitionSeason: string;
  extraFields: Record<string, unknown>;
}

export interface DivisionCalendar {
  type: CalendarType;
  startDate: string | null;
  endYear: number | null;
}

const seasonRangePattern = /^(\d{4})\s*[/-]\s*(\d{2}|\d{4})$/;
const singleYearPattern = /^\d{4}$/;

export function describeDivisionCalendar(reference: CalendarReference): DivisionCalendar {
  const hint = calendarHint(reference.extraFields);
  const range = seasonRangePattern.exec(reference.competitionSeason.trim());
  if (hint === "crossed" || range) {
    if (!range) return { type: "crossed", startDate: null, endYear: null };
    const startYear = Number(range[1]);
    const endPart = range[2]!;
    const endYear = endPart.length === 2
      ? Number(`${String(startYear).slice(0, 2)}${endPart}`)
      : Number(endPart);
    const month = readMonth(reference.extraFields);
    if (!month || month < 1 || month > 12) {
      return { type: "crossed", startDate: null, endYear };
    }
    return {
      type: "crossed",
      startDate: `${startYear}-${String(month).padStart(2, "0")}-01`,
      endYear
    };
  }

  if (hint === "annual" || singleYearPattern.test(reference.competitionSeason.trim())) {
    return { type: "annual", startDate: "2027-01-01", endYear: 2027 };
  }

  return { type: "unknown", startDate: null, endYear: null };
}

export function resolveSelectedWorldDate(reference: CalendarReference): string {
  const calendar = describeDivisionCalendar(reference);
  if (calendar.type === "annual") return "2027-01-01";
  if (calendar.type === "crossed" && calendar.startDate) return calendar.startDate;
  if (calendar.type === "crossed") {
    throw new Error("CALENDAR_START_MONTH_MISSING");
  }
  throw new Error("CALENDAR_TYPE_UNSUPPORTED");
}

export function divisionTemporalState(
  reference: CalendarReference,
  worldDate: string
): { calendar: DivisionCalendar; temporalState: DivisionTemporalState } {
  const calendar = describeDivisionCalendar(reference);
  if (!calendar.startDate || calendar.endYear === null) {
    return { calendar, temporalState: "unconfigured" };
  }
  if (worldDate < calendar.startDate) {
    return { calendar, temporalState: "upcoming" };
  }
  const worldYear = Number(worldDate.slice(0, 4));
  if (worldYear > calendar.endYear) {
    return { calendar, temporalState: "unconfigured" };
  }
  return { calendar, temporalState: "in_progress" };
}

function calendarHint(extraFields: Record<string, unknown>): CalendarType | null {
  const hint = extraFields.tipo_calendario_teste ?? extraFields.calendar_type;
  if (hint === "annual" || hint === "crossed") return hint;
  return null;
}

function readMonth(extraFields: Record<string, unknown>): number | null {
  const value = extraFields.mes_inicio_temporada ?? extraFields.calendar_start_month;
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^\d{1,2}$/.test(value)) return Number(value);
  return null;
}

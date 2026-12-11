/** Normalize catalog JSON values without mutating the imported source document. */
export function normalizeCompetitionSeason(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 1000 && value <= 9999) {
    return String(value);
  }
  throw new Error("CALENDAR_SEASON_INVALID");
}

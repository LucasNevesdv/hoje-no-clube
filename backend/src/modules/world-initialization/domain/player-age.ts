export type PlayerAgeBasis = "birth_date" | "base_age_2026_estimate" | "unknown";

export interface PlayerAgeAtWorldDate {
  ageYears: number | null;
  basis: PlayerAgeBasis;
}

export function calculatePlayerAgeAtWorldDate(
  birthDate: string | null,
  baseAge2026: number | null,
  worldDate: string
): PlayerAgeAtWorldDate {
  if (birthDate && isCalendarDate(birthDate) && isCalendarDate(worldDate)) {
    if (birthDate > worldDate) return { ageYears: null, basis: "unknown" };
    const [birthYear, birthMonth, birthDay] = birthDate.split("-").map(Number);
    const [worldYear] = worldDate.split("-").map(Number);
    const birthday = birthMonth === 2 && birthDay === 29 && !isLeapYear(worldYear!)
      ? `${worldYear}-03-01`
      : `${worldYear}-${String(birthMonth).padStart(2, "0")}-${String(birthDay).padStart(2, "0")}`;
    return {
      ageYears: worldYear! - birthYear! - Number(worldDate < birthday),
      basis: "birth_date"
    };
  }

  if (baseAge2026 !== null && Number.isInteger(baseAge2026) && baseAge2026 >= 0) {
    return {
      ageYears: baseAge2026 + Number(worldDate.slice(0, 4)) - 2026,
      basis: "base_age_2026_estimate"
    };
  }
  return { ageYears: null, basis: "unknown" };
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day;
}

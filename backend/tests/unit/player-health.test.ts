import { describe, expect, it, vi } from "vitest";
import { applyHealthExposure, initialHealth, recoverHealth, dayNumber, PlayerHealthError, type HealthState } from "../../src/modules/player-health/domain/model.js";

describe("TASK030 physical health", () => {
  const strictOriginalDayNumber = (date: unknown) => {
    const time = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) throw new PlayerHealthError("health_date_invalid");
    return time / 86400000;
  };
  it("preserves the original strict ISO parser across leap days, centuries, epoch and malformed types", () => {
    const values: unknown[] = ["0000-01-01", "0000-02-29", "0099-12-31", "1600-02-29", "1900-02-28", "1900-02-29",
      "1969-12-31", "1970-01-01", "2000-02-29", "2100-02-29", "2400-02-29", "9999-12-31", "2027-02-29", "2028-02-29",
      "2028-02-30", "2027-13-01", "9999-99-99", "2027-00-01", "2027-01-00", "2027-1-01", "2027-01-01T00:00:00Z", "", " 2027-01-01",
      null, undefined, 0, NaN, true, {}, [], Object("2027-01-01")];
    for (const value of values) {
      let expected: number;
      try { expected = strictOriginalDayNumber(value); } catch {
        expect(() => dayNumber(value as string)).toThrow(expect.objectContaining({ constructor: PlayerHealthError, code: "health_date_invalid" }));
        continue;
      }
      expect(dayNumber(value as string)).toBe(expected);
      expect(dayNumber(value as string)).toBe(expected);
    }
  });
  it("bounds valid-date retention to 512 entries and never retains invalid dates", () => {
    const base = Date.parse("6000-01-01T00:00:00Z");
    const dates = Array.from({ length: 2048 }, (_, i) => new Date(base + i * 86400000).toISOString().slice(0, 10));
    const parse = vi.spyOn(Date, "parse");
    try {
      for (const [i, date] of dates.entries()) expect(dayNumber(date)).toBe((base + i * 86400000) / 86400000);
      parse.mockClear();
      for (let i = 1536; i < dates.length; i++) dayNumber(dates[i]!);
      expect(parse).not.toHaveBeenCalled();
      for (let i = 0; i < 2048; i++) expect(() => dayNumber(`${i}-99-99`)).toThrow(PlayerHealthError);
      parse.mockClear();
      for (let i = 1536; i < dates.length; i++) dayNumber(dates[i]!);
      expect(parse).not.toHaveBeenCalled();
      dayNumber(dates[0]!);
      expect(parse).toHaveBeenCalledTimes(1);
      parse.mockClear();
      dayNumber(dates[1536]!);
      expect(parse).toHaveBeenCalledTimes(1);
    } finally { parse.mockRestore(); }
  });
  const tired: HealthState = { ...initialHealth("person", "2027-12-29"), conditionBps: 2000,
    injury: { injuryId: "injury", startedOn: "2027-12-29", diagnosis: "muscle_strain", severity: "moderate",
      forecastReturnOn: "2028-01-08", recoveryUnitsRemaining: 10000, lastProgressOn: "2027-12-29" } };
  it.each([0, 1, 35, 45, 90, 120])("accounts %i actual minutes", minutes => {
    const before = initialHealth("person", "2027-01-01");
    const after = applyHealthExposure(before, before.assessedOn, { minutes, endurance: 70, intensityBps: 10000, position: "CM" });
    expect(after.conditionBps).toBe(10000 - Math.round(minutes * 0.92) * 25);
    expect(before.conditionBps).toBe(10000);
    expect(after.loadBuckets.length).toBe(minutes ? 1 : 0);
  });
  it.each([0, 1, 3, 7])("projects %i days without mutation", days => {
    const on = new Date(Date.UTC(2027, 11, 29 + days)).toISOString().slice(0, 10);
    expect(recoverHealth(tired, on).conditionBps).toBe(Math.min(10000, 2000 + days * 1150));
    expect(tired.conditionBps).toBe(2000);
  });
  it("has equivalent daily and interval recovery, including staff changes and year boundary", () => {
    const staff = [{ from: "2028-01-01", until: "2028-01-04", qualityBps: 8000 }];
    const end = recoverHealth(tired, "2028-01-05", staff);
    let daily = tired;
    for (const on of ["2027-12-30", "2027-12-31", "2028-01-01", "2028-01-02", "2028-01-03", "2028-01-04", "2028-01-05"]) daily = recoverHealth(daily, on, staff);
    expect(daily).toEqual(end);
    expect(end.injury?.recoveryUnitsRemaining).toBe(1800);
    expect(recoverHealth(tired, "2028-01-05").injury?.recoveryUnitsRemaining).toBe(3000);
    expect(recoverHealth(tired, "2028-01-08").injury).toBeNull();
  });
  it("rejects malformed health, retroactive dates and overlapping physiotherapy", () => {
    expect(() => recoverHealth({ ...tired, conditionBps: NaN }, "2028-01-01")).toThrow();
    expect(() => recoverHealth(tired, "2027-12-28")).toThrow();
    expect(() => recoverHealth(tired, "2028-01-02", [
      { from: "2028-01-01", until: "2028-01-03", qualityBps: 1000 },
      { from: "2028-01-02", until: "2028-01-04", qualityBps: 2000 }
    ])).toThrow();
  });
});

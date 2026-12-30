import { describe, expect, it } from "vitest";
import { applyHealthExposure, initialHealth, recoverHealth, type HealthState } from "../../src/modules/player-health/domain/model.js";

describe("TASK030 physical health", () => {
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

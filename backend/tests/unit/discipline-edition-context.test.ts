import { describe, expect, it } from "vitest";
import { disciplineEditionContext } from "../../src/modules/discipline/domain/edition-context.js";
const claim = (value: string) => ({ status: "approved", value, decisionRef: "test", rationale: "Synthetic QA" });
const definition = (start: string, end: string) => ({ edition: { id: "edition", competitionId: "competition", calendar: {
  officialStart: claim(start), officialEnd: claim(end), phasePeriods: { value: [{ phaseId: "first", period: { startDate: start, endDate: "2027-06-01" } }] }
} } });
describe("TASK030 edition lifecycle context", () => {
  it("keeps annual edition active through final day and ignores phase boundaries", () => {
    const source = definition("2027-01-01", "2027-12-31");
    for (const on of ["2027-06-02", "2027-12-31"]) expect(disciplineEditionContext("competition", "edition", on, source, false).status).toBe("active");
    expect(disciplineEditionContext("competition", "edition", "2028-01-01", source, false).status).toBe("closed");
  });
  it("preserves crossed edition through civil-year boundary and a summer pause inside its window", () => {
    const source = definition("2027-07-01", "2028-06-30");
    for (const on of ["2027-12-31", "2028-01-01", "2028-06-30"]) expect(disciplineEditionContext("competition", "edition", on, source, false).status).toBe("active");
    expect(disciplineEditionContext("competition", "edition", "2028-07-01", source, false).status).toBe("closed");
  });
  it("cannot forgive unresolved matches, phases, conflicts or unknown rules after the end", () => {
    expect(disciplineEditionContext("competition", "edition", "2028-01-01", definition("2027-01-01", "2027-12-31"), true).status).toBe("unknown");
    expect(disciplineEditionContext("competition", "edition", "2028-01-01", null, false).status).toBe("unknown");
    expect(disciplineEditionContext("wrong-competition", "edition", "2028-01-01", definition("2027-01-01", "2027-12-31"), false).status).toBe("unknown");
  });
});

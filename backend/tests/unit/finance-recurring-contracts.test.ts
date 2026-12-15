import { describe, expect, it } from "vitest";
import { addCalendarMonths, initialRevenueForCompetence, monthBounds, salaryForCompetence,
  splitContractTotal, type EffectiveSalaryTerm } from "../../src/modules/finance/domain/recurring-contracts.js";

const salary: EffectiveSalaryTerm = {
  termId: "t1", kind: "player", subjectId: "p1", subjectName: "Atleta", clubId: "c1",
  startsOn: "2028-02-10", endsOn: "2028-03-10", monthlySalaryCents: "2901"
};

describe("contratos recorrentes", () => {
  it("usa calendário real e intervalo de responsabilidade [início,fim)", () => {
    expect(monthBounds("2028-02")).toEqual({ start: "2028-02-01", end: "2028-03-01", dueDate: "2028-02-29", days: 29 });
    expect(addCalendarMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(salaryForCompetence(salary, "2028-01")).toBeNull();
    expect(salaryForCompetence(salary, "2028-02")?.amountCents).toBe("2001");
    expect(salaryForCompetence(salary, "2028-03")?.amountCents).toBe("842");
    expect(salaryForCompetence(salary, "2028-04")).toBeNull();
  });

  it("corta no dia da transferência e não duplica responsabilidade", () => {
    const original = { ...salary, startsOn: "2027-01-01", endsOn: "2027-01-16", monthlySalaryCents: "3100" };
    const receiving = { ...salary, termId: "t2", clubId: "c2", startsOn: "2027-01-16", endsOn: "2027-02-01", monthlySalaryCents: "3100" };
    expect(salaryForCompetence(original, "2027-01")?.amountCents).toBe("1500");
    expect(salaryForCompetence(receiving, "2027-01")?.amountCents).toBe("1600");
  });

  it("concilia parcelas em centavos sem crédito anual extra", () => {
    const portions = splitContractTotal("1001", 12);
    expect(portions.reduce((sum, value) => sum + BigInt(value), 0n)).toBe(1001n);
    expect(portions.slice(0, 5)).toEqual(Array(5).fill("84"));
    expect(() => splitContractTotal("11", 12)).toThrow();
  });

  it("respeita aniversário mensal e anual de contrato iniciado no meio do mês", () => {
    const monthly = { startsOn: "2027-01-15", durationMonths: 12, payment: "mensal" as const,
      annualCents: "1200", monthlyCents: "100" };
    expect(initialRevenueForCompetence(monthly, "2027-01")).toBeNull();
    expect(initialRevenueForCompetence(monthly, "2027-02")?.dueDate).toBe("2027-02-14");
    expect(initialRevenueForCompetence(monthly, "2028-01")?.dueDate).toBe("2028-01-14");
    expect(initialRevenueForCompetence(monthly, "2028-02")).toBeNull();
    const annual = { ...monthly, payment: "anual" as const };
    expect(initialRevenueForCompetence(annual, "2027-12")).toBeNull();
    expect(initialRevenueForCompetence(annual, "2028-01")?.amountCents).toBe("1200");
  });

  it("encerra TV inicial após 12 parcelas e patrocínio após 24", () => {
    const tv = { startsOn: "2027-01-01", durationMonths: 12, payment: "mensal" as const,
      annualCents: "120000", monthlyCents: "10000" };
    expect(initialRevenueForCompetence(tv, "2027-12")?.installmentNumber).toBe(12);
    expect(initialRevenueForCompetence(tv, "2028-01")).toBeNull();
    expect(initialRevenueForCompetence(tv, "2031-12")).toBeNull();
    const sponsor = { ...tv, durationMonths: 24 };
    expect(initialRevenueForCompetence(sponsor, "2028-12")?.installmentNumber).toBe(24);
    expect(initialRevenueForCompetence(sponsor, "2029-01")).toBeNull();
  });
});

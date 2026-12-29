import { describe, expect, it } from "vitest";
import { addCalendarMonths, catalogMoneyCents, catalogRevenueDueDate, createInitialRevenueEvaluator,
  initialRevenueForCompetence, monthBounds, salaryForCompetence,
  splitContractTotal, type EffectiveSalaryTerm } from "../../src/modules/finance/domain/recurring-contracts.js";
import { planDailyRecurringBatches } from '../../src/modules/finance/application/daily-recurring-plan.js';
import { generateRecurringInputs } from '../../src/modules/finance/application/recurring-inputs.js';
import { nodePayloadHasher } from '../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';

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

  it("compartilha as datas sem misturar parcelas, prazos ou periodicidades dos contratos", () => {
    const evaluate = createInitialRevenueEvaluator("2028-01-31", "2028-02");
    const tv = { durationMonths: 12, payment: "mensal" as const, annualCents: "1001" };
    const sponsor = { durationMonths: 24, payment: "mensal" as const, annualCents: "1200", monthlyCents: "100" };
    expect(evaluate(tv)).toEqual({ competence: "2028-02", installmentNumber: 1, dueDate: "2028-02-28", amountCents: "84" });
    expect(evaluate({ ...sponsor, payment: "anual" })).toBeNull();
    expect(evaluate({ ...tv, durationMonths: 0 })).toBeNull();
    expect(evaluate(sponsor)?.amountCents).toBe("100");
    expect(evaluate(tv)?.amountCents).toBe("84");
    expect(() => evaluate({ ...sponsor, monthlyCents: "101" })).toThrow("Parcela mensal não concilia");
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

  it("reconciles monthly cents without paying the informative annual total again", () => {
    const annualCents = catalogMoneyCents("120000.00");
    const tv = { startsOn: "2027-01-01", durationMonths: 12, payment: "mensal" as const,
      annualCents, monthlyCents: catalogMoneyCents("10000.00") };
    const tvInstallments = Array.from({ length: 13 }, (_, index) =>
      initialRevenueForCompetence(tv, `${2027 + Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`));
    expect(tvInstallments.slice(0, 12).every((installment) => installment !== null)).toBe(true);
    expect(tvInstallments[12]).toBeNull();
    expect(tvInstallments.slice(0, 12).reduce((sum, installment) => sum + BigInt(installment!.amountCents), 0n)).toBe(12_000_000n);
    expect(tvInstallments.slice(0, 12).map((installment) => installment?.amountCents)).toEqual(Array(12).fill("1000000"));

    const sponsor = { ...tv, durationMonths: 24 };
    const sponsorInstallments = Array.from({ length: 25 }, (_, index) =>
      initialRevenueForCompetence(sponsor, `${2027 + Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`));
    expect(sponsorInstallments.slice(0, 24).every((installment) => installment !== null)).toBe(true);
    expect(sponsorInstallments[24]).toBeNull();
    expect(sponsorInstallments.slice(0, 24).reduce((sum, installment) => sum + BigInt(installment!.amountCents), 0n)).toBe(24_000_000n);
    expect(catalogMoneyCents("10000.08")).toBe("1000008");
  });
});

describe('agendamento do vencimento contratual das receitas', () => {
  const clubs = Array.from({ length: 17 }, (_, index) => ({
    id: `clube-${String(index).padStart(2, '0')}`, name: `Clube ${index}`,
    financial_data: {
      televisao: { pagamento: 'mensal', valor_anual: '1.23' },
      patrocinios_iniciais: [
        { categoria: 'master', empresa: 'Master', duracao_anos: 2, pagamento: 'mensal', valor_anual: '24.00', valor_mensal: '2.00' },
        { categoria: 'comum', empresa: 'Comum', duracao_anos: 2, pagamento: 'mensal', valor_anual: '3.62' },
        { categoria: 'proposta', empresa: 'Oferta', duracao_anos: 1, pagamento: 'mensal', valor_anual: '12.00' }
      ]
    }
  }));

  it.each([
    ['2028-01-31', '2028-02-27', '2028-02-28'], ['2028-01-15', '2028-02-13', '2028-02-14'],
    ['2027-01-31', '2027-02-26', '2027-02-27'], ['2028-01-01', '2028-02-28', '2028-02-29']
  ])('retoma a carteira de %s no dia certo, com os itens e centavos contratados', (origin, before, dueDate) => {
    const competence = dueDate.slice(0, 7);
    const prior = { competence: `${origin.slice(0, 7)}-01`, cursorClubId: null, completed: true };
    const remaining = clubs.slice(3);
    const progress = { schedule: { competence: `${competence}-01`, cursorClubId: clubs[2]!.id, completed: false }, due: prior };
    const contracts = { origin, clubs, terms: [] };
    const unchanged = planDailyRecurringBatches(contracts, before, progress, [], 'catalog', nodePayloadHasher);
    expect(unchanged.batches).toEqual([]);
    expect(unchanged.finalProgress).toEqual(progress);
    const onTime = planDailyRecurringBatches(contracts, dueDate, progress, [], 'catalog', nodePayloadHasher);
    const expected = generateRecurringInputs({ ...contracts, clubs: remaining }, competence, 'schedule', nodePayloadHasher);
    expect(onTime.batches[0]?.inputs).toEqual(expected);
    expect(expected).toHaveLength(remaining.length * 3);
    expect(expected.every(installment => installment.dueDate === dueDate)).toBe(true);
    expect(expected.slice(0, 3).map(installment => installment.amountCents)).toEqual(['11', '200', '31']);
    expect(onTime.finalProgress.schedule).toEqual({ competence: `${competence}-01`, cursorClubId: null, completed: true });
    const catchup = planDailyRecurringBatches(contracts, `${competence}-${monthBounds(competence).days}`, progress, [],
      'catalog', nodePayloadHasher);
    expect(catchup.batches[0]?.inputs).toEqual(expected);
  });

  it('conserva o vencimento e a parcela única dos vínculos anuais', () => {
    const origin = '2028-01-31';
    const term = { startsOn:origin, durationMonths:12, payment:'anual' as const, annualCents:'000123456' };
    expect(initialRevenueForCompetence(term, '2028-12')).toBeNull();
    expect(catalogRevenueDueDate(origin, '2029-01')).toBe('2029-01-30');
    expect(initialRevenueForCompetence(term, '2029-01')).toEqual({ competence:'2029-01', dueDate:'2029-01-30',
      installmentNumber:1, amountCents:'000123456' });
  });
});

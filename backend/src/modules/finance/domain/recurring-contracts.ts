import { assertCalendarDate } from "./obligations.js";
import { FinanceInputError, POSTGRES_BIGINT_MAX } from "./ledger.js";

type PlayerContractStateCode =
  | "FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE"
  | "FINANCE_RECURRING_INITIAL_CONTRACT_MISSING"
  | "FINANCE_RECURRING_CONTRACT_DATES_MISSING"
  | "FINANCE_RECURRING_PLAYER_TERM_OCCURRENCE_INVALID"
  | "FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID";

export class FinancePlayerContractStateError extends Error {
  constructor(readonly code: PlayerContractStateCode, subjectId?: string) {
    super(subjectId ? code + ":" + subjectId : code);
  }
}

export interface EffectiveSalaryTerm {
  termId: string;
  kind: "player" | "staff";
  subjectId: string;
  subjectName: string;
  clubId: string;
  startsOn: string;
  endsOn: string;
  monthlySalaryCents: string;
}

export interface RecurringInstallment {
  competence: string;
  dueDate: string;
  amountCents: string;
  installmentNumber: number;
}

export function monthBounds(competence: string): { start: string; end: string; dueDate: string; days: number } {
  if (!/^\d{4}-\d{2}$/.test(competence)) throw new FinanceInputError("Competência inválida.");
  const start = `${competence}-01`;
  assertCalendarDate(start);
  const date = new Date(`${start}T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  const end = date.toISOString().slice(0, 10);
  const due = new Date(date.getTime() - 86_400_000);
  return { start, end, dueDate: due.toISOString().slice(0, 10), days: due.getUTCDate() };
}

export function addCalendarMonths(date: string, count: number): string {
  assertCalendarDate(date);
  if (!Number.isSafeInteger(count)) throw new FinanceInputError("Deslocamento mensal inválido.");
  const day = Number(date.slice(8));
  const result = new Date(`${date.slice(0, 7)}-01T00:00:00.000Z`);
  result.setUTCMonth(result.getUTCMonth() + count);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result.toISOString().slice(0, 10);
}

/** Calendar revenue is materialized on its actual due day, never at month opening. */
export function catalogRevenueDueDate(origin: string, competence: string): string {
  assertCalendarDate(origin);
  const bounds = monthBounds(competence);
  if (competence === origin.slice(0, 7)) return bounds.dueDate;
  const months = (Number(competence.slice(0, 4)) - Number(origin.slice(0, 4))) * 12
    + Number(competence.slice(5, 7)) - Number(origin.slice(5, 7));
  if (months < 0) throw new FinanceInputError("Competência anterior ao início da carreira.");
  const originDay = Number(origin.slice(8, 10));
  if (originDay === 1) return bounds.dueDate;
  // The anniversary still falls inside this month after clamping, even when
  // the original day is the 31st. The installment is due the day before it.
  const dueDay = Math.min(originDay, bounds.days) - 1;
  return `${competence}-${String(dueDay).padStart(2, "0")}`;
}

/** Responsibility is [startsOn, endsOn). Half cents round up. */
export function salaryForCompetence(term: EffectiveSalaryTerm, competence: string,
  knownBounds?: ReturnType<typeof monthBounds>, validatedDates?: Set<string>): RecurringInstallment | null {
  if (!validatedDates?.has(term.startsOn)) {
    assertCalendarDate(term.startsOn);
    validatedDates?.add(term.startsOn);
  }
  if (!validatedDates?.has(term.endsOn)) {
    assertCalendarDate(term.endsOn);
    validatedDates?.add(term.endsOn);
  }
  if (term.endsOn <= term.startsOn) throw new FinanceInputError("Vigência salarial inválida.");
  const bounds = knownBounds ?? monthBounds(competence);
  const first = term.startsOn > bounds.start ? term.startsOn : bounds.start;
  const last = term.endsOn < bounds.end ? term.endsOn : bounds.end;
  if (first >= last) return null;
  const monthly = BigInt(term.monthlySalaryCents);
  if (monthly < 0n || monthly > POSTGRES_BIGINT_MAX) throw new FinanceInputError("Salário inválido.");
  // An entire civil month produces exactly the stored monthly amount.
  if (first === bounds.start && last === bounds.end) {
    if (monthly === 0n) return null;
    return { competence, dueDate: bounds.dueDate, amountCents: monthly.toString(), installmentNumber: 1 };
  }
  const days = (Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000;
  const amount = (monthly * BigInt(days) + BigInt(bounds.days) / 2n) / BigInt(bounds.days);
  if (amount === 0n) return null;
  return { competence, dueDate: bounds.dueDate, amountCents: amount.toString(), installmentNumber: 1 };
}

/** A contract total is partitioned exactly; any remainder goes to earlier installments. */
export function splitContractTotal(totalCents: string, count: number): string[] {
  const { basic, remainder } = splitContractParts(totalCents, count);
  return Array.from({ length: count }, (_, index) => (basic + (BigInt(index) < remainder ? 1n : 0n)).toString());
}

function splitContractParts(totalCents: string, count: number): { basic: bigint; remainder: bigint } {
  if (!/^\d+$/.test(totalCents) || !Number.isSafeInteger(count) || count < 1 || count > 32767) {
    throw new FinanceInputError("Parcelamento contratual inválido.");
  }
  const total = BigInt(totalCents);
  if (total < 1n || total > POSTGRES_BIGINT_MAX) throw new FinanceInputError("Valor contratual inválido.");
  if (total < BigInt(count)) throw new FinanceInputError("O contrato não comporta parcelas positivas.");
  const divisor = BigInt(count);
  return { basic: total / divisor, remainder: total % divisor };
}

export function catalogMoneyCents(value: unknown): string {
  const text = String(value);
  if ((typeof value !== "string" && typeof value !== "number") || !/^\d+(?:\.\d{1,2})?$/.test(text)) {
    throw new FinanceInputError("Valor monetário do catálogo inválido.");
  }
  const [whole, fraction = ""] = text.split(".");
  const cents = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (cents > POSTGRES_BIGINT_MAX) throw new FinanceInputError("Valor monetário do catálogo excede o limite.");
  return cents.toString();
}

export interface InitialRevenueContract {
  startsOn: string;
  durationMonths: number | null;
  payment: "mensal" | "anual";
  annualCents: string;
  monthlyCents?: string;
}

export function initialRevenueForCompetence(contract: InitialRevenueContract, competence: string): RecurringInstallment | null {
  return createInitialRevenueEvaluator(contract.startsOn, competence)(contract);
}

/** TV and sponsorship contracts in one career share their origin and candidate payment dates. */
export function createInitialRevenueEvaluator(startsOn: string, competence: string):
  (contract: Omit<InitialRevenueContract, 'startsOn'>) => RecurringInstallment | null {
  let calendar: { bounds: ReturnType<typeof monthBounds>; approximate: number; dates: Map<number, string> } | undefined;
  return contract => {
    if (!calendar) {
      assertCalendarDate(startsOn);
      const bounds = monthBounds(competence);
      const firstMonth = startsOn.slice(0, 7);
      const approximate = (Number(competence.slice(0, 4)) - Number(firstMonth.slice(0, 4))) * 12
        + Number(competence.slice(5, 7)) - Number(firstMonth.slice(5, 7));
      calendar = { bounds, approximate, dates: new Map() };
    }
    return evaluateInitialRevenue(contract, competence, startsOn, calendar);
  };
}

function evaluateInitialRevenue(contract: Omit<InitialRevenueContract, 'startsOn'>, competence: string, startsOn: string,
  calendar: { bounds: ReturnType<typeof monthBounds>; approximate: number; dates: Map<number, string> }): RecurringInstallment | null {
  const { bounds, approximate, dates } = calendar;
  const annual = BigInt(contract.annualCents);
  if (annual < 1n || annual > POSTGRES_BIGINT_MAX) throw new FinanceInputError("Receita anual inválida.");
  if (contract.payment !== "mensal" && contract.payment !== "anual") throw new FinanceInputError("Periodicidade contratual inválida.");
  const installments = contract.payment === "mensal"
    ? contract.monthlyCents ? null : splitContractParts(contract.annualCents, 12) : null;
  if (contract.monthlyCents && BigInt(contract.monthlyCents) * 12n !== annual) {
    throw new FinanceInputError("Parcela mensal não concilia com o valor anual.");
  }
  for (let elapsed = Math.max(0, approximate - 1); elapsed <= approximate + 1; elapsed += 1) {
    if (contract.durationMonths !== null && elapsed >= contract.durationMonths) continue;
    if (contract.payment === "anual" && elapsed % 12 !== 11) continue;
    let dueDate = dates.get(elapsed);
    if (dueDate === undefined) {
      const nextDue = new Date(`${addCalendarMonths(startsOn, elapsed + 1)}T00:00:00.000Z`);
      nextDue.setUTCDate(nextDue.getUTCDate() - 1);
      dueDate = nextDue.toISOString().slice(0, 10);
      dates.set(elapsed, dueDate);
    }
    if (dueDate < bounds.start || dueDate >= bounds.end) continue;
    const amountCents = contract.payment === "mensal"
      ? contract.monthlyCents ?? (installments!.basic + (BigInt(elapsed % 12) < installments!.remainder ? 1n : 0n)).toString()
      : contract.annualCents;
    if (!/^\d+$/.test(amountCents) || BigInt(amountCents) < 1n) throw new FinanceInputError("Parcela contratual inválida.");
    return { competence, dueDate, amountCents, installmentNumber: contract.payment === "mensal" ? elapsed + 1 : Math.floor(elapsed / 12) + 1 };
  }
  return null;
}

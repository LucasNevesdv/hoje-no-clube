import { salaryForCompetence, type EffectiveSalaryTerm } from "../../finance/domain/recurring-contracts.js";

export function nextCivilDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

export function nextSalaryDue(term: EffectiveSalaryTerm, worldDate: string): string | null {
  if (term.endsOn <= `${worldDate.slice(0,7)}-01` || BigInt(term.monthlySalaryCents) <= 0n) return null;
  const first = term.startsOn > worldDate ? term.startsOn : worldDate;
  const month = `${first.slice(0,7)}-01`;
  for (const candidate of [month, shiftMonth(month)]) {
    const due = salaryForCompetence(term, candidate.slice(0,7));
    if (due && due.dueDate > worldDate) return due.dueDate;
  }
  return null;
}

function shiftMonth(month: string): string {
  const date = new Date(`${month}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0,10);
}

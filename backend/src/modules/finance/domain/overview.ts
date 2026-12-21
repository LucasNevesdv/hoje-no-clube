export interface CommitmentIdentity { sourceType: string; sourceId: string; installmentNumber: number; cents: string; date: string; direction: "payable" | "receivable"; state: string }
export interface PeriodComposition {
  categories: { category: string; revenueCents: string; expenseCents: string; resultCents: string }[];
  operationalResultCents: string; nonOperationalCents: string; financingCents: string; netCents: string;
}
export interface CashMovement {
  id: string; date: string; recordedAt: string; cents: string;
  classification: string; category: string; originalTransactionId: string | null;
  groupObligationId?: string | null;
  revenueGroupObligationId?: string | null;
  originalDate?: string | null; originalClassification?: string | null;
}
export interface OpenCommitment {
  id: string; date: string; cents: string; direction: "payable" | "receivable";
  state: string; category: string; beneficiary: string;
}
export interface FinanceOverview {
  saveId: string; clubId: string; gameDate: string; revision: string;
  period: { kind: "month" | "year"; start: string; end: string };
  summary: { openingCents: string; cashCents: string; netCents: string; revenueCents: string;
    expenseCents: string; overdueCents: string; pendingProcessingCents: string; next: OpenCommitment | null };
  pagination: { page: number; pageSize: number; total: number };
  composition?: PeriodComposition;
  entries?: CashMovement[];
  agenda?: OpenCommitment[];
  projections?: ReturnType<typeof projectFinance>[];
}

export function calendarBounds(date: string, period: "month" | "year") {
  const year = Number(date.slice(0, 4)), month = Number(date.slice(5, 7));
  const end = new Date(Date.UTC(year, period === "month" ? month : 12, 0)).toISOString().slice(0, 10);
  return { kind: period, start: `${date.slice(0, 4)}-${period === "month" ? date.slice(5, 7) : "01"}-01`, end };
}

export function projectFinance(cashCents: string, gameDate: string, end: string,
  commitments: OpenCommitment[], history: { months: number; start: string; end: string; incomeCents: string; expenseCents: string }) {
  const open = commitments.filter(row => row.date <= end);
  const receivables = open.filter(row => row.direction === "receivable").reduce((sum, row) => sum + BigInt(row.cents), 0n);
  const payables = open.filter(row => row.direction === "payable").reduce((sum, row) => sum + BigInt(row.cents), 0n);
  const base = BigInt(cashCents) + receivables - payables;
  // Estimate only the unelapsed fraction of each calendar month. Integer cents throughout.
  const dayScale = 755_160n; // Common multiple of 28, 29, 30 and 31: no fractional-cent drift.
  let numerator = 0n;
  for (let cursor = gameDate; cursor <= end;) {
    const bounds = calendarBounds(cursor, "month");
    const days = Number(bounds.end.slice(8)), first = Number(cursor.slice(8));
    const remaining = days - first;
    numerator += BigInt(remaining) * dayScale / BigInt(days);
    const next = new Date(`${bounds.end}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + 1);
    cursor = next.toISOString().slice(0, 10);
    if (cursor <= end) { /* Subsequent months include the first day. */
      numerator += dayScale / BigInt(Number(calendarBounds(cursor, "month").end.slice(8)));
    }
  }
  const rates = [{ name: "Conservador", incomePercent: 80, expensePercent: 120 },
    { name: "Provável", incomePercent: 100, expensePercent: 100 },
    { name: "Otimista", incomePercent: 120, expensePercent: 80 }];
  return { end, contractedCents: base.toString(), receivablesCents: receivables.toString(), payablesCents: payables.toString(),
    history, insufficientHistory: history.months === 0,
    scenarios: rates.map(rate => {
      const estimate = history.months ? (BigInt(history.incomeCents) * BigInt(rate.incomePercent) -
        BigInt(history.expenseCents) * BigInt(rate.expensePercent)) * numerator / (BigInt(history.months) * 100n * dayScale) : 0n;
      return { ...rate, estimatedCents: estimate.toString(), balanceCents: (base + estimate).toString() };
    }) };
}

import type { FinanceObligation, FinanceObligationAlert } from './obligations.js';
import { compareFinanceText } from './obligations.js';
import type { DailyDueStep } from './daily-due-plan.js';

export interface DailyAlertEffect {
  afterStep: number;
  clubId: string;
  eventType: 'finance.obligation-insufficient-funds' | 'finance.obligation-shortfall-updated' |
    'finance.obligation-alert-cleared';
  payload: Record<string, string | string[]>;
  write: 'upsert' | 'clear-through' | 'clear-before';
  alert?: FinanceObligationAlert;
}

export interface DailyAlertObservation {
  afterStep: number;
  clubId: string;
  alert: FinanceObligationAlert | null;
}

/** Mirrors readPayableAlertState/persistPayableAlertState after each legacy due step. */
export function planDailyDueAlertState(input: {
  gameDate: string;
  steps: readonly DailyDueStep[];
  overdueAtStart: readonly FinanceObligation[];
  openAlertsAtStart: readonly FinanceObligationAlert[];
  balancesAtStart: ReadonlyMap<string, bigint>;
}): { effects: DailyAlertEffect[]; observations: DailyAlertObservation[] } {
  const { gameDate, steps } = input;
  const overdue = new Map(input.overdueAtStart
    .filter(row => row.state === 'overdue' && row.dueDate <= gameDate)
    .map(row => [row.obligationId, row]));
  const openByClub = new Map<string, FinanceObligationAlert>();
  const staleClubs = new Set(input.openAlertsAtStart
    .filter(row => row.state === 'open' && row.gameDate < gameDate).map(row => row.clubId));
  for (const alert of input.openAlertsAtStart.filter(row => row.state === 'open' && row.gameDate <= gameDate)
    .sort((a, b) => compareFinanceText(a.gameDate, b.gameDate))) openByClub.set(alert.clubId, alert);
  const balances = new Map(input.balancesAtStart);
  const effects: DailyAlertEffect[] = [];
  const observations: DailyAlertObservation[] = [];
  const evaluate = (clubId: string, afterStep: number, hasStalePriorAlert = false) => {
    const cash = balances.get(clubId);
    if (cash === undefined) throw new Error('FINANCE_DUE_ALERT_OPENING_MISSING');
    const rows = [...overdue.values()].filter(row => row.payerClubId === clubId);
    const existing = openByClub.get(clubId) ?? null;
    const dueCents = rows.reduce((sum, row) => sum + BigInt(row.amountCents), 0n);
    const desired: FinanceObligationAlert | null = rows.length ? {
      clubId, gameDate, dueCents: dueCents.toString(), cashCents: cash.toString(),
      shortfallCents: (dueCents > cash ? dueCents - cash : 0n).toString(), state: 'open'
    } : null;
    observations.push({ afterStep, clubId, alert: desired });
    const changed = desired === null ? existing !== null : !existing ||
      existing.gameDate !== gameDate || existing.dueCents !== desired.dueCents ||
      existing.cashCents !== desired.cashCents || existing.shortfallCents !== desired.shortfallCents;
    if (!changed) {
      if (hasStalePriorAlert && desired) {
        effects.push({ afterStep, clubId, eventType: 'finance.obligation-alert-cleared',
          payload: { clubId, gameDate, reason: 'world-date-advanced' }, write: 'clear-before' });
        staleClubs.delete(clubId);
      }
      return;
    }
    if (!desired) {
      effects.push({ afterStep, clubId, eventType: 'finance.obligation-alert-cleared',
        payload: { clubId, gameDate, reason: 'no-overdue-payables' }, write: 'clear-through' });
      openByClub.delete(clubId);
      staleClubs.delete(clubId);
      return;
    }
    effects.push({ afterStep, clubId,
      eventType: existing ? 'finance.obligation-shortfall-updated' : 'finance.obligation-insufficient-funds',
      payload: { clubId, gameDate, dueCents: desired.dueCents, cashCents: desired.cashCents,
        shortfallCents: desired.shortfallCents,
        categories: [...new Set(rows.map(row => row.category))].sort(compareFinanceText) },
      write: 'upsert', alert: desired });
    openByClub.set(clubId, desired);
    if (hasStalePriorAlert || existing && existing.gameDate < gameDate) {
      effects.push({ afterStep, clubId, eventType: 'finance.obligation-alert-cleared',
        payload: { clubId, gameDate, reason: 'world-date-advanced' }, write: 'clear-before' });
      staleClubs.delete(clubId);
    }
  };

  steps.forEach((step, index) => {
    if (step.kind === 'payer-overdue') for (const row of step.obligations) overdue.set(row.obligationId, row);
    for (const [clubId, value] of Object.entries(step.finalBalances)) balances.set(clubId, BigInt(value));
    for (const clubId of step.affectedClubIds) evaluate(clubId, index);
  });
  for (const clubId of [...staleClubs].sort(compareFinanceText)) evaluate(clubId, steps.length, true);
  return { effects, observations };
}

export function planDailyDueAlerts(input: Parameters<typeof planDailyDueAlertState>[0]): DailyAlertEffect[] {
  return planDailyDueAlertState(input).effects;
}

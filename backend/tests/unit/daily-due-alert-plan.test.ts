import { describe, expect, it } from 'vitest';
import { planDailyDueAlerts } from '../../src/modules/finance/domain/daily-due-alert-plan.js';
import type { FinanceObligation } from '../../src/modules/finance/domain/obligations.js';
import type { DailyDueStep } from '../../src/modules/finance/domain/daily-due-plan.js';

const overdue = (id: string, amount: string): FinanceObligation => ({
  obligationId: id, accountId: 'a', saveId: 's', clubId: 'club-a', direction: 'payable', perspective: 'payable',
  payerClubId: 'club-a', counterpartyType: 'person', counterpartyId: null, counterpartyName: 'person',
  beneficiaryId: id, beneficiaryName: id, category: 'salary', sourceType: 'salary.player', sourceId: id,
  originFingerprint: 'x', installmentNumber: 1, amountCents: amount, currency: 'BRL', dueDate: '2027-01-31',
  state: 'overdue', createdGameDate: '2027-01-01', createdEventId: 'e', settledGameDate: null,
  settlementTransactionId: null, settlementEventId: null, settledByType: null, settledById: null
});

describe('daily due alert plan', () => {
  it('charges an overdue interclub receivable to its payer club', () => {
    const row: FinanceObligation = { ...overdue('ob-2', '80'), clubId: 'club-b',
      direction: 'receivable', perspective: 'payable', payerClubId: 'club-a',
      counterpartyType: 'club', counterpartyId: 'club-a' };
    const effects = planDailyDueAlerts({ gameDate: '2027-01-31', steps: [],
      overdueAtStart: [row], openAlertsAtStart: [{ clubId: 'club-a', gameDate: '2027-01-30',
        dueCents: '80', cashCents: '70', shortfallCents: '10', state: 'open' }],
      balancesAtStart: new Map([['club-a', 70n]]) });
    expect(effects.map(effect => effect.eventType)).toEqual([
      'finance.obligation-shortfall-updated', 'finance.obligation-alert-cleared'
    ]);
    expect(effects[0]?.alert?.dueCents).toBe('80');
  });

  it('records the shortfall after the overdue step with the legacy payload', () => {
    const row = overdue('ob-1', '120');
    const step: DailyDueStep = { kind: 'payer-overdue', obligations: [row], payerClubIds: ['club-a'],
      affectedClubIds: ['club-a'], initialBalances: { 'club-a': '100' }, finalBalances: { 'club-a': '100' } };
    const effects = planDailyDueAlerts({ gameDate: '2027-01-31', steps: [step], overdueAtStart: [],
      openAlertsAtStart: [], balancesAtStart: new Map([['club-a', 100n]]) });
    expect(effects).toEqual([{ afterStep: 0, clubId: 'club-a',
      eventType: 'finance.obligation-insufficient-funds',
      payload: { clubId: 'club-a', gameDate: '2027-01-31', dueCents: '120', cashCents: '100',
        shortfallCents: '20', categories: ['salary'] }, write: 'upsert', alert: {
          clubId: 'club-a', gameDate: '2027-01-31', dueCents: '120', cashCents: '100',
          shortfallCents: '20', state: 'open' } }]);
  });

  it('clears an old alert in the final stale-alert pass', () => {
    const effects = planDailyDueAlerts({ gameDate: '2027-02-01', steps: [], overdueAtStart: [],
      openAlertsAtStart: [{ clubId: 'club-a', gameDate: '2027-01-31', dueCents: '120',
        cashCents: '100', shortfallCents: '20', state: 'open' }],
      balancesAtStart: new Map([['club-a', 100n]]) });
    expect(effects).toEqual([{ afterStep: 0, clubId: 'club-a',
      eventType: 'finance.obligation-alert-cleared',
      payload: { clubId: 'club-a', gameDate: '2027-02-01', reason: 'no-overdue-payables' },
      write: 'clear-through' }]);
  });

  it('clears an older open alert even when a current-day open alert is already latest', () => {
    const row = overdue('ob-3', '120');
    const effects = planDailyDueAlerts({ gameDate: '2027-01-31', steps: [], overdueAtStart: [row],
      openAlertsAtStart: [
        { clubId: 'club-a', gameDate: '2027-01-30', dueCents: '120', cashCents: '100',
          shortfallCents: '20', state: 'open' },
        { clubId: 'club-a', gameDate: '2027-01-31', dueCents: '120', cashCents: '100',
          shortfallCents: '20', state: 'open' }
      ], balancesAtStart: new Map([['club-a', 100n]]) });
    expect(effects).toEqual([{ afterStep: 0, clubId: 'club-a',
      eventType: 'finance.obligation-alert-cleared',
      payload: { clubId: 'club-a', gameDate: '2027-01-31', reason: 'world-date-advanced' },
      write: 'clear-before' }]);
  });
});

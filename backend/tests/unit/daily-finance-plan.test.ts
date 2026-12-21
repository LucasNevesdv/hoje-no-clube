import { describe, expect, it } from 'vitest';
import { planDailyFinance } from '../../src/modules/finance/application/daily-finance-plan.js';
import type { FinanceObligation } from '../../src/modules/finance/domain/obligations.js';
import type { FinanceCareer } from '../../src/modules/finance/application/ports.js';
import { nodePayloadHasher } from '../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';

const career: FinanceCareer = { accountId: 'a', saveId: 's', catalogVersion: 'catalog',
  worldBaseVersion: 1, worldModel: 2, worldDate: '2027-01-30', selectedClubId: 'club',
  revision: 20n, state: 'ready' };
const due = (amountCents: string): FinanceObligation => ({
  obligationId: 'obligation', accountId: 'a', saveId: 's', clubId: 'club', direction: 'payable',
  perspective: 'payable', payerClubId: 'club', counterpartyType: 'person', counterpartyId: null,
  counterpartyName: 'Person', beneficiaryId: 'person', beneficiaryName: 'Person',
  beneficiarySortKey: 'person', category: 'salario_jogadores', sourceType: 'salary.player',
  sourceId: 'origin', originFingerprint: 'a'.repeat(64), installmentNumber: 1,
  amountCents, currency: 'BRL', dueDate: '2027-01-31', state: 'scheduled',
  createdGameDate: '2027-01-01', createdEventId: 'created', settledGameDate: null,
  settlementTransactionId: null, settlementEventId: null, settledByType: null, settledById: null
});
const base = (amountCents: string, cash: bigint) => {
  let serial = 0;
  return planDailyFinance({ career,
    originContracts: { origin: '2027-01-01', clubs: [{ id: 'club', name: 'Club', financial_data: {} }], terms: [] },
    recurringProgress: {
      schedule: { competence: '2027-01-01', cursorClubId: null, completed: true },
      due: { competence: '2027-01-01', cursorClubId: null, completed: true }
    }, materialized: [], scheduledDue: [due(amountCents)], overdue: [], openAlerts: [],
    balances: new Map([['club', cash]]), gameDate: '2027-01-31', effectiveDate: '2027-01-31',
    existingReceipts: new Map(), ids: { next: () => `id-${++serial}` }, hasher: nodePayloadHasher });
};

describe('one-date finance plan', () => {
  it('creates one receipt, one settlement event and balanced external payment', () => {
    const plan = base('100', 100n);
    expect(plan.receipts).toHaveLength(1);
    expect(plan.receipts[0]?.expectedRevision).toBe('20');
    expect(plan.receipts[0]?.result).toMatchObject({ revision: '21',
      settled: [{ obligationId: 'obligation', amountCents: '100' }] });
    expect(plan.events.map(event => [event.eventType, event.revision, event.eventIndex]))
      .toEqual([['finance.obligation-settled', '21', 0]]);
    expect(plan.settlements).toHaveLength(1);
    expect(plan.settlements[0]?.payerClubId).toBe('club');
    expect(plan.settlements[0]?.recipientClubId).toBeNull();
    expect(plan.finalBalances.get('club')).toBe(0n);
  });

  it('records overdue salary and insufficient funds alert with one revision', () => {
    const plan = base('101', 100n);
    expect(plan.receipts).toHaveLength(1);
    expect(plan.events.map(event => [event.eventType, event.eventIndex])).toEqual([
      ['finance.salary-overdue', 0], ['finance.obligation-insufficient-funds', 1]
    ]);
    expect(plan.overdue).toHaveLength(1);
    expect(plan.alerts[0]?.alert?.shortfallCents).toBe('1');
    expect(plan.receipts[0]?.result).toMatchObject({ revision: '21',
      overdue: [{ obligationId: 'obligation', amountCents: '101' }],
      alerts: [{ clubId: 'club', shortfallCents: '1' }] });
  });

  it('records one aggregate overdue event with exact AI payroll count and cents', () => {
    let serial = 0;
    const group: FinanceObligation = { ...due('101'), obligationId: 'ai-group', clubId: 'ai',
      payerClubId: 'ai', sourceType: 'salary.ai-payroll-group', category: 'salario_jogadores',
      aiPayrollMemberCount: 2 };
    const plan = planDailyFinance({ career,
      originContracts: { origin: '2027-01-01', clubs: [{ id: 'ai', name: 'AI', financial_data: {} }], terms: [] },
      recurringProgress: { schedule: { competence: '2027-01-01', cursorClubId: null, completed: true },
        due: { competence: '2027-01-01', cursorClubId: null, completed: true } },
      materialized: [], scheduledDue: [group], overdue: [], openAlerts: [],
      balances: new Map([['ai', 100n], ['club', 0n]]), gameDate: '2027-01-31',
      effectiveDate: '2027-01-31', existingReceipts: new Map(),
      ids: { next: () => `id-${++serial}` }, hasher: nodePayloadHasher });
    expect(plan.events[0]).toMatchObject({ eventType: 'finance.ai-payroll-overdue',
      payload: { obligationId: 'ai-group', memberCount: 2, amountCents: '101' } });
    expect(plan.overdue).toMatchObject([{ obligationId: 'ai-group', memberCount: 2 }]);
    expect(plan.settlements).toHaveLength(0);
  });

  it('records one AI group with individual audit detail while retaining controlled salary', () => {
    let serial = 0;
    const terms = [
      { termId: 'ai-1', kind: 'player' as const, subjectId: 'ai-1', subjectName: 'AI One',
        clubId: 'ai', startsOn: '2027-01-01', endsOn: '2027-02-01', monthlySalaryCents: '11' },
      { termId: 'user-1', kind: 'player' as const, subjectId: 'user-1', subjectName: 'User One',
        clubId: 'club', startsOn: '2027-01-01', endsOn: '2027-02-01', monthlySalaryCents: '13' },
      { termId: 'ai-2', kind: 'player' as const, subjectId: 'ai-2', subjectName: 'AI Two',
        clubId: 'ai', startsOn: '2027-01-01', endsOn: '2027-02-01', monthlySalaryCents: '19' }
    ];
    const plan = planDailyFinance({ career,
      originContracts: { origin: '2027-01-01', clubs: [
        { id: 'ai', name: 'AI', financial_data: {} }, { id: 'club', name: 'Club', financial_data: {} }
      ], terms }, recurringProgress: { schedule: null, due: null },
      materialized: [], scheduledDue: [], overdue: [], openAlerts: [],
      balances: new Map([['ai', 100n], ['club', 100n]]), gameDate: '2027-01-31',
      effectiveDate: '2027-01-31', existingReceipts: new Map(),
      ids: { next: () => `id-${++serial}` }, hasher: nodePayloadHasher });
    expect(plan.obligations).toHaveLength(2);
    expect(plan.aiPayrollGroups).toMatchObject([{ clubId: 'ai', category: 'salario_jogadores',
      amountCents: '30', members: [{ input: { amountCents: '11' } }, { input: { amountCents: '19' } }] }]);
    expect(plan.obligations.find(row => row.input.clubId === 'club')?.input.amountCents).toBe('13');
    expect(plan.settlements).toHaveLength(2);
    expect(plan.settlements.reduce((sum, row) => sum + BigInt(row.amountCents), 0n)).toBe(43n);
  });
});

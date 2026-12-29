import { describe, expect, it } from 'vitest';
import { planCompactedDailyFinance, planDailyFinance } from '../../src/modules/finance/application/daily-finance-plan.js';
import { compactAiFinancePlan } from '../../src/modules/finance/application/compact-ai-finance-plan.js';
import { controlledClubAtDue, planDailyRecurringBatches } from '../../src/modules/finance/application/daily-recurring-plan.js';
import { aiPayrollGroupKey, generateRecurringInputs, type MaterializedRecurringInput } from '../../src/modules/finance/application/recurring-inputs.js';
import type { FinanceObligation } from '../../src/modules/finance/domain/obligations.js';
import type { EffectiveSalaryTerm } from '../../src/modules/finance/domain/recurring-contracts.js';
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

  it('records one AI group with member count while retaining controlled salary', () => {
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
      amountCents: '30', memberCount: 2 }]);
    expect(plan.obligations.find(row => row.input.clubId === 'club')?.input.amountCents).toBe('13');
    expect(plan.settlements).toHaveLength(2);
    expect(plan.settlements.reduce((sum, row) => sum + BigInt(row.amountCents), 0n)).toBe(43n);
  });
});

describe('daily AI payroll before obligation expansion', () => {
  const controlHistory = [
    { clubId: 'club', effectiveGameDate: '2027-01-01' }, { clubId: 'ai', effectiveGameDate: '2027-02-01' }
  ];
  const term = (clubId: string, id: string, amount: string,
    dates: Partial<Pick<EffectiveSalaryTerm, 'startsOn' | 'endsOn'>> = {}, kind: EffectiveSalaryTerm['kind'] = 'player') => ({
    termId: id, kind, clubId, subjectId: id, subjectName: `Pessoa ${id}`,
    startsOn: '2027-01-01', endsOn: '2027-02-01', monthlySalaryCents: amount, ...dates
  });
  const contracts = { origin: '2027-01-01', clubs: [
    { id: 'ai', name: 'IA', financial_data: {} }, { id: 'club', name: 'Controle', financial_data: {} }
  ], terms: [term('ai', 'a', '17', { endsOn: '2027-01-06' }), term('club', 'u', '12'),
    term('ai', 's', '33', {}, 'staff'), term('ai', 'b', '53', { startsOn: '2027-01-06' }),
    term('ai', 'zero', '1', { startsOn: '2027-01-31' }), term('ai', 'future', '9999', { startsOn: '2027-01-15', endsOn: '2027-02-02' })] };
  const progress = { schedule: null, due: null };
  const gameDate = '2027-01-31';
  const run = (optimize: boolean, materialized: MaterializedRecurringInput[] = [],
    existingAiGroupKeys = new Set<string>(), omitUnpublishedDetails = false) => {
    const indexes = new Map<EffectiveSalaryTerm['kind'], Set<string>>();
    for (const { input } of materialized) {
      const kind = input.sourceType === 'salary.staff' ? 'staff' : 'player';
      const ids = indexes.get(kind) ?? new Set<string>();
      ids.add(input.sourceId);
      indexes.set(kind, ids);
    }
    const candidate = planDailyRecurringBatches(contracts, gameDate, progress, [], career.catalogVersion,
      nodePayloadHasher, undefined, undefined, optimize ? {
        individualOrigins: indexes, controlledClub: date => controlledClubAtDue(controlHistory, date, 'club')
      } : undefined);
    let serial = 0;
    const input = { career: { ...career, selectedClubId: 'ai', initialClubId: 'club' },
      originContracts: contracts, recurringProgress: progress, recurringCandidate: candidate, materialized,
      existingAiGroupKeys, scheduledDue: [], overdue: [], openAlerts: [], balances: new Map([['ai', 70n], ['club', 22n]]),
      gameDate, effectiveDate: gameDate, existingReceipts: new Map(), controlHistory,
      ids: { next: () => `id-${++serial}` }, hasher: nodePayloadHasher };
    const result = omitUnpublishedDetails ? planCompactedDailyFinance(input) : compactAiFinancePlan(planDailyFinance(input));
    return { candidate, result: { ...result, plan: { ...result.plan, calculationStages: {} } } };
  };

  it('preserves the same postings, debts, detailed club and receipts across a control change', () => {
    const optimized = run(true);
    expect(optimized.result).toEqual(run(false).result);
    expect(run(true, [], new Set(), true).result).toEqual(run(false).result);
    expect(optimized.candidate.batches.find(batch => batch.stage === 'due')?.inputs).toHaveLength(3);
    expect(optimized.result.postings).toMatchObject([{ clubId: 'ai', playerSalaryCount: 3, staffSalaryCount: 1,
      playerSalaryCents: '5530', playerPaidOverrideCents: '0' }]);
    expect(optimized.result.plan.obligations.map(row => row.input.clubId)).toEqual(['club']);
  });

  it('retains legacy individual obligations when a single group member was already recorded', () => {
    const input = generateRecurringInputs(contracts, '2027-01', 'due', nodePayloadHasher)[0]!;
    const materialized = [{ input, sourceSha256: career.catalogVersion }];
    const optimized = run(true, materialized);
    expect(optimized.result).toEqual(run(false, materialized).result);
    expect(optimized.candidate.batches.find(batch => batch.stage === 'due')?.payrollGroups).toBeUndefined();
    expect(optimized.result.plan.obligations.filter(row => row.input.clubId === 'ai')).toHaveLength(2);
  });

  it('rejects an identity conflict even when the stored due date and club differ', () => {
    const input = generateRecurringInputs(contracts, '2027-01', 'due', nodePayloadHasher)[0]!;
    expect(() => run(true, [{ input: { ...input, clubId: 'club', dueDate: '2027-02-28' },
      sourceSha256: career.catalogVersion }])).toThrow('A origem econômica e a parcela já existem');
  });

  it('rejects a previously posted aggregate for the same club, competence and category', () => {
    expect(() => run(true, [], new Set([aiPayrollGroupKey('ai', 'salario_jogadores', '2027-01-01')])))
      .toThrow('FINANCE_AI_PAYROLL_GROUP_ALREADY_EXISTS');
  });
});

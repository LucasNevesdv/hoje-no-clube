import { expect, it } from 'vitest';
import { aiRevenueGroupKey, generateRecurringInputs, groupAiRevenueInputs, revenueOriginKey,
  type MaterializedRecurringInput } from '../../src/modules/finance/application/recurring-inputs.js';
import type { CreateFinanceObligationInput } from '../../src/modules/finance/domain/obligations.js';
import { nodePayloadHasher } from '../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';
import { planCompactedDailyFinance, planDailyFinance } from '../../src/modules/finance/application/daily-finance-plan.js';
import { compactAiFinancePlan } from '../../src/modules/finance/application/compact-ai-finance-plan.js';
import { planDailyRecurringBatches } from '../../src/modules/finance/application/daily-recurring-plan.js';
import type { FinanceCareer } from '../../src/modules/finance/application/ports.js';

function revenue(clubId: string, sourceType: 'tv.initial-catalog' | 'sponsor.initial-catalog',
  sourceId: string, amountCents: string, dueDate = '2027-01-31'): CreateFinanceObligationInput {
  return { direction: 'receivable', clubId, counterpartyType: 'organization', counterpartyId: null,
    counterpartyName: sourceType.startsWith('tv.') ? 'TV' : sourceId,
    beneficiaryId: clubId, beneficiaryName: clubId, category: sourceType.startsWith('tv.') ? 'direitos_tv' : 'patrocinio',
    sourceType, sourceId, installmentNumber: 1, amountCents, dueDate, currency: 'BRL' };
}

it('groups same-date AI revenue into one exact receivable while controlled sources remain individual', () => {
  const original = [revenue('user', 'tv.initial-catalog', 'user-tv', '5'),
    revenue('ai', 'tv.initial-catalog', 'ai-tv', '11'),
    revenue('ai', 'sponsor.initial-catalog', 'ai-master', '13'),
    revenue('ai', 'sponsor.initial-catalog', 'ai-common', '17')];
  const result = groupAiRevenueInputs(original, 'user', '2027-01-01', nodePayloadHasher);
  expect(result.inputs).toHaveLength(2);
  expect(result.inputs[0]).toBe(original[0]);
  expect(result.groups).toHaveLength(1);
  expect(result.groups[0]!.input).toMatchObject({ clubId: 'ai', direction: 'receivable',
    sourceType: 'revenue.ai-catalog-group', category: 'receitas_ia', dueDate: '2027-01-31', amountCents: '41' });
  expect(result.groups[0]!.members).toEqual(original.slice(1));
  expect(result.groups[0]!.members.reduce((sum, row) => sum + BigInt(row.amountCents), 0n)).toBe(41n);
});

it('keeps different due dates separate and continues partially materialized legacy revenue individually', () => {
  const members = [revenue('ai', 'tv.initial-catalog', 'tv', '11'),
    revenue('ai', 'sponsor.initial-catalog', 'sponsor', '13'),
    revenue('ai', 'sponsor.initial-catalog', 'later', '17', '2027-01-30')];
  const result = groupAiRevenueInputs(members, 'user', '2027-01-01', nodePayloadHasher);
  expect(result.groups).toHaveLength(2);
  expect(result.groups.map(group => group.input.amountCents)).toEqual(['24', '17']);
  const legacy = groupAiRevenueInputs([members[1]!, members[2]!], 'user', '2027-01-01',
    nodePayloadHasher, members);
  expect(legacy.inputs[0]).toBe(members[1]);
  expect(legacy.groups).toHaveLength(1);
  expect(legacy.groups[0]!.members).toEqual([members[2]]);
  const key = aiRevenueGroupKey('ai', '2027-01-01', '2027-01-31');
  expect(() => groupAiRevenueInputs([members[1]!], 'user', '2027-01-01',
    nodePayloadHasher, members, new Set([key]))).toThrow('FINANCE_AI_REVENUE_GROUP_ALREADY_EXISTS');
});

it('plans one aggregate AI revenue obligation with exact category counts and keeps controlled receipts separate', () => {
  const generated = [revenue('user', 'tv.initial-catalog', 'user-tv', '5'),
    revenue('ai', 'tv.initial-catalog', 'tv', '11'),
    revenue('ai', 'sponsor.initial-catalog', 'master', '13'),
    revenue('ai', 'sponsor.initial-catalog', 'common', '17')];
  const career: FinanceCareer = { accountId: 'a', saveId: 's', catalogVersion: 'catalog',
    worldBaseVersion: 1, worldModel: 2, worldDate: '2027-01-01', selectedClubId: 'user',
    revision: 0n, state: 'ready' };
  let serial = 0;
  const input: Parameters<typeof planDailyFinance>[0] = { career,
    originContracts: { origin: '2027-01-01', clubs: [], terms: [] },
    recurringCandidate: { batches: [{ stage: 'schedule', competence: '2027-01-01',
      cursorClubId: null, completed: true, key: 'batch', inputs: generated }],
    finalProgress: { schedule: { competence: '2027-01-01', cursorClubId: null, completed: true }, due: null } },
    recurringProgress: { schedule: null, due: null }, materialized: [], scheduledDue: [], overdue: [],
    openAlerts: [], balances: new Map([['user', 0n], ['ai', 0n]]),
    gameDate: '2027-01-01', effectiveDate: '2027-01-01', existingReceipts: new Map(),
    ids: { next: () => `id-${++serial}` }, hasher: nodePayloadHasher };
  const plan = planDailyFinance(input);
  expect(plan.obligations).toHaveLength(2);
  expect(plan.aiRevenueGroups).toMatchObject([{ clubId: 'ai', amountCents: '41',
    memberCount:3,tvCount:1,sponsorCount:2,tvCents:'11',sponsorCents:'30' }]);
  expect(plan.obligations.find(row => row.input.clubId === 'user')?.input.sourceId).toBe('user-tv');
  expect(plan.events.filter(row => row.eventType === 'finance.obligation-recorded')).toHaveLength(2);
  const due = { ...input, gameDate: '2027-01-31', effectiveDate: '2027-01-31' };
  serial = 0;
  const expected = compactAiFinancePlan(planDailyFinance(due));
  serial = 0;
  const compacted = planCompactedDailyFinance(due);
  expect(compacted.postings).toEqual(expected.postings);
  expect({ ...compacted.plan, calculationStages: {} }).toEqual({ ...expected.plan, calculationStages: {} });
});

it('summarizes catalog revenue before expanding obligations and retains the same booked facts and receipts', () => {
  const financial_data = { televisao: { pagamento: 'mensal', valor_anual: '1200', valor_mensal: '100' },
    patrocinios_iniciais: [
      { categoria: 'master', empresa: 'Principal', duracao_anos: 2, pagamento: 'mensal', valor_anual: '1001' },
      { categoria: 'comum', empresa: 'Parceiro', duracao_anos: 1, pagamento: 'mensal', valor_anual: '123' }
    ] };
  const contracts = { origin: '2027-07-01', terms: [], clubs: [
    { id: 'ai', name: 'Clube IA', financial_data }, { id: 'user', name: 'Gestor', financial_data }
  ] };
  const career: FinanceCareer = { accountId: 'a', saveId: 's', catalogVersion: 'catalog',
    worldBaseVersion: 1, worldModel: 2, worldDate: '2027-07-30', selectedClubId: 'user',
    revision: 0n, state: 'ready' };
  const gameDate = '2027-07-31';
  const progress = { schedule: null, due: null };
  const materializedAi = generateRecurringInputs({ ...contracts, clubs: contracts.clubs.slice(0,1) },
    '2027-07', 'schedule', nodePayloadHasher)[0]!;
  const evaluate = (compact: boolean, materialized: MaterializedRecurringInput[] = []) => {
    let serial = 0;
    const revenueOrigins = new Map<'tv.initial-catalog', Set<string>>();
    if (materialized.length)
      revenueOrigins.set('tv.initial-catalog', new Set([revenueOriginKey(materializedAi.sourceId, materializedAi.installmentNumber)]));
    const candidate = planDailyRecurringBatches(contracts, gameDate, progress, [], career.catalogVersion,
      nodePayloadHasher, undefined, undefined, compact ? { controlledClub: () => 'user', revenueOrigins } : undefined);
    const result = planCompactedDailyFinance({ career, originContracts: contracts, recurringCandidate: candidate,
      recurringProgress: progress, materialized, scheduledDue: [], overdue: [], openAlerts: [],
      balances: new Map([['ai', 0n], ['user',0n]]), gameDate, effectiveDate: gameDate, existingReceipts: new Map(),
      ids: { next: () => `id-${++serial}` }, hasher: nodePayloadHasher });
    return { candidate, result: { ...result, plan: { ...result.plan, calculationStages: {} } } };
  };

  const optimized = evaluate(true);
  expect(optimized.result).toEqual(evaluate(false).result);
  expect(optimized.candidate.batches[0]?.inputs).toHaveLength(4);
  expect(optimized.result.postings).toMatchObject([{ clubId: 'ai', tvCents: '10000', tvCount: 1, sponsorCount: 2 }]);

  const prior = [{ input: materializedAi, sourceSha256: career.catalogVersion }];
  expect(evaluate(true, prior).candidate.batches[0]?.revenueGroups).toBeUndefined();
  expect(evaluate(true, prior).result).toEqual(evaluate(false, prior).result);
  expect(() => evaluate(true, [{ ...prior[0]!, input: { ...materializedAi, clubId: 'user', dueDate: '2027-08-31' } }]))
    .toThrow('A origem econômica e a parcela já existem');
});

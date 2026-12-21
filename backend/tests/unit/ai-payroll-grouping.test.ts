import { expect, it } from 'vitest';
import { aiPayrollGroupKey, groupAiPayrollInputs, type RecurringContracts } from '../../src/modules/finance/application/recurring-inputs.js';
import { generateRecurringInputs } from '../../src/modules/finance/application/recurring-inputs.js';
import { nodePayloadHasher } from '../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';

it('groups only AI salaries and preserves every member amount and origin', () => {
  const clubs = [{ id: 'user', name: 'User', financial_data: {} },
    { id: 'ai', name: 'AI', financial_data: {} }];
  const terms: RecurringContracts['terms'] = [
    { termId: 'p1', kind: 'player', subjectId: 'p1', subjectName: 'P One', clubId: 'ai',
      startsOn: '2027-01-01', endsOn: '2027-02-01', monthlySalaryCents: '11' },
    { termId: 'u1', kind: 'player', subjectId: 'u1', subjectName: 'U One', clubId: 'user',
      startsOn: '2027-01-01', endsOn: '2027-02-01', monthlySalaryCents: '13' },
    { termId: 's1', kind: 'staff', subjectId: 's1', subjectName: 'S One', clubId: 'ai',
      startsOn: '2027-01-01', endsOn: '2027-02-01', monthlySalaryCents: '17' },
    { termId: 'p2', kind: 'player', subjectId: 'p2', subjectName: 'P Two', clubId: 'ai',
      startsOn: '2027-01-01', endsOn: '2027-02-01', monthlySalaryCents: '19' }
  ];
  const original = generateRecurringInputs({ origin: '2027-01-01', clubs, terms }, '2027-01',
    'due', nodePayloadHasher);
  const grouped = groupAiPayrollInputs(original, 'user', '2027-01-01', nodePayloadHasher);
  expect(grouped.groups).toHaveLength(2);
  expect(grouped.inputs.filter(row => row.clubId === 'user')).toEqual(original.filter(row => row.clubId === 'user'));
  expect(grouped.inputs.filter(row => row.clubId === 'ai').map(row => row.amountCents)).toEqual(['30', '17']);
  expect(grouped.groups.flatMap(group => group.members).map(row => row.sourceId).sort()).toEqual(
    original.filter(row => row.clubId === 'ai').map(row => row.sourceId).sort());
  expect(grouped.groups.reduce((sum, group) => sum + BigInt(group.input.amountCents), 0n)).toBe(47n);
});

it('continues a partly materialized legacy AI payroll individually and rejects a second group', () => {
  const members = [1, 2].map(i => ({ direction: 'payable' as const, clubId: 'ai',
    counterpartyType: 'person' as const, counterpartyId: null, counterpartyName: `Person ${i}`,
    beneficiaryId: `person-${i}`, beneficiaryName: `Person ${i}`, category: 'salario_jogadores',
    sourceType: 'salary.player', sourceId: `origin-${i}`, installmentNumber: 1,
    amountCents: String(i), dueDate: '2027-01-31', currency: 'BRL' as const }));
  const legacy = groupAiPayrollInputs([members[1]!], 'user', '2027-01-01', nodePayloadHasher, members);
  expect(legacy.inputs).toEqual([members[1]]);
  expect(legacy.groups).toEqual([]);
  const key = aiPayrollGroupKey('ai', 'salario_jogadores', '2027-01-01');
  expect(() => groupAiPayrollInputs([members[1]!], 'user', '2027-01-01', nodePayloadHasher,
    members, new Set([key]))).toThrow('FINANCE_AI_PAYROLL_GROUP_ALREADY_EXISTS');
});

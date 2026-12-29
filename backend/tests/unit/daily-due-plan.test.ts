import { describe, expect, it } from 'vitest';
import { compareFinanceText, type FinanceObligation } from '../../src/modules/finance/domain/obligations.js';
import { compareFinanceUtf8, planDailyDueSteps } from '../../src/modules/finance/domain/daily-due-plan.js';

const due = (id: string, clubId: string, amountCents: string,
  direction: 'payable' | 'receivable' = 'payable', counterpartyId: string | null = null): FinanceObligation => ({
  obligationId: id, accountId: 'account', saveId: 'save', clubId, direction,
  perspective: direction, payerClubId: direction === 'payable' ? clubId : counterpartyId,
  counterpartyType: counterpartyId ? 'club' : 'organization', counterpartyId,
  counterpartyName: 'QA', beneficiaryId: id, beneficiaryName: id,
  category: 'qa', sourceType: 'qa', sourceId: id, originFingerprint: 'a'.repeat(64),
  installmentNumber: 1, amountCents, currency: 'BRL', dueDate: '2027-01-31', state: 'scheduled',
  createdGameDate: '2027-01-01', createdEventId: id, settledGameDate: null,
  settlementTransactionId: null, settlementEventId: null, settledByType: null, settledById: null
});

describe('pure daily due selection', () => {
  it('uses the stored beneficiary sort key for settlement order', () => {
    const first = { ...due('first', 'club', '1'), beneficiaryName: 'Zulu', beneficiarySortKey: 'a' };
    const second = { ...due('second', 'club', '1'), beneficiaryName: 'Alpha', beneficiarySortKey: 'z' };
    const result = planDailyDueSteps([second, first], '2027-01-31', new Map([['club', 2n]]));
    expect(result.steps[0]?.obligations.map(row => row.obligationId)).toEqual(['first', 'second']);
  });

  it('pays external income first, then affordable payer groups, and marks the remaining group overdue', () => {
    const rows = [
      due('bruno-expense', 'bruno', '60'),
      due('ana-expense', 'ana', '100'),
      due('carlos-expense', 'carlos', '200'),
      due('ana-income', 'ana', '50', 'receivable')
    ];
    const result = planDailyDueSteps(rows, '2027-01-31', new Map([
      ['ana', 60n], ['bruno', 60n], ['carlos', 10n]
    ]));
    expect(result.steps.map(step => [step.kind, step.obligations.map(row => row.obligationId)])).toEqual([
      ['external', ['ana-income']],
      ['payer-settlement', ['ana-expense', 'bruno-expense']],
      ['payer-overdue', ['carlos-expense']]
    ]);
    expect(result.balances).toEqual(new Map([['ana', 10n], ['bruno', 0n], ['carlos', 10n]]));
  });

  it('reconsiders payer order after a bounded group funds an earlier club', () => {
    const clubs = Array.from({ length: 19 }, (_, index) => `p${String(index).padStart(2, '0')}`);
    const rows = clubs.map((id, index) => due(`debt-${id}`, id, '1', 'payable', index === 1 ? 'p00' : null));
    const result = planDailyDueSteps(rows, '2027-01-31', new Map(clubs.map(id =>
      [id, id === 'p00' || id === 'p18' ? 0n : 1n])));
    expect(result.steps.map(step => [step.kind, step.payerClubIds])).toEqual([
      ['payer-settlement', clubs.slice(1, 17)],
      ['payer-settlement', ['p00', 'p17']],
      ['payer-overdue', ['p18']]
    ]);
    expect([...result.balances.values()]).toEqual(clubs.map(() => 0n));
  });

  it('matches the existing code-point comparator for valid Unicode text', () => {
    const samples = ['', 'a', 'aa', 'z', 'Á', 'á', '漢', '😀', '𐀀', 'club-1', 'club-10'];
    for (const a of samples) for (const b of samples)
      expect(Math.sign(compareFinanceUtf8(a, b))).toBe(Math.sign(compareFinanceText(a, b)));
  });
});

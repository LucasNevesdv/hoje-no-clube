import { describe, expect, it } from 'vitest';
import { bankOffers, operationKey, parseBrlInput, simulateBankLoan } from '../domain/banking';

describe('empréstimos demonstrativos', () => {
  it('converte valores em reais sem aceitar formato ambíguo', () => {
    expect(parseBrlInput('12.000,00')).toBe(1_200_000);
    expect(parseBrlInput('12000')).toBe(1_200_000);
    expect(parseBrlInput('12,345')).toBeNull();
    expect(parseBrlInput('-120')).toBeNull();
  });

  it('simula parcelas mensais, fecha o saldo e gera uma chave estável', () => {
    const offer = bankOffers[0]!;
    const quote = simulateBankLoan(offer, 1_200_000, 12);
    expect(quote.principalCents).toBe(1_200_000);
    expect(quote.installments).toHaveLength(12);
    expect(quote.installments[0]?.dueDate).toBe('2026-04-18');
    expect(quote.installments.at(-1)?.dueDate).toBe('2027-03-18');
    expect(quote.installments.reduce((sum, item) => sum + item.principalCents, 0)).toBe(quote.principalCents);
    expect(quote.interestCents).toBe(quote.totalCents - quote.principalCents);
    expect(operationKey(offer.id, quote)).toBe('banco-verde:1200000:12');
    expect(() => simulateBankLoan(offer, offer.minimumCents - 1, 12)).toThrow();
    expect(() => simulateBankLoan(offer, 1_200_000, 9)).toThrow();
  });
});

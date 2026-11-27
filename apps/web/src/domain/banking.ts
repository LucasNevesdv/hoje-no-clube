export type BankOffer = {
  id: string;
  name: string;
  monthlyRate: number;
  minimumCents: number;
  maximumCents: number;
  terms: number[];
};

export type Installment = { number: number; dueDate: string; principalCents: number; interestCents: number; totalCents: number };
export type LoanQuote = { principalCents: number; installments: Installment[]; totalCents: number; interestCents: number };
export type BankLoan = { id: string; offerId: string; offerName: string; quote: LoanQuote; operationKey: string };

export const bankOffers: BankOffer[] = [
  { id: 'banco-verde', name: 'Banco Verde (fictício)', monthlyRate: 1.8, minimumCents: 1_000_000, maximumCents: 5_000_000, terms: [6, 12, 18, 24] },
  { id: 'credito-arena', name: 'Crédito Arena (fictício)', monthlyRate: 2.15, minimumCents: 500_000, maximumCents: 3_000_000, terms: [6, 12, 18] },
];

export function parseBrlInput(value: string): number | null {
  const normalized = value.trim().replace(/\./g, '').replace(',', '.');
  if (!normalized || !/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 100);
}

export function operationKey(offerId: string, quote: LoanQuote): string {
  const term = quote.installments.length;
  return `${offerId}:${quote.principalCents}:${term}`;
}

export function simulateBankLoan(
  offer: BankOffer,
  principalCents: number,
  months: number,
  startDate = '2026-03-18',
): LoanQuote {
  if (!Number.isSafeInteger(principalCents) || principalCents < offer.minimumCents || principalCents > offer.maximumCents) {
    throw new Error(`Informe um valor entre ${offer.minimumCents} e ${offer.maximumCents} centavos.`);
  }
  if (!offer.terms.includes(months)) throw new Error('Selecione um prazo disponível na proposta.');
  const rate = offer.monthlyRate / 100;
  const regularPayment = Math.round(principalCents * rate / (1 - (1 + rate) ** -months));
  let remaining = principalCents;
  let totalCents = 0;
  const [, monthText, dayText] = startDate.split('-');
  const startMonth = Number(monthText);
  const dueDay = Number(dayText);
  const installments = Array.from({ length: months }, (_, index) => {
    const interestCents = Math.round(remaining * rate);
    const total = index === months - 1 ? remaining + interestCents : regularPayment;
    const principal = Math.min(remaining, total - interestCents);
    remaining -= principal;
    totalCents += total;
    const date = new Date(Date.UTC(2026, startMonth - 1 + index + 1, dueDay));
    return {
      number: index + 1,
      dueDate: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`,
      principalCents: principal,
      interestCents,
      totalCents: total,
    };
  });
  return { principalCents, installments, totalCents, interestCents: totalCents - principalCents };
}

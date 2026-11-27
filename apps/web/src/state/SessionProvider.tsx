import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { operationKey, type BankLoan, type LoanQuote } from '../domain/banking';

export type LedgerEntry = { id: string; label: string; date: string; amountCents: number; kind: 'credit' | 'debit'; loanId?: string };
export type SessionState = {
  cashCents: number;
  loans: BankLoan[];
  ledger: LedgerEntry[];
  ticketPrices: Record<string, number>;
  stadiumCapacity: number;
  constructionProposal: boolean;
};

type SessionContextValue = SessionState & {
  contractLoan: (offerId: string, offerName: string, quote: LoanQuote) => { ok: boolean; message: string };
  setTicketPrice: (competitionId: string, cents: number) => void;
  acceptConstructionProposal: () => void;
};

const initialState: SessionState = {
  cashCents: 10_000_000,
  loans: [],
  ledger: [
    { id: 'broadcast-2026-03-10', label: 'Cota de transmissão', date: '10 mar 2026', amountCents: 1_200_000_000, kind: 'credit' },
    { id: 'wages-2026-03-15', label: 'Folha do elenco', date: '15 mar 2026', amountCents: 970_000_000, kind: 'debit' },
    { id: 'tickets-2026-03-16', label: 'Bilheteria · rodada 7', date: '16 mar 2026', amountCents: 310_000_000, kind: 'credit' },
  ],
  ticketPrices: { brasileirao: 11000, copa: 9500, paulistao: 8000, finalLibertadores: 16000, finalCopaBrasil: 14500 },
  stadiumCapacity: 43_713,
  constructionProposal: false,
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>(initialState);

  const value = useMemo<SessionContextValue>(() => ({
    ...state,
    contractLoan: (offerId, offerName, quote) => {
      const key = operationKey(offerId, quote);
      if (state.loans.some((loan) => loan.operationKey === key)) return { ok: false, message: 'Esta proposta com estas condições já foi contratada.' };
      const id = `loan-${offerId}-${state.loans.length + 1}`;
      const loan: BankLoan = { id, offerId, offerName, quote, operationKey: key };
      setState((current) => {
        if (current.loans.some((existing) => existing.operationKey === key)) return current;
        return {
          ...current,
          cashCents: current.cashCents + quote.principalCents,
          loans: [...current.loans, loan],
          ledger: [...current.ledger, {
            id: `credit-${id}`, label: `Crédito bancário · ${offerName}`, date: '18 mar 2026',
            amountCents: quote.principalCents, kind: 'credit', loanId: id,
          }],
        };
      });
      return { ok: true, message: 'Empréstimo contratado. Caixa, dívida, extrato e projeção foram atualizados.' };
    },
    setTicketPrice: (competitionId, cents) => setState((current) => ({ ...current, ticketPrices: { ...current.ticketPrices, [competitionId]: cents } })),
    acceptConstructionProposal: () => setState((current) => current.constructionProposal ? current : ({ ...current, constructionProposal: true, stadiumCapacity: current.stadiumCapacity + 2_800 })),
  }), [state]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession precisa estar dentro de SessionProvider.');
  return context;
}

// eslint-disable-next-line react-refresh/only-export-components
export function getProjectedDebt(state: Pick<SessionState, 'loans'>) {
  return state.loans.flatMap((loan) => loan.quote.installments.map((installment) => ({ ...installment, loanId: loan.id })));
}

// eslint-disable-next-line react-refresh/only-export-components
export function computeProjectedCash(state: Pick<SessionState, 'cashCents' | 'loans'>) {
  return state.cashCents - getProjectedDebt(state).reduce((sum, installment) => sum + installment.totalCents, 0);
}

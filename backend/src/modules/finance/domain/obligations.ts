import { assertIdentifier, FinanceInputError, parsePositiveCents, POSTGRES_BIGINT_MAX } from "./ledger.js";

export type FinanceObligationDirection = "payable" | "receivable";
export type FinanceCounterpartyType = "club" | "person" | "organization";
export type FinanceObligationState = "scheduled" | "due" | "overdue" | "settled";
export type FinanceObligationPerspective = "payable" | "receivable";

export interface CreateFinanceObligationInput {
  direction: FinanceObligationDirection;
  clubId: string;
  counterpartyType: FinanceCounterpartyType;
  counterpartyId: string | null;
  counterpartyName: string;
  beneficiaryId: string;
  beneficiaryName: string;
  category: string;
  sourceType: string;
  sourceId: string;
  installmentNumber: number;
  amountCents: string;
  dueDate: string;
  currency: "BRL";
}

export interface FinanceObligation {
  obligationId: string;
  accountId: string;
  saveId: string;
  clubId: string;
  direction: FinanceObligationDirection;
  perspective: FinanceObligationPerspective;
  payerClubId: string | null;
  counterpartyType: FinanceCounterpartyType;
  counterpartyId: string | null;
  counterpartyName: string;
  beneficiaryId: string;
  beneficiaryName: string;
  beneficiarySortKey?: string;
  category: string;
  sourceType: string;
  sourceId: string;
  originFingerprint: string;
  aiPayrollMemberCount?: number | null;
  installmentNumber: number;
  amountCents: string;
  currency: "BRL";
  dueDate: string;
  state: FinanceObligationState;
  createdGameDate: string;
  createdEventId: string;
  settledGameDate: string | null;
  settlementTransactionId: string | null;
  settlementEventId: string | null;
  settledByType: string | null;
  settledById: string | null;
}

export interface FinanceObligationAlert {
  clubId: string;
  gameDate: string;
  dueCents: string;
  cashCents: string;
  shortfallCents: string;
  state: "open" | "cleared";
}

export interface FinanceObligationAgenda {
  obligations: FinanceObligation[];
  total: number;
  futurePayablesCents: string;
  futureReceivablesCents: string;
  duePayablesCents: string;
  overduePayablesCents: string;
  overdueReceivablesCents: string;
  settledCents: string;
  overdueCategories: string[];
  alert: FinanceObligationAlert | null;
}

export interface AiPayrollDetailsPage {
  groupObligationId: string;
  clubId: string;
  category: string;
  competence: string;
  dueDate: string;
  state: FinanceObligationState;
  detailsMode: "individual" | "aggregate";
  aggregateBeforeManagement: boolean;
  total: number;
  amountCents: string;
  page: number;
  pageSize: number;
  details: Array<{ sourceType: string; sourceId: string; installmentNumber: number;
    beneficiaryId: string; beneficiaryName: string; amountCents: string; dueDate: string }>;
}

export interface AiRevenueDetailsPage {
  groupObligationId: string;
  clubId: string;
  competence: string;
  dueDate: string;
  state: FinanceObligationState;
  detailsMode: "individual" | "aggregate";
  total: number;
  amountCents: string;
  page: number;
  pageSize: number;
  details: Array<{ sourceType: string; sourceId: string; installmentNumber: number;
    category: string; counterpartyName: string; amountCents: string; dueDate: string }>;
}

export interface FinanceDueWork {
  accountId: string;
  saveId: string;
  worldDate: string;
  revision: string;
}

export interface CategoryPaymentPlan {
  initialCashCents: bigint;
  finalCashCents: bigint;
  paid: FinanceObligation[];
  pending: FinanceObligation[];
  firstUnpaid: FinanceObligation | null;
}

export class FinanceObligationOriginConflictError extends Error {
  readonly code = "FINANCE_OBLIGATION_ORIGIN_CONFLICT";
  constructor() {
    super("A origem econômica e a parcela já existem com outros dados nesta carreira.");
    this.name = new.target.name;
  }
}

export class FinanceObligationNotFoundError extends Error {
  readonly code = "FINANCE_OBLIGATION_NOT_FOUND";
  constructor() {
    super("A obrigação não existe nesta carreira ou não está disponível para pagamento.");
    this.name = new.target.name;
  }
}

export class FinanceObligationHasSettlementError extends Error {
  readonly code = "FINANCE_OBLIGATION_SETTLEMENT_DEPENDENCY";
  constructor() {
    super("Este movimento liquida uma obrigação e não pode ser estornado isoladamente.");
    this.name = new.target.name;
  }
}

export function normalizeFinanceObligationInput(input: CreateFinanceObligationInput): CreateFinanceObligationInput {
  if (input.direction !== "payable" && input.direction !== "receivable") {
    throw new FinanceInputError("Informe se o compromisso é a pagar ou a receber.");
  }
  if (!["club", "person", "organization"].includes(input.counterpartyType)) {
    throw new FinanceInputError("Informe um tipo de contraparte válido.");
  }
  if (input.currency !== "BRL") throw new FinanceInputError("A moeda da carreira deve ser BRL.");
  const clubId = assertIdentifier(input.clubId, "O clube responsável", 200);
  const counterpartyId = input.counterpartyId === null
    ? null
    : assertIdentifier(input.counterpartyId, "A identidade da contraparte", 200);
  if ((input.counterpartyType === "club") !== (counterpartyId !== null)) {
    throw new FinanceInputError("Contrapartes de clube exigem uma identidade de clube; outras contrapartes não usam ID de clube.");
  }
  if (counterpartyId === clubId) throw new FinanceInputError("O clube não pode ser sua própria contraparte.");
  const counterpartyName = assertIdentifier(input.counterpartyName, "O nome da contraparte", 200);
  const beneficiaryId = assertIdentifier(input.beneficiaryId, "A identidade do beneficiário", 200);
  const beneficiaryName = assertIdentifier(input.beneficiaryName, "O nome do beneficiário", 200);
  const category = assertIdentifier(input.category, "A categoria", 100);
  const sourceType = assertIdentifier(input.sourceType, "A natureza da origem", 100);
  const sourceId = assertIdentifier(input.sourceId, "A identidade da origem", 200);
  if (!Number.isInteger(input.installmentNumber) || input.installmentNumber < 1 || input.installmentNumber > 32767) {
    throw new FinanceInputError("A parcela deve ser um número inteiro entre 1 e 32767.");
  }
  parsePositiveCents(input.amountCents, "valor da obrigação");
  assertCalendarDate(input.dueDate);
  return { ...input, clubId, counterpartyId, counterpartyName, beneficiaryId, beneficiaryName, category, sourceType, sourceId };
}

export function assertCalendarDate(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new FinanceInputError("A data de vencimento deve usar AAAA-MM-DD.");
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new FinanceInputError("A data de vencimento deve ser uma data de calendário válida.");
  }
}

/** Stable, locale-independent folded key; the ID tie-breaker handles homonyms. */
export function financeBeneficiarySortKey(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
}

export function compareFinanceObligations(a: FinanceObligation, b: FinanceObligation): number {
  const keys = [
    [financeBeneficiarySortKey(a.beneficiaryName), financeBeneficiarySortKey(b.beneficiaryName)],
    [a.beneficiaryId, b.beneficiaryId],
    [a.obligationId, b.obligationId]
  ];
  for (const [left, right] of keys) {
    const comparison = compareCodePoints(left, right);
    if (comparison !== 0) return comparison;
  }
  return 0;
}

export function compareFinanceText(a: string, b: string): number {
  return compareCodePoints(a, b);
}

function compareCodePoints(a: string, b: string): number {
  if (a === b) return 0;
  let left = 0, right = 0;
  while (left < a.length && right < b.length) {
    const aPoint = a.codePointAt(left)!;
    const bPoint = b.codePointAt(right)!;
    if (aPoint < bPoint) return -1;
    if (aPoint > bPoint) return 1;
    left += aPoint > 0xffff ? 2 : 1;
    right += bPoint > 0xffff ? 2 : 1;
  }
  let remaining = 0;
  while (left < a.length) { left += a.codePointAt(left)! > 0xffff ? 2 : 1; remaining++; }
  while (right < b.length) { right += b.codePointAt(right)! > 0xffff ? 2 : 1; remaining--; }
  return remaining;
}

export function planCategoryPayments(cashCents: string, obligations: FinanceObligation[]): CategoryPaymentPlan {
  if (!/^-?\d{1,19}$/.test(cashCents)) throw new FinanceInputError("O saldo em centavos não é válido.");
  const initialCashCents = BigInt(cashCents);
  if (initialCashCents < 0n || initialCashCents > POSTGRES_BIGINT_MAX) {
    throw new FinanceInputError("O saldo disponível não pode ser negativo ou exceder o limite suportado.");
  }
  const ordered = [...obligations].sort(compareFinanceObligations);
  let finalCashCents = initialCashCents;
  const paid: FinanceObligation[] = [];
  const pending: FinanceObligation[] = [];
  let stopped = false;
  for (const obligation of ordered) {
    const amount = parsePositiveCents(obligation.amountCents, "valor da obrigação");
    if (!stopped && amount <= finalCashCents) {
      finalCashCents -= amount;
      paid.push(obligation);
    } else {
      stopped = true;
      pending.push(obligation);
    }
  }
  return {
    initialCashCents,
    finalCashCents,
    paid,
    pending,
    firstUnpaid: pending[0] ?? null
  };
}

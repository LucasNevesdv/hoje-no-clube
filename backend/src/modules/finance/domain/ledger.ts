export type FinanceTransactionType =
  | "club_transfer"
  | "movement_reversal"
  | "infrastructure_financing"
  | "obligation_payment"
  | "obligation_receipt";

export type FinanceAccountCode =
  | "cash"
  | "infrastructure_debt"
  | "operational_revenue"
  | "operational_expense";

export interface FinanceTransferInput {
  fromClubId: string;
  toClubId: string;
  amountCents: string;
  gameDate: string;
  sourceType: string;
  sourceId: string;
}

export interface FinanceInfrastructureFinancingInput {
  clubId: string;
  principalCents: string;
  gameDate: string;
  sourceType: string;
  sourceId: string;
}

export interface FinanceReconciliation {
  accountId: string;
  saveId: string;
  clubId: string;
  gameDate: string;
  openingBalanceCents: string;
  openingSource: string;
  openingPersisted: boolean;
  netCashMovementsCents: string;
  infrastructureDebtCents: string;
  operationalRevenueCents: string;
  operationalExpenseCents: string;
  balanceCents: string;
  reconciled: boolean;
  entriesPage: number;
  entriesPageSize: number;
  entriesTotal: string;
  entries: FinanceMovement[];
}

export interface FinanceMovement {
  transactionId: string;
  type: FinanceTransactionType;
  gameDate: string;
  amountCents: string;
  currency: "BRL";
  sourceType: string;
  sourceId: string;
  originalTransactionId: string | null;
  eventId: string;
  entries: Array<{
    entryNumber: number;
    clubId: string;
    accountCode: FinanceAccountCode;
    amountCents: string;
    counterpartyClubId: string | null;
  }>;
}

export interface FinanceCommandResult {
  transactionId: string;
  eventId: string;
  type: FinanceTransactionType;
  gameDate: string;
  amountCents: string;
  currency: "BRL";
  sourceType: string;
  sourceId: string;
  originalTransactionId: string | null;
  revision: string;
  duplicateOrigin: boolean;
  balances: Record<string, string>;
}

export const POSTGRES_BIGINT_MAX = 9_223_372_036_854_775_807n;
export const POSTGRES_BIGINT_MIN = -9_223_372_036_854_775_808n;

export class FinanceInputError extends Error {
  readonly code = "FINANCE_INPUT_INVALID";

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class FinanceOriginConflictError extends Error {
  readonly code = "FINANCE_ORIGIN_CONFLICT";

  constructor() {
    super("A origem econômica já foi registrada com outros dados nesta carreira.");
    this.name = new.target.name;
  }
}

export class FinanceClubNotInSaveError extends Error {
  readonly code = "FINANCE_CLUB_NOT_IN_SAVE";

  constructor() {
    super("O clube informado não pertence à carreira consultada.");
    this.name = new.target.name;
  }
}

export class FinanceInsufficientFundsError extends Error {
  readonly code = "FINANCE_INSUFFICIENT_FUNDS";

  constructor() {
    super("O caixa do clube não cobre este pagamento.");
    this.name = new.target.name;
  }
}

export class FinanceMovementNotFoundError extends Error {
  readonly code = "FINANCE_MOVEMENT_NOT_FOUND";

  constructor() {
    super("O movimento não existe nesta carreira ou não pode ser estornado.");
    this.name = new.target.name;
  }
}

export function parsePositiveCents(value: string, field = "valor"): bigint {
  if (!/^[0-9]{1,19}$/.test(value)) {
    throw new FinanceInputError(`O ${field} deve ser enviado como centavos inteiros em texto.`);
  }
  const cents = BigInt(value);
  if (cents <= 0n || cents > POSTGRES_BIGINT_MAX) {
    throw new FinanceInputError(`O ${field} precisa ser maior que zero e caber no limite suportado.`);
  }
  return cents;
}

export function assertGameDate(value: string, currentWorldDate: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new FinanceInputError("A data do movimento deve usar o formato AAAA-MM-DD.");
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new FinanceInputError("A data do movimento deve ser uma data de calendário válida.");
  }
  if (value !== currentWorldDate) {
    throw new FinanceInputError("O movimento deve usar a data mundial atual da carreira.");
  }
}

export function assertIdentifier(value: string, field: string, maximum: number): string {
  const normalized = value.trim();
  if (!normalized || normalized !== value || normalized.length > maximum) {
    throw new FinanceInputError(`${field} precisa ter de 1 a ${maximum} caracteres, sem espaços externos.`);
  }
  return normalized;
}

export function assertRepresentableBalance(value: bigint): void {
  if (value < POSTGRES_BIGINT_MIN || value > POSTGRES_BIGINT_MAX) {
    throw new FinanceInputError("O saldo excede o limite monetário suportado em centavos.");
  }
}

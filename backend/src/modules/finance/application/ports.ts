import type { SaveContext } from "../../save-context/domain/model.js";
import type {
  FinanceAccountCode,
  FinanceMovement,
  FinanceTransactionType
} from "../domain/ledger.js";
import type {
  FinanceDueWork,
  FinanceObligation,
  FinanceObligationAgenda,
  FinanceObligationAlert,
  FinanceObligationDirection,
  FinanceCounterpartyType
} from "../domain/obligations.js";

export interface FinanceCareer {
  accountId: string;
  saveId: string;
  catalogVersion: string;
  worldBaseVersion: number;
  worldModel: 1 | 2;
  worldDate: string;
  selectedClubId: string;
  /** Original club for deterministic founding contracts; selectedClubId is the current managed club. */
  initialClubId?: string;
  revision: bigint;
  state: string;
}

export interface FinanceOpening {
  balanceCents: string;
  source: string;
  persisted: boolean;
}

export interface FinanceStoredTransaction extends FinanceMovement {
  fingerprint: string;
}

export interface FinanceNewTransaction {
  transactionId: string;
  sourceSha256: string;
  type: FinanceTransactionType;
  gameDate: string;
  amountCents: string;
  sourceType: string;
  sourceId: string;
  sourceFingerprint: string;
  originalTransactionId: string | null;
  commandId: string;
  eventId: string;
}

export interface FinanceNewEntry {
  transactionId: string;
  sourceSha256: string;
  entryNumber: number;
  clubId: string;
  accountCode: FinanceAccountCode;
  amountCents: string;
  counterpartyClubId: string | null;
}

export interface FinanceNewObligation {
  obligationId: string;
  sourceSha256: string;
  clubId: string;
  direction: FinanceObligationDirection;
  counterpartyType: FinanceCounterpartyType;
  counterpartyId: string | null;
  counterpartyName: string;
  beneficiaryId: string;
  beneficiaryName: string;
  beneficiarySortKey: string;
  category: string;
  sourceType: string;
  sourceId: string;
  installmentNumber: number;
  amountCents: string;
  dueDate: string;
  originFingerprint: string;
  createdGameDate: string;
  createdByType: "account" | "system";
  createdById: string;
  createdEventId: string;
}

export interface FinanceObligationSettlement {
  gameDate: string;
  transactionId: string;
  eventId: string;
  settledByType: "account" | "system";
  settledById: string;
}

export interface FinanceBatchSettlement {
  obligationId: string;
  direction: "payable" | "receivable";
  clubId: string;
  counterpartyType: "club" | "person" | "organization";
  counterpartyId: string | null;
  payerClubId: string | null;
  recipientClubId: string | null;
  sourceType: string;
  sourceId: string;
  installmentNumber: number;
  amountCents: string;
  dueDate: string;
  transactionId: string;
  eventId: string;
  eventIndex: number;
  sourceFingerprint: string;
}
export interface FinanceBatchOverdue {
  obligationId: string;
  sourceType: string;
  clubId: string;
  beneficiaryId: string;
  amountCents: string;
  dueDate: string;
  eventId: string | null;
  eventIndex: number | null;
  daysLate: number;
  category?: string;
  memberCount?: number | null;
}

export interface FinanceStore {
  readAiPayrollGroupKeys(context: SaveContext, competences: string[]): Promise<string[]>;
  readAiRevenueGroupKeys(context: SaveContext, competences: string[]): Promise<string[]>;
  findRecurringObligationsByOrigins(context: SaveContext, inputs: import("../domain/obligations.js").CreateFinanceObligationInput[]):
    Promise<import("./recurring-inputs.js").MaterializedRecurringInput[]>;
  loadRecurringContracts(context: SaveContext, career: FinanceCareer,
    origin: NonNullable<ReturnType<typeof import("../../tactics/domain/contract-dates.js").resolveCareerOrigin>>,
    clubs: import("./recurring-inputs.js").RecurringClub[], firstCompetence: string, lastCompetence: string,
    includeSalaryTerms?: boolean, reportStage?: (name: string, elapsedMs: number) => void,
    dailyProjection?: { exceptionClubsOnly: boolean }):
    Promise<import("./recurring-inputs.js").RecurringContracts>;
  readProjectionContracts(context: SaveContext, career: FinanceCareer, clubId: string, end: string): Promise<import("./recurring-inputs.js").RecurringContracts>;

  readOverviewData(context: SaveContext, clubId: string, gameDate: string, start: string, page: number, pageSize: number, full: boolean): Promise<{
    openingCents: string; cashCents: string; netCents: string; revenueCents: string; expenseCents: string; total: number;
    composition: import("../domain/overview.js").PeriodComposition;
    identities: import("../domain/overview.js").CommitmentIdentity[];
    legacyAggregatePayrollKeys: string[];
    legacyAggregateRevenueKeys: string[];
    entries: import("../domain/overview.js").CashMovement[]; commitments: import("../domain/overview.js").OpenCommitment[];
    history: { months: number; start: string; end: string; incomeCents: string; expenseCents: string };
  } | null>;
  getCareer(context: SaveContext, lock?: boolean): Promise<FinanceCareer | null>;
  isClubInSave(context: SaveContext, career: FinanceCareer, clubId: string): Promise<boolean>;
  readOpening(context: SaveContext, career: FinanceCareer, clubId: string): Promise<FinanceOpening | null>;
  ensureOpening(context: SaveContext, career: FinanceCareer, clubId: string): Promise<FinanceOpening>;
  readBalanceCents(context: SaveContext, clubId: string): Promise<string>;
  readReconciliation(context: SaveContext, clubId: string, page: number, pageSize: number): Promise<{
    openingBalanceCents: string;
    openingSource: string;
    openingPersisted: boolean;
    netCashMovementsCents: string;
    infrastructureDebtCents: string;
    operationalRevenueCents: string;
    operationalExpenseCents: string;
    balanceCents: string;
    entriesTotal: string;
    entries: FinanceMovement[];
  } | null>;
  findByOrigin(context: SaveContext, sourceType: string, sourceId: string): Promise<FinanceStoredTransaction | null>;
  findTransaction(context: SaveContext, transactionId: string): Promise<FinanceStoredTransaction | null>;
  insertTransaction(context: SaveContext, transaction: FinanceNewTransaction): Promise<void>;
  insertEntry(context: SaveContext, entry: FinanceNewEntry): Promise<void>;
  readObligationAgenda(context: SaveContext, clubId: string, gameDate: string, page: number, pageSize: number): Promise<FinanceObligationAgenda | null>;
  readAiPayrollDetails(context: SaveContext, clubId: string, groupObligationId: string,
    page: number, pageSize: number): Promise<import('../domain/obligations.js').AiPayrollDetailsPage | null>;
  readAiRevenueDetails(context: SaveContext, clubId: string, groupObligationId: string,
    page: number, pageSize: number): Promise<import('../domain/obligations.js').AiRevenueDetailsPage | null>;
  findObligationByOrigin(context: SaveContext, sourceType: string, sourceId: string, installmentNumber: number): Promise<FinanceObligation | null>;
  insertObligation(context: SaveContext, obligation: FinanceNewObligation): Promise<void>;
  readDueObligations(context: SaveContext, gameDate: string): Promise<FinanceObligation[]>;
  tryLockSaveForWorker(context: SaveContext): Promise<boolean>;
  readOverduePayablesForDay(context: SaveContext, gameDate: string): Promise<FinanceObligation[]>;
  readCompactOverdue(context: SaveContext, gameDate: string, clubId?: string,
    category?: string | null): Promise<FinanceObligation[]>;
  readDueExternalBatch(context: SaveContext, gameDate: string, limit: number): Promise<FinanceObligation[]>;
  readDuePayerGroups(context: SaveContext, gameDate: string): Promise<Array<{ payerClubId: string; totalCents: string; balanceCents: string }>>;
  readDuePayerBatch(context: SaveContext, gameDate: string, payerClubIds: string[]): Promise<FinanceObligation[]>;
  readOverduePayables(context: SaveContext, payerClubId: string, category: string | null, gameDate: string): Promise<FinanceObligation[]>;
  setObligationOverdue(context: SaveContext, obligationId: string): Promise<void>;
  settleObligation(context: SaveContext, obligationId: string, settlement: FinanceObligationSettlement): Promise<void>;
  settleDueBatch(context: SaveContext, career: FinanceCareer, commandId: string, revision: bigint,
    rows: FinanceBatchSettlement[]): Promise<void>;
  markOverdueBatch(context: SaveContext, career: FinanceCareer, commandId: string, revision: bigint,
    rows: FinanceBatchOverdue[]): Promise<void>;
  upsertObligationAlert(context: SaveContext, alert: FinanceObligationAlert, eventId: string): Promise<void>;
  clearObligationAlerts(context: SaveContext, clubId: string, gameDate: string, eventId: string): Promise<void>;
  clearStaleObligationAlerts(context: SaveContext, clubId: string, beforeGameDate: string, eventId: string): Promise<void>;
  readObligationAlert(context: SaveContext, clubId: string, gameDate: string): Promise<FinanceObligationAlert | null>;
  listStaleObligationAlertClubs(context: SaveContext, gameDate: string): Promise<string[]>;
  listDueWork(saveId?: string, effectiveDate?: string): Promise<FinanceDueWork[]>;
  isAuthorizedProcessingDate(context: SaveContext, effectiveDate: string): Promise<boolean>;
  isWorldAdvanceProcessing(context: SaveContext): Promise<boolean>;
  isObligationSettlement(context: SaveContext, transactionId: string): Promise<boolean>;
}

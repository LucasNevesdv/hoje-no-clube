import type { SaveContext } from "../../save-context/domain/model.js";
import type {
  FinanceAccountCode,
  FinanceMovement,
  FinanceTransactionType
} from "../domain/ledger.js";

export interface FinanceCareer {
  accountId: string;
  saveId: string;
  catalogVersion: string;
  worldBaseVersion: number;
  worldModel: 1 | 2;
  worldDate: string;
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

export interface FinanceStore {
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
    balanceCents: string;
    entriesTotal: string;
    entries: FinanceMovement[];
  } | null>;
  findByOrigin(context: SaveContext, sourceType: string, sourceId: string): Promise<FinanceStoredTransaction | null>;
  findTransaction(context: SaveContext, transactionId: string): Promise<FinanceStoredTransaction | null>;
  insertTransaction(context: SaveContext, transaction: FinanceNewTransaction): Promise<void>;
  insertEntry(context: SaveContext, entry: FinanceNewEntry): Promise<void>;
}

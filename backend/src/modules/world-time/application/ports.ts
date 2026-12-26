import type { SaveContext } from "../../save-context/domain/model.js";
import type { SaveTransaction } from "../../save-context/application/ports.js";
import type { EffectiveSalaryTerm } from "../../finance/domain/recurring-contracts.js";

export type WorldAdvanceStatus = "accepted" | "running" | "completed" | "manual_stop" | "recoverable" | "diagnostic";
export interface WorldAdvanceJobRecord {
  id: string; account_id: string; save_id: string; origin_date: string; target_date: string;
  cursor_date: string; processing_date: string | null; status: WorldAdvanceStatus;
  stop_match_id: string | null; failure_code: string | null; steps: number;
}
export interface WorldAdvanceSaveRecord { revision: string; world_date: string; lifecycle_state: string; club_id: string; }
export interface WorldAdvanceRosterContract {
  occurrenceId: string; monthlySalaryCents: string; startsOn: string | null; endsOn: string | null;
}
export interface WorldAdvanceAlert { occurrenceId: string; name: string; termKey: string; thresholdDate: string; endsOn: string; }
export interface WorldAdvanceStoredAlert { occurrence_id: string; term_key: string; threshold_date: string; ends_on: string; created_game_date: string; }
export interface WorldAdvanceRevenueProjection { origin: string; club: { id: string; name: string; financial_data: Record<string, unknown> }; }

export interface WorldTimeStore {
  readSave(context: SaveContext): Promise<WorldAdvanceSaveRecord | null>;
  hasOnlyRecurringBatchEventsBetween(context: SaveContext, afterRevision: bigint, throughRevision: bigint): Promise<boolean>;
  readNextMatch(context: SaveContext, clubId: string, from: string): Promise<{ match_id: string; match_date: string } | null>;
  readNextDueDate(context: SaveContext, after: string): Promise<string | null>;
  readRevenueProjection(context: SaveContext, clubId: string): Promise<WorldAdvanceRevenueProjection | null>;
  readRosterContracts(context: SaveContext, clubId: string): Promise<WorldAdvanceRosterContract[]>;
  readSalaryTerms(context: SaveContext, clubId: string, worldDate: string): Promise<EffectiveSalaryTerm[]>;
  readLatestJob(context: SaveContext): Promise<WorldAdvanceJobRecord | null>;
  readJob(id: string): Promise<WorldAdvanceJobRecord | null>;
  readContractAlertReceiptDate(context: SaveContext, commandId: string): Promise<string | null>;
  retryRecoverableJob(context: SaveContext, id: string): Promise<WorldAdvanceJobRecord | null>;
  lockClaimedJob(id: string, owner: string): Promise<boolean>;
  hasActiveJob(context: SaveContext): Promise<boolean>;
  isClubInCareer(context: SaveContext, clubId: string): Promise<boolean>;
  transitionControlledClub(context: SaveContext, fromClubId: string, toClubId: string,
    expectedRevision: bigint, commandId: string): Promise<{ revision: bigint; epoch: bigint } | null>;
  readActiveAlerts(context: SaveContext, occurrenceIds: string[]): Promise<WorldAdvanceAlert[]>;
  insertJob(context: SaveContext, jobId: string, key: string, revision: string, from: string, target: string): Promise<void>;
  findMatchBarrier(context: SaveContext, clubId: string, onOrBefore: string): Promise<{ match_id: string } | null>;
  hasCurrentDayDueWork(context: SaveContext, date: string): Promise<boolean>;
  hasCurrentDayFinanceWork(context: SaveContext, date: string): Promise<boolean>;
  releaseUnstarted(jobId: string, owner: string): Promise<boolean>;
  markManualStop(jobId: string, owner: string, matchId: string): Promise<boolean>;
  startProcessing(job: WorldAdvanceJobRecord, owner: string, next: string): Promise<boolean>;
  startProcessingInLease(job: WorldAdvanceJobRecord, owner: string, next: string): Promise<boolean>;
  advanceWorldDate(context: SaveContext, from: string, to: string): Promise<boolean>;
  readStoredAlerts(context: SaveContext): Promise<WorldAdvanceStoredAlert[]>;
  deactivateAlert(context: SaveContext, occurrenceId: string, termKey: string): Promise<boolean>;
  insertAlert(context: SaveContext, occurrenceId: string, termKey: string, threshold: string, endsOn: string, date: string): Promise<boolean>;
  findMatchOnDate(context: SaveContext, clubId: string, date: string): Promise<{ match_id: string } | null>;
  finishDay(job: WorldAdvanceJobRecord, owner: string, date: string, status: WorldAdvanceStatus, matchId: string | null): Promise<boolean>;
}
export interface WorldTimeTransaction extends SaveTransaction { worldTime: WorldTimeStore; }
export interface WorldAdvanceJobQueue {
  claim(saveId: string | null, owner: string): Promise<WorldAdvanceJobRecord | null>;
  release(jobId: string, owner: string): Promise<boolean>;
  fail(jobId: string, owner: string, status: "diagnostic" | "recoverable", code: string): Promise<void>;
}

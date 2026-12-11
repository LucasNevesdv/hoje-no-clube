import type { SaveContext } from "../../save-context/domain/model.js";
import type { SaveTransaction } from "../../save-context/application/ports.js";

export interface WorkerOptions { saveId?: string; batchSize?: number }
export interface WorkerStepResult { claimed: boolean; saveId?: string; stage?: string; terminal?: "ready" | "failed" | "ignored" }

export interface WorldInitializationWorkStore {
  runStep(options?: WorkerOptions): Promise<WorkerStepResult>;
}

export interface SaveInitializationTransitions {
  ready(context: SaveContext, revision: bigint, worldDate: string, inTransaction: (transaction: SaveTransaction) => Promise<void>): Promise<void>;
  failed(context: SaveContext, revision: bigint, failureCode: string, inTransaction: (transaction: SaveTransaction) => Promise<void>): Promise<void>;
}

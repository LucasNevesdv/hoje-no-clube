import type { WorkerOptions, WorkerStepResult, WorldInitializationWorkStore } from "./ports.js";

export class RunWorldInitializationStep {
  constructor(private readonly store: WorldInitializationWorkStore) {}

  runStep(options: WorkerOptions = {}): Promise<WorkerStepResult> {
    return this.store.runStep(options);
  }
}

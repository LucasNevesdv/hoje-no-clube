import { assertSaveContext, type JsonValue, type SaveContext } from "../domain/model.js";
import { createAdvanceSaveRevision } from "./use-cases/advance-save-revision.js";
import {
  executeIdempotentCommand,
  type CommandExecution,
  type IdempotentCommand
} from "./use-cases/execute-idempotent-command.js";
import type { IdGenerator, PayloadHasher, SaveTransaction, UnitOfWork } from "./ports.js";

export interface SaveContextApplication {
  executeIdempotentCommand<Result extends JsonValue>(
    context: SaveContext,
    command: IdempotentCommand,
    perform: (input: {
      transaction: SaveTransaction;
      context: SaveContext;
      commandId: string;
    }) => Promise<Result>
  ): Promise<CommandExecution<Result>>;
  advanceSaveRevision(context: SaveContext, expectedRevision: bigint): Promise<bigint>;
}

export function createSaveContextApplication(
  unitOfWork: UnitOfWork,
  services: { ids: IdGenerator; payloadHasher: PayloadHasher }
): SaveContextApplication {
  return {
    executeIdempotentCommand<Result extends JsonValue>(
      context: SaveContext,
      command: IdempotentCommand,
      perform: (input: {
        transaction: SaveTransaction;
        context: SaveContext;
        commandId: string;
      }) => Promise<Result>
    ) {
      assertSaveContext(context);
      return unitOfWork.execute((transaction) =>
        executeIdempotentCommand(
          transaction,
          context,
          command,
          perform,
          services.ids,
          services.payloadHasher
        )
      );
    },
    advanceSaveRevision: createAdvanceSaveRevision(unitOfWork)
  };
}

export type { CommandExecution, IdempotentCommand } from "./use-cases/execute-idempotent-command.js";

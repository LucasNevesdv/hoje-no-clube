import { IdempotencyConflictError, SaveNotFoundError } from "../errors.js";
import { canonicalJson } from "../canonical-json.js";
import { assertSaveContext, type JsonValue, type SaveContext } from "../../domain/model.js";
import type { IdGenerator, PayloadHasher, SaveTransaction } from "../ports.js";

export interface IdempotentCommand {
  idempotencyKey: string;
  commandType: string;
  schemaVersion: number;
  expectedRevision: bigint;
  payload: JsonValue;
}

export interface CommandExecution<Result extends JsonValue> {
  commandId: string;
  result: Result;
  replayed: boolean;
}

export async function executeIdempotentCommand<
  Result extends JsonValue,
  Transaction extends SaveTransaction = SaveTransaction
>(
  transaction: Transaction,
  context: SaveContext,
  command: IdempotentCommand,
  perform: (input: {
    transaction: Transaction;
    context: SaveContext;
    commandId: string;
  }) => Promise<Result>,
  ids: IdGenerator,
  payloadHasher: PayloadHasher
): Promise<CommandExecution<Result>> {
  assertSaveContext(context);
  if (
    command.idempotencyKey.length < 1 ||
    command.idempotencyKey.length > 200 ||
    command.commandType.length < 1 ||
    command.commandType.length > 200 ||
    !Number.isInteger(command.schemaVersion) ||
    command.schemaVersion < 1 ||
    command.schemaVersion > 32767 ||
    command.expectedRevision < 0n
  ) {
    throw new Error(
      "O comando exige chave/tipo de 1 a 200 caracteres, versão de esquema positiva e revisão esperada não negativa."
    );
  }

  const save = await transaction.saves.lockAndFind(context);
  if (!save) {
    throw new SaveNotFoundError();
  }

  await transaction.commandReceipts.lockKey(context, command.idempotencyKey);
  const payloadHash = payloadHasher.hash({
    commandType: command.commandType,
    schemaVersion: command.schemaVersion,
    expectedRevision: command.expectedRevision.toString(),
    payload: command.payload
  });
  const prior = await transaction.commandReceipts.findByKey(
    context,
    command.idempotencyKey
  );

  if (prior) {
    if (
      prior.commandType !== command.commandType ||
      prior.schemaVersion !== command.schemaVersion ||
      prior.expectedRevision !== command.expectedRevision ||
      prior.payloadHash !== payloadHash
    ) {
      throw new IdempotencyConflictError();
    }
    return {
      commandId: prior.commandId,
      result: prior.result as Result,
      replayed: true
    };
  }

  const commandId = ids.next();
  await transaction.commandReceipts.insert(context, {
    commandId,
    idempotencyKey: command.idempotencyKey,
    commandType: command.commandType,
    schemaVersion: command.schemaVersion,
    expectedRevision: command.expectedRevision,
    payloadHash,
    result: null
  });

  const result = await perform({ transaction, context, commandId });
  canonicalJson(result);
  await transaction.commandReceipts.storeResult(context, commandId, result);

  return { commandId, result, replayed: false };
}

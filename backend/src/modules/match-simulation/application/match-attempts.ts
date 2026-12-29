import { SaveLifecycleConflictError, SaveNotFoundError, SaveRevisionConflictError } from "../../save-context/application/errors.js";
import type { IdGenerator, PayloadHasher, SaveTransaction, UnitOfWork } from "../../save-context/application/ports.js";
import { executeIdempotentCommand } from "../../save-context/application/use-cases/execute-idempotent-command.js";
import { assertSaveContext, type JsonValue, type SaveContext } from "../../save-context/domain/model.js";
import { MATCH_ENGINE_VERSION, MATCH_PARAMETERS_VERSION, MatchSimulationError, type FieldChange,
  type MatchFixture, type MatchInput, type MatchTeam } from "../domain/model.js";
import { assertMatchSeed } from "../domain/random.js";
import { simulateSeededMatch } from "./match-execution.js";
import { chronologicalChanges, validateMatchChanges, validateMatchFixture, validateMatchInput } from "../domain/validate-input.js";

const commandType = "match-simulation.prepare";
const schemaVersion = 1;
const receiptPrefix = commandType + ":";

export interface MatchSeedSource {
  next(): string;
}

/** Trusted internal port. The caller supplies a fixture obtained from the competition context. */
export type LoadMatchInput<Transaction extends SaveTransaction> = (
  transaction: Transaction, context: SaveContext, fixture: MatchFixture
) => Promise<{ home: MatchTeam; away: MatchTeam }>;

export interface PrepareMatchAttempt {
  readonly idempotencyKey: string;
  readonly expectedRevision: bigint;
  readonly fixture: MatchFixture;
  readonly changes?: readonly FieldChange[];
}

export interface ResumeMatchAttempt {
  readonly idempotencyKey: string;
  readonly attemptId: string;
}

interface StoredAttempt {
  readonly input: MatchInput;
  readonly seedHex: string;
}

function receiptKey(key: string): string {
  if (typeof key !== "string" || !key.trim() || key.length > 200 - receiptPrefix.length) {
    throw new MatchSimulationError("match_attempt_key_invalid", "A chave da tentativa precisa caber no limite do recibo.");
  }
  return receiptPrefix + key;
}

function snapshotJson(value: unknown): JsonValue {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return Array.from(value, item => snapshotJson(item));
  if (typeof value === "object" && value !== null &&
      (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) {
    return Object.fromEntries(Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .map(([key, entry]) => [key, snapshotJson(entry)]));
  }
  throw new MatchSimulationError("match_snapshot_invalid", "A tentativa exige dados JSON válidos e números finitos.");
}

function attemptNotFound(): MatchSimulationError {
  return new MatchSimulationError("match_attempt_not_found", "Tentativa técnica de partida não encontrada para a carreira.");
}

function readAttempt(result: JsonValue, attemptId: string): StoredAttempt {
  const stored = result as unknown as Partial<StoredAttempt> | null;
  if (!stored || stored.input?.attemptId !== attemptId) {
    throw new MatchSimulationError("match_attempt_receipt_invalid", "O recibo não contém a entrada da tentativa esperada.");
  }
  assertMatchSeed(stored.seedHex);
  validateMatchInput(stored.input);
  return { input: stored.input, seedHex: stored.seedHex };
}

async function readyCareer(transaction: SaveTransaction, context: SaveContext) {
  const career = await transaction.lifecycle.find(context);
  if (!career) throw new SaveNotFoundError();
  if (career.state !== "ready" || career.worldDate === null || ![1, 2].includes(career.saveSchemaVersion)) {
    throw new SaveLifecycleConflictError("A carreira precisa estar pronta e em formato compatível.");
  }
  return career;
}

/** Persistence of the technical attempt only. Simulation runs after the receipt transaction closes. */
export function createMatchAttempts<Transaction extends SaveTransaction>(
  unit: UnitOfWork<Transaction>,
  ids: IdGenerator,
  hasher: PayloadHasher,
  seeds: MatchSeedSource,
  loadInput: LoadMatchInput<Transaction>
) {
  return {
    async prepare(context: SaveContext, request: PrepareMatchAttempt): Promise<{ attemptId: string; replayed: boolean }> {
      const scope = { ...context };
      const idempotencyKey = receiptKey(request.idempotencyKey);
      const { expectedRevision } = request;
      const requestedFixture = structuredClone(request.fixture);
      const requestedChanges = structuredClone(request.changes === undefined ? [] : request.changes);
      validateMatchFixture(requestedFixture);
      validateMatchChanges(requestedFixture, requestedChanges);
      const payload = {
        fixture: snapshotJson(requestedFixture),
        changes: snapshotJson(chronologicalChanges(requestedChanges))
      };
      const fixture = payload.fixture as unknown as MatchFixture;
      const changes = payload.changes as unknown as readonly FieldChange[];

      return unit.execute(async transaction => {
        const execution = await executeIdempotentCommand(transaction, scope, {
          idempotencyKey, expectedRevision, commandType, schemaVersion, payload
        }, async ({ commandId }) => {
          const career = await readyCareer(transaction, scope);
          if (career.revision !== expectedRevision) {
            throw new SaveRevisionConflictError(expectedRevision.toString(), career.revision.toString());
          }
          if (await transaction.saves.isWorldAdvanceProcessing(scope)) {
            throw new SaveLifecycleConflictError("Aguarde o calendário concluir os efeitos deste dia.");
          }

          const { home, away } = structuredClone(await loadInput(transaction, scope, structuredClone(fixture)));
          const input: MatchInput = {
            fixture, home, away, changes, attemptId: commandId,
            engineVersion: MATCH_ENGINE_VERSION, parametersVersion: MATCH_PARAMETERS_VERSION
          };
          validateMatchInput(input);
          const frozen = snapshotJson(input);
          const seedHex = seeds.next();
          assertMatchSeed(seedHex);
          return { input: frozen, seedHex };
        }, ids, hasher);

        if (execution.replayed) {
          await readyCareer(transaction, scope);
          readAttempt(execution.result, execution.commandId);
        }
        return { attemptId: execution.commandId, replayed: execution.replayed };
      });
    },

    async resume(context: SaveContext, request: ResumeMatchAttempt, options: { diagnostics?: boolean } = {}) {
      const scope = { ...context };
      assertSaveContext(scope);
      const idempotencyKey = receiptKey(request.idempotencyKey);
      const { attemptId } = request;
      if (typeof attemptId !== "string" || attemptId.length < 1 || attemptId.length > 200) {
        throw attemptNotFound();
      }
      // The existing receipt reader locks the matched row; the transaction finishes before simulation.
      const result = await unit.execute(async transaction => {
        await readyCareer(transaction, scope);
        const receipt = await transaction.commandReceipts.findByKey(scope, idempotencyKey);
        if (!receipt || receipt.commandId !== attemptId || receipt.commandType !== commandType ||
            receipt.schemaVersion !== schemaVersion) throw attemptNotFound();
        return receipt.result;
      });
      return simulateSeededMatch(readAttempt(result, attemptId), options);
    }
  };
}

import {
  CatalogReferenceNotFoundError,
  IdempotencyConflictError,
  SaveDeleteConfirmationRequiredError,
  SaveInputValidationError,
  SaveLifecycleConflictError,
  SaveLimitReachedError,
  SaveNotFoundError,
  SaveSlotAlreadyTakenError
} from "../errors.js";
import { executeIdempotentCommand, type CommandExecution } from "./execute-idempotent-command.js";
import { assertSaveContext, type JsonValue, type SaveContext, type SaveLifecycleRecord } from "../../domain/model.js";
import type {
  IdGenerator,
  IdempotentSaveIdGenerator,
  InitializationSeedGenerator,
  PayloadHasher,
  SaveTransaction,
  UnitOfWork
} from "../ports.js";

const catalogHashPattern = /^[0-9a-f]{64}$/;
const failureCodePattern = /^[A-Za-z0-9_-]{1,100}$/;

export interface CreateSaveInput {
  managerName?: string;
  /** Legacy API field, interpreted as the manager's name. */
  name?: string;
  catalogVersion: string;
  clubId: string;
  slotNumber?: number;
}

export interface SaveView extends Record<string, JsonValue> {
  saveSchemaVersion: number;
  compatibilityDiagnostic: string | null;
  id: string;
  managerName: string;
  /** Legacy response alias; it contains managerName, not a career title. */
  name: string;
  club: Record<string, JsonValue> & { id: string; name: string };
  clubCashCents: string | null;
  catalogVersion: string;
  status: SaveLifecycleRecord["state"];
  revision: string;
  worldDate: string | null;
  initializationCompletedAt: string | null;
  lastPersistedAt: string;
  failureCode: string | null;
  slotNumber: number | null;
  initializationStage: string | null;
  createdAt: string;
  canLoadAsReady: boolean;
}

export interface SaveDeleteResult extends Record<string, JsonValue> {
  id: string;
  status: "deleted";
  revision: string;
}

export interface ManageSavesServices {
  ids: IdGenerator;
  saveIds: IdempotentSaveIdGenerator;
  payloadHasher: PayloadHasher;
  initializationSeeds: InitializationSeedGenerator;
}

export interface SaveLifecycleApplication {
  create(accountId: string, idempotencyKey: string, input: CreateSaveInput): Promise<{
    save: SaveView;
    replayed: boolean;
  }>;
  list(accountId: string): Promise<SaveView[]>;
  get(context: SaveContext): Promise<SaveView | null>;
  rename(
    context: SaveContext,
    idempotencyKey: string,
    expectedRevision: bigint,
    name: string
  ): Promise<CommandExecution<SaveView>>;
  retryInitialization(
    context: SaveContext,
    idempotencyKey: string,
    expectedRevision: bigint
  ): Promise<CommandExecution<SaveView>>;
  delete(
    context: SaveContext,
    idempotencyKey: string,
    expectedRevision: bigint,
    confirmed: boolean
  ): Promise<CommandExecution<SaveDeleteResult>>;
  markReady(
    context: SaveContext,
    idempotencyKey: string,
    expectedRevision: bigint,
    worldDate: string,
    inTransaction?: (transaction: SaveTransaction) => Promise<void>
  ): Promise<CommandExecution<SaveView>>;
  markFailed(
    context: SaveContext,
    idempotencyKey: string,
    expectedRevision: bigint,
    failureCode: string,
    inTransaction?: (transaction: SaveTransaction) => Promise<void>
  ): Promise<CommandExecution<SaveView>>;
}

export function createSaveLifecycleApplication(
  unitOfWork: UnitOfWork,
  services: ManageSavesServices
): SaveLifecycleApplication {
  return {
    async create(accountId, idempotencyKey, input) {
      validateKey(idempotencyKey);
      const normalized = validateCreateInput(input);
      const context = {
        accountId,
        saveId: services.saveIds.forAccountKey(accountId, idempotencyKey)
      };
      assertSaveContext(context);
      const commandType = "save.create";
      const schemaVersion = 1;
      const expectedRevision = 0n;
      const payload = asJson({
        name: normalized.managerName,
        catalogVersion: normalized.catalogVersion,
        clubId: normalized.clubId,
        ...(normalized.slotNumber === undefined ? {} : { slotNumber: normalized.slotNumber })
      });
      const payloadHash = services.payloadHasher.hash({
        commandType,
        schemaVersion,
        expectedRevision: expectedRevision.toString(),
        payload
      });

      return unitOfWork.execute(async (transaction) => {
        await transaction.commandReceipts.lockKey(context, idempotencyKey);
        const prior = await transaction.commandReceipts.findByKey(context, idempotencyKey);
        if (prior) {
          if (
            prior.commandType !== commandType ||
            prior.schemaVersion !== schemaVersion ||
            prior.expectedRevision !== expectedRevision ||
            prior.payloadHash !== payloadHash
          ) {
            throw new IdempotencyConflictError();
          }
          return { save: asSaveView(prior.result), replayed: true };
        }

        const creation = await transaction.catalogReferences.getWorldCreationContext(normalized.catalogVersion, normalized.clubId);
        if (!creation) {
          throw new CatalogReferenceNotFoundError();
        }
        const randomSeed = services.initializationSeeds.next();
        if (!Buffer.isBuffer(randomSeed) || randomSeed.length !== 32) throw new Error("INITIALIZATION_SEED_INVALID");
        if (await transaction.lifecycle.find(context, true)) {
          throw new IdempotencyConflictError();
        }

        await transaction.lifecycle.insert({
          accountId,
          saveId: context.saveId,
          managerName: normalized.managerName,
          catalogVersion: normalized.catalogVersion,
          clubId: normalized.clubId,
          worldDate: creation.worldDate,
          worldBaseVersion: creation.worldBaseVersion,
          rulesVersion: creation.rulesVersion,
          randomSeed,
          worldModel: 2
        });
        const slotNumber = await reserveSlot(transaction, context, normalized.slotNumber);
        if (slotNumber === null) {
          throw new SaveLimitReachedError();
        }

        const commandId = services.ids.next();
        await transaction.commandReceipts.insert(context, {
          commandId,
          idempotencyKey,
          commandType,
          schemaVersion,
          expectedRevision,
          payloadHash,
          result: null
        });
        await transaction.events.append(context, {
          eventType: "save.initialization-requested",
          schemaVersion: 1,
          correlationId: commandId,
          aggregateRevision: 1n,
          eventIndex: 0,
          effectiveGameDate: null,
          payload: {
            name: normalized.managerName,
            managerName: normalized.managerName,
            catalogVersion: normalized.catalogVersion,
            clubId: normalized.clubId,
            worldDate: creation.worldDate,
            worldBaseVersion: creation.worldBaseVersion,
            rulesVersion: creation.rulesVersion,
            slotNumber,
            status: "initializing"
          },
          causationId: commandId
        });
        const record = await transaction.lifecycle.find(context, true);
        if (!record) throw new SaveNotFoundError();
        const save = toSaveView(record);
        await transaction.commandReceipts.storeResult(context, commandId, save as unknown as JsonValue);
        return { save, replayed: false };
      });
    },

    async list(accountId) {
      return unitOfWork.execute(async (transaction) =>
        (await transaction.lifecycle.list(accountId)).map(toSaveView)
      );
    },

    async get(context) {
      assertSaveContext(context);
      return unitOfWork.execute(async (transaction) => {
        const record = await transaction.lifecycle.findForCareer(context);
        return record ? toSaveView(record) : null;
      });
    },

    rename(context, idempotencyKey, expectedRevision, name) {
      const normalizedName = validateName(name);
      // Keep the original receipt payload stable for clients that still send `name`.
      return executeCommand(unitOfWork, services, context, idempotencyKey, "save.rename", expectedRevision,
        { name: normalizedName }, async ({ transaction, commandId }) => {
          await requireActiveSave(transaction, context);
          const revision = await transaction.saves.advanceRevision(context, expectedRevision);
          await transaction.lifecycle.rename(context, normalizedName, revision);
          await appendSaveEvent(transaction, context, commandId, revision, "save.renamed", {
            name: normalizedName,
            managerName: normalizedName
          });
          const updated = await transaction.lifecycle.find(context);
          if (!updated) throw new SaveNotFoundError();
          return toSaveView(updated);
        });
    },

    retryInitialization(context, idempotencyKey, expectedRevision) {
      return executeCommand(unitOfWork, services, context, idempotencyKey, "save.retry-initialization", expectedRevision,
        { retry: true }, async ({ transaction, commandId }) => {
          const current = await requireActiveSave(transaction, context);
          if (current.state !== "failed") throw new SaveLifecycleConflictError("Somente saves falhos podem ser reiniciados.");
          if (await reserveSlot(transaction, context) === null) {
            throw new SaveLimitReachedError();
          }
          const revision = await transaction.saves.advanceRevision(context, expectedRevision);
          await transaction.lifecycle.retry(context, revision);
          await appendSaveEvent(transaction, context, commandId, revision, "save.initialization-retried", {
            status: "initializing"
          });
          const updated = await transaction.lifecycle.find(context);
          if (!updated) throw new SaveNotFoundError();
          return toSaveView(updated);
        });
    },

    delete(context, idempotencyKey, expectedRevision, confirmed) {
      if (!confirmed) throw new SaveDeleteConfirmationRequiredError();
      return executeCommand(unitOfWork, services, context, idempotencyKey, "save.delete", expectedRevision,
        { confirmed: true }, async ({ transaction, commandId }) => {
          const current = await requireActiveSave(transaction, context);
          if (current.state === "initializing" || current.state === "ready") {
            if (!(await transaction.slots.release(context))) {
              throw new SaveLifecycleConflictError("A vaga ativa do save não foi encontrada.");
            }
          }
          const revision = await transaction.saves.advanceRevision(context, expectedRevision);
          await transaction.lifecycle.markDeleted(context, revision);
          await appendSaveEvent(transaction, context, commandId, revision, "save.deleted", {
            status: "deleted"
          });
          return { id: context.saveId, status: "deleted" as const, revision: revision.toString() };
        });
    },

    markReady(context, idempotencyKey, expectedRevision, worldDate, inTransaction) {
      validateKey(idempotencyKey);
      if (!isValidCalendarDate(worldDate)) {
        throw new SaveInputValidationError("A data do mundo deve ser uma data de calendário válida no formato AAAA-MM-DD.");
      }
      return executeCommand(unitOfWork, services, context, idempotencyKey, "save.initialization-completed", expectedRevision,
        { worldDate }, async ({ transaction, commandId }) => {
          const current = await requireActiveSave(transaction, context);
          if (current.state !== "initializing") throw new SaveLifecycleConflictError();
          if ((await transaction.slots.getSlotNumber(context)) === null) {
            throw new SaveLifecycleConflictError("O save em inicialização não ocupa uma vaga.");
          }
          const revision = await transaction.saves.advanceRevision(context, expectedRevision);
          await transaction.lifecycle.markReady(context, worldDate, revision);
          await inTransaction?.(transaction);
          await appendSaveEvent(transaction, context, commandId, revision, "save.initialization-completed", {
            status: "ready",
            worldDate
          });
          const updated = await transaction.lifecycle.find(context);
          if (!updated) throw new SaveNotFoundError();
          return toSaveView(updated);
        });
    },

    markFailed(context, idempotencyKey, expectedRevision, failureCode, inTransaction) {
      validateKey(idempotencyKey);
      if (!failureCodePattern.test(failureCode)) {
        throw new SaveInputValidationError("O código da falha deve usar de 1 a 100 letras, números, hífens ou sublinhados.");
      }
      return executeCommand(unitOfWork, services, context, idempotencyKey, "save.initialization-failed", expectedRevision,
        { failureCode }, async ({ transaction, commandId }) => {
          const current = await requireActiveSave(transaction, context);
          if (current.state !== "initializing") throw new SaveLifecycleConflictError();
          if (!(await transaction.slots.release(context))) {
            throw new SaveLifecycleConflictError("A vaga do save em inicialização não foi encontrada.");
          }
          const revision = await transaction.saves.advanceRevision(context, expectedRevision);
          await transaction.lifecycle.markFailed(context, failureCode, revision);
          await inTransaction?.(transaction);
          await appendSaveEvent(transaction, context, commandId, revision, "save.initialization-failed", {
            status: "failed",
            failureCode
          });
          const updated = await transaction.lifecycle.find(context);
          if (!updated) throw new SaveNotFoundError();
          return toSaveView(updated);
        });
    }
  };
}

function executeCommand<Result extends JsonValue>(
  unitOfWork: UnitOfWork,
  services: ManageSavesServices,
  context: SaveContext,
  idempotencyKey: string,
  commandType: string,
  expectedRevision: bigint,
  payload: JsonValue,
  perform: Parameters<typeof executeIdempotentCommand<Result>>[3]
): Promise<CommandExecution<Result>> {
  assertSaveContext(context);
  validateKey(idempotencyKey);
  if (expectedRevision < 0n) throw new SaveInputValidationError("A revisão não pode ser negativa.");
  return unitOfWork.execute((transaction) => executeIdempotentCommand<Result>(
    transaction,
    context,
    { idempotencyKey, commandType, schemaVersion: 1, expectedRevision, payload },
    perform,
    services.ids,
    services.payloadHasher
  ));
}

async function reserveSlot(
  transaction: SaveTransaction,
  context: SaveContext,
  requestedSlot?: number
): Promise<number | null> {
  if (requestedSlot !== undefined) {
    if (!(await transaction.slots.tryReserve(context, requestedSlot))) {
      throw new SaveSlotAlreadyTakenError(requestedSlot);
    }
    return requestedSlot;
  }
  for (let slot = 1; slot <= 5; slot += 1) {
    if (await transaction.slots.tryReserve(context, slot)) return slot;
  }
  return null;
}

async function requireActiveSave(
  transaction: SaveTransaction,
  context: SaveContext
): Promise<SaveLifecycleRecord> {
  if (await transaction.saves.isWorldAdvanceProcessing(context)) {
    throw new SaveLifecycleConflictError("Aguarde o calendário concluir os efeitos deste dia.");
  }
  const current = await transaction.lifecycle.find(context, true);
  if (!current || current.state === "deleted") throw new SaveNotFoundError();
  if (![1,2].includes(current.saveSchemaVersion)) throw new SaveLifecycleConflictError(`Formato de save ${current.saveSchemaVersion} incompatível. Preserve o original e use save:recover diagnose.`);
  return current;
}

async function appendSaveEvent(
  transaction: SaveTransaction,
  context: SaveContext,
  commandId: string,
  revision: bigint,
  eventType: string,
  payload: JsonValue
): Promise<void> {
  await transaction.events.append(context, {
    eventType,
    schemaVersion: 1,
    correlationId: commandId,
    aggregateRevision: revision,
    eventIndex: 0,
    effectiveGameDate: null,
    payload,
    causationId: commandId
  });
}

function validateCreateInput(input: CreateSaveInput): Required<Pick<CreateSaveInput, "managerName" | "catalogVersion" | "clubId">> & Pick<CreateSaveInput, "slotNumber"> {
  if (input.managerName !== undefined && input.name !== undefined &&
    input.managerName.normalize("NFC").trim() !== input.name.normalize("NFC").trim()) {
    throw new SaveInputValidationError("managerName e o campo legado name precisam conter o mesmo texto.");
  }
  const managerName = validateName(input.managerName ?? input.name ?? "");
  const catalogVersion = typeof input.catalogVersion === "string" ? input.catalogVersion.trim() : "";
  const clubId = typeof input.clubId === "string" ? input.clubId.trim() : "";
  if (!catalogHashPattern.test(catalogVersion)) {
    throw new SaveInputValidationError("A versão do catálogo deve ser um SHA-256 em hexadecimal minúsculo.");
  }
  if (clubId.length < 1 || clubId.length > 200) {
    throw new SaveInputValidationError("O identificador do clube deve ter de 1 a 200 caracteres.");
  }
  if (input.slotNumber !== undefined && (!Number.isInteger(input.slotNumber) || input.slotNumber < 1 || input.slotNumber > 5)) {
    throw new SaveInputValidationError("O número da vaga deve ser um inteiro entre 1 e 5.");
  }
  return {
    managerName,
    catalogVersion,
    clubId,
    ...(input.slotNumber === undefined ? {} : { slotNumber: input.slotNumber })
  };
}

function validateName(value: string): string {
  if (typeof value !== "string") throw new SaveInputValidationError("O nome do gestor é obrigatório.");
  const name = value.normalize("NFC").trim();
  if (name.length < 1 || name.length > 80) {
    throw new SaveInputValidationError("O nome do gestor deve ter de 1 a 80 caracteres.");
  }
  return name;
}

function validateKey(value: string): void {
  if (typeof value !== "string" || value.length < 1 || value.length > 200) {
    throw new SaveInputValidationError("O cabeçalho Idempotency-Key deve ter de 1 a 200 caracteres.");
  }
}

function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day;
}

function toSaveView(record: SaveLifecycleRecord): SaveView {
  return {
    saveSchemaVersion: record.saveSchemaVersion,
    compatibilityDiagnostic: [1,2].includes(record.saveSchemaVersion) ? null : `Formato ${record.saveSchemaVersion} incompatível; preserve o original e execute save:recover diagnose.`,
    id: record.saveId,
    managerName: record.managerName,
    name: record.managerName,
    club: { id: record.clubId, name: record.clubName },
    clubCashCents: record.clubCashCents,
    catalogVersion: record.catalogVersion,
    worldBaseVersion: record.worldBaseVersion,
    rulesVersion: record.rulesVersion,
    status: record.state,
    revision: record.revision.toString(),
    worldDate: record.worldDate,
    initializationCompletedAt: record.initializationCompletedAt?.toISOString() ?? null,
    lastPersistedAt: record.lastPersistedAt.toISOString(),
    failureCode: record.failureCode,
    slotNumber: record.slotNumber,
    initializationStage: record.initializationStage,
    createdAt: record.createdAt.toISOString(),
    canLoadAsReady: record.state === "ready" && [1,2].includes(record.saveSchemaVersion)
  };
}

function asJson(value: object): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function asSaveView(value: JsonValue): SaveView {
  if (typeof value !== "object" || value === null || Array.isArray(value) || !("id" in value)) {
    throw new SaveLifecycleConflictError("O recibo idempotente não contém o resultado original do save.");
  }
  const stored = value as Record<string, JsonValue>;
  const managerName = typeof stored.managerName === "string"
    ? stored.managerName
    : typeof stored.name === "string" ? stored.name : null;
  if (!managerName) throw new SaveLifecycleConflictError("O recibo idempotente não contém o nome do gestor.");
  return { ...stored, managerName, name: managerName } as unknown as SaveView;
}

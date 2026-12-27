import { simulateFinanceImpact, type FinanceImpact } from "../domain/impact.js";
import { calendarBounds } from "../domain/overview.js";
import { executeIdempotentCommand } from "../../save-context/application/use-cases/execute-idempotent-command.js";
import {
  SaveLifecycleConflictError,
  SaveNotFoundError,
  SaveRevisionConflictError
} from "../../save-context/application/errors.js";
import type {
  IdGenerator,
  PayloadHasher,
  UnitOfWork
} from "../../save-context/application/ports.js";
import type { JsonValue, SaveContext } from "../../save-context/domain/model.js";
import type { FinanceTransaction } from "./transaction.js";
import type {
  FinanceCommandResult,
  FinanceInfrastructureFinancingInput,
  FinanceMovement,
  FinanceReconciliation,
  FinanceTransferInput,
  FinanceTransactionType
} from "../domain/ledger.js";
import {
  assertGameDate,
  assertIdentifier,
  assertRepresentableBalance,
  FinanceClubNotInSaveError,
  FinanceInputError,
  FinanceInsufficientFundsError,
  FinanceMovementNotFoundError,
  FinanceOriginConflictError,
  parsePositiveCents
} from "../domain/ledger.js";
import type { FinanceCareer, FinanceNewEntry, FinanceNewTransaction } from "./ports.js";
import {
  createFinanceObligationsApplication,
  refreshPayableAlerts,
  type FinanceObligationsApplication
} from "./finance-obligations-application.js";
import { FinanceObligationHasSettlementError } from "../domain/obligations.js";
import { createFinanceOverviewQuery } from "./query-finance-overview.js";

interface FinanceServices {
  ids: IdGenerator;
  payloadHasher: PayloadHasher;
}

export interface FinanceApplication extends FinanceObligationsApplication {
  overview: ReturnType<typeof createFinanceOverviewQuery>;
  simulateImpact(context: SaveContext, clubId: string, input: FinanceImpact): Promise<{gameDate:string;revision:string;impacts:{end:string;deltaCents:string}[]} | null>;
  reconcile(context: SaveContext, clubId: string, page?: number, pageSize?: number): Promise<FinanceReconciliation | null>;
  transfer(
    context: SaveContext,
    idempotencyKey: string,
    expectedRevision: bigint,
    input: FinanceTransferInput
  ): Promise<{ commandId: string; result: FinanceCommandResult; replayed: boolean }>;
  reverse(
    context: SaveContext,
    idempotencyKey: string,
    expectedRevision: bigint,
    originalTransactionId: string
  ): Promise<{ commandId: string; result: FinanceCommandResult; replayed: boolean }>;
  recordInfrastructureFinancing(
    context: SaveContext,
    idempotencyKey: string,
    expectedRevision: bigint,
    input: FinanceInfrastructureFinancingInput
  ): Promise<{ commandId: string; result: FinanceCommandResult; replayed: boolean }>;
}

export function createFinanceApplication(
  unitOfWork: UnitOfWork<FinanceTransaction>,
  services: FinanceServices
): FinanceApplication {
  return {
    overview: createFinanceOverviewQuery(unitOfWork, services.payloadHasher),
    ...createFinanceObligationsApplication(unitOfWork, services),
    simulateImpact(context,clubId,input) {
      return unitOfWork.execute(async tx => {
        if (await tx.finance.isWorldAdvanceProcessing(context)) throw new SaveLifecycleConflictError("Aguarde o calendário concluir os efeitos deste dia.");
        const career=await tx.finance.getCareer(context);
        if(!career || career.state!=="ready" || career.selectedClubId!==clubId || !career.worldDate)return null;
        return {gameDate:career.worldDate,revision:career.revision.toString(),impacts:(["month","year"] as const).map(kind=>{
          const end=calendarBounds(career.worldDate,kind).end;
          return {end,deltaCents:simulateFinanceImpact(input,career.worldDate,end)};
        })};
      },{isolationLevel:"REPEATABLE READ",readOnly:true});
    },
    async reconcile(context, clubId, page = 1, pageSize = 50) {
      const normalizedClubId = assertIdentifier(clubId, "O clube", 200);
      if (!Number.isInteger(page) || page < 1 || page > 1_000_000 ||
          !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
        throw new FinanceInputError("A página deve ser positiva e o tamanho deve ficar entre 1 e 100 movimentos.");
      }
      return unitOfWork.execute(async (transaction) => {
        if (await transaction.finance.isWorldAdvanceProcessing(context)) throw new SaveLifecycleConflictError("Aguarde o calendário concluir os efeitos deste dia.");
        const career = await transaction.finance.getCareer(context);
        if (!career || career.state !== "ready") return null;
        const value = await transaction.finance.readReconciliation(context, normalizedClubId, page, pageSize);
        if (!value) return null;
        return {
          accountId: context.accountId,
          saveId: context.saveId,
          clubId: normalizedClubId,
          gameDate: career.worldDate,
          ...value,
          reconciled:
            BigInt(value.openingBalanceCents) + BigInt(value.netCashMovementsCents) ===
            BigInt(value.balanceCents),
          entriesPage: page,
          entriesPageSize: pageSize,
          entries: value.entries
        };
      }, { isolationLevel: "REPEATABLE READ", readOnly: true });
    },

    transfer(context, idempotencyKey, expectedRevision, input) {
      const fromClubId = assertIdentifier(input.fromClubId, "O clube pagador", 200);
      const toClubId = assertIdentifier(input.toClubId, "O clube recebedor", 200);
      const amountCents = parsePositiveCents(input.amountCents);
      const sourceType = assertIdentifier(input.sourceType, "A natureza da origem", 100);
      const sourceId = assertIdentifier(input.sourceId, "A identidade da origem", 200);
      if (fromClubId === toClubId) {
        throw new FinanceInputError("O clube pagador e o recebedor precisam ser diferentes.");
      }
      const payload = {
        fromClubId,
        toClubId,
        amountCents: amountCents.toString(),
        gameDate: input.gameDate,
        sourceType,
        sourceId
      };
      return unitOfWork.execute((transaction) => executeIdempotentCommand(
        transaction,
        context,
        {
          idempotencyKey,
          commandType: "finance.club-transfer",
          schemaVersion: 1,
          expectedRevision,
          payload
        },
        async ({ transaction: tx, commandId }) => {
          const career = await requireReadyCareer(tx, context, expectedRevision);
          assertGameDate(input.gameDate, career.worldDate);
          await requireClub(tx, context, career, fromClubId);
          await requireClub(tx, context, career, toClubId);
          const fingerprint = services.payloadHasher.hash({ type: "club_transfer", ...payload });
          const prior = await findSameOrigin(tx, context, career, sourceType, sourceId, fingerprint);
          if (prior) return prior as unknown as JsonValue;
          await tx.finance.ensureOpening(context, career, fromClubId);
          await tx.finance.ensureOpening(context, career, toClubId);
          const fromBefore = BigInt(await tx.finance.readBalanceCents(context, fromClubId));
          const toBefore = BigInt(await tx.finance.readBalanceCents(context, toClubId));
          if (fromBefore < amountCents) throw new FinanceInsufficientFundsError();
          assertRepresentableBalance(fromBefore - amountCents);
          assertRepresentableBalance(toBefore + amountCents);

          const transactionId = services.ids.next();
          const revision = await tx.saves.advanceRevision(context, expectedRevision);
          const eventId = await tx.events.append(context, {
            eventType: "finance.club-transfer-recorded",
            schemaVersion: 1,
            correlationId: commandId,
            causationId: commandId,
            aggregateRevision: revision,
            eventIndex: 0,
            effectiveGameDate: career.worldDate,
            payload: {
              transactionId,
              fromClubId,
              toClubId,
              amountCents: amountCents.toString(),
              currency: "BRL",
              sourceType,
              sourceId
            }
          });
          await tx.finance.insertTransaction(context, newTransaction({
            transactionId,
            career,
            type: "club_transfer",
            amountCents: amountCents.toString(),
            gameDate: career.worldDate,
            sourceType,
            sourceId,
            sourceFingerprint: fingerprint,
            originalTransactionId: null,
            commandId,
            eventId
          }));
          await tx.finance.insertEntry(context, newEntry(transactionId, career, 1, fromClubId, "cash", (-amountCents).toString(), toClubId));
          await tx.finance.insertEntry(context, newEntry(transactionId, career, 2, toClubId, "cash", amountCents.toString(), fromClubId));
          await refreshPayableAlerts(tx, context, career, revision, commandId, { index: 1 }, [fromClubId, toClubId]);
          return {
            transactionId,
            eventId,
            type: "club_transfer",
            gameDate: career.worldDate,
            amountCents: amountCents.toString(),
            currency: "BRL",
            sourceType,
            sourceId,
            originalTransactionId: null,
            revision: revision.toString(),
            duplicateOrigin: false,
            balances: {
              [fromClubId]: (fromBefore - amountCents).toString(),
              [toClubId]: (toBefore + amountCents).toString()
            }
          } as unknown as JsonValue;
        },
        services.ids,
        services.payloadHasher
      )).then(serializeCommandResult);
    },

    reverse(context, idempotencyKey, expectedRevision, originalTransactionId) {
      const originalId = assertIdentifier(originalTransactionId, "O movimento original", 200);
      const payload = { originalTransactionId: originalId };
      return unitOfWork.execute((transaction) => executeIdempotentCommand(
        transaction,
        context,
        {
          idempotencyKey,
          commandType: "finance.movement-reversal",
          schemaVersion: 1,
          expectedRevision,
          payload
        },
        async ({ transaction: tx, commandId }) => {
          const career = await requireReadyCareer(tx, context, expectedRevision);
          const original = await tx.finance.findTransaction(context, originalId);
          if (!original || original.type === "movement_reversal") throw new FinanceMovementNotFoundError();
          if ((original.type === "obligation_payment" && original.sourceType === "finance.ai-summary-settlement") ||
              await tx.finance.isObligationSettlement(context, originalId)) {
            throw new FinanceObligationHasSettlementError();
          }
          const sourceType = "system.reversal";
          const sourceId = original.transactionId;
          const fingerprint = services.payloadHasher.hash({
            type: "movement_reversal",
            originalTransactionId: original.transactionId,
            gameDate: career.worldDate,
            amountCents: original.amountCents,
            entries: original.entries.map((entry) => ({
              clubId: entry.clubId,
              accountCode: entry.accountCode,
              amountCents: (-BigInt(entry.amountCents)).toString(),
              counterpartyClubId: entry.counterpartyClubId
            }))
          });
          const prior = await findSameOrigin(tx, context, career, sourceType, sourceId, fingerprint);
          if (prior) return prior as unknown as JsonValue;
          for (const clubId of new Set(original.entries.map((entry) => entry.clubId))) {
            await requireClub(tx, context, career, clubId);
            await tx.finance.ensureOpening(context, career, clubId);
          }
          const cashDeltas = new Map<string, bigint>();
          for (const entry of original.entries) {
            if (entry.accountCode !== "cash") continue;
            const clubId = entry.clubId;
            cashDeltas.set(clubId, (cashDeltas.get(clubId) ?? 0n) - BigInt(entry.amountCents));
          }
          for (const [clubId, delta] of cashDeltas) {
            const cashBefore = BigInt(await tx.finance.readBalanceCents(context, clubId));
            const cashAfter = cashBefore + delta;
            if (cashAfter < 0n) throw new FinanceInsufficientFundsError();
            assertRepresentableBalance(cashAfter);
          }
          const transactionId = services.ids.next();
          const revision = await tx.saves.advanceRevision(context, expectedRevision);
          const eventId = await tx.events.append(context, {
            eventType: "finance.movement-reversed",
            schemaVersion: 1,
            correlationId: commandId,
            causationId: commandId,
            aggregateRevision: revision,
            eventIndex: 0,
            effectiveGameDate: career.worldDate,
            payload: {
              transactionId,
              originalTransactionId: original.transactionId,
              amountCents: original.amountCents,
              currency: "BRL"
            }
          });
          await tx.finance.insertTransaction(context, newTransaction({
            transactionId,
            career,
            type: "movement_reversal",
            amountCents: original.amountCents,
            gameDate: career.worldDate,
            sourceType,
            sourceId,
            sourceFingerprint: fingerprint,
            originalTransactionId: original.transactionId,
            commandId,
            eventId
          }));
          for (const entry of original.entries) {
            await tx.finance.insertEntry(context, newEntry(
              transactionId,
              career,
              entry.entryNumber,
              entry.clubId,
              entry.accountCode,
              (-BigInt(entry.amountCents)).toString(),
              entry.counterpartyClubId
            ));
          }
          await refreshPayableAlerts(
            tx, context, career, revision, commandId, { index: 1 }, new Set(original.entries.map((entry) => entry.clubId))
          );
          const balances: Record<string, string> = {};
          for (const clubId of new Set(original.entries.map((entry) => entry.clubId))) {
            balances[clubId] = await tx.finance.readBalanceCents(context, clubId);
          }
          return {
            transactionId,
            eventId,
            type: "movement_reversal",
            gameDate: career.worldDate,
            amountCents: original.amountCents,
            currency: "BRL",
            sourceType,
            sourceId,
            originalTransactionId: original.transactionId,
            revision: revision.toString(),
            duplicateOrigin: false,
            balances
          } as unknown as JsonValue;
        },
        services.ids,
        services.payloadHasher
      )).then(serializeCommandResult);
    },

    recordInfrastructureFinancing(context, idempotencyKey, expectedRevision, input) {
      const clubId = assertIdentifier(input.clubId, "O clube", 200);
      const principalCents = parsePositiveCents(input.principalCents, "principal");
      const sourceType = assertIdentifier(input.sourceType, "A natureza da origem", 100);
      const sourceId = assertIdentifier(input.sourceId, "A identidade da origem", 200);
      const payload = {
        clubId,
        principalCents: principalCents.toString(),
        gameDate: input.gameDate,
        sourceType,
        sourceId
      };
      return unitOfWork.execute((transaction) => executeIdempotentCommand(
        transaction,
        context,
        {
          idempotencyKey,
          commandType: "finance.infrastructure-financing",
          schemaVersion: 1,
          expectedRevision,
          payload
        },
        async ({ transaction: tx, commandId }) => {
          const career = await requireReadyCareer(tx, context, expectedRevision);
          assertGameDate(input.gameDate, career.worldDate);
          await requireClub(tx, context, career, clubId);
          const fingerprint = services.payloadHasher.hash({ type: "infrastructure_financing", ...payload });
          const prior = await findSameOrigin(tx, context, career, sourceType, sourceId, fingerprint);
          if (prior) return prior as unknown as JsonValue;
          await tx.finance.ensureOpening(context, career, clubId);
          const before = BigInt(await tx.finance.readBalanceCents(context, clubId));
          assertRepresentableBalance(before + principalCents);
          const transactionId = services.ids.next();
          const revision = await tx.saves.advanceRevision(context, expectedRevision);
          const eventId = await tx.events.append(context, {
            eventType: "finance.infrastructure-financing-recorded",
            schemaVersion: 1,
            correlationId: commandId,
            causationId: commandId,
            aggregateRevision: revision,
            eventIndex: 0,
            effectiveGameDate: career.worldDate,
            payload: {
              transactionId,
              clubId,
              principalCents: principalCents.toString(),
              currency: "BRL",
              sourceType,
              sourceId
            }
          });
          await tx.finance.insertTransaction(context, newTransaction({
            transactionId,
            career,
            type: "infrastructure_financing",
            amountCents: principalCents.toString(),
            gameDate: career.worldDate,
            sourceType,
            sourceId,
            sourceFingerprint: fingerprint,
            originalTransactionId: null,
            commandId,
            eventId
          }));
          await tx.finance.insertEntry(context, newEntry(transactionId, career, 1, clubId, "cash", principalCents.toString(), null));
          await tx.finance.insertEntry(context, newEntry(transactionId, career, 2, clubId, "infrastructure_debt", (-principalCents).toString(), null));
          await refreshPayableAlerts(tx, context, career, revision, commandId, { index: 1 }, [clubId]);
          return {
            transactionId,
            eventId,
            type: "infrastructure_financing",
            gameDate: career.worldDate,
            amountCents: principalCents.toString(),
            currency: "BRL",
            sourceType,
            sourceId,
            originalTransactionId: null,
            revision: revision.toString(),
            duplicateOrigin: false,
            balances: { [clubId]: (before + principalCents).toString() }
          } as unknown as JsonValue;
        },
        services.ids,
        services.payloadHasher
      )).then(serializeCommandResult);
    }
  };
}

async function requireReadyCareer(
  transaction: FinanceTransaction,
  context: SaveContext,
  expectedRevision: bigint
): Promise<FinanceCareer> {
  const career = await transaction.finance.getCareer(context, true);
  if (!career) throw new SaveNotFoundError();
  if (await transaction.finance.isWorldAdvanceProcessing(context)) {
    throw new SaveLifecycleConflictError("Aguarde o calendário concluir os efeitos deste dia.");
  }
  if (career.state !== "ready") {
    throw new SaveLifecycleConflictError("A carreira precisa estar pronta para registrar movimentos financeiros.");
  }
  if (career.revision !== expectedRevision) {
    throw new SaveRevisionConflictError(expectedRevision.toString(), career.revision.toString());
  }
  return career;
}

async function requireClub(
  transaction: FinanceTransaction,
  context: SaveContext,
  career: FinanceCareer,
  clubId: string
): Promise<void> {
  if (!(await transaction.finance.isClubInSave(context, career, clubId))) {
    throw new FinanceClubNotInSaveError();
  }
}

async function findSameOrigin(
  transaction: FinanceTransaction,
  context: SaveContext,
  career: FinanceCareer,
  sourceType: string,
  sourceId: string,
  fingerprint: string
): Promise<FinanceCommandResult | null> {
  const existing = await transaction.finance.findByOrigin(context, sourceType, sourceId);
  if (!existing) return null;
  if (existing.fingerprint !== fingerprint) throw new FinanceOriginConflictError();
  const balances: Record<string, string> = {};
  for (const clubId of new Set(existing.entries.map((entry) => entry.clubId))) {
    balances[clubId] = await transaction.finance.readBalanceCents(context, clubId);
  }
  return {
    transactionId: existing.transactionId,
    eventId: existing.eventId,
    type: existing.type,
    gameDate: existing.gameDate,
    amountCents: existing.amountCents,
    currency: existing.currency,
    sourceType: existing.sourceType,
    sourceId: existing.sourceId,
    originalTransactionId: existing.originalTransactionId,
    revision: career.revision.toString(),
    duplicateOrigin: true,
    balances
  };
}

function newTransaction(input: {
  transactionId: string;
  career: FinanceCareer;
  type: FinanceTransactionType;
  amountCents: string;
  gameDate: string;
  sourceType: string;
  sourceId: string;
  sourceFingerprint: string;
  originalTransactionId: string | null;
  commandId: string;
  eventId: string;
}): FinanceNewTransaction {
  return {
    transactionId: input.transactionId,
    sourceSha256: input.career.catalogVersion,
    type: input.type,
    amountCents: input.amountCents,
    gameDate: input.gameDate,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    sourceFingerprint: input.sourceFingerprint,
    originalTransactionId: input.originalTransactionId,
    commandId: input.commandId,
    eventId: input.eventId
  };
}

function newEntry(
  transactionId: string,
  career: FinanceCareer,
  entryNumber: number,
  clubId: string,
  accountCode: FinanceNewEntry["accountCode"],
  amountCents: string,
  counterpartyClubId: string | null
): FinanceNewEntry {
  return {
    transactionId,
    sourceSha256: career.catalogVersion,
    entryNumber,
    clubId,
    accountCode,
    amountCents,
    counterpartyClubId
  };
}

function serializeCommandResult(value: {
  commandId: string;
  result: JsonValue;
  replayed: boolean;
}): { commandId: string; result: FinanceCommandResult; replayed: boolean } {
  return {
    commandId: value.commandId,
    result: value.result as unknown as FinanceCommandResult,
    replayed: value.replayed
  };
}

export function financeMovementToJson(movement: FinanceMovement): JsonValue {
  return movement as unknown as JsonValue;
}

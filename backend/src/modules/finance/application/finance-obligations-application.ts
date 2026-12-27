import { executeIdempotentCommand } from "../../save-context/application/use-cases/execute-idempotent-command.js";
import {
  SaveLifecycleConflictError,
  SaveNotFoundError,
  SaveRevisionConflictError
} from "../../save-context/application/errors.js";
import type { IdGenerator, PayloadHasher, UnitOfWork } from "../../save-context/application/ports.js";
import type { JsonValue, SaveContext } from "../../save-context/domain/model.js";
import {
  assertRepresentableBalance,
  FinanceClubNotInSaveError,
  FinanceInputError,
  FinanceInsufficientFundsError,
  parsePositiveCents
} from "../domain/ledger.js";
import {
  FinanceObligationHasSettlementError,
  FinanceObligationNotFoundError,
  FinanceObligationOriginConflictError,
  compareFinanceText,
  financeBeneficiarySortKey,
  normalizeFinanceObligationInput,
  planCategoryPayments,
  type CreateFinanceObligationInput,
  type FinanceDueWork,
  type FinanceObligation,
  type FinanceObligationAlert,
  type FinanceObligationAgenda,
  type AiPayrollDetailsPage
  , type AiRevenueDetailsPage
} from "../domain/obligations.js";
import type { FinanceCareer, FinanceNewEntry, FinanceNewTransaction, FinanceBatchSettlement, FinanceBatchOverdue } from "./ports.js";
import type { FinanceTransaction } from "./transaction.js";

export interface FinanceObligationActor {
  type: "account" | "system";
  id: string;
}

export interface FinanceObligationsApplication {
  aiPayrollDetails(context: SaveContext, clubId: string, groupObligationId: string,
    page?: number, pageSize?: number): Promise<AiPayrollDetailsPage | null>;
  aiRevenueDetails(context: SaveContext, clubId: string, groupObligationId: string,
    page?: number, pageSize?: number): Promise<AiRevenueDetailsPage | null>;
  agenda(context: SaveContext, clubId: string, page?: number, pageSize?: number): Promise<{
    accountId: string;
    saveId: string;
    clubId: string;
    gameDate: string;
    cashAvailableCents: string;
    reservedCents: "0";
    futureCommitmentWarning: { code: "future_payables_not_reserved"; amountCents: string } | null;
    agenda: FinanceObligationAgenda;
  } | null>;
  createObligation(context: SaveContext, idempotencyKey: string, expectedRevision: bigint,
    input: CreateFinanceObligationInput, actor?: FinanceObligationActor): Promise<FinanceCreateObligationResult>;
  processDue(context: SaveContext, idempotencyKey: string, expectedRevision: bigint): Promise<FinanceDueProcessingResult>;
  processDueStep(context: SaveContext, idempotencyKey: string, expectedRevision: bigint, effectiveDate?: string): Promise<FinanceDueProcessingResult | null>;
  payCategory(context: SaveContext, idempotencyKey: string, expectedRevision: bigint,
    clubId: string, category: string): Promise<FinanceCategoryPaymentResult>;
  listDueWork(saveId?: string, effectiveDate?: string): Promise<FinanceDueWork[]>;
}

export interface FinanceCreateObligationResult {
  commandId: string;
  revision: string;
  replayed: boolean;
  duplicateOrigin: boolean;
  obligation: FinanceObligation;
}

export interface FinanceDueProcessingResult {
  commandId: string;
  revision: string;
  replayed: boolean;
  gameDate: string;
  settled: Array<{ obligationId: string; amountCents: string; transactionId: string; eventId: string }>;
  overdue: Array<{ obligationId: string; payerClubId: string; amountCents: string }>;
  alerts: FinanceObligationAlert[];
  initialBalances: Record<string, string>;
  finalBalances: Record<string, string>;
}

export interface FinanceCategoryPaymentResult {
  commandId: string;
  revision: string;
  replayed: boolean;
  clubId: string;
  category: string;
  initialCashCents: string;
  finalCashCents: string;
  paid: Array<{ obligationId: string; beneficiaryName: string; amountCents: string; transactionId: string; eventId: string }>;
  pending: Array<{ obligationId: string; beneficiaryName: string; amountCents: string }>;
  firstUnpaid: { obligationId: string; beneficiaryName: string; amountCents: string } | null;
  remainingOverdueCents: string;
  remainingCategories: string[];
}

interface Services {
  ids: IdGenerator;
  payloadHasher: PayloadHasher;
}

export function createFinanceObligationsApplication(
  unitOfWork: UnitOfWork<FinanceTransaction>,
  services: Services
): FinanceObligationsApplication {
  return {
    async aiRevenueDetails(context, clubId, groupObligationId, page = 1, pageSize = 50) {
      const normalizedClubId = normalizeClubId(clubId);
      validatePage(page, pageSize);
      return unitOfWork.execute(async tx => {
        const career = await tx.finance.getCareer(context);
        if (!career || career.state !== 'ready') return null;
        await requireClub(tx, context, career, normalizedClubId);
        return tx.finance.readAiRevenueDetails(context, normalizedClubId, groupObligationId, page, pageSize);
      }, { readOnly: true });
    },
    async aiPayrollDetails(context, clubId, groupObligationId, page = 1, pageSize = 50) {
      const normalizedClubId = normalizeClubId(clubId);
      validatePage(page, pageSize);
      return unitOfWork.execute(async tx => {
        const career = await tx.finance.getCareer(context);
        if (!career || career.state !== 'ready') return null;
        await requireClub(tx, context, career, normalizedClubId);
        return tx.finance.readAiPayrollDetails(context, normalizedClubId, groupObligationId, page, pageSize);
      });
    },
    async agenda(context, clubId, page = 1, pageSize = 50) {
      const normalizedClubId = normalizeClubId(clubId);
      validatePage(page, pageSize);
      return unitOfWork.execute(async (tx) => {
        if (await tx.finance.isWorldAdvanceProcessing(context)) throw new SaveLifecycleConflictError("Aguarde o calendário concluir os efeitos deste dia.");
        const career = await tx.finance.getCareer(context);
        if (!career || career.state !== "ready") return null;
        await requireClub(tx, context, career, normalizedClubId);
        const agenda = await tx.finance.readObligationAgenda(context, normalizedClubId, career.worldDate, page, pageSize);
        if (!agenda) return null;
        const cashAvailableCents = await tx.finance.readBalanceCents(context, normalizedClubId);
        return {
          accountId: context.accountId,
          saveId: context.saveId,
          clubId: normalizedClubId,
          gameDate: career.worldDate,
          cashAvailableCents,
          reservedCents: "0" as const,
          futureCommitmentWarning: agenda.futurePayablesCents === "0"
            ? null
            : { code: "future_payables_not_reserved" as const, amountCents: agenda.futurePayablesCents },
          agenda
        };
      }, { isolationLevel: "REPEATABLE READ", readOnly: true });
    },

    createObligation(context, idempotencyKey, expectedRevision, input, requestedActor) {
      const normalized = normalizeFinanceObligationInput(input);
      const actor = requestedActor ?? { type: "account" as const, id: context.accountId };
      if (actor.type === "account" && actor.id !== context.accountId) throw new FinanceInputError("A conta criadora deve vir da sessão autenticada.");
      const payload = normalized as unknown as JsonValue;
      return unitOfWork.execute((tx) => executeIdempotentCommand(
        tx, context,
        { idempotencyKey, commandType: "finance.obligation-create", schemaVersion: 1, expectedRevision, payload },
        async ({ transaction, commandId }) => {
          const career = await requireReadyCareer(transaction, context, expectedRevision);
          assertDateNotInPast(normalized.dueDate, career.worldDate);
          if (actor.type === "account" && normalized.clubId !== career.selectedClubId) {
            throw new FinanceInputError("A conta autenticada só pode registrar obrigações para o clube que controla.");
          }
          await requireClub(transaction, context, career, normalized.clubId);
          if (normalized.counterpartyType === "club" && normalized.counterpartyId) {
            await requireClub(transaction, context, career, normalized.counterpartyId);
          }
          const originFingerprint = services.payloadHasher.hash(normalized as unknown as JsonValue);
          const prior = await transaction.finance.findObligationByOrigin(
            context, normalized.sourceType, normalized.sourceId, normalized.installmentNumber
          );
          if (prior) {
            if (prior.originFingerprint !== originFingerprint) throw new FinanceObligationOriginConflictError();
            return { revision: career.revision.toString(), duplicateOrigin: true, obligation: prior } as unknown as JsonValue;
          }

          await transaction.finance.ensureOpening(context, career, normalized.clubId);
          if (normalized.counterpartyType === "club" && normalized.counterpartyId) {
            await transaction.finance.ensureOpening(context, career, normalized.counterpartyId);
          }
          const obligationId = services.ids.next();
          const revision = await transaction.saves.advanceRevision(context, expectedRevision);
          const eventId = await transaction.events.append(context, {
            eventType: "finance.obligation-recorded",
            schemaVersion: 1,
            correlationId: commandId,
            causationId: commandId,
            aggregateRevision: revision,
            eventIndex: 0,
            effectiveGameDate: career.worldDate,
            payload: {
              obligationId,
              direction: normalized.direction,
              clubId: normalized.clubId,
              counterpartyType: normalized.counterpartyType,
              counterpartyId: normalized.counterpartyId,
              beneficiaryId: normalized.beneficiaryId,
              beneficiaryName: normalized.beneficiaryName,
              category: normalized.category,
              sourceType: normalized.sourceType,
              sourceId: normalized.sourceId,
              installmentNumber: normalized.installmentNumber,
              amountCents: normalized.amountCents,
              currency: normalized.currency,
              dueDate: normalized.dueDate
            }
          });
          await transaction.finance.insertObligation(context, {
            obligationId,
            sourceSha256: career.catalogVersion,
            clubId: normalized.clubId,
            direction: normalized.direction,
            counterpartyType: normalized.counterpartyType,
            counterpartyId: normalized.counterpartyId,
            counterpartyName: normalized.counterpartyName,
            beneficiaryId: normalized.beneficiaryId,
            beneficiaryName: normalized.beneficiaryName,
            beneficiarySortKey: financeBeneficiarySortKey(normalized.beneficiaryName),
            category: normalized.category,
            sourceType: normalized.sourceType,
            sourceId: normalized.sourceId,
            installmentNumber: normalized.installmentNumber,
            amountCents: normalized.amountCents,
            dueDate: normalized.dueDate,
            originFingerprint,
            createdGameDate: career.worldDate,
            createdByType: actor.type,
            createdById: actor.id,
            createdEventId: eventId
          });
          const obligation = toCreatedObligation({
            obligationId, context, normalized, originFingerprint, career, eventId, actor
          });
          return { revision: revision.toString(), duplicateOrigin: false, obligation } as unknown as JsonValue;
        }, services.ids, services.payloadHasher
      )).then((value) => ({
        commandId: value.commandId,
        revision: (value.result as unknown as { revision: string }).revision,
        replayed: value.replayed,
        duplicateOrigin: (value.result as unknown as { duplicateOrigin: boolean }).duplicateOrigin,
        obligation: (value.result as unknown as { obligation: FinanceObligation }).obligation
      }));
    },

    processDue(context, idempotencyKey, expectedRevision) {
      return unitOfWork.execute((tx) => executeIdempotentCommand(
        tx, context,
        { idempotencyKey, commandType: "finance.obligations-process-due", schemaVersion: 1,
          expectedRevision, payload: { saveId: context.saveId } },
        async ({ transaction, commandId }) => {
          const career = await requireReadyCareer(transaction, context, expectedRevision);
          const due = await transaction.finance.readDueObligations(context, career.worldDate);
          const staleAlertClubIds = await transaction.finance.listStaleObligationAlertClubs(context, career.worldDate);
          if (due.length === 0 && staleAlertClubIds.length === 0) {
            return { revision: career.revision.toString(), gameDate: career.worldDate, settled: [], overdue: [], alerts: [], initialBalances: {}, finalBalances: {} } as unknown as JsonValue;
          }

          const affectedClubs = [...new Set([...affectedClubsFor(due), ...staleAlertClubIds])].sort(compareText);
          const initialBalances: Record<string, string> = {};
          for (const clubId of affectedClubs) {
            await transaction.finance.ensureOpening(context, career, clubId);
            initialBalances[clubId] = await transaction.finance.readBalanceCents(context, clubId);
          }
          const revision = await transaction.saves.advanceRevision(context, expectedRevision);
          const eventState = { index: 0 };
          const settled: FinanceDueProcessingResult["settled"] = [];
          const overdue: FinanceDueProcessingResult["overdue"] = [];
          const alerts: FinanceObligationAlert[] = [];
          const externalReceivables = due.filter((item) => item.direction === "receivable" && item.counterpartyType !== "club")
            .sort(compareDueObligations);
          for (const item of externalReceivables) {
            settled.push(await settleOne(transaction, context, career, revision, commandId, eventState,
              item, { type: "system", id: "worker:finance-obligations" }, services));
          }

          const payerGroups = groupByPayer(due.filter((item) => !externalReceivables.includes(item)));
          const pendingGroups = new Map(
            [...payerGroups.entries()].map(([payerClubId, obligations]) => [payerClubId, obligations.slice().sort(compareDueObligations)])
          );
          while (pendingGroups.size > 0) {
            let settledGroup = false;
            for (const [payerClubId, obligations] of [...pendingGroups.entries()].sort(([a], [b]) => compareText(a, b))) {
              const cash = BigInt(await transaction.finance.readBalanceCents(context, payerClubId));
              const total = obligations.reduce((sum, item) => sum + BigInt(item.amountCents), 0n);
              if (total > cash) continue;
              for (const item of obligations) {
                settled.push(await settleOne(transaction, context, career, revision, commandId, eventState,
                  item, { type: "system", id: "worker:finance-obligations" }, services));
              }
              pendingGroups.delete(payerClubId);
              settledGroup = true;
            }
            if (!settledGroup) break;
          }

          for (const [payerClubId, obligations] of [...pendingGroups.entries()].sort(([a], [b]) => compareText(a, b))) {
            for (const item of obligations) {
              await transaction.finance.setObligationOverdue(context, item.obligationId);
              await appendSalaryOverdueIfApplicable(transaction, context, career, revision, commandId, eventState, item);
              overdue.push({ obligationId: item.obligationId, payerClubId, amountCents: item.amountCents });
            }
          }

          for (const clubId of affectedClubs) {
            const alertState = await readPayableAlertState(transaction, context, career, clubId);
            const alert = await persistPayableAlertState(
              transaction, context, career, revision, commandId, eventState, alertState, staleAlertClubIds.includes(clubId)
            );
            if (alert) alerts.push(alert);
          }
          const finalBalances: Record<string, string> = {};
          for (const clubId of affectedClubs) finalBalances[clubId] = await transaction.finance.readBalanceCents(context, clubId);
          return {
            revision: revision.toString(), gameDate: career.worldDate, settled, overdue, alerts,
            initialBalances, finalBalances
          } as unknown as JsonValue;
        }, services.ids, services.payloadHasher
      )).then((value) => ({
        commandId: value.commandId,
        ...(value.result as unknown as Omit<FinanceDueProcessingResult, "commandId" | "replayed">),
        replayed: value.replayed
      }));
    },

    processDueStep(context, idempotencyKey, expectedRevision, effectiveDate) {
      return unitOfWork.execute(async (tx) => {
        if (!effectiveDate && !await tx.finance.tryLockSaveForWorker(context)) return null;
        return executeIdempotentCommand(
        tx, context,
        { idempotencyKey, commandType: "finance.obligations-process-due-step", schemaVersion: 1,
          expectedRevision, payload: { saveId: context.saveId, effectiveDate: effectiveDate ?? null } },
        async ({ transaction, commandId }) => {
          const currentCareer = await requireReadyCareer(transaction, context, expectedRevision, effectiveDate);
          if (effectiveDate) {
            if (!await transaction.finance.isAuthorizedProcessingDate(context, effectiveDate)) throw new Error("FINANCE_EFFECTIVE_DATE_NOT_AUTHORIZED");
          }
          const career = effectiveDate ? { ...currentCareer, worldDate: effectiveDate } : currentCareer;
          const external = await transaction.finance.readDueExternalBatch(context, career.worldDate, 256);
          const groups = external.length ? [] : await transaction.finance.readDuePayerGroups(context, career.worldDate);
          const affordable = groups.filter(group => BigInt(group.totalCents) <= BigInt(group.balanceCents)).slice(0, 16);
          const selected = affordable.length ? affordable : groups.slice(0, 16);
          const due = external.length ? external : await transaction.finance.readDuePayerBatch(
            context, career.worldDate, selected.map(group => group.payerClubId));
          const staleAlertClubIds = due.length ? [] : await transaction.finance.listStaleObligationAlertClubs(context, career.worldDate);
          if (due.length === 0 && staleAlertClubIds.length === 0) {
            return { revision: career.revision.toString(), gameDate: career.worldDate, settled: [], overdue: [],
              alerts: [], initialBalances: {}, finalBalances: {} } as unknown as JsonValue;
          }
          const affectedClubs = [...new Set([...affectedClubsFor(due), ...staleAlertClubIds])].sort(compareText);
          const initialBalances: Record<string, string> = {};
          for (const clubId of affectedClubs) {
            await transaction.finance.ensureOpening(context, career, clubId);
            initialBalances[clubId] = await transaction.finance.readBalanceCents(context, clubId);
          }
          const revision = await transaction.saves.advanceRevision(context, expectedRevision);
          const eventState = { index: 0 };
          const settled: FinanceDueProcessingResult["settled"] = [];
          const overdue: FinanceDueProcessingResult["overdue"] = [];
          const alerts: FinanceObligationAlert[] = [];
          if (external.length || affordable.length) {
            settled.push(...await settleDueBatch(transaction, context, career, revision, commandId,
              eventState, due.sort(compareDueObligations), initialBalances, services));
          } else {
            overdue.push(...await markOverdueBatch(transaction, context, career, revision, commandId,
              eventState, due, services));
          }
          for (const clubId of affectedClubs) {
            const state = await readPayableAlertState(transaction, context, career, clubId);
            const alert = await persistPayableAlertState(transaction, context, career, revision, commandId,
              eventState, state, staleAlertClubIds.includes(clubId));
            if (alert) alerts.push(alert);
          }
          const finalBalances: Record<string, string> = {};
          for (const clubId of affectedClubs) finalBalances[clubId] = await transaction.finance.readBalanceCents(context, clubId);
          return { revision: revision.toString(), gameDate: career.worldDate, settled, overdue, alerts,
            initialBalances, finalBalances } as unknown as JsonValue;
        }, services.ids, services.payloadHasher
      );
      }).then(value => value ? ({ commandId: value.commandId,
        ...(value.result as unknown as Omit<FinanceDueProcessingResult, "commandId" | "replayed">), replayed: value.replayed }) : null);
    },

    payCategory(context, idempotencyKey, expectedRevision, clubId, category) {
      const normalizedClubId = normalizeClubId(clubId);
      const normalizedCategory = assertText(category, "A categoria", 100);
      const payload = { clubId: normalizedClubId, category: normalizedCategory };
      return unitOfWork.execute((tx) => executeIdempotentCommand(
        tx, context,
        { idempotencyKey, commandType: "finance.obligations-pay-category", schemaVersion: 1,
          expectedRevision, payload },
        async ({ transaction, commandId }) => {
          const career = await requireReadyCareer(transaction, context, expectedRevision);
          if (career.selectedClubId !== normalizedClubId) {
            throw new FinanceInputError("A escolha de categoria está disponível somente para o clube controlado pela conta.");
          }
          await requireClub(transaction, context, career, normalizedClubId);
          const obligations = await transaction.finance.readOverduePayables(context, normalizedClubId, normalizedCategory, career.worldDate);
          if (obligations.length === 0) throw new FinanceObligationNotFoundError();
          await transaction.finance.ensureOpening(context, career, normalizedClubId);
          const initialCashCents = await transaction.finance.readBalanceCents(context, normalizedClubId);
          const plan = planCategoryPayments(initialCashCents, obligations);
          let revision = career.revision;
          const eventState = { index: 0 };
          const paid: FinanceCategoryPaymentResult["paid"] = [];
          if (plan.paid.length > 0) {
            revision = await transaction.saves.advanceRevision(context, expectedRevision);
            for (const item of plan.paid) {
              paid.push(await settleOne(transaction, context, career, revision, commandId, eventState,
                item, { type: "account", id: context.accountId }, services));
            }
          }
          const alertState = await readPayableAlertState(transaction, context, career, normalizedClubId);
          if (alertState.changed) {
            if (plan.paid.length === 0) {
              revision = await transaction.saves.advanceRevision(context, expectedRevision);
            }
            await persistPayableAlertState(transaction, context, career, revision, commandId, eventState, alertState);
          }
          const finalCashCents = alertState.cashCents;
          const remaining = alertState.overdue;
          const remainingOverdueCents = remaining.reduce((sum, item) => sum + BigInt(item.amountCents), 0n).toString();
          const categories = [...new Set(remaining.map((item) => item.category))].sort(compareText);
          return {
            revision: revision.toString(), clubId: normalizedClubId, category: normalizedCategory,
            initialCashCents, finalCashCents,
            paid,
            pending: plan.pending.map((item) => ({ obligationId: item.obligationId, beneficiaryName: item.beneficiaryName, amountCents: item.amountCents })),
            firstUnpaid: plan.firstUnpaid ? {
              obligationId: plan.firstUnpaid.obligationId,
              beneficiaryName: plan.firstUnpaid.beneficiaryName,
              amountCents: plan.firstUnpaid.amountCents
            } : null,
            remainingOverdueCents,
            remainingCategories: categories
          } as unknown as JsonValue;
        }, services.ids, services.payloadHasher
      )).then((value) => ({
        commandId: value.commandId,
        ...(value.result as unknown as Omit<FinanceCategoryPaymentResult, "commandId" | "replayed">),
        replayed: value.replayed
      }));
    },

    listDueWork(saveId, effectiveDate) {
      return unitOfWork.execute((tx) => tx.finance.listDueWork(saveId, effectiveDate), { isolationLevel: "READ COMMITTED", readOnly: true });
    }
  };
}

export function createFinanceObligationWorker(application: FinanceObligationsApplication, payloadHasher: PayloadHasher,
  recurringReady?: (saveId: string, effectiveDate?: string) => Promise<boolean>) {
  return {
    async runStep(options: { saveId?: string; effectiveDate?: string } = {}): Promise<{ claimed: boolean; saveId?: string }> {
      const candidates = await application.listDueWork(options.saveId, options.effectiveDate);
      let work: FinanceDueWork | undefined;
      for (const candidate of candidates) {
        if (!recurringReady || await recurringReady(candidate.saveId, options.effectiveDate)) { work = candidate; break; }
      }
      if (!work) return { claimed: false };
      const keyHash = payloadHasher.hash({
        revision: work.revision,
        saveId: work.saveId,
        worldDate: work.worldDate
      } as unknown as JsonValue);
      const idempotencyKey = `finance-due:${work.worldDate}:${work.revision}:${keyHash}`;
      const result = await application.processDueStep({ accountId: work.accountId, saveId: work.saveId }, idempotencyKey, BigInt(work.revision), options.effectiveDate);
      return result ? { claimed: true, saveId: work.saveId } : { claimed: false };
    }
  };
}

function toCreatedObligation(input: {
  obligationId: string; context: SaveContext; normalized: CreateFinanceObligationInput;
  originFingerprint: string; career: FinanceCareer; eventId: string; actor: FinanceObligationActor;
}): FinanceObligation {
  const { obligationId, context, normalized: value, originFingerprint, career, eventId } = input;
  return {
    obligationId, accountId: context.accountId, saveId: context.saveId,
    clubId: value.clubId, direction: value.direction, perspective: value.direction,
    payerClubId: value.direction === "payable" ? value.clubId : value.counterpartyType === "club" ? value.counterpartyId : null,
    counterpartyType: value.counterpartyType, counterpartyId: value.counterpartyId,
    counterpartyName: value.counterpartyName, beneficiaryId: value.beneficiaryId,
    beneficiaryName: value.beneficiaryName, category: value.category,
    sourceType: value.sourceType, sourceId: value.sourceId, originFingerprint,
    installmentNumber: value.installmentNumber, amountCents: value.amountCents,
    currency: value.currency, dueDate: value.dueDate, state: value.dueDate === career.worldDate ? "due" : "scheduled",
    createdGameDate: career.worldDate, createdEventId: eventId,
    settledGameDate: null, settlementTransactionId: null, settlementEventId: null,
    settledByType: null, settledById: null
  };
}

async function requireReadyCareer(transaction: FinanceTransaction, context: SaveContext, expectedRevision: bigint,
  effectiveDate?: string): Promise<FinanceCareer> {
  const career = await transaction.finance.getCareer(context, true);
  if (!career) throw new SaveNotFoundError();
  if (!effectiveDate && await transaction.finance.isWorldAdvanceProcessing(context)) {
    throw new SaveLifecycleConflictError("Aguarde o calendário concluir os efeitos deste dia.");
  }
  if (career.state !== "ready" || !career.worldDate) throw new SaveLifecycleConflictError("A carreira precisa estar pronta para registrar obrigações.");
  if (career.revision !== expectedRevision) throw new SaveRevisionConflictError(expectedRevision.toString(), career.revision.toString());
  return career;
}

async function requireClub(transaction: FinanceTransaction, context: SaveContext, career: FinanceCareer, clubId: string): Promise<void> {
  if (!(await transaction.finance.isClubInSave(context, career, clubId))) throw new FinanceClubNotInSaveError();
}

async function settleDueBatch(
  tx: FinanceTransaction, context: SaveContext, career: FinanceCareer, revision: bigint,
  commandId: string, eventState: { index: number }, obligations: FinanceObligation[],
  initialBalances: Record<string, string>, services: Services
): Promise<FinanceDueProcessingResult["settled"]> {
  const deltas = new Map<string, bigint>();
  const rows: FinanceBatchSettlement[] = obligations.map(obligation => {
    const amount = parsePositiveCents(obligation.amountCents, "valor da obrigação");
    const payerClubId = obligation.direction === "payable" ? obligation.clubId : obligation.counterpartyId;
    const recipientClubId = obligation.direction === "receivable" ? obligation.clubId
      : obligation.counterpartyType === "club" ? obligation.counterpartyId : null;
    if (obligation.counterpartyType === "club" && (!payerClubId || !recipientClubId)) {
      throw new FinanceInputError("Obrigação entre clubes sem pagador e recebedor.");
    }
    if (payerClubId) deltas.set(payerClubId, (deltas.get(payerClubId) ?? 0n) - amount);
    if (recipientClubId) deltas.set(recipientClubId, (deltas.get(recipientClubId) ?? 0n) + amount);
    const transactionId = services.ids.next();
    const eventId = services.ids.next();
    return {
      obligationId: obligation.obligationId, direction: obligation.direction, clubId: obligation.clubId,
      counterpartyType: obligation.counterpartyType, counterpartyId: obligation.counterpartyId,
      payerClubId, recipientClubId, sourceType: obligation.sourceType, sourceId: obligation.sourceId,
      installmentNumber: obligation.installmentNumber, amountCents: amount.toString(), dueDate: obligation.dueDate,
      transactionId, eventId, eventIndex: eventState.index++,
      sourceFingerprint: services.payloadHasher.hash({ obligationId: obligation.obligationId,
        amountCents: amount.toString(), gameDate: career.worldDate } as JsonValue)
    };
  });
  for (const [clubId, delta] of deltas) {
    const initial = initialBalances[clubId];
    if (initial === undefined) throw new FinanceInputError("Saldo do clube afetado indisponível.");
    const final = BigInt(initial) + delta;
    if (final < 0n) throw new FinanceInsufficientFundsError();
    assertRepresentableBalance(final);
  }
  await tx.finance.settleDueBatch(context, career, commandId, revision, rows);
  return rows.map(row => ({ obligationId: row.obligationId, amountCents: row.amountCents,
    transactionId: row.transactionId, eventId: row.eventId }));
}

async function markOverdueBatch(
  tx: FinanceTransaction, context: SaveContext, career: FinanceCareer, revision: bigint,
  commandId: string, eventState: { index: number }, obligations: FinanceObligation[], services: Services
): Promise<FinanceDueProcessingResult["overdue"]> {
  const rows: FinanceBatchOverdue[] = obligations.map(item => {
    const aiPayroll = item.sourceType === 'salary.ai-payroll-group';
    if (aiPayroll && (!Number.isInteger(item.aiPayrollMemberCount) || !item.aiPayrollMemberCount))
      throw new Error('FINANCE_AI_PAYROLL_MEMBER_COUNT_MISSING');
    const salary = item.sourceType === "salary.player" || item.sourceType === "salary.staff" || aiPayroll;
    return {
      obligationId: item.obligationId, sourceType: item.sourceType,
      clubId: item.payerClubId ?? item.clubId, beneficiaryId: item.beneficiaryId,
      amountCents: item.amountCents, dueDate: item.dueDate,
      category: item.category, memberCount: item.aiPayrollMemberCount,
      eventId: salary ? services.ids.next() : null,
      eventIndex: salary ? eventState.index++ : null,
      daysLate: Math.max(0, Math.floor((Date.parse(`${career.worldDate}T00:00:00.000Z`) -
        Date.parse(`${item.dueDate}T00:00:00.000Z`)) / 86_400_000))
    };
  });
  await tx.finance.markOverdueBatch(context, career, commandId, revision, rows);
  return obligations.map(item => ({ obligationId: item.obligationId,
    payerClubId: item.payerClubId ?? item.clubId, amountCents: item.amountCents }));
}

async function settleOne(
  tx: FinanceTransaction,
  context: SaveContext,
  career: FinanceCareer,
  revision: bigint,
  commandId: string,
  eventState: { index: number },
  obligation: FinanceObligation,
  actor: FinanceObligationActor,
  services: Services
): Promise<{ obligationId: string; beneficiaryName: string; amountCents: string; transactionId: string; eventId: string }> {
  const amount = parsePositiveCents(obligation.amountCents, "valor da obrigação");
  if (obligation.sourceType === 'salary.ai-summary') {
    if (obligation.clubId !== career.selectedClubId || obligation.direction !== 'payable' ||
        obligation.counterpartyType !== 'organization')
      throw new FinanceInputError('A dívida agregada não pertence ao clube controlado.');
    const sourceType='finance.ai-summary-settlement';
    const sourceId=obligation.sourceId;
    const prior=await tx.finance.findByOrigin(context,sourceType,sourceId);
    if (prior) throw new FinanceObligationHasSettlementError();
    const transactionId=services.ids.next();
    const eventId=await tx.events.append(context,{
      eventType:'finance.ai-summary-settled',schemaVersion:1,
      correlationId:commandId,causationId:commandId,aggregateRevision:revision,
      eventIndex:eventState.index++,effectiveGameDate:career.worldDate,
      payload:{clubId:obligation.clubId,category:obligation.category,
        dueDate:obligation.dueDate,amountCents:amount.toString(),transactionId}
    });
    await tx.finance.insertTransaction(context,{
      transactionId,sourceSha256:career.catalogVersion,type:'obligation_payment',
      gameDate:career.worldDate,amountCents:amount.toString(),sourceType,sourceId,
      sourceFingerprint:services.payloadHasher.hash({sourceType,sourceId,
        amountCents:amount.toString(),gameDate:career.worldDate} as unknown as JsonValue),
      originalTransactionId:null,commandId,eventId
    });
    await tx.finance.insertEntry(context,financeEntry(career,transactionId,1,
      obligation.clubId,'cash',(-amount).toString(),null));
    await tx.finance.insertEntry(context,financeEntry(career,transactionId,2,
      obligation.clubId,'operational_expense',amount.toString(),null));
    return {obligationId:obligation.obligationId,beneficiaryName:obligation.beneficiaryName,
      amountCents:amount.toString(),transactionId,eventId};
  }
  const sourceType = "finance.obligation-settlement";
  const sourceId = obligation.obligationId;
  const fingerprint = services.payloadHasher.hash({ obligationId: sourceId, amountCents: amount.toString(), gameDate: career.worldDate } as unknown as JsonValue);
  const prior = await tx.finance.findByOrigin(context, sourceType, sourceId);
  if (prior) throw new FinanceObligationHasSettlementError();

  const payerClubId = obligation.direction === "payable" ? obligation.clubId : obligation.counterpartyId;
  const recipientClubId = obligation.direction === "payable"
    ? obligation.counterpartyType === "club" ? obligation.counterpartyId : null
    : obligation.clubId;
  if (obligation.counterpartyType !== "club") {
    await requireClub(tx, context, career, obligation.clubId);
  } else if (!payerClubId || !recipientClubId) {
    throw new FinanceInputError("A liquidação não tem clubes de débito e crédito coerentes.");
  }

  const clubIds = new Set([payerClubId, recipientClubId].filter((value): value is string => Boolean(value)));
  for (const clubId of clubIds) {
    await requireClub(tx, context, career, clubId);
    await tx.finance.ensureOpening(context, career, clubId);
  }
  const balancesBefore: Record<string, bigint> = {};
  for (const clubId of clubIds) balancesBefore[clubId] = BigInt(await tx.finance.readBalanceCents(context, clubId));
  if (payerClubId && (balancesBefore[payerClubId] ?? 0n) < amount) throw new FinanceInsufficientFundsError();
  if (payerClubId) assertRepresentableBalance((balancesBefore[payerClubId] ?? 0n) - amount);
  if (recipientClubId) assertRepresentableBalance((balancesBefore[recipientClubId] ?? 0n) + amount);

  const transactionId = services.ids.next();
  const eventId = await tx.events.append(context, {
    eventType: "finance.obligation-settled",
    schemaVersion: 1,
    correlationId: commandId,
    causationId: commandId,
    aggregateRevision: revision,
    eventIndex: eventState.index++,
    effectiveGameDate: career.worldDate,
    payload: {
      obligationId: obligation.obligationId,
      direction: obligation.direction,
      payerClubId,
      recipientClubId,
      amountCents: amount.toString(),
      currency: obligation.currency,
      dueDate: obligation.dueDate,
      settledGameDate: career.worldDate,
      transactionId,
      sourceType: obligation.sourceType,
      sourceId: obligation.sourceId,
      installmentNumber: obligation.installmentNumber,
      counterpartyType: obligation.counterpartyType,
      counterpartyId: obligation.counterpartyId
    }
  });
  const type = obligation.direction === "payable" ? "obligation_payment" : "obligation_receipt";
  const newTransaction: FinanceNewTransaction = {
    transactionId,
    sourceSha256: career.catalogVersion,
    type,
    gameDate: career.worldDate,
    amountCents: amount.toString(),
    sourceType,
    sourceId,
    sourceFingerprint: fingerprint,
    originalTransactionId: null,
    commandId,
    eventId
  };
  await tx.finance.insertTransaction(context, newTransaction);
  if (payerClubId && recipientClubId) {
    await tx.finance.insertEntry(context, financeEntry(career, transactionId, 1, payerClubId, "cash", (-amount).toString(), recipientClubId));
    await tx.finance.insertEntry(context, financeEntry(career, transactionId, 2, recipientClubId, "cash", amount.toString(), payerClubId));
  } else if (obligation.direction === "payable") {
    const clubId = obligation.clubId;
    await tx.finance.insertEntry(context, financeEntry(career, transactionId, 1, clubId, "cash", (-amount).toString(), null));
    await tx.finance.insertEntry(context, financeEntry(career, transactionId, 2, clubId, "operational_expense", amount.toString(), null));
  } else {
    const clubId = obligation.clubId;
    await tx.finance.insertEntry(context, financeEntry(career, transactionId, 1, clubId, "cash", amount.toString(), null));
    await tx.finance.insertEntry(context, financeEntry(career, transactionId, 2, clubId, "operational_revenue", (-amount).toString(), null));
  }
  await tx.finance.settleObligation(context, obligation.obligationId, {
    gameDate: career.worldDate, transactionId, eventId, settledByType: actor.type, settledById: actor.id
  });
  return { obligationId: obligation.obligationId, beneficiaryName: obligation.beneficiaryName,
    amountCents: amount.toString(), transactionId, eventId };
}

async function appendAlertEvent(
  transaction: FinanceTransaction,
  context: SaveContext,
  career: FinanceCareer,
  revision: bigint,
  commandId: string,
  eventState: { index: number },
  eventType: string,
  payload: Record<string, unknown>
): Promise<string> {
  return transaction.events.append(context, {
    eventType, schemaVersion: 1, correlationId: commandId, causationId: commandId,
    aggregateRevision: revision, eventIndex: eventState.index++, effectiveGameDate: career.worldDate,
    payload: payload as JsonValue
  });
}

async function appendSalaryOverdueIfApplicable(
  transaction: FinanceTransaction, context: SaveContext, career: FinanceCareer,
  revision: bigint, commandId: string, eventState: { index: number }, item: FinanceObligation
): Promise<void> {
  const aiPayroll = item.sourceType === 'salary.ai-payroll-group';
  if (!aiPayroll && item.sourceType !== "salary.player" && item.sourceType !== "salary.staff") return;
  const dueAt = Date.parse(`${item.dueDate}T00:00:00.000Z`);
  const worldAt = Date.parse(`${career.worldDate}T00:00:00.000Z`);
  if (aiPayroll) {
    if (!Number.isInteger(item.aiPayrollMemberCount) || !item.aiPayrollMemberCount)
      throw new Error('FINANCE_AI_PAYROLL_MEMBER_COUNT_MISSING');
    await appendAlertEvent(transaction, context, career, revision, commandId, eventState,
      'finance.ai-payroll-overdue', {
        obligationId: item.obligationId, clubId: item.payerClubId ?? item.clubId,
        category: item.category, memberCount: item.aiPayrollMemberCount,
        amountCents: item.amountCents, competence: item.dueDate.slice(0, 7),
        dueDate: item.dueDate, daysLate: Math.max(0, Math.floor((worldAt - dueAt) / 86_400_000)),
        state: 'overdue'
      });
    return;
  }
  await appendAlertEvent(transaction, context, career, revision, commandId, eventState,
    "finance.salary-overdue", {
      obligationId: item.obligationId,
      clubId: item.payerClubId ?? item.clubId,
      subjectKind: item.sourceType === "salary.player" ? "player" : "staff",
      subjectId: item.beneficiaryId,
      amountCents: item.amountCents,
      competence: item.dueDate.slice(0, 7),
      dueDate: item.dueDate,
      daysLate: Math.max(0, Math.floor((worldAt - dueAt) / 86_400_000)),
      state: "overdue"
    });
}

interface PayableAlertState {
  overdue: FinanceObligation[];
  cashCents: string;
  existing: FinanceObligationAlert | null;
  desired: FinanceObligationAlert | null;
  changed: boolean;
}

async function readPayableAlertState(
  transaction: FinanceTransaction,
  context: SaveContext,
  career: FinanceCareer,
  clubId: string
): Promise<PayableAlertState> {
  const overdue = await transaction.finance.readOverduePayables(context, clubId, null, career.worldDate);
  const cashCents = await transaction.finance.readBalanceCents(context, clubId);
  const existing = await transaction.finance.readObligationAlert(context, clubId, career.worldDate);
  const desired: FinanceObligationAlert | null = overdue.length === 0
    ? null
    : (() => {
        const dueCents = overdue.reduce((sum, item) => sum + BigInt(item.amountCents), 0n);
        const cash = BigInt(cashCents);
        return {
          clubId,
          gameDate: career.worldDate,
          dueCents: dueCents.toString(),
          cashCents,
          shortfallCents: (dueCents > cash ? dueCents - cash : 0n).toString(),
          state: "open"
        };
      })();
  const changed = desired === null
    ? existing !== null
    : !existing || existing.gameDate !== desired.gameDate || existing.dueCents !== desired.dueCents ||
      existing.cashCents !== desired.cashCents || existing.shortfallCents !== desired.shortfallCents;
  return { overdue, cashCents, existing, desired, changed };
}

async function persistPayableAlertState(
  transaction: FinanceTransaction,
  context: SaveContext,
  career: FinanceCareer,
  revision: bigint,
  commandId: string,
  eventState: { index: number },
  alertState: PayableAlertState,
  hasStalePriorAlert = false
): Promise<FinanceObligationAlert | null> {
  if (!alertState.changed) {
    if (hasStalePriorAlert && alertState.desired) {
      await clearStalePayableAlertHistory(transaction, context, career, revision, commandId, eventState, alertState.desired.clubId);
    }
    return alertState.desired;
  }
  if (!alertState.desired) {
    if (!alertState.existing) return null;
    const eventId = await appendAlertEvent(transaction, context, career, revision, commandId, eventState,
      "finance.obligation-alert-cleared", {
        clubId: alertState.existing.clubId,
        gameDate: career.worldDate,
        reason: "no-overdue-payables"
      });
    await transaction.finance.clearObligationAlerts(context, alertState.existing.clubId, career.worldDate, eventId);
    return null;
  }

  const eventId = await appendAlertEvent(transaction, context, career, revision, commandId, eventState,
    alertState.existing ? "finance.obligation-shortfall-updated" : "finance.obligation-insufficient-funds", {
      clubId: alertState.desired.clubId,
      gameDate: alertState.desired.gameDate,
      dueCents: alertState.desired.dueCents,
      cashCents: alertState.desired.cashCents,
      shortfallCents: alertState.desired.shortfallCents,
      categories: [...new Set(alertState.overdue.map((item) => item.category))].sort(compareText)
    });
  await transaction.finance.upsertObligationAlert(context, alertState.desired, eventId);
  if (hasStalePriorAlert || alertState.existing && alertState.existing.gameDate < alertState.desired.gameDate) {
    await clearStalePayableAlertHistory(
      transaction, context, career, revision, commandId, eventState, alertState.desired.clubId
    );
  }
  return alertState.desired;
}

async function clearStalePayableAlertHistory(
  transaction: FinanceTransaction,
  context: SaveContext,
  career: FinanceCareer,
  revision: bigint,
  commandId: string,
  eventState: { index: number },
  clubId: string
): Promise<void> {
  const eventId = await appendAlertEvent(transaction, context, career, revision, commandId, eventState,
    "finance.obligation-alert-cleared", {
      clubId,
      gameDate: career.worldDate,
      reason: "world-date-advanced"
    });
  await transaction.finance.clearStaleObligationAlerts(context, clubId, career.worldDate, eventId);
}

export async function refreshPayableAlerts(
  transaction: FinanceTransaction,
  context: SaveContext,
  career: FinanceCareer,
  revision: bigint,
  commandId: string,
  eventState: { index: number },
  clubIds: Iterable<string>
): Promise<FinanceObligationAlert[]> {
  const alerts: FinanceObligationAlert[] = [];
  for (const clubId of [...new Set(clubIds)].sort(compareText)) {
    const state = await readPayableAlertState(transaction, context, career, clubId);
    const alert = await persistPayableAlertState(transaction, context, career, revision, commandId, eventState, state);
    if (alert) alerts.push(alert);
  }
  return alerts;
}

function financeEntry(
  career: FinanceCareer, transactionId: string, entryNumber: number, clubId: string,
  accountCode: FinanceNewEntry["accountCode"], amountCents: string, counterpartyClubId: string | null
): FinanceNewEntry {
  return { transactionId, sourceSha256: career.catalogVersion, entryNumber, clubId, accountCode, amountCents, counterpartyClubId };
}

function groupByPayer(obligations: FinanceObligation[]): Map<string, FinanceObligation[]> {
  const groups = new Map<string, FinanceObligation[]>();
  for (const item of obligations) {
    const payerClubId = item.direction === "payable" ? item.clubId : item.counterpartyId;
    if (!payerClubId) throw new FinanceInputError("Uma obrigação vencida sem contraparte pagadora não pode ser processada.");
    const group = groups.get(payerClubId) ?? [];
    group.push(item);
    groups.set(payerClubId, group);
  }
  return groups;
}

function affectedClubsFor(obligations: FinanceObligation[]): string[] {
  const clubs = new Set<string>();
  for (const item of obligations) {
    clubs.add(item.clubId);
    if (item.counterpartyType === "club" && item.counterpartyId) clubs.add(item.counterpartyId);
  }
  return [...clubs].sort(compareText);
}

function compareDueObligations(a: FinanceObligation, b: FinanceObligation): number {
  const dateOrder = compareFinanceText(a.dueDate, b.dueDate);
  if (dateOrder !== 0) return dateOrder;
  const nameOrder = compareFinanceText(financeBeneficiarySortKey(a.beneficiaryName), financeBeneficiarySortKey(b.beneficiaryName));
  if (nameOrder !== 0) return nameOrder;
  const beneficiaryOrder = compareFinanceText(a.beneficiaryId, b.beneficiaryId);
  return beneficiaryOrder !== 0 ? beneficiaryOrder : compareFinanceText(a.obligationId, b.obligationId);
}

function compareText(a: string, b: string): number {
  return compareFinanceText(a, b);
}

function normalizeClubId(value: string): string {
  return assertText(value, "O clube", 200);
}

function assertText(value: string, label: string, maximum: number): string {
  const normalized = value.trim();
  if (!normalized || normalized !== value || normalized.length > maximum) {
    throw new FinanceInputError(`${label} precisa ter de 1 a ${maximum} caracteres, sem espaços externos.`);
  }
  return normalized;
}

function validatePage(page: number, pageSize: number): void {
  if (!Number.isInteger(page) || page < 1 || page > 1_000_000 ||
      !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new FinanceInputError("A página deve ser positiva e o tamanho deve ficar entre 1 e 100 obrigações.");
  }
}

function assertDateNotInPast(dueDate: string, gameDate: string): void {
  if (dueDate < gameDate) throw new FinanceInputError("Uma nova obrigação não pode vencer antes da data mundial atual.");
}

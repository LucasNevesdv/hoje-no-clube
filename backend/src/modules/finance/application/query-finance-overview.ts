import type { PayloadHasher, UnitOfWork } from "../../save-context/application/ports.js";
import type { SaveContext } from "../../save-context/domain/model.js";
import type { FinanceTransaction } from "./transaction.js";
import { FinanceInputError } from "../domain/ledger.js";
import { addCalendarMonths } from "../domain/recurring-contracts.js";
import { aiPayrollGroupKey, aiRevenueGroupKey, generateRecurringInputs, groupAiPayrollInputs, groupAiRevenueInputs,
  recurringIdentity } from "./recurring-inputs.js";
import { calendarBounds, projectFinance, type FinanceOverview } from "../domain/overview.js";
import { compareFinanceUtf8 } from "../domain/daily-due-plan.js";
import { SaveLifecycleConflictError } from "../../save-context/application/errors.js";

export function createFinanceOverviewQuery(unitOfWork: UnitOfWork<FinanceTransaction>, hasher: PayloadHasher) {
  return async (context: SaveContext, clubId: string, period: "month" | "year" = "month", view: "summary" | "full" = "full",
    page = 1, pageSize = 25): Promise<FinanceOverview | null> => {
    if (!["month", "year"].includes(period) || !["summary", "full"].includes(view) ||
      !Number.isInteger(page) || page < 1 || page > 1_000_000 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      throw new FinanceInputError("Revise o período, a visualização e a paginação.");
    }
    return unitOfWork.execute(async tx => {
      if (await tx.finance.isWorldAdvanceProcessing(context)) throw new SaveLifecycleConflictError("Aguarde o calendário concluir os efeitos deste dia.");
      const career = await tx.finance.getCareer(context);
      if (!career || career.state !== "ready" || !career.worldDate ||
          !await tx.finance.isClubInSave(context, career, clubId)) return null;
      const bounds = calendarBounds(career.worldDate, period);
      const data = await tx.finance.readOverviewData(context, clubId, career.worldDate, bounds.start, page, pageSize, view === "full");
      if (!data) return null;
      const projected = [...data.commitments];
      const end = calendarBounds(career.worldDate, "year").end;
      const contracts = await tx.finance.readProjectionContracts(context, career, clubId, end);
      const identities = new Map(data.identities.map(row => [recurringIdentity(row), row]));
      const legacyAggregatePayrollKeys = new Set(data.legacyAggregatePayrollKeys);
      const legacyAggregateRevenueKeys = new Set(data.legacyAggregateRevenueKeys);
      for (let cursor = career.worldDate.slice(0, 7) + "-01"; cursor <= end;
        cursor = addCalendarMonths(cursor, 1)) {
        if (cursor.slice(0, 7) < contracts.origin.slice(0, 7)) continue;
        const generated = (["schedule", "due"] as const).flatMap(stage =>
          generateRecurringInputs(contracts, cursor.slice(0, 7), stage, hasher)).filter(row =>
            // An immutable aggregate-only legacy group is the historical
            // authority for this club/category/month. Its members cannot be
            // reconstructed after cuts or transfers from today's contracts.
            !((row.sourceType === "salary.player" || row.sourceType === "salary.staff") &&
              legacyAggregatePayrollKeys.has(aiPayrollGroupKey(row.clubId, row.category, cursor))) &&
            !((row.sourceType === "tv.initial-catalog" || row.sourceType === "sponsor.initial-catalog") &&
              legacyAggregateRevenueKeys.has(aiRevenueGroupKey(row.clubId, cursor, row.dueDate))));
        const missing = generated.filter(row => {
          const persisted = identities.get(recurringIdentity(row));
          if (!persisted) return true;
          if (persisted.cents !== row.amountCents || persisted.date !== row.dueDate ||
              persisted.direction !== row.direction) {
            throw new FinanceInputError("A projeção encontrou uma origem contratual divergente. Atualize a carreira e solicite a conferência do contrato.");
          }
          return false;
        });
        const revenue = groupAiRevenueInputs(missing, career.selectedClubId, cursor,
          hasher, generated);
        const grouped = groupAiPayrollInputs(revenue.inputs, career.selectedClubId, cursor,
          hasher, generated);
        for (const row of grouped.inputs) {
          const identity = recurringIdentity(row);
          const persisted = identities.get(identity);
          if (persisted) {
            if (persisted.cents !== row.amountCents || persisted.date !== row.dueDate ||
                persisted.direction !== row.direction) {
              throw new FinanceInputError("A projeção encontrou uma origem contratual divergente. Atualize a carreira e solicite a conferência do contrato.");
            }
            continue;
          }
          projected.push({ id: identity, date: row.dueDate, cents: row.amountCents,
            direction: row.direction, state: "projected", category: row.category,
            beneficiary: row.beneficiaryName });
        }
      }
      projected.sort((a, b) => compareFinanceUtf8(a.date, b.date) || compareFinanceUtf8(a.id, b.id));
      const sum = (state: string) => data.commitments.filter(row => row.direction === "payable" &&
        (state === "overdue" ? row.state === state : row.state === "scheduled" && row.date < career.worldDate))
        .reduce((total, row) => total + BigInt(row.cents), 0n).toString();
      return { saveId: context.saveId, clubId, gameDate: career.worldDate, revision: career.revision.toString(), period: bounds,
        summary: { openingCents: data.openingCents, cashCents: data.cashCents, netCents: data.netCents,
          revenueCents: data.revenueCents, expenseCents: data.expenseCents, overdueCents: sum("overdue"),
          pendingProcessingCents: sum("pending"), next: projected.find(row => row.date >= career.worldDate) ?? null },
        pagination: { page, pageSize, total: data.total },
        ...(view === "full" ? { entries: data.entries, agenda: projected, composition: data.composition,
          projections: (["month", "year"] as const).map(kind => projectFinance(data.cashCents, career.worldDate,
            calendarBounds(career.worldDate, kind).end, projected, data.history)) } : {}) };
    }, { isolationLevel: "REPEATABLE READ", readOnly: true });
  };
}

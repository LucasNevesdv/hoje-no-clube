import type { PayloadHasher, UnitOfWork } from "../../save-context/application/ports.js";
import type { SaveContext } from "../../save-context/domain/model.js";
import type { FinanceTransaction } from "./transaction.js";
import { FinanceInputError } from "../domain/ledger.js";
import { addCalendarMonths } from "../domain/recurring-contracts.js";
import { generateRecurringInputs } from "./recurring-inputs.js";
import { calendarBounds, projectFinance, type FinanceOverview } from "../domain/overview.js";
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
      if (view === "full") {
        const end = calendarBounds(career.worldDate, "year").end;
        const contracts = await tx.finance.readProjectionContracts(context,career,clubId,end);
        const identities = new Map(data.identities.map(row => [JSON.stringify([row.sourceType,row.sourceId,row.installmentNumber]),row]));
        for (let cursor = contracts.origin.slice(0,7) + "-01"; cursor <= end; cursor = addCalendarMonths(cursor,1)) {
          for (const stage of ["schedule","due"] as const) for (const row of generateRecurringInputs(contracts,cursor.slice(0,7),stage,hasher)) {
            const identity = JSON.stringify([row.sourceType,row.sourceId,row.installmentNumber]);
            const persisted = identities.get(identity);
            if (persisted) {
              if (persisted.cents !== row.amountCents || persisted.date !== row.dueDate || persisted.direction !== row.direction) {
                throw new FinanceInputError("A projeção encontrou uma origem contratual divergente. Atualize a carreira e solicite a conferência do contrato.");
              }
              continue;
            }
            projected.push({id:identity,date:row.dueDate,cents:row.amountCents,direction:row.direction,
              state:"projected",category:row.category,beneficiary:row.beneficiaryName});
          }
        }
      }
      const sum = (state: string) => data.commitments.filter(row => row.direction === "payable" &&
        (state === "overdue" ? row.state === state : row.state === "scheduled" && row.date < career.worldDate))
        .reduce((total, row) => total + BigInt(row.cents), 0n).toString();
      return { saveId: context.saveId, clubId, gameDate: career.worldDate, revision: career.revision.toString(), period: bounds,
        summary: { openingCents: data.openingCents, cashCents: data.cashCents, netCents: data.netCents,
          revenueCents: data.revenueCents, expenseCents: data.expenseCents, overdueCents: sum("overdue"),
          pendingProcessingCents: sum("pending"), next: data.commitments.find(row => row.date >= career.worldDate) ?? null },
        pagination: { page, pageSize, total: data.total },
        ...(view === "full" ? { entries: data.entries, agenda: data.commitments, composition: data.composition,
          projections: (["month", "year"] as const).map(kind => projectFinance(data.cashCents, career.worldDate,
            calendarBounds(career.worldDate, kind).end, projected, data.history)) } : {}) };
    }, { isolationLevel: "REPEATABLE READ", readOnly: true });
  };
}

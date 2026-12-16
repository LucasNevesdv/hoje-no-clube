import type { UnitOfWork } from "../../save-context/application/ports.js";
import type { SaveContext } from "../../save-context/domain/model.js";
import type { FinanceTransaction } from "./transaction.js";
import { FinanceInputError } from "../domain/ledger.js";
import { calendarBounds, projectFinance, type FinanceOverview } from "../domain/overview.js";

export function createFinanceOverviewQuery(unitOfWork: UnitOfWork<FinanceTransaction>) {
  return async (context: SaveContext, clubId: string, period: "month" | "year" = "month", view: "summary" | "full" = "full",
    page = 1, pageSize = 25): Promise<FinanceOverview | null> => {
    if (!["month", "year"].includes(period) || !["summary", "full"].includes(view) ||
      !Number.isInteger(page) || page < 1 || page > 1_000_000 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      throw new FinanceInputError("Revise o período, a visualização e a paginação.");
    }
    return unitOfWork.execute(async tx => {
      const career = await tx.finance.getCareer(context);
      if (!career || career.state !== "ready" || career.selectedClubId !== clubId || !career.worldDate) return null;
      const bounds = calendarBounds(career.worldDate, period);
      const data = await tx.finance.readOverviewData(context, clubId, career.worldDate, bounds.start, page, pageSize, view === "full");
      if (!data) return null;
      const sum = (state: string) => data.commitments.filter(row => row.direction === "payable" &&
        (state === "overdue" ? row.state === state : row.state === "scheduled" && row.date < career.worldDate))
        .reduce((total, row) => total + BigInt(row.cents), 0n).toString();
      return { saveId: context.saveId, clubId, gameDate: career.worldDate, revision: career.revision.toString(), period: bounds,
        summary: { openingCents: data.openingCents, cashCents: data.cashCents, netCents: data.netCents,
          revenueCents: data.revenueCents, expenseCents: data.expenseCents, overdueCents: sum("overdue"),
          pendingProcessingCents: sum("pending"), next: data.commitments.find(row => row.date >= career.worldDate) ?? null },
        pagination: { page, pageSize, total: data.total },
        ...(view === "full" ? { entries: data.entries, agenda: data.commitments,
          projections: (["month", "year"] as const).map(kind => projectFinance(data.cashCents, career.worldDate,
            calendarBounds(career.worldDate, kind).end, data.commitments, data.history)) } : {}) };
    }, { isolationLevel: "REPEATABLE READ", readOnly: true });
  };
}

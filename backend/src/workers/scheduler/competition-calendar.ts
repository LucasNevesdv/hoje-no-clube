import {
  CompetitionCalendarApplication, type CalendarPublication, type CalendarPublicationPort
} from "../../modules/competition-catalog/application/competition-calendar.js";
import type { SaveContext } from "../../modules/save-context/domain/model.js";

/** Process-local publication for the worker. Runtime calls can supply a durable CAS implementation later. */
export class InMemoryCalendarStore implements CalendarPublicationPort {
  private readonly publications = new Map<string, CalendarPublication>();

  async read(scope: SaveContext): Promise<CalendarPublication | null> {
    const existing = this.publications.get(JSON.stringify([scope.accountId, scope.saveId]));
    return existing ? structuredClone(existing) : null;
  }

  async readPlan(scope: SaveContext): Promise<Pick<CalendarPublication, "revision" | "plan"> | null> {
    const existing = this.publications.get(JSON.stringify([scope.accountId, scope.saveId]));
    return existing ? structuredClone({ revision: existing.revision, plan: existing.plan }) : null;
  }

  async compareAndSwap(scope: SaveContext, expectedRevision: number, next: CalendarPublication): Promise<boolean> {
    if (next.source.scope.accountId !== scope.accountId || next.source.scope.saveId !== scope.saveId ||
        next.plan.scope.accountId !== scope.accountId || next.plan.scope.saveId !== scope.saveId) {
      throw new Error("CALENDAR_SCOPE_MISMATCH");
    }
    if (next.revision !== expectedRevision + 1) throw new Error("CALENDAR_INVALID_REVISION");
    const key = JSON.stringify([scope.accountId, scope.saveId]);
    if ((this.publications.get(key)?.revision ?? 0) !== expectedRevision) return false;
    this.publications.set(key, structuredClone(next));
    return true;
  }
}

/** Scheduled work is invoked on sporting changes or a rescheduling request, outside the daily poll. */
export function createCompetitionCalendarScheduler(store: CalendarPublicationPort = new InMemoryCalendarStore()) {
  return new CompetitionCalendarApplication(store);
}

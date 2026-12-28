import {
  CompetitionCalendarApplication, type CalendarPublication, type CalendarPublicationPort, type CalendarPublishCommand
} from "../../modules/competition-catalog/application/competition-calendar.js";
import {
  fromCup, fromCupCompetition, fromLeague, type CalendarSourceConfiguration
} from "../../modules/competition-catalog/application/calendar-sources.js";
import type { CupCompetitionEngine } from "../../modules/competition-catalog/domain/cup/competition-engine.js";
import type { CupEngine } from "../../modules/competition-catalog/domain/cup/cup-engine.js";
import type { LeagueEngine } from "../../modules/competition-catalog/domain/league/league-engine.js";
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

type SourceConfiguration = Omit<CalendarSourceConfiguration, "scope">;

export type CalendarSportingSource =
  | { kind: "league"; engine: LeagueEngine; configuration: SourceConfiguration }
  | { kind: "cup"; engine: CupEngine; configuration: SourceConfiguration }
  | { kind: "cup_competition"; engine: CupCompetitionEngine; configuration: SourceConfiguration };

export interface CalendarSportingChange extends Omit<CalendarPublishCommand, "input"> {
  input: Omit<CalendarPublishCommand["input"], "scope" | "fixtures" | "waitingPhases">;
  /** Current sporting sources for the career, including earlier materialized matches. */
  sources: readonly CalendarSportingSource[];
}

/** Worker entry point for explicit sporting changes, separate from the daily poll. */
export class CompetitionCalendarScheduler extends CompetitionCalendarApplication {
  async handleSportingChange(scope: SaveContext, command: CalendarSportingChange) {
    const context = { accountId: scope.accountId, saveId: scope.saveId };
    const adapted = command.sources.map(source => {
      const configuration = { ...source.configuration, scope: context };
      switch (source.kind) {
        case "league": return fromLeague(source.engine, configuration);
        case "cup": return fromCup(source.engine, configuration);
        case "cup_competition": return fromCupCompetition(source.engine, configuration);
      }
    });
    return this.publish(context, {
      key: command.key,
      expectedRevision: command.expectedRevision,
      input: {
        ...command.input, scope: context,
        fixtures: adapted.flatMap(source => source.fixtures),
        waitingPhases: adapted.flatMap(source => source.waitingPhases)
      }
    });
  }
}

export function createCompetitionCalendarScheduler(store: CalendarPublicationPort = new InMemoryCalendarStore()) {
  return new CompetitionCalendarScheduler(store);
}

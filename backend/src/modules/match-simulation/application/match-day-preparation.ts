import type { SaveContext } from "../../save-context/domain/model.js";
import type { CalendarMatchRef } from "../../competition-catalog/domain/calendar/model.js";
import type { MatchFixture } from "../domain/model.js";
import type { MatchRosterSnapshot } from "./load-tactics-match-input.js";

export interface MatchDayRequest {
  readonly scope: SaveContext;
  readonly date: string;
  readonly expectedSaveRevision: bigint;
  readonly expectedCalendarRevision: number;
}

export interface MatchDayIdentity {
  readonly scope: SaveContext;
  readonly date: string;
  readonly worldDate: string;
  readonly saveRevision: bigint;
  readonly calendarRevision: number;
  readonly catalogVersion: string;
  readonly managerClubId: string;
}

export interface PendingDayMatch extends CalendarMatchRef {
  readonly reason: "dependency_pending" | "rules_pending";
}

export interface PreparedMatchDay extends MatchDayIdentity {
  readonly fixtures: readonly MatchFixture[];
  readonly pending: readonly PendingDayMatch[];
  readonly roster: MatchRosterSnapshot | null;
}

export interface MatchDayPreparationOptions {
  readonly signal?: AbortSignal;
  readonly onManagerPrepared?: (managed: PreparedMatchDay, authorizedFixtures?: readonly MatchFixture[]) => void;
}

export interface MatchDayPreparer {
  prepare(request: MatchDayRequest, options?: MatchDayPreparationOptions): Promise<PreparedMatchDay>;
  revalidate(day: PreparedMatchDay): Promise<void>;
}

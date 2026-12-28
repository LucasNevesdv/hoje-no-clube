import { calendarMatchKey, type CalendarFixture, type CalendarPlan } from "../../competition-catalog/domain/calendar/model.js";
import { undoCalendarPlanDelta, type CalendarReverseDelta } from "../../competition-catalog/domain/calendar/revision-delta.js";
import { isDateOnly } from "../../competition-catalog/domain/validate.js";
import type { SnapshotRow } from "./recovery-snapshot.js";

export const calendarRecoveryTables = ["save_calendar_publications", "save_calendar_revisions", "save_calendar_match_dates"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sameMatch(fixture: CalendarFixture, expected: CalendarFixture): boolean {
  return fixture.editionId === expected.editionId && fixture.matchId === expected.matchId &&
    fixture.homeClubId === expected.homeClubId && fixture.awayClubId === expected.awayClubId &&
    fixture.phaseId === expected.phaseId && fixture.groupId === expected.groupId && fixture.round === expected.round;
}

export function diagnoseCalendarRecovery(format: number, save: SnapshotRow, tables: Record<string, SnapshotRow[]>,
  knownClub: (id: string) => boolean): string[] {
  if (format < 3) {
    return calendarRecoveryTables.some(table => Object.hasOwn(tables, table)) ? ["CALENDAR_RECOVERY_FORMAT_MISMATCH"] : [];
  }
  try {
    for (const name of calendarRecoveryTables) {
      if (!Array.isArray(tables[name])) throw new Error("CALENDAR_RECOVERY_COLLECTION_MISSING:" + name);
      if (tables[name].some(row => !isRecord(row) || row.account_id !== save.account_id || row.save_id !== save.id)) {
        throw new Error("CALENDAR_RECOVERY_SCOPE_INVALID:" + name);
      }
    }
    const publications = tables.save_calendar_publications;
    const revisions = tables.save_calendar_revisions;
    const dates = tables.save_calendar_match_dates;
    if (publications.length === 0 && revisions.length === 0 && dates.length === 0) return [];
    if (publications.length !== 1) throw new Error("CALENDAR_RECOVERY_PUBLICATION_MISSING");
    const entry = publications[0];
    if (entry.format_version !== 1 || !Number.isSafeInteger(entry.revision) || Number(entry.revision) < 1 ||
        revisions.length !== entry.revision || !isRecord(entry.source) || !Array.isArray(entry.overrides)) {
      throw new Error("CALENDAR_RECOVERY_PUBLICATION_INVALID");
    }

    function scopeIsValid(value: unknown): boolean {
      return isRecord(value) && value.accountId === save.account_id && value.saveId === save.id;
    }
    const source = entry.source;
    if (!scopeIsValid(source.scope) || source.catalogVersion !== save.catalog_version_sha256 || !Array.isArray(source.fixtures) ||
        !isDateOnly(source.worldDate) || !isDateOnly(save.world_date) || source.worldDate > save.world_date) {
      throw new Error("CALENDAR_RECOVERY_SOURCE_INVALID");
    }
    const native = new Map((tables.save_world_matches ?? []).map(row => [
      calendarMatchKey({ editionId: String(row.edition_id), matchId: String(row.match_id) }), row
    ]));
    function fixtureValid(fixture: CalendarFixture): boolean {
      const stored = fixture && native.get(calendarMatchKey(fixture));
      return Boolean(fixture && typeof fixture.editionId === "string" && fixture.editionId &&
        typeof fixture.matchId === "string" && fixture.matchId &&
        knownClub(fixture.homeClubId) && knownClub(fixture.awayClubId) && fixture.homeClubId !== fixture.awayClubId &&
        (fixture.plannedDate === null || isDateOnly(fixture.plannedDate)) &&
        (!stored || (stored.home_club_id === fixture.homeClubId && stored.away_club_id === fixture.awayClubId &&
          stored.phase_id === fixture.phaseId && stored.group_id === fixture.groupId && stored.round_number === fixture.round)));
    }
    const sourceFixtures = new Map<string, CalendarFixture>();
    for (const item of source.fixtures as unknown as CalendarFixture[]) {
      if (!fixtureValid(item) || sourceFixtures.has(calendarMatchKey(item))) throw new Error("CALENDAR_RECOVERY_MATCH_INVALID");
      sourceFixtures.set(calendarMatchKey(item), item);
    }
    for (const override of entry.overrides) {
      if (!isRecord(override) || !isRecord(override.match) ||
          !sourceFixtures.has(calendarMatchKey({ editionId: String(override.match.editionId), matchId: String(override.match.matchId) })) ||
          (override.date !== null && !isDateOnly(override.date))) throw new Error("CALENDAR_RECOVERY_OVERRIDE_INVALID");
    }

    function validatePlan(plan: CalendarPlan): Map<string, { date: string | null; fixture: CalendarFixture }> {
      if (!plan || !scopeIsValid(plan.scope) || plan.catalogVersion !== save.catalog_version_sha256 ||
          !isDateOnly(plan.worldDate) || plan.worldDate > String(save.world_date) || plan.publishable !== true ||
          !Array.isArray(plan.scheduled) || !Array.isArray(plan.pending) ||
          !Array.isArray(plan.diagnostics) || !Array.isArray(plan.waitingPhases)) throw new Error("CALENDAR_RECOVERY_PLAN_INVALID");
      const map = new Map<string, { date: string | null; fixture: CalendarFixture }>();
      for (const [fixture, date] of [
        ...plan.scheduled.map(row => [row.fixture, row.date] as const),
        ...plan.pending.map(row => [row.fixture, null] as const)
      ]) {
        if (!fixtureValid(fixture) || (date !== null && !isDateOnly(date))) throw new Error("CALENDAR_RECOVERY_MATCH_INVALID");
        const key = calendarMatchKey(fixture);
        if (map.has(key)) throw new Error("CALENDAR_RECOVERY_DUPLICATE_MATCH");
        const fromSource = sourceFixtures.get(key);
        if (!fromSource || !sameMatch(fixture, fromSource)) throw new Error("CALENDAR_RECOVERY_MATCH_INVALID");
        map.set(key, { fixture, date });
      }
      return map;
    }

    let plan = entry.plan as unknown as CalendarPlan;
    let current = validatePlan(plan);
    if (current.size !== sourceFixtures.size) throw new Error("CALENDAR_RECOVERY_FIXTURES_MISSING");
    const seenDates = new Set<string>();
    for (const overlay of dates) {
      const key = calendarMatchKey({ editionId: String(overlay.edition_id), matchId: String(overlay.match_id) });
      const slot = current.get(key);
      if (!slot || overlay.home_club_id !== slot.fixture.homeClubId || overlay.away_club_id !== slot.fixture.awayClubId ||
          overlay.competition_id !== slot.fixture.competitionId || overlay.scheduled_on !== slot.date || seenDates.has(key)) {
        throw new Error("CALENDAR_RECOVERY_DATE_INDEX_INVALID");
      }
      seenDates.add(key);
    }
    for (const [key, slot] of current) {
      const stored = native.get(key);
      if (slot.fixture.status !== "confirmed" && stored?.state !== "confirmed" && (!stored || stored.match_date !== slot.date) && !seenDates.has(key)) {
        throw new Error("CALENDAR_RECOVERY_DATE_INDEX_MISSING");
      }
    }
    const sorted = [...revisions].sort((a, b) => Number(b.revision) - Number(a.revision));
    const requestKeys = new Set<string>();
    for (const [index, receipt] of sorted.entries()) {
      if (receipt.revision !== Number(entry.revision) - index || typeof receipt.request_key !== "string" ||
          !receipt.request_key.trim() || requestKeys.has(receipt.request_key) ||
          typeof receipt.signature !== "string" || !/^[a-f0-9]{64}$/.test(receipt.signature) || !Array.isArray(receipt.changes)) {
        throw new Error("CALENDAR_RECOVERY_RECEIPT_INVALID");
      }
      requestKeys.add(receipt.request_key);
      const first = receipt.revision === 1;
      if (first ? receipt.previous_plan_delta !== null : !isRecord(receipt.previous_plan_delta)) {
        throw new Error("CALENDAR_RECOVERY_DELTA_MISSING");
      }
      const previous = first ? null : undoCalendarPlanDelta(plan, receipt.previous_plan_delta as unknown as CalendarReverseDelta);
      const previousSlots = previous ? validatePlan(previous) : null;
      for (const change of receipt.changes) {
        if (!isRecord(change) || !isRecord(change.match) || change.revision !== receipt.revision ||
            typeof change.reason !== "string" || !change.reason.trim() || change.policyVersion !== plan.policyVersion) {
          throw new Error("CALENDAR_RECOVERY_CHANGE_INVALID");
        }
        const key = calendarMatchKey({ editionId: String(change.match.editionId), matchId: String(change.match.matchId) });
        if (!current.has(key) || current.get(key)?.date !== change.proposedDate ||
            (!first && (previousSlots?.get(key)?.date ?? null) !== change.previousDate)) {
          throw new Error("CALENDAR_RECOVERY_CHANGE_INVALID");
        }
      }
      if (previous && previousSlots) { plan = previous; current = previousSlots; }
    }
    return [];
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("CALENDAR_")) return [error.message];
    return ["CALENDAR_RECOVERY_STRUCTURE_INVALID"];
  }
}

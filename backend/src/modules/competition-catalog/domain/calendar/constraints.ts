import { isDateOnly } from "../validate.js";
import {
  calendarMatchKey, compareCalendarId, type CalendarDiagnostic, type CalendarDiagnosticCode,
  type CalendarFixture, type CalendarInput, type CalendarMatchRef, type CalendarPlan
} from "./model.js";

const dayMilliseconds = 86_400_000;
export const dayNumber = (date: string): number => Date.parse(date + "T00:00:00Z") / dayMilliseconds;
export const civilDay = (day: number): string => new Date(day * dayMilliseconds).toISOString().slice(0, 10);
const civilRange = (window: { startDate: string; endDate: string }) =>
  isDateOnly(window.startDate) && isDateOnly(window.endDate) && window.startDate <= window.endDate;
const id = (value: string): boolean => typeof value === "string" && value.trim().length > 0;
export const clubResource = (clubId: string): string => "club:" + clubId;
export const venueResource = (venueId: string): string => "venue:" + venueId;

export interface CalendarOverride {
  match: CalendarMatchRef;
  date: string | null;
}

export interface PreparedFixture {
  key: string;
  fixture: CalendarFixture;
  physicalVenueId: string | null;
  resources: string[];
  first: number;
  last: number;
  fixed: number | null;
  preferred: number | undefined;
  override: CalendarOverride | undefined;
  priority: number | undefined;
  diagnostics: CalendarDiagnostic[];
}

export interface PreparedCalendar {
  input: CalendarInput;
  fixtures: PreparedFixture[];
  byKey: Map<string, PreparedFixture>;
  blocks: Map<string, (readonly [number, number, string])[]>;
  restDays: number;
  globalProblems: CalendarDiagnostic[];
}

export function calendarDiagnostic(input: CalendarInput, code: CalendarDiagnosticCode,
  fixtures: readonly PreparedFixture[], detail: string, resources: readonly string[] = []): CalendarDiagnostic {
  const ranges = fixtures.flatMap(row => row.fixture.window ? [row.fixture.window] : []);
  const starts = ranges.map(range => range.startDate).filter(isDateOnly).sort(compareCalendarId);
  const ends = ranges.map(range => range.endDate).filter(isDateOnly).sort(compareCalendarId);
  return {
    code,
    matchKeys: [...new Set(fixtures.map(row => row.key))].sort(compareCalendarId),
    resources: [...new Set(resources)].sort(compareCalendarId),
    period: starts.length && ends.length ? { startDate: starts[0]!, endDate: ends.at(-1)! } : null,
    policyVersion: input.policy.version,
    detail
  };
}

export function prepareCalendar(input: CalendarInput, previous?: CalendarPlan,
  overrides: readonly CalendarOverride[] = []): PreparedCalendar {
  const globalProblems: CalendarDiagnostic[] = [];
  const invalid = (detail: string, resources: string[] = []) =>
    globalProblems.push(calendarDiagnostic(input, "INVALID_INPUT", [], detail, resources));
  const validRest = input.policy.restDays === null ||
    (Number.isSafeInteger(input.policy.restDays) && input.policy.restDays >= 0);
  if (!id(input.scope.accountId) || !id(input.scope.saveId) || !id(input.catalogVersion) ||
      !id(input.policy.version) || !id(input.policy.source) || !isDateOnly(input.worldDate) ||
      !validRest || !Number.isSafeInteger(input.policy.searchBudget) || input.policy.searchBudget < 1 ||
      typeof input.policy.allowPartial !== "boolean") invalid("calendar-context-or-policy");
  const restDays = validRest ? input.policy.restDays ?? 0 : 0;
  for (const [competition, priority] of Object.entries(input.policy.priorities ?? {})) {
    if (!id(competition) || !Number.isSafeInteger(priority)) invalid("priority", [competition]);
  }

  const venueIds = new Map<string, string | null>();
  const conflictingVenues = new Set<string>();
  for (const venue of input.venues) {
    if (!id(venue.id) || (venue.physicalId !== null && !id(venue.physicalId))) invalid("venue-identity");
    else if (venueIds.has(venue.id) && venueIds.get(venue.id) !== venue.physicalId) conflictingVenues.add(venue.id);
    else venueIds.set(venue.id, venue.physicalId);
  }
  const blocks: PreparedCalendar["blocks"] = new Map();
  for (const block of input.blocks ?? []) {
    if (!civilRange(block) || !id(block.resourceId) || !id(block.source) ||
        (block.kind !== "club" && block.kind !== "venue")) {
      invalid("resource-block");
      continue;
    }
    const key = block.kind === "club" ? clubResource(block.resourceId) : venueResource(block.resourceId);
    const current = blocks.get(key) ?? [];
    current.push([dayNumber(block.startDate), dayNumber(block.endDate), block.source]);
    blocks.set(key, current);
  }
  for (const phase of input.waitingPhases ?? []) {
    if (!id(phase.editionId) || !id(phase.phaseId) || phase.predecessorPhaseIds.some(name => !id(name))) {
      invalid("waiting-phase");
    }
  }
  const previousDates = new Map(previous?.scheduled.map(entry => [calendarMatchKey(entry.fixture), dayNumber(entry.date)]));
  const overrideByKey = new Map(overrides.map(override => [calendarMatchKey(override.match), override]));
  const fixtures = input.fixtures.map(fixture => {
    const key = calendarMatchKey(fixture);
    const day = fixture.status === "confirmed" ? fixture.effectiveDate : fixture.fixed ? fixture.plannedDate : null;
    const window = fixture.window && civilRange(fixture.window) ? fixture.window : null;
    const override = fixture.status === "confirmed" ? undefined : overrideByKey.get(key);
    const physicalVenueId = fixture.venueId ? venueIds.get(fixture.venueId) ?? null : null;
    const resources = [clubResource(fixture.homeClubId), clubResource(fixture.awayClubId)];
    if (physicalVenueId) resources.push(venueResource(physicalVenueId));
    const row: PreparedFixture = {
      key, fixture, physicalVenueId, resources,
      first: window ? Math.max(dayNumber(window.startDate), dayNumber(input.worldDate),
        isDateOnly(fixture.notBefore) ? dayNumber(fixture.notBefore) : -Infinity) : Infinity,
      last: window ? dayNumber(window.endDate) : -Infinity,
      fixed: isDateOnly(day) ? dayNumber(day) : null,
      preferred: previousDates.get(key) ?? (isDateOnly(fixture.plannedDate) ? dayNumber(fixture.plannedDate) : undefined),
      override,
      priority: input.policy.priorities && Object.hasOwn(input.policy.priorities, fixture.competitionId)
        ? input.policy.priorities[fixture.competitionId] : undefined,
      diagnostics: []
    };
    const issue = (code: CalendarDiagnosticCode, detail: string, involved: string[] = []) =>
      row.diagnostics.push(calendarDiagnostic(input, code, [row], detail, involved));
    if (!id(fixture.editionId) || !id(fixture.matchId) || !id(fixture.phaseId) || !id(fixture.competitionId) ||
        !id(fixture.homeClubId) || !id(fixture.awayClubId) || fixture.homeClubId === fixture.awayClubId ||
        (fixture.groupId !== undefined && !id(fixture.groupId)) || (fixture.rulesVersion !== undefined && !id(fixture.rulesVersion)) ||
        !Number.isSafeInteger(fixture.round) || fixture.round < 1 || fixture.leg === null || !Number.isSafeInteger(fixture.leg) || fixture.leg < 1 ||
        !["scheduled", "confirmed", "postponed", "unconfirmed"].includes(fixture.status) ||
        (fixture.plannedDate !== null && !isDateOnly(fixture.plannedDate)) ||
        (fixture.window !== null && !window) || (fixture.notBefore !== undefined && !isDateOnly(fixture.notBefore)) ||
        fixture.candidateDates?.some(date => !isDateOnly(date)) ||
        (!isDateOnly(day) && (fixture.status === "confirmed" || fixture.fixed)) ||
        (fixture.status === "confirmed" ? !fixture.result : fixture.effectiveDate != null || fixture.result != null) ||
        (fixture.result && !validResult(fixture.result)) ||
        fixture.dependencies?.some(dependency => !id(dependency.editionId) || !id(dependency.matchId) ||
          (dependency.required !== "scheduled" && dependency.required !== "confirmed") ||
          (dependency.minDays !== undefined && (!Number.isSafeInteger(dependency.minDays) || dependency.minDays < 1)))) {
      issue("INVALID_INPUT", "fixture-identity-date-window-result-or-dependency");
    }
    if (fixture.venueId && conflictingVenues.has(fixture.venueId)) issue("INVALID_INPUT", "contradictory-venue-reference", [fixture.venueId]);
    if (!physicalVenueId) issue("MISSING_VENUE", "physical-resource-not-resolved", fixture.venueId ? [fixture.venueId] : []);
    if (input.policy.restDays === null) issue("MISSING_REST_POLICY", "complete-rest-days-not-resolved");
    if (override?.date === null || (!override && fixture.status === "postponed")) issue("POSTPONED", "waiting-for-reschedule");
    else if (row.fixed === null && !window) issue("INVALID_INPUT", "sporting-window-not-resolved");
    return row;
  }).sort((a, b) => compareCalendarId(a.key, b.key));
  const byKey = new Map<string, PreparedFixture>();
  for (const row of fixtures) {
    if (byKey.has(row.key)) globalProblems.push(calendarDiagnostic(input, "INVALID_INPUT", [row], "duplicate-match-identity"));
    else byKey.set(row.key, row);
    if (row.fixture.status === "confirmed" && isDateOnly(row.fixture.effectiveDate) &&
        isDateOnly(input.worldDate) && row.fixture.effectiveDate > input.worldDate) {
      globalProblems.push(calendarDiagnostic(input, "INVALID_INPUT", [row], "effective-date-after-world-date"));
    }
  }
  return { input, fixtures, byKey, blocks, restDays, globalProblems };
}

function validResult(result: NonNullable<CalendarFixture["result"]>): boolean {
  return [result, result.extraTime, result.penalties].every(score => score === undefined ||
    (Number.isSafeInteger(score.homeGoals) && score.homeGoals >= 0 &&
     Number.isSafeInteger(score.awayGoals) && score.awayGoals >= 0));
}

export function dependencyDistance(dependency: { minDays?: number }): number {
  return dependency.minDays ?? 1;
}

/** Group only fixtures that can interact through a window, resource, dependency or retained commitment. */
export function calendarComponents(data: PreparedCalendar, previous?: CalendarPlan): PreparedFixture[][] {
  const parents = new Map(data.fixtures.map(row => [row.key, row.key]));
  const rootOf = (key: string): string => {
    let cursor = key;
    while (parents.get(cursor) !== cursor) cursor = parents.get(cursor)!;
    while (parents.get(key) !== key) {
      const next = parents.get(key)!;
      parents.set(key, cursor);
      key = next;
    }
    return cursor;
  };
  const join = (a: string, b: string) => {
    const one = rootOf(a), other = rootOf(b);
    if (one !== other) parents.set(other, one);
  };
  const previousByKey = new Map(previous?.scheduled.map(entry => [calendarMatchKey(entry.fixture), entry]));
  interface Span { row: PreparedFixture; first: number; last: number }
  const byResource = new Map<string, Span[]>();
  for (const row of data.fixtures) {
    const old = previousByKey.get(row.key);
    const days = row.fixed === null ? [row.first, row.last] : [row.fixed];
    if (old) days.push(dayNumber(old.date));
    const finite = days.filter(Number.isFinite);
    const resources = new Set(row.resources);
    if (old?.physicalVenueId) resources.add(venueResource(old.physicalVenueId));
    for (const resource of resources) {
      const list = byResource.get(resource) ?? [];
      if (finite.length) list.push({ row, first: Math.min(...finite), last: Math.max(...finite) });
      byResource.set(resource, list);
    }
    for (const dependency of row.fixture.dependencies ?? []) {
      const key = calendarMatchKey(dependency);
      if (data.byKey.has(key)) join(row.key, key);
    }
  }
  for (const [resource, spans] of byResource) {
    spans.sort((a, b) => a.first - b.first || a.last - b.last || compareCalendarId(a.row.key, b.row.key));
    const gap = resource.startsWith("club:") ? data.restDays : 0;
    let owner: Span | undefined;
    let last = -Infinity;
    for (const span of spans) {
      if (owner && span.first <= last + gap) join(owner.row.key, span.row.key);
      if (!owner || span.first > last + gap || span.last > last) {
        owner = span;
        last = span.last;
      }
    }
  }
  const groups = new Map<string, PreparedFixture[]>();
  for (const row of data.fixtures) {
    const root = rootOf(row.key);
    const group = groups.get(root) ?? [];
    group.push(row);
    groups.set(root, group);
  }
  return [...groups.values()];
}

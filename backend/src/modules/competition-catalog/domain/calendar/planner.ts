import { isDateOnly } from "../validate.js";
import {
  calendarComponents, calendarDiagnostic, civilDay, clubResource, dayNumber, dependencyDistance,
  prepareCalendar, venueResource, type CalendarOverride, type PreparedCalendar, type PreparedFixture
} from "./constraints.js";
import {
  calendarMatchKey, compareCalendarId, type CalendarAppointment, type CalendarDiagnostic,
  type CalendarInput, type CalendarPending, type CalendarPlan
} from "./model.js";
import { solveCalendarComponent } from "./search.js";

export interface CalendarPlanningOptions {
  overrides?: readonly CalendarOverride[];
  /** Reuse already validated independent components when only these fixtures changed. */
  affectedKeys?: ReadonlySet<string>;
}

function sameScope(input: CalendarInput, previous: CalendarPlan): boolean {
  return input.scope.accountId === previous.scope.accountId && input.scope.saveId === previous.scope.saveId;
}

export function planCompetitionCalendar(input: CalendarInput, previous?: CalendarPlan,
  options: CalendarPlanningOptions = {}): CalendarPlan {
  const scopedPrevious = previous && sameScope(input, previous) ? previous : undefined;
  const data = prepareCalendar(input, scopedPrevious, options.overrides);
  const scheduled: CalendarAppointment[] = [];
  const pending: CalendarPending[] = [];
  const diagnostics = [...data.globalProblems];
  const priorScheduled = new Map(scopedPrevious?.scheduled.map(entry => [calendarMatchKey(entry.fixture), entry]));
  const priorPending = new Map(scopedPrevious?.pending.map(entry => [calendarMatchKey(entry.fixture), entry]));
  const addPending = (row: PreparedFixture, diagnostic: CalendarDiagnostic) => {
    pending.push({ fixture: row.fixture, diagnostic });
    diagnostics.push(diagnostic);
  };
  let eligibleComponents = 0;
  let rejectedComponents = 0;
  if (scopedPrevious && isDateOnly(input.worldDate) && input.worldDate < scopedPrevious.worldDate) {
    const problem = calendarDiagnostic(input, "INVALID_INPUT", [], "world-date-regression");
    data.globalProblems.push(problem);
    diagnostics.push(problem);
  }
  if (data.globalProblems.length) {
    for (const row of data.byKey.values()) {
      addPending(row, data.globalProblems.find(problem => problem.matchKeys.includes(row.key)) ?? data.globalProblems[0]!);
    }
  } else {
    for (const component of calendarComponents(data, scopedPrevious)) {
      if (scopedPrevious && options.affectedKeys && component.every(row =>
        !options.affectedKeys!.has(row.key) && (priorScheduled.has(row.key) || priorPending.has(row.key)))) {
        for (const row of component) {
          const appointment = priorScheduled.get(row.key);
          if (appointment) scheduled.push(appointment);
          else addPending(row, priorPending.get(row.key)!.diagnostic);
        }
        for (const diagnostic of scopedPrevious.diagnostics) {
          if (component.some(row => diagnostic.matchKeys.includes(row.key))) diagnostics.push(diagnostic);
        }
        eligibleComponents++;
        continue;
      }
      const solution = solveCalendarComponent(data, component);
      if (solution.blocked) {
        rejectedComponents++;
        diagnostics.push(solution.blocked);
        for (const row of component) {
          const old = priorScheduled.get(row.key);
          if (old && scopedPrevious) {
            scheduled.push({ ...old, retained: true, retainedFrom: old.retainedFrom ?? {
              catalogVersion: scopedPrevious.catalogVersion, policyVersion: scopedPrevious.policyVersion,
              policySource: scopedPrevious.policySource
            } });
          } else addPending(row, solution.pending.get(row.key) ?? solution.blocked);
        }
        continue;
      }
      eligibleComponents++;
      for (const row of component) {
        const day = solution.dates.get(row.key);
        if (day === undefined) addPending(row, solution.pending.get(row.key)!);
        else scheduled.push({ fixture: row.fixture, date: civilDay(day), physicalVenueId: row.physicalVenueId! });
      }
    }
  }
  scheduled.sort((a, b) => compareCalendarId(a.date, b.date) ||
    compareCalendarId(calendarMatchKey(a.fixture), calendarMatchKey(b.fixture)));
  pending.sort((a, b) => compareCalendarId(calendarMatchKey(a.fixture), calendarMatchKey(b.fixture)));
  const phases = new Map((input.waitingPhases ?? []).map(phase => [
    JSON.stringify([phase.editionId, phase.phaseId]),
    { ...phase, predecessorPhaseIds: [...new Set(phase.predecessorPhaseIds)].sort(compareCalendarId) }
  ]));
  const plan: CalendarPlan = {
    scope: input.scope, catalogVersion: input.catalogVersion, worldDate: input.worldDate,
    policyVersion: input.policy.version, policySource: input.policy.source,
    waitingPhases: [...phases].sort(([a], [b]) => compareCalendarId(a, b)).map(([, value]) => value),
    scheduled, pending, diagnostics,
    publishable: !data.globalProblems.length && (
      input.policy.allowPartial
        ? rejectedComponents === 0 || eligibleComponents > 0
        : pending.length === 0 && rejectedComponents === 0
    )
  };
  const integrity = validatePreparedPlan(data, plan, scopedPrevious);
  if (integrity.length) {
    plan.publishable = false;
    diagnostics.push(...integrity);
    const explanatory = integrity[0]!;
    scheduled.length = 0;
    const alreadyPending = new Set(pending.map(entry => calendarMatchKey(entry.fixture)));
    for (const row of data.byKey.values()) if (!alreadyPending.has(row.key)) addPending(row, explanatory);
    pending.sort((a, b) => compareCalendarId(calendarMatchKey(a.fixture), calendarMatchKey(b.fixture)));
  }
  plan.diagnostics = [...new Map(diagnostics.map(issue => [JSON.stringify(issue), issue])).values()]
    .sort((a, b) => compareCalendarId(a.code + JSON.stringify(a.matchKeys) + a.detail,
      b.code + JSON.stringify(b.matchKeys) + b.detail));
  return structuredClone(plan);
}

export function validateCompetitionCalendar(input: CalendarInput, plan: CalendarPlan,
  previous?: CalendarPlan, overrides?: readonly CalendarOverride[]): CalendarDiagnostic[] {
  const scopedPrevious = previous && sameScope(input, previous) ? previous : undefined;
  const data = prepareCalendar(input, scopedPrevious, overrides);
  return [...data.globalProblems, ...validatePreparedPlan(data, plan, scopedPrevious)];
}

/**
 * Validate the completed proposal by a pass over dated resources, without the search book or its
 * candidate selection rules. Input outcome coverage is verified even for rejected proposals.
 */
function validatePreparedPlan(data: PreparedCalendar, plan: CalendarPlan, previous?: CalendarPlan): CalendarDiagnostic[] {
  const issues: CalendarDiagnostic[] = [];
  const report = (rows: PreparedFixture[], detail: string, resources: string[] = []) =>
    issues.push(calendarDiagnostic(data.input, "INVALID_INPUT", rows, detail, resources));
  if (!sameScope(data.input, plan) || plan.catalogVersion !== data.input.catalogVersion ||
      plan.worldDate !== data.input.worldDate || plan.policyVersion !== data.input.policy.version ||
      plan.policySource !== data.input.policy.source) report([], "publication-context-mismatch");
  const observed = new Set<string>();
  const dated = new Map<string, CalendarAppointment>();
  const previousAppointments = new Map(previous?.scheduled.map(entry => [calendarMatchKey(entry.fixture), entry]));
  const timeline = new Map<string, { row: PreparedFixture; at: number }[]>();
  const claim = (key: string) => {
    const row = data.byKey.get(key);
    if (!row || observed.has(key)) {
      report(row ? [row] : [], "publication-covers-an-identity-multiple-times-or-unknown");
      return;
    }
    observed.add(key);
    return row;
  };
  for (const entry of plan.scheduled) {
    const key = calendarMatchKey(entry.fixture);
    const row = claim(key);
    if (!row) continue;
    const proposed = row.fixture;
    const fixture = entry.fixture;
    if (fixture.homeClubId !== proposed.homeClubId || fixture.awayClubId !== proposed.awayClubId ||
        fixture.competitionId !== proposed.competitionId || fixture.phaseId !== proposed.phaseId ||
        fixture.groupId !== proposed.groupId || fixture.round !== proposed.round || fixture.leg !== proposed.leg) {
      report([row], "publication-rewrote-fixture-identity");
    }
    if (!isDateOnly(entry.date) || !entry.physicalVenueId ||
        (!entry.retained && row.physicalVenueId !== entry.physicalVenueId)) {
      report([row], "appointment-has-invalid-date-or-resource");
      continue;
    }
    const date = dayNumber(entry.date);
    if (entry.retained) {
      const old = previousAppointments.get(key);
      if (!old || old.date !== entry.date || old.physicalVenueId !== entry.physicalVenueId ||
          old.fixture.status !== fixture.status || old.fixture.effectiveDate !== fixture.effectiveDate) {
        report([row], "retained-appointment-must-match-previous-publication");
      }
      if (proposed.status !== "confirmed" && (entry.date < data.input.worldDate ||
          (proposed.notBefore && entry.date < proposed.notBefore))) {
        report([row], "retained-appointment-precedes-world-date-or-sporting-floor");
      }
    } else {
      if (row.diagnostics.some(issue => issue.code !== "POSTPONED")) report([row], "publication-ignored-invalid-fixture");
      if (row.fixed !== null && date !== row.fixed) report([row], "immutable-date-was-moved");
      if (proposed.status !== "confirmed" && ((proposed.window && (date < row.first || date > row.last)) ||
          date < dayNumber(data.input.worldDate) || (proposed.notBefore && entry.date < proposed.notBefore) ||
          (proposed.candidateDates && !proposed.candidateDates.includes(entry.date)) ||
          (row.override && row.override.date !== entry.date))) report([row], "date-outside-authorized-window");
    }
    if (proposed.status === "confirmed") {
      if (fixture.status !== "confirmed" || fixture.effectiveDate !== proposed.effectiveDate ||
          proposed.effectiveDate !== entry.date || !sameScore(fixture.result, proposed.result)) {
        report([row], "confirmed-result-or-effective-date-changed");
      }
    } else if (fixture.status === "confirmed") report([row], "publication-invented-a-result");
    if (fixture.status !== "confirmed" && (row.override?.date === null ||
        (!row.override && proposed.status === "postponed"))) report([row], "postponed-without-a-date-was-published");
    dated.set(key, entry);
    const resources = [clubResource(fixture.homeClubId), clubResource(fixture.awayClubId), venueResource(entry.physicalVenueId)];
    for (const resource of resources) {
      const list = timeline.get(resource) ?? [];
      list.push({ row, at: date });
      timeline.set(resource, list);
      if (data.blocks.get(resource)?.some(([start, end]) => date >= start && date <= end)) {
        report([row], "appointment-occupies-blocked-resource", [resource]);
      }
    }
  }
  for (const [resource, dates] of timeline) {
    const gap = resource.startsWith("club:") ? data.restDays : 0;
    dates.sort((a, b) => a.at - b.at || compareCalendarId(a.row.key, b.row.key));
    for (let index = 1; index < dates.length; index++) {
      const before = dates[index - 1]!, after = dates[index]!;
      if (after.at - before.at <= gap) report([before.row, after.row], "publication-has-overlap-or-insufficient-rest", [resource]);
    }
  }
  for (const [key, appointment] of dated) {
    const row = data.byKey.get(key)!;
    for (const dependency of row.fixture.dependencies ?? []) {
      const parent = dated.get(calendarMatchKey(dependency));
      if (!parent || (dependency.required === "confirmed" && parent.fixture.status !== "confirmed") ||
          dayNumber(appointment.date) - dayNumber(parent.date) < dependencyDistance(dependency)) {
        report([row], "publication-violates-prerequisite", ["dependency:" + calendarMatchKey(dependency)]);
      }
    }
  }
  for (const entry of plan.pending) claim(calendarMatchKey(entry.fixture));
  for (const [key, old] of previousAppointments) {
    if (old.fixture.status !== "confirmed") continue;
    const row = data.byKey.get(key);
    const current = dated.get(key);
    if (!row || !current || current.fixture.status !== "confirmed" || current.date !== old.date ||
        current.physicalVenueId !== old.physicalVenueId || current.fixture.plannedDate !== old.fixture.plannedDate ||
        current.fixture.rulesVersion !== old.fixture.rulesVersion || !sameScore(current.fixture.result, old.fixture.result)) {
      report(row ? [row] : [], "previously-confirmed-history-was-changed");
    }
  }
  for (const row of data.byKey.values()) if (!observed.has(row.key)) report([row], "publication-lost-identity");
  return issues;
}

function sameScore(first: CalendarAppointment["fixture"]["result"], second: CalendarAppointment["fixture"]["result"]): boolean {
  if (!first || !second) return first === second;
  const pairs = [[first, second], [first.extraTime, second.extraTime], [first.penalties, second.penalties]] as const;
  return pairs.every(([one, other]) => one && other ? one.homeGoals === other.homeGoals && one.awayGoals === other.awayGoals
    : one === other);
}

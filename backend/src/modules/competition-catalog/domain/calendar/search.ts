import { calendarDiagnostic, civilDay, dayNumber, dependencyDistance,
  type PreparedCalendar, type PreparedFixture } from "./constraints.js";
import { calendarMatchKey, compareCalendarId, type CalendarDiagnostic } from "./model.js";

export interface ComponentSolution {
  dates: Map<string, number>;
  pending: Map<string, CalendarDiagnostic>;
  blocked?: CalendarDiagnostic;
}

interface Link {
  successor: PreparedFixture;
  prerequisite: PreparedFixture;
  days: number;
  actualOnly: boolean;
}

const stopped = Symbol("calendar-search-budget");

/** Resource books contain both sides of every dated commitment. */
export function solveCalendarComponent(data: PreparedCalendar, rows: PreparedFixture[]): ComponentSolution {
  const dates = new Map<string, number>();
  const pending = new Map<string, CalendarDiagnostic>();
  const incident = new Map<string, Link[]>();
  const prerequisites = new Map<string, Link[]>();
  const successors = new Map<string, Link[]>();
  const daysByResource = new Map<string, Map<string, number>>();
  const activeKeys = new Set(rows.map(row => row.key));
  let budget = data.input.policy.searchBudget;
  const spend = () => { if (--budget < 0) throw stopped; };

  const remember = (row: PreparedFixture, day: number) => {
    dates.set(row.key, day);
    for (const resource of row.resources) {
      const book = daysByResource.get(resource) ?? new Map();
      book.set(row.key, day);
      daysByResource.set(resource, book);
    }
  };
  const forget = (row: PreparedFixture) => {
    dates.delete(row.key);
    for (const resource of row.resources) daysByResource.get(resource)?.delete(row.key);
  };
  const causedBy = (row: PreparedFixture, day: number) => {
    const related = new Set<PreparedFixture>([row]);
    const resources = new Set<string>();
    for (const resource of row.resources) {
      const block = data.blocks.get(resource)?.find(([first, last]) => first <= day && day <= last);
      if (block) resources.add(resource);
      const gap = resource.startsWith("club:") ? data.restDays : 0;
      for (const [key, other] of daysByResource.get(resource) ?? []) {
        if (key !== row.key && Math.abs(other - day) <= gap) {
          related.add(data.byKey.get(key)!);
          resources.add(resource);
        }
      }
    }
    for (const link of incident.get(row.key) ?? []) {
      const { prerequisite, successor } = link;
      const before = prerequisite.key === row.key ? day : dates.get(prerequisite.key);
      const after = successor.key === row.key ? day : dates.get(successor.key);
      if (before !== undefined && after !== undefined && after - before < link.days) {
        related.add(prerequisite);
        related.add(successor);
        resources.add("dependency:" + prerequisite.key);
      }
    }
    return { rows: [...related], resources: [...resources] };
  };
  const diagnostic = (code: CalendarDiagnostic["code"], affected: PreparedFixture[], detail: string, resources?: string[]) =>
    calendarDiagnostic(data.input, code, affected, detail, resources);
  const stop = (block: CalendarDiagnostic): ComponentSolution => ({ dates: new Map(), pending, blocked: block });

  for (const row of rows) {
    const problem = row.diagnostics.find(issue => issue.code !== "POSTPONED" &&
      (issue.code !== "MISSING_VENUE" || row.fixed !== null));
    if (problem) return stop(problem);
    const unresolved = row.diagnostics.find(issue => issue.code === "POSTPONED" || issue.code === "MISSING_VENUE");
    if (unresolved) pending.set(row.key, unresolved);
    for (const dependency of row.fixture.dependencies ?? []) {
      const key = calendarMatchKey(dependency);
      const prerequisite = activeKeys.has(key) ? data.byKey.get(key) : undefined;
      if (!prerequisite || (dependency.required === "confirmed" && prerequisite.fixture.status !== "confirmed")) {
        pending.set(row.key, diagnostic("DEPENDENCY_PENDING", [row, ...(prerequisite ? [prerequisite] : [])],
          "prerequisite-not-ready", ["dependency:" + key]));
        if (!prerequisite) continue;
      }
      const link = { successor: row, prerequisite, days: dependencyDistance(dependency),
        actualOnly: dependency.required === "confirmed" };
      const required = prerequisites.get(row.key) ?? [];
      required.push(link);
      prerequisites.set(row.key, required);
      const dependent = successors.get(prerequisite.key) ?? [];
      dependent.push(link);
      successors.set(prerequisite.key, dependent);
      for (const ref of new Set([row.key, prerequisite.key])) {
        const links = incident.get(ref) ?? [];
        links.push(link);
        incident.set(ref, links);
      }
    }
  }
  // A topological traversal diagnoses cycles even if the fixtures cannot yet be placed.
  const inDegree = new Map(rows.map(row => [row.key, prerequisites.get(row.key)?.length ?? 0]));
  const ready = rows.filter(row => inDegree.get(row.key) === 0);
  const topological: PreparedFixture[] = [];
  while (ready.length) {
    const row = ready.pop()!;
    topological.push(row);
    for (const link of successors.get(row.key) ?? []) {
      const count = inDegree.get(link.successor.key)! - 1;
      inDegree.set(link.successor.key, count);
      if (count === 0) ready.push(link.successor);
    }
  }
  if (topological.length !== rows.length) {
    return stop(diagnostic("DEPENDENCY_CYCLE", rows.filter(row => inDegree.get(row.key)! > 0), "cycle-or-dependent"));
  }
  const propagatePending = () => {
    for (const row of topological) {
      if (pending.has(row.key)) continue;
      const link = prerequisites.get(row.key)?.find(item => pending.has(item.prerequisite.key));
      if (link) pending.set(row.key, diagnostic("DEPENDENCY_PENDING", [row, link.prerequisite],
        "prerequisite-is-pending", ["dependency:" + link.prerequisite.key]));
    }
  };
  propagatePending();
  for (const row of rows) {
    if (row.fixed === null) continue;
    if (pending.has(row.key)) return stop(pending.get(row.key)!);
    const cause = causedBy(row, row.fixed);
    const completed = row.fixture.status === "confirmed";
    if (cause.resources.length ||
        (!completed && ((row.fixture.window && (row.fixed < row.first || row.fixed > row.last)) ||
          row.fixed < dayNumber(data.input.worldDate) ||
          (row.fixture.candidateDates !== undefined && !row.fixture.candidateDates.includes(civilDay(row.fixed)))))) {
      const date = civilDay(row.fixed);
      return stop({ ...diagnostic("FIXED_CONFLICT", cause.rows, "immutable-appointment-conflict", cause.resources),
        period: { startDate: date, endDate: date } });
    }
    remember(row, row.fixed);
  }

  const eligible = rows.filter(row => row.fixed === null && !pending.has(row.key));
  const domains = new Map<string, number[]>();
  try {
    for (const row of eligible) {
      const days: number[] = [];
      const blockers = new Set<PreparedFixture>([row]);
      const resources = new Set<string>();
      const add = (day: number) => {
        spend();
        if (day < row.first || day > row.last) return;
        if (row.override?.date && day !== dayNumber(row.override.date)) return;
        const cause = causedBy(row, day);
        if (!cause.resources.length) days.push(day);
        else {
          for (const resource of cause.resources) resources.add(resource);
          for (const blocker of cause.rows) blockers.add(blocker);
        }
      };
      if (row.fixture.candidateDates) {
        for (const date of [...new Set(row.fixture.candidateDates)].sort(compareCalendarId)) add(dayNumber(date));
      } else if (row.override?.date) {
        if (Number.isFinite(dayNumber(row.override.date))) add(dayNumber(row.override.date));
      } else {
        for (let day = row.first; day <= row.last; day++) add(day);
      }
      if (!days.length) {
        pending.set(row.key, diagnostic("NO_VALID_DATE", [...blockers], "window-has-no-available-date", [...resources]));
      } else {
        days.sort((a, b) => (a === row.preferred ? -1 : b === row.preferred ? 1 : a - b));
        domains.set(row.key, days);
      }
    }
    propagatePending();
    for (const row of rows) {
      if (row.fixed !== null && pending.has(row.key)) return stop(pending.get(row.key)!);
    }
    const movable = eligible.filter(row => !pending.has(row.key));
    const predecessorsDated = () => rows.every(row => !dates.has(row.key) ||
      (prerequisites.get(row.key) ?? []).every(link => dates.has(link.prerequisite.key)));
    const undecided = new Set(movable);
    const omitted = new Set<string>();
    const ranksKnown = movable.every(row => row.priority !== undefined);

    const select = (partial: boolean) => {
      let selected: { row: PreparedFixture; options: number[] } | undefined;
      for (const row of undecided) {
        const canBePlaced = (prerequisites.get(row.key) ?? []).every(link => !omitted.has(link.prerequisite.key));
        const options = canBePlaced ? domains.get(row.key)!.filter(day => {
          spend();
          return causedBy(row, day).resources.length === 0;
        }) : [];
        if (!partial && options.length === 0) return { row, options };
        const rankOrder = ranksKnown && selected ? row.priority! - selected.row.priority! : 0;
        if (!selected || rankOrder > 0 || (rankOrder === 0 &&
          (options.length < selected.options.length ||
            (options.length === selected.options.length && compareCalendarId(row.key, selected.row.key) < 0)))) {
          selected = { row, options };
        }
      }
      return selected!;
    };
    const solveAll = (): boolean => {
      if (!undecided.size) return predecessorsDated();
      const { row, options } = select(false);
      undecided.delete(row);
      for (const day of options) {
        spend();
        remember(row, day);
        if (solveAll()) return true;
        forget(row);
      }
      undecided.add(row);
      return false;
    };
    if (solveAll()) return { dates, pending };

    if (!ranksKnown) {
      return stop(diagnostic("MISSING_PRIORITY", movable, "no-complete-calendar-and-no-priority-for-remaining-conflict",
        movable.flatMap(row => row.resources)));
    }
    const priorities = [...new Set(movable.map(row => row.priority!))].sort((a, b) => b - a);
    const rank = new Map(priorities.map((priority, index) => [priority, index]));
    const scores = priorities.map(() => 0);
    let best: { dates: Map<string, number>; scores: number[] } | undefined;
    const compare = (a: number[], b: number[]) => a.findIndex((value, index) => value !== b[index]);
    const canBeatBest = () => {
      if (!best) return true;
      const possible = [...scores];
      for (const row of undecided) possible[rank.get(row.priority!)!]++;
      const difference = compare(possible, best.scores);
      return difference !== -1 && possible[difference]! > best.scores[difference]!;
    };
    const solvePartial = () => {
      if (!canBeatBest()) return;
      if (!undecided.size) {
        if (predecessorsDated()) best = { dates: new Map(dates), scores: [...scores] };
        return;
      }
      const { row, options } = select(true);
      const index = rank.get(row.priority!)!;
      undecided.delete(row);
      for (const day of options) {
        spend();
        remember(row, day);
        scores[index]++;
        solvePartial();
        scores[index]--;
        forget(row);
      }
      spend();
      omitted.add(row.key);
      solvePartial();
      omitted.delete(row.key);
      undecided.add(row);
    };
    solvePartial();
    if (!best) return stop(diagnostic("NO_VALID_DATE", rows, "no-consistent-component"));
    for (const row of movable) {
      const date = best.dates.get(row.key);
      if (date !== undefined) remember(row, date);
    }
    for (const row of movable) {
      if (dates.has(row.key)) continue;
      const blockers = (domains.get(row.key) ?? []).map(day => causedBy(row, day));
      const dependency = prerequisites.get(row.key)?.find(link => !dates.has(link.prerequisite.key));
      if (dependency) pending.set(row.key, diagnostic("DEPENDENCY_PENDING", [row, dependency.prerequisite],
        "prerequisite-could-not-be-scheduled", ["dependency:" + dependency.prerequisite.key]));
      else pending.set(row.key, diagnostic("PRIORITY_CONFLICT", [row, ...blockers.flatMap(block => block.rows)],
        "complete-calendar-impossible-priority-applied", blockers.flatMap(block => block.resources)));
    }
    return { dates, pending };
  } catch (error) {
    if (error !== stopped) throw error;
    return stop(diagnostic("SEARCH_BUDGET", rows, "search-interrupted-before-proof"));
  }
}

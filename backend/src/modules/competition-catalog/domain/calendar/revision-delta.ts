import { calendarMatchKey, compareCalendarId, type CalendarPlan } from "./model.js";

export function calendarCanonical(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => compareCalendarId(a, b))) : item);
}

interface ArrayDelta<T> {
  remove: string[];
  restore: { index: number; value: T }[];
  /** Stored only when the unchanged rows themselves changed relative order. */
  order?: string[];
}
type Collection = "scheduled" | "pending" | "waitingPhases" | "diagnostics";
type Metadata = Omit<CalendarPlan, Collection>;
export type CalendarReverseDelta = {
  metadata?: Partial<Metadata>;
} & { [K in Collection]?: ArrayDelta<CalendarPlan[K][number]> };

function reverseDelta<T>(previous: readonly T[], next: readonly T[], key: (value: T) => string): ArrayDelta<T> | undefined {
  const old = new Map(previous.map(item => [key(item), calendarCanonical(item)]));
  const newer = new Map(next.map(item => [key(item), calendarCanonical(item)]));
  const remove = next.filter(item => old.get(key(item)) !== newer.get(key(item))).map(key);
  const restore = previous.flatMap((value, index) => old.get(key(value)) !== newer.get(key(value)) ? [{ index, value }] : []);
  const oldKept = previous.map(key).filter(id => old.get(id) === newer.get(id));
  const nextKept = next.map(key).filter(id => old.get(id) === newer.get(id));
  const sameOrder = oldKept.every((id, index) => nextKept[index] === id);
  if (!remove.length && !restore.length && sameOrder) return undefined;
  return { remove, restore, ...(sameOrder ? {} : { order: previous.map(key) }) };
}

const appointment = (row: CalendarPlan["scheduled"][number]) => calendarMatchKey(row.fixture);
const pending = (row: CalendarPlan["pending"][number]) => calendarMatchKey(row.fixture);
const phase = (row: CalendarPlan["waitingPhases"][number]) => JSON.stringify([row.editionId, row.phaseId]);

export function previousCalendarPlanDelta(previous: CalendarPlan, next: CalendarPlan): CalendarReverseDelta {
  const metadata: Partial<Metadata> = {};
  if (previous.worldDate !== next.worldDate) metadata.worldDate = previous.worldDate;
  if (previous.catalogVersion !== next.catalogVersion) metadata.catalogVersion = previous.catalogVersion;
  if (previous.policyVersion !== next.policyVersion) metadata.policyVersion = previous.policyVersion;
  if (previous.policySource !== next.policySource) metadata.policySource = previous.policySource;
  if (previous.publishable !== next.publishable) metadata.publishable = previous.publishable;
  return {
    ...(Object.keys(metadata).length ? { metadata } : {}),
    scheduled: reverseDelta(previous.scheduled, next.scheduled, appointment),
    pending: reverseDelta(previous.pending, next.pending, pending),
    waitingPhases: reverseDelta(previous.waitingPhases, next.waitingPhases, phase),
    diagnostics: reverseDelta(previous.diagnostics, next.diagnostics, calendarCanonical)
  };
}

function undoArray<T>(items: T[], delta: ArrayDelta<T> | undefined, key: (value: T) => string): T[] {
  if (!delta) return items;
  const removed = new Set(delta.remove);
  const restored = items.filter(item => !removed.delete(key(item)));
  if (removed.size) throw new Error("CALENDAR_CORRUPT_DELTA");
  for (const { index, value } of delta.restore) {
    if (!Number.isSafeInteger(index) || index < 0 || index > restored.length) throw new Error("CALENDAR_CORRUPT_DELTA");
    restored.splice(index, 0, value);
  }
  const byKey = new Map(restored.map(value => [key(value), value]));
  if (byKey.size !== restored.length) throw new Error("CALENDAR_CORRUPT_DELTA");
  if (!delta.order) return restored;
  if (new Set(delta.order).size !== restored.length || delta.order.length !== restored.length) throw new Error("CALENDAR_CORRUPT_DELTA");
  return delta.order.map(id => {
    const value = byKey.get(id);
    if (!value) throw new Error("CALENDAR_CORRUPT_DELTA");
    return value;
  });
}

export function undoCalendarPlanDelta(next: CalendarPlan, delta: CalendarReverseDelta): CalendarPlan {
  if (Object.hasOwn(delta.metadata ?? {}, "scope")) throw new Error("CALENDAR_CORRUPT_DELTA");
  return {
    ...next, ...delta.metadata,
    scheduled: undoArray(next.scheduled, delta.scheduled, appointment),
    pending: undoArray(next.pending, delta.pending, pending),
    waitingPhases: undoArray(next.waitingPhases, delta.waitingPhases, phase),
    diagnostics: undoArray(next.diagnostics, delta.diagnostics, calendarCanonical)
  };
}

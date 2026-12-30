import { positions } from "../../tactics/domain/lineup.js";
/** Condition and recovery units are integer basis points; load is weighted minutes. */
export interface PlayerInjury {
  injuryId: string;
  startedOn: string;
  diagnosis: "muscle_strain" | "joint_sprain" | "contusion";
  severity: "minor" | "moderate" | "severe";
  forecastReturnOn: string;
  recoveryUnitsRemaining: number;
  lastProgressOn: string;
}
export interface HealthState {
  schemaVersion: 1;
  personId: string;
  conditionBps: number;
  assessedOn: string;
  loadBuckets: readonly { date: string; load: number }[];
  injury: PlayerInjury | null;
  revision: number;
}
/** A staff assignment is effective only during its interval, never retroactively. */
export interface PhysiotherapyInterval { from: string; until: string; qualityBps: number }
export class PlayerHealthError extends Error {
  constructor(readonly code: string) { super(code); }
}
// Date ordinals are immutable mathematical values, independent of health, person, save or wall clock.
// FIFO bounds retained valid ISO strings; invalid inputs never enter the cache.
const dayNumberCache = new Map<string, number>();
const DAY_NUMBER_CACHE_LIMIT = 512;
export function dayNumber(date: string): number {
  const cached = typeof date === "string" ? dayNumberCache.get(date) : undefined;
  if (cached !== undefined) return cached;
  const time = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) throw new PlayerHealthError("health_date_invalid");
  const ordinal = time / 86400000;
  if (dayNumberCache.size === DAY_NUMBER_CACHE_LIMIT) dayNumberCache.delete(dayNumberCache.keys().next().value!);
  dayNumberCache.set(date, ordinal);
  return ordinal;
}
export function addHealthDays(date: string, days: number): string {
  return new Date((dayNumber(date) + days) * 86400000).toISOString().slice(0, 10);
}
const integer = (value: number, max: number) => Number.isSafeInteger(value) && value >= 0 && value <= max;
export function validateHealth(state: HealthState): void {
  if (!state || state.schemaVersion !== 1 || typeof state.personId !== "string" || !state.personId.trim() || !integer(state.conditionBps, 10000) ||
      !integer(state.revision, 2147483647) || !Array.isArray(state.loadBuckets)) throw new PlayerHealthError("health_state_invalid");
  dayNumber(state.assessedOn);
  const dates = new Set<string>();
  for (const bucket of state.loadBuckets) {
    dayNumber(bucket.date);
    if (dates.has(bucket.date) || bucket.date > state.assessedOn || !integer(bucket.load, 100000)) throw new PlayerHealthError("health_load_invalid");
    dates.add(bucket.date);
  }
  if (state.injury !== null) {
    const i = state.injury;
    if (!i || typeof i.injuryId !== "string" || !i.injuryId.trim() ||
        !["muscle_strain", "joint_sprain", "contusion"].includes(i.diagnosis) ||
        !["minor", "moderate", "severe"].includes(i.severity) || !integer(i.recoveryUnitsRemaining, 3650000) ||
        i.recoveryUnitsRemaining === 0) throw new PlayerHealthError("health_injury_invalid");
    dayNumber(i.startedOn); dayNumber(i.forecastReturnOn); dayNumber(i.lastProgressOn);
    if (i.startedOn > i.lastProgressOn || i.lastProgressOn !== state.assessedOn || i.forecastReturnOn < i.startedOn) throw new PlayerHealthError("health_injury_dates_invalid");
  }
}
export function initialHealth(personId: string, date: string): HealthState {
  const state: HealthState = { schemaVersion: 1, personId, conditionBps: 10000, assessedOn: date, loadBuckets: [], injury: null, revision: 0 };
  validateHealth(state);
  return state;
}
/** Pure projection: reading never persists or re-rolls recovery. Empty staff means neutral recovery. */
export function recoverHealth(state: HealthState, on: string, staff: readonly PhysiotherapyInterval[] = []): HealthState {
  validateHealth(state);
  const start = dayNumber(state.assessedOn), end = dayNumber(on);
  if (end < start) throw new PlayerHealthError("health_retroactive_date");
  const intervals = staff.map(interval => {
    const from = dayNumber(interval.from), until = dayNumber(interval.until);
    if (until <= from || !integer(interval.qualityBps, 10000)) throw new PlayerHealthError("health_physiotherapy_invalid");
    return { ...interval, fromDay: from, untilDay: until };
  }).sort((a, b) => a.fromDay - b.fromDay);
  for (let i = 1; i < intervals.length; i++) if (intervals[i]!.fromDay < intervals[i - 1]!.untilDay) throw new PlayerHealthError("health_physiotherapy_overlap");
  let bonus = 0;
  for (const interval of intervals) bonus += Math.max(0, Math.min(end, interval.untilDay) - Math.max(start, interval.fromDay)) * Math.floor(interval.qualityBps / 20);
  const days = end - start;
  const remaining = state.injury ? state.injury.recoveryUnitsRemaining - days * 1000 - bonus : 0;
  return { ...state, assessedOn: on, conditionBps: Math.min(10000, state.conditionBps + days * 1150 + bonus),
    loadBuckets: state.loadBuckets.filter(bucket => end - dayNumber(bucket.date) < 7).map(bucket => ({ ...bucket })),
    injury: state.injury && remaining > 0 ? { ...state.injury, recoveryUnitsRemaining: remaining, lastProgressOn: on } : null };
}
export interface PhysicalExposure { minutes: number; endurance: number; intensityBps: number; position: string }
export function exposureLoad(exposure: PhysicalExposure): number {
  if (!integer(exposure.minutes, 120) || !integer(exposure.intensityBps, 15000) || !integer(exposure.endurance, 100) ||
      !(positions as readonly string[]).includes(exposure.position)) throw new PlayerHealthError("health_exposure_invalid");
  return Math.round(exposure.minutes * exposure.intensityBps / 10000 * (1.2 - exposure.endurance / 250) * (exposure.position === "GK" ? 0.58 : 1));
}
export function applyHealthExposure(state: HealthState, date: string, exposure: PhysicalExposure, injury?: PlayerInjury): HealthState {
  const current = recoverHealth(state, date);
  const load = exposureLoad(exposure);
  if (current.injury && exposure.minutes > 0) throw new PlayerHealthError("health_injured_participant");
  const buckets = current.loadBuckets.map(bucket => ({ ...bucket }));
  const bucket = buckets.find(bucket => bucket.date === date);
  if (load) { if (bucket) bucket.load += load; else buckets.push({ date, load }); }
  const result = { ...current, conditionBps: Math.max(0, current.conditionBps - load * 25), loadBuckets: buckets,
    injury: injury ?? current.injury, revision: state.revision + 1 };
  validateHealth(result);
  return result;
}
export function recentLoad(state: HealthState): number { return state.loadBuckets.reduce((sum, bucket) => sum + bucket.load, 0); }

import { initialHealth, PlayerHealthError, recoverHealth, type HealthState } from "./model.js";

function object(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (value === null) throw new PlayerHealthError("health_legacy_state_unknown");
  if (typeof value !== "object" || Array.isArray(value)) throw new PlayerHealthError("health_legacy_state_invalid");
  return value as Record<string, unknown>;
}
/** Missing legacy condition has neutral baseline. Explicit null is unknown and cannot freeze a new match. */
export function legacyHealth(personId: string, initialState: unknown, on: string): HealthState {
  const raw = object(initialState);
  const condition = raw.condicao_fisica;
  const state = initialHealth(personId, on);
  if (Object.hasOwn(raw, "condicao_fisica")) {
    if (condition === null) throw new PlayerHealthError("health_condition_unknown");
    if (typeof condition !== "number" || !Number.isFinite(condition) || condition < 0 || condition > 100) throw new PlayerHealthError("health_legacy_condition_invalid");
    state.conditionBps = Math.round(condition * 100);
  }
  if (raw.lesionado === null) throw new PlayerHealthError("health_injury_unknown");
  if (raw.lesionado !== undefined && typeof raw.lesionado !== "boolean") throw new PlayerHealthError("health_legacy_injury_invalid");
  return state;
}
/** Canonical recovery may clear its own injury, never an unrelated legacy injury or forecast. */
export function projectPhysicalState(initialState: unknown, health: HealthState | undefined, on: string): Record<string, unknown> {
  const raw = object(initialState);
  if (!health) return { ...raw };
  const effective = recoverHealth(health, on);
  return { ...raw, health: effective, condicao_fisica: effective.conditionBps / 100,
    legacyLesionado: raw.lesionado === true,
    lesionado: raw.lesionado === null ? null : raw.lesionado === true || effective.injury !== null,
    ...(effective.injury && { injuryUntil: effective.injury.forecastReturnOn }) };
}

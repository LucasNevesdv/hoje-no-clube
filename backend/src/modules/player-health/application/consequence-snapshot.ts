import type { WorldMatchPreparationData } from "../../world-initialization/application/world-state-reader.js";
import { calendarCanonical } from "../../competition-catalog/domain/calendar/revision-delta.js";
import { validateDiscipline, type DisciplineState } from "../../discipline/domain/model.js";
import { legacyHealth } from "../domain/legacy-health.js";
import { recoverHealth, validateHealth, type HealthState } from "../domain/model.js";
import type { PlayerConsequenceMembership, PlayerConsequenceRead, PlayerConsequenceSnapshot } from "./player-consequences.js";

export class ConsequenceSnapshotError extends Error {
  constructor(readonly code: string) { super(code); }
}
export interface ConsequenceLegacyPlayer { readonly occurrenceId: string; readonly initialState: unknown }
const rawState = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const disciplineKey = (state: DisciplineState) => JSON.stringify([state.competitionId, state.editionId, state.occurrenceId]);

/** Persisted canonical health stays raw so dated staff recovery can still consume the original interval. */
export function readConsequenceHealth(personId: string, initialState: unknown, canonical: unknown, originDate: string, on: string): HealthState | undefined {
  if (canonical !== undefined && canonical !== null) {
    validateHealth(canonical as HealthState);
    if ((canonical as HealthState).personId !== personId) throw new ConsequenceSnapshotError("player_effects_health_identity_invalid");
    return canonical as HealthState;
  }
  const raw = rawState(initialState);
  if (initialState === null || raw.condicao_fisica === null || raw.lesionado === null) return undefined;
  return recoverHealth(legacyHealth(personId, initialState, originDate), on);
}

/** The same authoritative persisted-state precedence and legacy validation for both SQL and prepared rosters. */
export function mergeConsequenceDiscipline(players: readonly ConsequenceLegacyPlayer[], canonical: readonly DisciplineState[], originDate: string,
  request: Pick<PlayerConsequenceRead, "competitionId" | "editionId"> = {}): DisciplineState[] {
  const matches = (state: { competitionId?: unknown; editionId?: unknown }) =>
    (request.competitionId === undefined || state.competitionId === request.competitionId) && (request.editionId === undefined || state.editionId === request.editionId);
  const states: DisciplineState[] = [];
  const known = new Set<string>();
  for (const state of canonical) {
    validateDiscipline(state);
    if (!matches(state)) continue;
    const key = disciplineKey(state);
    if (!known.has(key)) { states.push(state); known.add(key); }
  }
  for (const player of players) {
    const suspensions = rawState(player.initialState).suspensions;
    if (suspensions === undefined) continue;
    if (!Array.isArray(suspensions)) throw new ConsequenceSnapshotError("player_effects_legacy_discipline_invalid");
    for (const item of suspensions) {
      if (!item || typeof item !== "object") throw new ConsequenceSnapshotError("player_effects_legacy_discipline_invalid");
      const suspension = item as Record<string, unknown>;
      if (!matches(suspension)) continue;
      const state: DisciplineState = { schemaVersion: 1, occurrenceId: player.occurrenceId,
        competitionId: suspension.competitionId as string, editionId: suspension.editionId as string,
        yellowBalance: 0, remainingMatches: suspension.remainingMatches as number,
        effectiveFrom: typeof suspension.effectiveFrom === "string" ? suspension.effectiveFrom : originDate, revision: 0 };
      try { validateDiscipline(state); } catch { throw new ConsequenceSnapshotError("player_effects_legacy_discipline_invalid"); }
      const key = disciplineKey(state);
      if (!known.has(key)) { known.add(key); states.push(state); }
    }
  }
  return states;
}

/** Complete preparation roster only, including reserves and unavailable players. Never a filtered MatchInput.
 * Canonical health remains unprojected: callers use the existing PhysiotherapyPort preparation before exposure.
 * This is a pre-calculation snapshot; applyMany still rereads and validates the destination under its save lock.
 */
export function fromPreparedRoster(roster: WorldMatchPreparationData): PlayerConsequenceSnapshot {
  if (!roster.consequenceSourceMap) throw new ConsequenceSnapshotError("player_effects_preparation_source_missing");
  const health = new Map<string, HealthState>();
  const memberships = new Map<string, PlayerConsequenceMembership>();
  const legacy: ConsequenceLegacyPlayer[] = [], canonical: DisciplineState[] = [];
  const seenPeople = new Map<string, string>();
  for (const [clubId, club] of roster.clubs) for (const player of club.players) {
    const source = roster.consequenceSourceMap.get(player.occurrenceId);
    if (!source || player.clubId !== clubId || memberships.has(player.occurrenceId)) throw new ConsequenceSnapshotError("player_effects_preparation_membership_invalid");
    const state = readConsequenceHealth(player.personId, source.initialState, source.health, roster.origin?.date ?? roster.worldDate, roster.worldDate);
    const identityHealth = calendarCanonical(state ?? null);
    if (seenPeople.has(player.personId) && seenPeople.get(player.personId) !== identityHealth) throw new ConsequenceSnapshotError("player_effects_duplicate_person_state_conflict");
    seenPeople.set(player.personId, identityHealth);
    if (state) health.set(player.personId, state);
    memberships.set(player.occurrenceId, { personId: player.personId, clubId: player.clubId, initialState: source.initialState,
      contractData: player.contractData, contract: player.contract });
    legacy.push({ occurrenceId: player.occurrenceId, initialState: source.initialState });
    for (const value of source.discipline) {
      const discipline = value as DisciplineState;
      validateDiscipline(discipline);
      if (discipline.occurrenceId !== player.occurrenceId) throw new ConsequenceSnapshotError("player_effects_discipline_identity_invalid");
      canonical.push(discipline);
    }
  }
  if (roster.consequenceSourceMap.size !== memberships.size) throw new ConsequenceSnapshotError("player_effects_preparation_membership_invalid");
  return { health, memberships, origin: roster.origin,
    discipline: mergeConsequenceDiscipline(legacy, canonical, roster.origin?.date ?? roster.worldDate) };
}

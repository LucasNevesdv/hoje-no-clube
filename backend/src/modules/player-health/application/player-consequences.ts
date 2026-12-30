import type { SaveContext } from "../../save-context/domain/model.js";
import type { DisciplineSnapshot } from "../../discipline/application/ports.js";
import { beginDisciplineEdition, foldDisciplineMatch, type DisciplineCard, type DisciplineState } from "../../discipline/domain/model.js";
import type { MatchAggregateCard, MatchFixture, MatchPhysicalEffect } from "../../match-simulation/domain/model.js";
import { applyHealthExposure, recoverHealth, type HealthState, type PhysiotherapyInterval } from "../domain/model.js";
import { hasInvalidExplicitContractDates, resolveContractDates, type CareerOrigin } from "../../tactics/domain/contract-dates.js";

export interface PlayerConsequenceMembership {
  readonly personId: string;
  readonly clubId: string | null;
  readonly initialState: unknown;
  readonly contractData: unknown;
  readonly contract: { yearsRemaining: number; assignmentKind: string } | null;
}
/** Uses the same inclusive start/exclusive end and immutable origin as lineup eligibility. */
export function membershipActiveOn(member: PlayerConsequenceMembership, on: string, origin: CareerOrigin | null): boolean {
  if (member.clubId === null || member.contract === null) return false;
  const dates = resolveContractDates(member.contractData, member.contract, origin);
  if (hasInvalidExplicitContractDates(member.contractData) || dates.startsOn === null || dates.endsOn === null) throw new Error("player_effects_contract_unknown");
  return dates.startsOn <= on && on < dates.endsOn;
}

export interface PlayerConsequenceSnapshot extends DisciplineSnapshot {
  readonly health: ReadonlyMap<string, HealthState>;
  readonly memberships: ReadonlyMap<string, PlayerConsequenceMembership>;
  readonly origin: CareerOrigin | null;
}
export interface PlayerConsequenceRead {
  readonly personIds: readonly string[];
  readonly occurrenceIds?: readonly string[];
  readonly clubIds?: readonly string[];
  readonly competitionId?: string;
  readonly editionId?: string;
}
export interface PlayerConsequenceBatch {
  readonly commandId: string;
  readonly idempotencyKey: string;
  readonly expectedSaveRevision: bigint;
  readonly attemptId: string;
  readonly engineVersion: number;
  readonly parametersVersion: number;
  readonly fixture: MatchFixture;
  readonly health: readonly { expectedRevision: number; state: HealthState }[];
  readonly discipline: readonly { expectedRevision: number; state: DisciplineState }[];
}
export interface PlayerConsequenceMany {
  readonly commandId: string;
  readonly idempotencyKey: string;
  readonly expectedSaveRevision: bigint;
  readonly matches: readonly Omit<PlayerConsequenceBatch, "commandId" | "idempotencyKey" | "expectedSaveRevision">[];
}
/** Caller owns the transaction: applyBatch must not commit independently of TASK032's other effects. */
export interface PlayerConsequenceStore {
  readMany(scope: SaveContext, request: PlayerConsequenceRead): Promise<PlayerConsequenceSnapshot>;
  applyBatch(scope: SaveContext, batch: PlayerConsequenceBatch): Promise<{ revision: bigint; replayed: boolean }>;
  applyMany(scope: SaveContext, batch: PlayerConsequenceMany): Promise<{ revision: bigint; replayed: boolean }>;
}
/** A future staff repository supplies dated effective assignments; no assignment is explicitly neutral. */
export interface PhysiotherapyPort {
  readIntervals(scope: SaveContext, personIds: readonly string[], from: string, until: string): Promise<ReadonlyMap<string, readonly PhysiotherapyInterval[]>>;
}
export const noPhysiotherapy: PhysiotherapyPort = { async readIntervals() { return new Map(); } };

/** The staff port is consumed before exposure so its dated recovery is not lost to a neutral projection. */
export async function preparePlayerConsequences(store: PlayerConsequenceStore, physiotherapy: PhysiotherapyPort, scope: SaveContext,
  fixture: MatchFixture, effects: readonly MatchPhysicalEffect[], cards: readonly MatchAggregateCard[], played: boolean) {
  const snapshot = await store.readMany(scope, { personIds: effects.map(effect => effect.personId),
    clubIds: [fixture.homeClubId, fixture.awayClubId], competitionId: fixture.competitionId, editionId: fixture.editionId });
  let from = fixture.date;
  for (const state of snapshot.health.values()) if (state.assessedOn < from) from = state.assessedOn;
  const intervals = await physiotherapy.readIntervals(scope, [...snapshot.health.keys()], from, fixture.date);
  const health = new Map([...snapshot.health].map(([personId, state]) => [personId, recoverHealth(state, fixture.date, intervals.get(personId) ?? [])]));
  return buildPlayerConsequences({ ...snapshot, health }, fixture, effects, cards, played);
}

/** Sparse domain changes. Suspensions already present are served independently of the match roster. */
export function buildPlayerConsequences(snapshot: PlayerConsequenceSnapshot, fixture: MatchFixture,
  effects: readonly MatchPhysicalEffect[], cards: readonly MatchAggregateCard[], played: boolean): Pick<PlayerConsequenceBatch, "health" | "discipline"> {
  if (!played && (effects.length || cards.length)) throw new Error("player_effects_unplayed_match");
  if (!played) return { health: [], discipline: [] };
  const seenPeople = new Set<string>();
  const clubs = new Set([fixture.homeClubId, fixture.awayClubId]);
  const health: PlayerConsequenceBatch["health"][number][] = [];
  for (const effect of effects) {
    const member = snapshot.memberships.get(effect.occurrenceId);
    if (!member || member.personId !== effect.personId || member.clubId === null || !clubs.has(member.clubId)) throw new Error("player_effects_membership_invalid");
    if (!membershipActiveOn(member, fixture.date, snapshot.origin)) throw new Error("player_effects_contract_inactive");
    if (typeof member.initialState === "object" && member.initialState !== null && "lesionado" in member.initialState && member.initialState.lesionado === true && effect.participationSeconds > 0) throw new Error("player_effects_legacy_injured_participant");
    if (seenPeople.has(effect.personId)) throw new Error("player_effects_duplicate_person");
    seenPeople.add(effect.personId);
    if (effect.minutes === 0 && effect.injury === undefined) continue;
    const before = snapshot.health.get(effect.personId);
    if (!before) throw new Error("player_effects_effective_health_missing");
    health.push({ expectedRevision: before.revision,
      state: applyHealthExposure(before, fixture.date, effect.exposure, effect.injury) });
  }
  const byPlayer = new Map<string, DisciplineCard[]>();
  for (const card of cards) {
    const list = byPlayer.get(card.playerId) ?? [];
    list.push(card.card);
    byPlayer.set(card.playerId, list);
  }
  const existing = snapshot.discipline.filter(state => {
    const member = snapshot.memberships.get(state.occurrenceId);
    return state.competitionId === fixture.competitionId && state.editionId === fixture.editionId && member?.clubId !== null && clubs.has(member?.clubId ?? "") &&
      membershipActiveOn(member!, fixture.date, snapshot.origin);
  });
  const existingByOccurrence = new Map(existing.map(state => [state.occurrenceId, state]));
  const affected = new Set([...byPlayer.keys(), ...existing.filter(state => state.remainingMatches > 0 && state.effectiveFrom <= fixture.date).map(state => state.occurrenceId)]);
  const discipline = [...affected].map(occurrenceId => {
    const member = snapshot.memberships.get(occurrenceId);
    if (!member || member.clubId === null || !clubs.has(member.clubId)) throw new Error("player_effects_membership_invalid");
    if (!membershipActiveOn(member, fixture.date, snapshot.origin)) throw new Error("player_effects_contract_inactive");
    const before = existingByOccurrence.get(occurrenceId) ?? beginDisciplineEdition(occurrenceId, fixture.competitionId, fixture.editionId, fixture.date);
    return { expectedRevision: before.revision, state: foldDisciplineMatch(before, byPlayer.get(occurrenceId) ?? [], fixture.date, true) };
  });
  return { health, discipline };
}

export interface PlayerConsequenceRequest {
  readonly fixture: MatchFixture;
  readonly effects: readonly MatchPhysicalEffect[];
  readonly cards: readonly MatchAggregateCard[];
  readonly played: boolean;
}

/** Local batch fold. No partially advanced state or mutable index escapes on success or failure. */
export function buildManyPlayerConsequences(snapshot: PlayerConsequenceSnapshot, requests: readonly PlayerConsequenceRequest[]):
  readonly Pick<PlayerConsequenceBatch, "health" | "discipline">[] {
  const health = new Map(snapshot.health);
  type Entry = { state: DisciplineState; ordinal: number };
  const states = new Map<string, Entry>();
  const buckets = new Map<string, Map<string, Entry>>();
  const stateKey = (s: DisciplineState) => JSON.stringify([s.competitionId, s.editionId, s.occurrenceId]);
  const bucketKey = (club: string, competition: string, edition: string) => JSON.stringify([club, competition, edition]);
  function update(state: DisciplineState): void {
    const key = stateKey(state);
    let entry = states.get(key);
    if (entry) entry.state = state;
    else { entry = { state, ordinal: states.size }; states.set(key, entry); }
    const club = snapshot.memberships.get(state.occurrenceId)?.clubId;
    if (club === undefined || club === null) return;
    const bucket = bucketKey(club, state.competitionId, state.editionId);
    let entries = buckets.get(bucket);
    if (!entries) { entries = new Map(); buckets.set(bucket, entries); }
    entries.set(key, entry);
  }
  for (const state of snapshot.discipline) update(state);
  function candidates(fixture: MatchFixture): DisciplineState[] {
    const leftKey = bucketKey(fixture.homeClubId, fixture.competitionId, fixture.editionId);
    const rightKey = bucketKey(fixture.awayClubId, fixture.competitionId, fixture.editionId);
    const left = (buckets.get(leftKey)?.values() ?? [][Symbol.iterator]());
    if (leftKey === rightKey) return [...left].map(entry => entry.state);
    const right = (buckets.get(rightKey)?.values() ?? [][Symbol.iterator]());
    const result: DisciplineState[] = [];
    let a = left.next(), b = right.next();
    // Each bucket retains first-insertion order, which is also its global ordinal order.
    while (!a.done || !b.done) {
      if (b.done || !a.done && a.value.ordinal < b.value.ordinal) { result.push(a.value!.state); a = left.next(); }
      else { result.push(b.value.state); b = right.next(); }
    }
    return result;
  }
  const changes: Pick<PlayerConsequenceBatch, "health" | "discipline">[] = [];
  for (const request of requests) {
    const effect = buildPlayerConsequences({ ...snapshot, health, discipline: candidates(request.fixture) },
      request.fixture, request.effects, request.cards, request.played);
    // Publish to the local fold only after the entire fixture has passed its domain rules.
    for (const change of effect.health) health.set(change.state.personId, change.state);
    for (const change of effect.discipline) update(change.state);
    changes.push(effect);
  }
  return changes;
}

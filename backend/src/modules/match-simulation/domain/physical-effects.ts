import { exposureLoad, initialHealth, validateHealth } from "../../player-health/domain/model.js";
import type { MatchEvent, MatchInput, MatchPhysicalEffect } from "./model.js";
import { isRecord, malformedTimeline } from "./timeline-integrity.js";
import { tempos } from "./parameters.js";

/** Validates compact physical facts against their chronology, rather than trusting JSON casts. */
export function checkPhysicalEffects(value: unknown, events: readonly MatchEvent[], finalMinute: number, input?: MatchInput): readonly MatchPhysicalEffect[] {
  if (!Array.isArray(value) || value.length < 14) malformedTimeline();
  const started = new Map<string, number>();
  const duration = new Map<string, number>();
  const seconds = new Map<string, number>();
  const removed = new Map<string, number>();
  const injuries = new Map(events.flatMap(event => event.type === "injury" ? [[event.playerId, event.injury] as const] : []));
  if (input) for (const side of ["home", "away"] as const) for (const slot of input[side].starters) started.set(slot.occurrenceId!, 0);
  for (const event of events) {
    if (event.type === "field_change") {
      duration.set(event.outOccurrenceId, event.minute - 1 - (started.get(event.outOccurrenceId) ?? 0));
      seconds.set(event.outOccurrenceId, duration.get(event.outOccurrenceId)! * 60);
      removed.set(event.outOccurrenceId, event.minute);
      started.delete(event.outOccurrenceId);
      if (event.inOccurrenceId) started.set(event.inOccurrenceId, event.minute - 1);
    } else if (event.type === "player_removed") {
      duration.set(event.playerId, event.minute - 1 - (started.get(event.playerId) ?? 0));
      seconds.set(event.playerId, duration.get(event.playerId)! * 60 + event.second);
      removed.set(event.playerId, event.minute);
      started.delete(event.playerId);
    }
  }
  for (const [id, on] of started) { duration.set(id, finalMinute - on); seconds.set(id, (finalMinute - on) * 60); }
  const seen = new Set<string>();
  for (const effect of value) {
    if (!isRecord(effect) || typeof effect.occurrenceId !== "string" || !effect.occurrenceId.trim() ||
        typeof effect.personId !== "string" || !effect.personId.trim() || seen.has(effect.occurrenceId) ||
        (effect.side !== "home" && effect.side !== "away") || !Number.isSafeInteger(effect.minutes) ||
        Number(effect.minutes) < 0 || Number(effect.minutes) > finalMinute ||
        !Number.isSafeInteger(effect.participationSeconds) || Number(effect.participationSeconds) < 0 || Number(effect.participationSeconds) > finalMinute * 60 ||
        Math.floor(Number(effect.participationSeconds) / 60) !== effect.minutes ||
        !isRecord(effect.exposure) || effect.exposure.minutes !== effect.minutes) malformedTimeline();
    seen.add(effect.occurrenceId);
    try { exposureLoad(effect.exposure as unknown as MatchPhysicalEffect["exposure"]); } catch { malformedTimeline(); }
    const injury = injuries.get(effect.occurrenceId);
    if (JSON.stringify(injury) !== JSON.stringify(effect.injury)) malformedTimeline();
    if (injury) {
      try { validateHealth({ ...initialHealth(effect.personId, injury.startedOn), injury }); } catch { malformedTimeline(); }
    }
    if (input) {
      const player = input[effect.side].players.find(player => player.occurrenceId === effect.occurrenceId);
      if (!player || effect.personId !== (player.personId ?? player.occurrenceId) || effect.minutes !== (duration.get(effect.occurrenceId) ?? 0) || effect.participationSeconds !== (seconds.get(effect.occurrenceId) ?? 0)) malformedTimeline();
      if (effect.exposure.endurance !== Math.round(player.attributes.folego ?? player.attributes.stamina ?? 65) ||
          effect.exposure.intensityBps !== Math.round(10000 + tempos[input[effect.side].tactic.tempo] * 2500) ||
          effect.exposure.position !== player.primaryPosition) malformedTimeline();
    } else if (removed.has(effect.occurrenceId) && Number(effect.minutes) > removed.get(effect.occurrenceId)!) malformedTimeline();
  }
  for (const id of injuries.keys()) if (!seen.has(id)) malformedTimeline();
  if (input) {
    const expected = new Set([...seconds].filter(([, value]) => value > 0).map(([id]) => id));
    for (const id of injuries.keys()) expected.add(id);
    if (seen.size !== expected.size || [...expected].some(id => !seen.has(id))) malformedTimeline();
  }
  return value as MatchPhysicalEffect[];
}

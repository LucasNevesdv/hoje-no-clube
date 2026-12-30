import { addHealthDays, recentLoad, type PlayerInjury } from "../../player-health/domain/model.js";
import { MatchSimulationError, type EventDetail, type MatchInput, type MatchPhysicalEffect, type MatchPlayer, type Side } from "./model.js";
import { tempos } from "./parameters.js";
import { draw, type MatchRandom } from "./random.js";

/** Mutable only inside one isolated match; the accumulator is shared by both output modes. */
export function physicalMatch(input: MatchInput, random: MatchRandom,
  emit: (event: EventDetail, second: number) => number,
  remove: (side: Side, id: string, second: number) => void) {
  const minutes = new Map<string, number>();
  const enteredAt = new Map<string, number>();
  const left = new Set<string>();
  const starters = new Set([...input.home.starters, ...input.away.starters].map(slot => slot.occurrenceId!));
  const secondsPlayed = new Map<string, number>();
  let finalMinute = 0;
  const injuries = new Map<string, PlayerInjury>();
  const yellows = new Map<string, number>();
  const endurance = (player: MatchPlayer) => Math.round(player.attributes.folego ?? player.attributes.stamina ?? 65);
  const players = { home: new Map(input.home.players.map(player => [player.occurrenceId, player])), away: new Map(input.away.players.map(player => [player.occurrenceId, player])) };
  const exposureData = new Map([...players.home.values(), ...players.away.values()].map(player => [player.occurrenceId,
    { endurance: endurance(player), load: player.health ? recentLoad(player.health) : 0 }]));
  function change(out: string, incoming: string | undefined, minute: number) {
    minutes.set(out, minute - 1 - (enteredAt.get(out) ?? 0));
    secondsPlayed.set(out, minutes.get(out)! * 60);
    left.add(out);
    if (incoming !== undefined) enteredAt.set(incoming, minute - 1);
  }
  function tick(minute: number, fields: Readonly<Record<Side, ReadonlyMap<string, unknown>>>) {
    finalMinute = minute;
    for (const side of ["home", "away"] as const) {
      // One exposure opportunity per team-minute. No post-match injury lottery.
      if (draw(random) >= 0.0065) continue;
      const ids = [...fields[side].keys()];
      const id = ids[Math.floor(draw(random) * ids.length)]!;
      const player = players[side].get(id)!;
      const data = exposureData.get(id)!;
      const played = minute - 1 - (enteredAt.get(id) ?? 0);
      if (played === 0) continue;
      const fatigue = 1 - condition(id, player.health?.conditionBps ?? 10000) / 10000;
      const risk = 0.28 + fatigue * 0.7 + Math.min(0.45, data.load / 600) + played / 600 + (100 - data.endurance) / 350;
      if (draw(random) >= Math.min(0.98, risk)) continue;
      const severityDraw = draw(random);
      const severity = severityDraw < 0.7 ? "minor" : severityDraw < 0.95 ? "moderate" : "severe";
      const days = severity === "minor" ? 2 + Math.floor(draw(random) * 6) :
        severity === "moderate" ? 8 + Math.floor(draw(random) * 22) : 30 + Math.floor(draw(random) * 91);
      const injury: PlayerInjury = {
        injuryId: `${input.attemptId}:${minute}:${id}`, startedOn: input.fixture.date,
        diagnosis: severity === "minor" ? "contusion" : severity === "moderate" ? "muscle_strain" : "joint_sprain",
        severity, forecastReturnOn: addHealthDays(input.fixture.date, days),
        recoveryUnitsRemaining: days * 1000, lastProgressOn: input.fixture.date
      };
      emit({ type: "injury", side, playerId: id, injury }, 0);
      injuries.set(id, injury);
      minutes.set(id, played);
      secondsPlayed.set(id, played * 60);
      left.add(id);
      emit({ type: "player_removed", side, playerId: id, reason: "injury" }, 0);
      remove(side, id, 0);
    }
  }
  function contest(side: Side, offenderId: string, victimId: string, second: number): boolean {
    const tempo = tempos[input[side].tactic.tempo];
    const pressure = input[side].tactic.style === "reactive" ? 0.025 : input[side].tactic.style === "offensive_proposition" ? 0.015 : 0;
    if (draw(random) >= 0.105 + tempo * 0.055 + pressure) return false;
    const causeSequence = emit({ type: "foul", side, playerId: offenderId, victimId, cause: "late_challenge" }, second);
    const severity = draw(random);
    if (severity < 0.0025) {
      emit({ type: "card", side, playerId: offenderId, card: "red", causeSequence }, second);
      emit({ type: "player_removed", side, playerId: offenderId, reason: "red" }, second);
      left.add(offenderId);
      minutes.set(offenderId, finalMinute - 1 - (enteredAt.get(offenderId) ?? 0));
      secondsPlayed.set(offenderId, minutes.get(offenderId)! * 60 + second);
      remove(side, offenderId, second);
    } else if (severity < 0.235) {
      const card = yellows.has(offenderId) ? "second_yellow" : "yellow";
      yellows.set(offenderId, 1);
      emit({ type: "card", side, playerId: offenderId, card, causeSequence }, second);
      if (card === "second_yellow") {
        emit({ type: "player_removed", side, playerId: offenderId, reason: card }, second);
        left.add(offenderId);
        minutes.set(offenderId, finalMinute - 1 - (enteredAt.get(offenderId) ?? 0));
        secondsPlayed.set(offenderId, minutes.get(offenderId)! * 60 + second);
        remove(side, offenderId, second);
      }
    }
    return true;
  }
  function effects(): MatchPhysicalEffect[] {
    for (const id of [...starters, ...enteredAt.keys()]) if (!left.has(id)) {
      minutes.set(id, finalMinute - (enteredAt.get(id) ?? 0));
      secondsPlayed.set(id, minutes.get(id)! * 60);
    }
    return (["home", "away"] as const).flatMap(side => input[side].players.filter(player => (secondsPlayed.get(player.occurrenceId) ?? 0) > 0 || injuries.has(player.occurrenceId)).sort((a, b) => a.occurrenceId < b.occurrenceId ? -1 : a.occurrenceId > b.occurrenceId ? 1 : 0).map(player => ({
      side, occurrenceId: player.occurrenceId, personId: player.personId ?? player.occurrenceId,
      participationSeconds: secondsPlayed.get(player.occurrenceId) ?? 0,
      minutes: minutes.get(player.occurrenceId) ?? 0,
      exposure: { minutes: minutes.get(player.occurrenceId) ?? 0, endurance: endurance(player),
        intensityBps: Math.round(10000 + tempos[input[side].tactic.tempo] * 2500), position: player.primaryPosition },
      ...(injuries.has(player.occurrenceId) && { injury: injuries.get(player.occurrenceId)! })
    })));
  }
  function condition(id: string, base: number): number { return Math.max(0, base - (finalMinute - 1 - (enteredAt.get(id) ?? 0)) * 25); }
  return { tick, contest, effects, change, condition };
}

export function assertMinimumPlayers(count: number, context?: unknown): void {
  if (count < 7) throw new MatchSimulationError("match_abandonment_rule_missing", "A equipe ficou abaixo de sete atletas; regra de abandono não definida.", context);
}

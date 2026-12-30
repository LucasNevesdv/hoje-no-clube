import { MatchSimulationError, type MatchAggregate, type MatchInput, type MatchPhysicalEffect } from "./model.js";
import { tempos } from "./parameters.js";
import { isAthleteId, isRecord, readMatchScoreSummary } from "./timeline-integrity.js";
import { validateMatchInput } from "./validate-input.js";

export function malformedAggregate(): never {
  throw new MatchSimulationError("match_aggregate_invalid", "Agregado compacto inválido.");
}
const integer = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const validIntensities = new Set(Object.values(tempos).map(tempo => Math.round(10000 + tempo * 2500)));
const injuryKeys = ["injuryId", "startedOn", "diagnosis", "severity", "forecastReturnOn", "recoveryUnitsRemaining", "lastProgressOn"] as const;

/** Does not infer timing of goals or a foul's cause from an aggregate that does not contain those facts. */
export function checkAggregateFacts(value: Record<string, unknown>, engineVersion: number,
  physicalEffects: readonly MatchPhysicalEffect[] | undefined, input?: MatchInput): MatchAggregate {
  let score: ReturnType<typeof readMatchScoreSummary>;
  try {
    if (input) {
      validateMatchInput(input);
      if (input.engineVersion !== engineVersion || input.parametersVersion !== value.parametersVersion) malformedAggregate();
    }
    score = readMatchScoreSummary(value, input);
  } catch { return malformedAggregate(); }
  const { cards, injuries, scorers } = value;
  if (!Array.isArray(cards) || !Array.isArray(injuries) || !isRecord(scorers) || Object.keys(scorers).length !== 2 ||
      !isRecord(scorers.home) || !isRecord(scorers.away)) malformedAggregate();
  const duration = score.extraTime ? 120 : 90;
  const effects = new Map((physicalEffects ?? []).map(effect => [effect.occurrenceId, effect]));
  if (engineVersion < 4 && (cards.length || injuries.length || physicalEffects !== undefined)) malformedAggregate();
  if (engineVersion >= 4 && (!physicalEffects || physicalEffects.length < 14)) malformedAggregate();
  const everActive = input ? new Set([...input.home.starters, ...input.away.starters].map(slot => slot.occurrenceId!)) : undefined;
  if (everActive && input) for (const change of input.changes ?? []) if (change.reason === "injected_substitution") everActive.add(change.inOccurrenceId);
  const frozen = input ? new Map(((["home", "away"] as const).flatMap(side => input[side].players.map(player => [player.occurrenceId, { player, side }] as const)))) : undefined;
  for (const effect of physicalEffects ?? []) {
    if (effect.participationSeconds > duration * 60 || !validIntensities.has(effect.exposure.intensityBps)) malformedAggregate();
    if (frozen && input) {
      const entry = frozen.get(effect.occurrenceId);
      if (!entry || entry.side !== effect.side || !everActive!.has(effect.occurrenceId) || effect.personId !== (entry.player.personId ?? entry.player.occurrenceId) ||
          effect.exposure.endurance !== Math.round(entry.player.attributes.folego ?? entry.player.attributes.stamina ?? 65) ||
          effect.exposure.intensityBps !== Math.round(10000 + tempos[input[entry.side].tactic.tempo] * 2500) ||
          effect.exposure.position !== entry.player.primaryPosition) malformedAggregate();
    }
  }
  for (const side of ["home", "away"] as const) {
    let goals = 0;
    const authors = scorers[side];
    if (!isRecord(authors)) malformedAggregate();
    for (const [id, count] of Object.entries(authors)) {
      if (!isAthleteId(id) || !integer(count) || count === 0 || (engineVersion >= 4 && effects.get(id)?.side !== side)) malformedAggregate();
      goals += count;
    }
    if (!Number.isSafeInteger(goals) || goals !== score.regulation[side === "home" ? "homeGoals" : "awayGoals"] + (score.extraTime?.[side === "home" ? "homeGoals" : "awayGoals"] ?? 0)) malformedAggregate();
  }
  let lastSequence = 0, lastMinute = 0;
  const yellow = new Set<string>(), sentOff = new Set<string>();
  const lastCardByPlayer = new Map<string, number>();
  for (const card of cards) {
    if (!isRecord(card) || (card.side !== "home" && card.side !== "away") || !isAthleteId(card.playerId) ||
        !integer(card.minute) || card.minute < 1 || card.minute > duration || card.minute < lastMinute ||
        !integer(card.sequence) || card.sequence <= lastSequence || !["yellow", "second_yellow", "red"].includes(String(card.card)) ||
        effects.get(card.playerId)?.side !== card.side || sentOff.has(card.playerId)) malformedAggregate();
    if (card.card === "yellow") { if (yellow.has(card.playerId)) malformedAggregate(); yellow.add(card.playerId); }
    else {
      if (card.card === "second_yellow" && !yellow.has(card.playerId)) malformedAggregate();
      sentOff.add(card.playerId);
    }
    if (effects.get(card.playerId)!.participationSeconds > card.minute * 60 && card.card !== "yellow") malformedAggregate();
    lastSequence = card.sequence; lastMinute = card.minute;
    lastCardByPlayer.set(card.playerId, card.minute);
  }
  const injured = new Set<string>();
  let lastInjuryMinute = 0;
  for (const injury of injuries) {
    if (!isRecord(injury) || (injury.side !== "home" && injury.side !== "away") || !isAthleteId(injury.playerId) ||
        !integer(injury.minute) || injury.minute < 2 || injury.minute > duration || injury.minute < lastInjuryMinute ||
        !isRecord(injury.injury) || injured.has(injury.playerId) || sentOff.has(injury.playerId) ||
        (lastCardByPlayer.get(injury.playerId) ?? 0) >= injury.minute) malformedAggregate();
    const effect = effects.get(injury.playerId);
    if (!effect || effect.side !== injury.side || !effect.injury || effect.participationSeconds > (injury.minute - 1) * 60 ||
        injuryKeys.some(key => effect.injury![key] !== (injury.injury as Record<string, unknown>)[key]) ||
        input && effect.injury.startedOn !== input.fixture.date) malformedAggregate();
    injured.add(injury.playerId); lastInjuryMinute = injury.minute;
  }
  for (const effect of physicalEffects ?? []) if (Boolean(effect.injury) !== injured.has(effect.occurrenceId)) malformedAggregate();
  return { ...score, scorers: scorers as MatchAggregate["scorers"], cards: cards as unknown as MatchAggregate["cards"],
    injuries: injuries as unknown as MatchAggregate["injuries"], ...(physicalEffects && { physicalEffects }) };
}

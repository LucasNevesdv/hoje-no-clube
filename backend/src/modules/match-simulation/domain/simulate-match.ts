import type { CupScore } from "../../competition-catalog/domain/cup/tie-resolution.js";
import { LEGACY_MATCH_VERSION, MatchSimulationError, opposite, type EventDetail, type MatchAggregate, type MatchEvent, type MatchInput,
  type MatchResult, type MatchScoreSummary, type MatchSlot, type MatchTeam, type MatchTimeline,
  type Period, type PossessionDiagnostic, type Side } from "./model.js";
import { calibratedEdge, competitiveEdge, tempos } from "./parameters.js";
import { activePlayer, emergencyKeeper, teamProfile, type ActivePlayer } from "./profiles.js";
import { draw, type MatchRandom } from "./random.js";
import { resolveSport, shootout } from "./resolve-sport.js";
import { playPossession, type PossessionFlow } from "./possessions.js";
import { consolidateMatch, countGoalAuthor } from "./statistics.js";
import { chronologicalChanges, validateMatchInput } from "./validate-input.js";
import { assertMinimumPlayers, physicalMatch } from "./physical-match.js";

function field(team: MatchTeam) {
  const players = new Map(team.players.map(player => [player.occurrenceId, player]));
  const active = new Map(team.starters.map(slot => [slot.occurrenceId!, activePlayer(players.get(slot.occurrenceId!)!, slot)]));
  return { players, active };
}

type EmitMatchFact = (event: EventDetail, sequence: number, minute: number, second: number, period: Period) => void;

function playMatch(input: MatchInput, random: MatchRandom, emit: EmitMatchFact, diagnostics?: PossessionDiagnostic[]): MatchScoreSummary & Pick<MatchTimeline, "physicalEffects"> {
  validateMatchInput(input);
  const legacy = input.engineVersion === LEGACY_MATCH_VERSION;
  const edge = legacy ? (value: number) => value : input.parametersVersion === 2 ? competitiveEdge : calibratedEdge;
  const score: CupScore = { homeGoals: 0, awayGoals: 0 };
  const teams = { home: input.home, away: input.away };
  const fieldBySide = { home: field(input.home), away: field(input.away) };
  const unfatiguedBySlot = new WeakMap<MatchSlot, ActivePlayer>();
  const profiles = {
    home: teamProfile(fieldBySide.home.active.values(), input.home),
    away: teamProfile(fieldBySide.away.active.values(), input.away)
  };
  const tempo = (tempos[input.home.tactic.tempo] + tempos[input.away.tactic.tempo]) / 2;
  const changes = chronologicalChanges(input.changes ?? []);
  let changeIndex = 0;
  let minute = 0;
  let period: Period = "first_half";
  let sequence = 0;
  const append = (event: EventDetail, second: number): number => {
    emit(event, ++sequence, minute, second, period);
    return sequence;
  };
  const physical = input.engineVersion >= 4 ? physicalMatch(input, random, append, (side, id, second) => {
    const field = fieldBySide[side];
    const slot = field.active.get(id)!.slot;
    field.active.delete(id);
    assertMinimumPlayers(field.active.size, { attemptId: input.attemptId, matchId: input.fixture.matchId,
      competitionId: input.fixture.competitionId, editionId: input.fixture.editionId, date: input.fixture.date, side, minute, second, activePlayers: field.active.size });
    if (slot.position === "GK") {
      const keeper = emergencyKeeper(field.active.keys(), field.players, slot);
      if (!keeper) throw new MatchSimulationError("match_keeper_unavailable", "Nenhum atleta em campo pode assumir o gol.");
      field.active.set(keeper.id, keeper);
      append({ type: "keeper_reassigned", side, playerId: keeper.id }, second);
    }
    profiles[side] = teamProfile(field.active.values(), teams[side]);
  }) : undefined;

  const playPeriod = (nextPeriod: Period, start: number, end: number, kickoff: Side) => {
    period = nextPeriod;
    minute = start === 1 ? 0 : start;
    append({ type: "period_start" }, 0);
    let flow: PossessionFlow = { lastSide: kickoff, forced: { side: kickoff, source: "restart" } };
    for (minute = start; minute <= end; minute++) {
      let changed: Set<Side> | undefined;
      let vacancies: Partial<Record<Side, MatchSlot>> | undefined;
      while (changes[changeIndex]?.minute === minute) {
        const change = changes[changeIndex++]!;
        const side = change.side;
        const { players, active } = fieldBySide[side];
        const previous = active.get(change.outOccurrenceId);
        if (!previous) throw new MatchSimulationError("match_change_stale", "O atleta da instrução já saiu de campo antes do momento programado.", {
          attemptId: input.attemptId, matchId: input.fixture.matchId, competitionId: input.fixture.competitionId,
          editionId: input.fixture.editionId, date: input.fixture.date, side, minute, outOccurrenceId: change.outOccurrenceId, reason: change.reason
        });
        physical?.change(change.outOccurrenceId, change.inOccurrenceId, minute);
        const previousSlot = previous.slot;
        active.delete(change.outOccurrenceId);
        if (change.reason === "injected_substitution") {
          const player = players.get(change.inOccurrenceId)!;
          active.set(player.occurrenceId, activePlayer(player, { ...previousSlot, occurrenceId: player.occurrenceId }));
        } else if (!legacy && previousSlot.position === "GK") {
          (vacancies ??= {})[side] = previousSlot;
        }
        if (physical) assertMinimumPlayers(active.size, { attemptId: input.attemptId, matchId: input.fixture.matchId,
          competitionId: input.fixture.competitionId, editionId: input.fixture.editionId, date: input.fixture.date,
          side, minute, second: 0, activePlayers: active.size, reason: change.reason });
        (changed ??= new Set()).add(side);
        append({ ...change, type: "field_change" }, 0);
      }
      if (changed) for (const side of changed) {
        const field = fieldBySide[side];
        const vacantSlot = vacancies?.[side];
        if (vacantSlot) {
          const keeper = emergencyKeeper(field.active.keys(), field.players, vacantSlot);
          if (!keeper) throw new MatchSimulationError("match_keeper_unavailable", "Nenhum atleta em campo pode assumir o gol.");
          field.active.set(keeper.id, keeper);
          append({ type: "keeper_reassigned", side, playerId: keeper.id }, 0);
        }
        profiles[side] = teamProfile(field.active.values(), teams[side]);
      }
      physical?.tick(minute, { home: fieldBySide.home.active, away: fieldBySide.away.active });
      if (physical && minute % 15 === 0) for (const side of ["home", "away"] as const) {
        const field = fieldBySide[side];
        for (const [id, active] of field.active) {
          const player = field.players.get(id)!;
          let base = unfatiguedBySlot.get(active.slot);
          if (!base) {
            base = activePlayer({ ...player, health: undefined }, active.slot);
            unfatiguedBySlot.set(active.slot, base);
          }
          const fatigue = 1 - physical.condition(id, player.health?.conditionBps ?? 10000) / 10000;
          field.active.set(id, { ...base, skills: { ...base.skills,
            movement: base.skills.movement * (1 - fatigue * 0.22), control: base.skills.control * (1 - fatigue * 0.10) } });
        }
        profiles[side] = teamProfile(field.active.values(), teams[side]);
      }

      const split = draw(random) < 0.38 + 0.16 * tempo ? 22 + Math.floor(draw(random) * 17) : 60;
      const play = (second: number, duration: number) => playPossession({
        legacy, edge, fixture: input.fixture, teams, profiles, random, score, minute, second, duration, append, diagnostics,
        ...(physical && { contest: physical.contest })
      }, flow);
      flow = play(0, split);
      if (split < 60) flow = play(split, 60 - split);
    }
    minute = end;
    append({ type: "period_end" }, 59);
  };

  const kickoff: Side = draw(random) < 0.5 ? "home" : "away";
  playPeriod("first_half", 1, 45, kickoff);
  playPeriod("second_half", 46, 90, opposite(kickoff));
  const regulation = { ...score };
  const deciders = resolveSport(input.fixture, regulation, () => {
    const extraKickoff: Side = draw(random) < 0.5 ? "home" : "away";
    playPeriod("extra_first_half", 91, 105, extraKickoff);
    playPeriod("extra_second_half", 106, 120, opposite(extraKickoff));
    return { homeGoals: score.homeGoals - regulation.homeGoals, awayGoals: score.awayGoals - regulation.awayGoals };
  }, () => {
    period = "shootout";
    return shootout(profiles, random, event => append(event, 59));
  });
  return { regulation, ...deciders, ...(physical && { physicalEffects: physical.effects() }) };
}

export function generateMatchEvents(input: MatchInput, random: MatchRandom, options: { diagnostics?: boolean } = {}): MatchTimeline {
  const events: MatchEvent[] = [];
  const diagnostics: PossessionDiagnostic[] | undefined = options.diagnostics ? [] : undefined;
  const score = playMatch(input, random, (event, sequence, minute, second, period) => {
    events.push({ ...event, sequence, minute, second, period });
  }, diagnostics);
  return { events, ...score, ...(diagnostics && { diagnostics }) };
}

/** Simulates the same facts and keeps only the ones carried by the aggregate. */
export function simulateMatchAggregate(input: MatchInput, random: MatchRandom): MatchAggregate {
  const goals = { home: new Map<string, number>(), away: new Map<string, number>() };
  const cards: MatchAggregate["cards"][number][] = [];
  const injuries: MatchAggregate["injuries"][number][] = [];
  const score = playMatch(input, random, (event, sequence, minute) => {
    if (event.type === "shot" && event.outcome === "goal") countGoalAuthor(goals[event.side], event.playerId);
    if (event.type === "card") cards.push({ side: event.side, playerId: event.playerId, card: event.card, sequence, minute });
    if (event.type === "injury") injuries.push({ side: event.side, playerId: event.playerId, injury: event.injury, minute });
  });
  return {
    ...score,
    scorers: { home: Object.fromEntries(goals.home), away: Object.fromEntries(goals.away) },
    cards, injuries
  };
}

export function simulateMatch(input: MatchInput, random: MatchRandom, options: { diagnostics?: boolean } = {}): MatchResult {
  return consolidateMatch(generateMatchEvents(input, random, options));
}

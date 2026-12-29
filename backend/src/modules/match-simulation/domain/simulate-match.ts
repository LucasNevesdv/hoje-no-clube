import type { CupScore } from "../../competition-catalog/domain/cup/tie-resolution.js";
import { LEGACY_MATCH_VERSION, MatchSimulationError, opposite, type EventDetail, type MatchEvent, type MatchInput, type MatchTeam,
  type MatchResult, type MatchTimeline, type MatchSlot,
  type Period, type PossessionDiagnostic, type Side } from "./model.js";
import { tempos } from "./parameters.js";
import { activePlayer, emergencyKeeper, teamProfile } from "./profiles.js";
import { draw, type MatchRandom } from "./random.js";
import { resolveSport, shootout } from "./resolve-sport.js";
import { playPossession, type PossessionFlow } from "./possessions.js";
import { consolidateMatch } from "./statistics.js";
import { chronologicalChanges, validateMatchInput } from "./validate-input.js";

function field(team: MatchTeam) {
  const players = new Map(team.players.map(player => [player.occurrenceId, player]));
  const active = new Map(team.starters.map(slot => [slot.occurrenceId!, activePlayer(players.get(slot.occurrenceId!)!, slot)]));
  return { players, active };
}

export function generateMatchEvents(input: MatchInput, random: MatchRandom, options: { diagnostics?: boolean } = {}): MatchTimeline {
  validateMatchInput(input);
  const events: MatchEvent[] = [];
  const legacy = input.engineVersion === LEGACY_MATCH_VERSION;
  const diagnostics: PossessionDiagnostic[] | undefined = options.diagnostics ? [] : undefined;
  const score: CupScore = { homeGoals: 0, awayGoals: 0 };
  const teams = { home: input.home, away: input.away };
  const fieldBySide = { home: field(input.home), away: field(input.away) };
  const profiles = {
    home: teamProfile(fieldBySide.home.active.values(), input.home),
    away: teamProfile(fieldBySide.away.active.values(), input.away)
  };
  const tempo = (tempos[input.home.tactic.tempo] + tempos[input.away.tactic.tempo]) / 2;
  const changes = chronologicalChanges(input.changes ?? []);
  let changeIndex = 0;
  let minute = 0;
  let period: Period = "first_half";
  const append = (event: EventDetail, second: number): number => {
    const sequence = events.length + 1;
    events.push({ ...event, sequence, minute, second, period });
    return sequence;
  };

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
        const previousSlot = active.get(change.outOccurrenceId)!.slot;
        active.delete(change.outOccurrenceId);
        if (change.reason === "injected_substitution") {
          const player = players.get(change.inOccurrenceId)!;
          active.set(player.occurrenceId, activePlayer(player, { ...previousSlot, occurrenceId: player.occurrenceId }));
        } else if (!legacy && previousSlot.position === "GK") {
          (vacancies ??= {})[side] = previousSlot;
        }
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

      const split = draw(random) < 0.38 + 0.16 * tempo ? 22 + Math.floor(draw(random) * 17) : 60;
      const play = (second: number, duration: number) => playPossession({
        legacy, fixture: input.fixture, teams, profiles, random, score, minute, second, duration, append, diagnostics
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
  return {
    events, regulation, ...deciders,
    ...(diagnostics && { diagnostics })
  };
}

export function simulateMatch(input: MatchInput, random: MatchRandom, options: { diagnostics?: boolean } = {}): MatchResult {
  return consolidateMatch(generateMatchEvents(input, random, options));
}

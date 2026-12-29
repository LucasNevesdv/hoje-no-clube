import type { CupScore } from "../../competition-catalog/domain/cup/tie-resolution.js";
import type { EventDetail, MatchFixture, MatchTeam, PossessionDiagnostic, PossessionSource, Side, Zone } from "./model.js";
import { opposite } from "./model.js";
import { clamp, effectiveAttack, probability, styles, tempos } from "./parameters.js";
import { laneFit, type ActivePlayer, type TeamProfile } from "./profiles.js";
import { draw, type MatchRandom } from "./random.js";

export interface PossessionFlow {
  readonly lastSide: Side;
  readonly forced?: { side: Side; source: "restart" | "recovered" };
}

type MutableDiagnostic = { -readonly [Field in keyof PossessionDiagnostic]: PossessionDiagnostic[Field] };

interface PossessionContext {
  readonly fixture: MatchFixture;
  readonly teams: Readonly<Record<Side, MatchTeam>>;
  readonly profiles: Readonly<Record<Side, TeamProfile>>;
  readonly random: MatchRandom;
  readonly score: CupScore;
  readonly minute: number;
  readonly second: number;
  readonly duration: number;
  readonly append: (event: EventDetail, second: number) => number;
  readonly diagnostics?: PossessionDiagnostic[];
}

function pickPlayer(
  players: readonly ActivePlayer[],
  weight: (player: ActivePlayer) => number,
  random: MatchRandom
): ActivePlayer {
  const weights = players.map(weight);
  let cursor = draw(random) * weights.reduce((sum, value) => sum + value, 0);
  for (const [index, player] of players.entries()) {
    cursor -= weights[index]!;
    if (cursor < 0) return player;
  }
  return players[players.length - 1]!;
}

function possessionOwner(context: PossessionContext, flow: PossessionFlow): {
  side: Side; source: PossessionSource; homeProbability: number | null;
} {
  if (flow.forced) return { ...flow.forced, homeProbability: null };
  const { profiles, teams, fixture, random } = context;
  const { home, away } = profiles;
  const homeProbability = probability(0.5 +
    0.42 * (home.control - away.control) + 0.026 * (home.count - away.count) +
    styles[teams.home.tactic.style].retention - styles[teams.away.tactic.style].retention +
    (fixture.venue === "home" ? 0.028 : 0) + (flow.lastSide === "home" ? 0.13 : -0.13));
  const side = draw(random) < homeProbability ? "home" : "away";
  return { side, source: side === flow.lastSide ? "retained" : "recovered", homeProbability };
}

export function playPossession(context: PossessionContext, flow: PossessionFlow): PossessionFlow {
  const { fixture, teams, profiles, random, score, minute, second, duration, append } = context;
  const { side, source, homeProbability } = possessionOwner(context, flow);
  const opponent = opposite(side);
  const sequence = append({ type: "possession", side, seconds: duration, source }, second);
  const team = teams[side], otherTeam = teams[opponent];
  const style = styles[team.tactic.style], otherStyle = styles[otherTeam.tactic.style];
  const profile = profiles[side], defence = profiles[opponent];
  const attack = effectiveAttack(team.tactic, fixture, side, score, minute);
  const opponentAttack = effectiveAttack(otherTeam.tactic, fixture, opponent, score, minute);
  const exposure = otherStyle.exposure + 0.14 * opponentAttack + 0.031 * (11 - defence.count);
  const ownTempo = tempos[team.tactic.tempo];
  const isTransition = source === "recovered";
  const transition = isTransition ? style.transition * (0.55 + Math.max(0, exposure) * 4) : 0;
  const localAdvantage = side === "home" && fixture.venue === "home" ? 0.026 : 0;
  const phaseZone = draw(random);
  const flank = clamp(style.flank + 0.55 * (profile.attackWidth - 0.12), 0.14, 0.82);
  const zone: Zone = phaseZone < flank / 2 ? "left" : phaseZone > 1 - flank / 2 ? "right" : "center";

  const passer = pickPlayer(profile.outfield, p =>
    laneFit(p, zone) * (p.sector === "midfield" ? 3.6 : p.sector === "defence" ? 1.3 : 0.65) *
    (0.4 + p.skills.pass), random);
  const receiver = pickPlayer(profile.outfield.filter(p => p.id !== passer.id), p =>
    laneFit(p, zone) * (0.35 + p.skills.movement) * (0.3 + p.slot.y * 2.3) *
    (p.sector === "attack" ? 2.15 : 1), random);
  const marker = pickPlayer(defence.outfield, p =>
    laneFit(p, zone, true) * (1.1 - p.slot.y * 0.65) * (0.4 + p.skills.screen), random);
  const buildup = 0.56 * passer.skills.pass + 0.25 * receiver.skills.control + 0.19 * profile.control;
  const pressure = 0.56 * marker.skills.screen + 0.44 * defence.coverage;
  const progression = probability(0.64 + 0.57 * (buildup - pressure) + style.progression + profile.coachExecution +
    0.44 * exposure + 0.35 * transition + localAdvantage - 0.043 * ownTempo - 0.022 * attack);
  const diagnostic: MutableDiagnostic | undefined = context.diagnostics ? {
    side, minute, sequence, scoreBefore: { ...score },
    activePlayers: profile.count, oppositionPlayers: defence.count, effectiveAttack: attack,
    oppositionExposure: exposure, homePossessionProbability: homeProbability, progressionProbability: progression,
    chanceProbability: null, shotProbability: null,
    onTargetProbability: null, goalOnTargetProbability: null,
    coachAlignment: profile.coachAlignment
  } : undefined;
  if (diagnostic) context.diagnostics?.push(diagnostic);
  if (draw(random) >= progression) {
    append({ type: "turnover", side, playerId: passer.id, recoveredById: marker.id }, second + 3);
    return { lastSide: side, forced: { side: opponent, source: "recovered" } };
  }

  append({ type: "progression", side, passerId: passer.id, receiverId: receiver.id, zone }, second + 3);
  const movement = receiver.skills.movement;
  const chance = probability(0.296 + 0.42 * (movement - pressure) + 0.19 * (buildup - pressure) +
    style.chance + 0.088 * attack + 0.028 * ownTempo + 0.65 * exposure + transition + 0.45 * localAdvantage);
  if (diagnostic) diagnostic.chanceProbability = chance;
  if (draw(random) >= chance) return { lastSide: side };

  const quality = clamp(0.45 + 0.40 * (movement - pressure) + 0.25 * (passer.skills.pass - pressure) +
    0.37 * exposure + 0.42 * transition + (draw(random) - 0.5) * 0.41, 0.05, 0.95);
  const chanceSequence = append({ type: "chance", side, playerId: receiver.id, quality }, second + Math.floor(duration / 2));
  const shot = probability(0.74 + 0.30 * (quality - 0.45) + 0.16 * (receiver.skills.control - pressure));
  if (diagnostic) diagnostic.shotProbability = shot;
  if (draw(random) >= shot) {
    append({ type: "turnover", side, playerId: receiver.id, recoveredById: marker.id }, second + duration - 1);
    return { lastSide: side, forced: { side: opponent, source: "recovered" } };
  }

  const finish = receiver.skills.finishing;
  const onTarget = probability(0.42 + 0.44 * (finish - 0.6) + 0.40 * (quality - 0.45));
  if (diagnostic) diagnostic.onTargetProbability = onTarget;
  const keeper = defence.keeper;
  let outcome: "off_target" | "saved" | "goal" = "off_target";
  if (draw(random) < onTarget) {
    const goal = keeper ? probability(0.32 + 0.57 * (finish - keeper.skills.goalkeeping) + 0.62 * (quality - 0.45)) : 1;
    if (diagnostic) diagnostic.goalOnTargetProbability = goal;
    outcome = draw(random) < goal ? "goal" : "saved";
  }
  const assistId = outcome === "goal" && draw(random) < probability(0.63 + 0.25 * (passer.skills.pass - pressure))
    ? passer.id : null;
  append({
    type: "shot", side, playerId: receiver.id, keeperId: keeper?.id ?? null, outcome, assistId, chanceSequence
  }, second + duration - 1);
  if (outcome === "goal") {
    if (side === "home") score.homeGoals++;
    else score.awayGoals++;
  }
  return { lastSide: side, forced: { side: opponent, source: "restart" } };
}

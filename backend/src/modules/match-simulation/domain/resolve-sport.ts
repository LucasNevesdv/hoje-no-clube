import { readEvidenceValue, resolveSingleMatch, resolveTwoLegTie, type CupMatchDecision, type CupScore }
  from "../../competition-catalog/domain/cup/tie-resolution.js";
import { MatchSimulationError, opposite, type EventDetail, type MatchFixture, type Side, type ShotOutcome } from "./model.js";
import { probability } from "./parameters.js";
import { compareId, type TeamProfile } from "./profiles.js";
import { draw, type MatchRandom } from "./random.js";

export function resolveSport(
  fixture: MatchFixture,
  regulation: CupScore,
  playExtraTime: () => CupScore,
  playPenalties: () => CupScore
): { decision?: CupMatchDecision; extraTime?: CupScore; penalties?: CupScore } {
  const rules = fixture.rules;
  if (rules.kind === "league" || rules.kind === "cup-first-leg") return {};
  let extraTime: CupScore | undefined;
  let penalties: CupScore | undefined;
  for (;;) {
    const deciders = { ...extraTime && { extraTime }, ...penalties && { penalties } };
    try {
      if (rules.kind === "cup-single") {
        const decision = resolveSingleMatch({ regulation, ...deciders, format: rules.format });
        return { ...deciders, decision: {
          ...decision, winnerClubId: decision.winnerClubId === "home" ? fixture.homeClubId : fixture.awayClubId
        } };
      }
      if (rules.kind === "cup-second-leg") {
        const second = { ...regulation, leg: 2, homeClubId: fixture.homeClubId, awayClubId: fixture.awayClubId };
        const decision = resolveTwoLegTie({
          legs: [rules.firstLeg, second], ...deciders, format: rules.format,
          ...(rules.awayGoalsAfterExtraTime !== undefined && { awayGoalsAfterExtraTime: rules.awayGoalsAfterExtraTime })
        });
        return { ...deciders, decision };
      }
      throw new MatchSimulationError("match_rules_invalid", "Formato de copa inválido.");
    } catch (error) {
      // Only the existing engine can request another decider. Pending rule evidence stays pending.
      if (!(error instanceof Error) || error.message !== "CUP_DECISION_REQUIRED") throw error;
      if (!extraTime && readEvidenceValue(rules.format.extraTime) === true) extraTime = playExtraTime();
      else if (!penalties && readEvidenceValue(rules.format.penalties) === true) penalties = playPenalties();
      else throw error;
    }
  }
}

export function shootout(
  profiles: Readonly<Record<Side, TeamProfile>>,
  random: MatchRandom,
  append: (event: EventDetail) => number
): CupScore {
  const order = (side: Side) => {
    const { outfield, keeper } = profiles[side];
    return [...outfield, ...(keeper ? [keeper] : [])]
      .sort((a, b) => b.skills.finishing - a.skills.finishing || compareId(a.id, b.id));
  };
  const takers = { home: order("home"), away: order("away") };
  const goals = { home: 0, away: 0 };
  const kicks = { home: 0, away: 0 };
  const first = draw(random) < 0.5 ? "home" : "away";
  const second = opposite(first);
  append({ type: "period_start" });

  const kick = (side: Side) => {
    const player = takers[side][kicks[side]++ % takers[side].length]!;
    const keeper = profiles[opposite(side)].keeper;
    const onTarget = probability(0.86 + 0.24 * (player.skills.finishing - 0.6));
    const goalOnTarget = keeper ? probability(0.86 + 0.44 * (player.skills.finishing - keeper.skills.goalkeeping)) : 1;
    let outcome: ShotOutcome = "off_target";
    if (draw(random) < onTarget) outcome = draw(random) < goalOnTarget ? "goal" : "saved";
    if (outcome === "goal") goals[side]++;
    append({ type: "penalty", side, playerId: player.id, keeperId: keeper?.id ?? null, outcome });
  };

  for (let round = 1; round <= 1000; round++) {
    kick(first);
    if (round <= 5 && (goals[first] > goals[second] + 5 - kicks[second] ||
        goals[second] > goals[first] + 5 - kicks[first])) break;
    kick(second);
    if (round >= 5 ? goals[first] !== goals[second] :
      Math.abs(goals[first] - goals[second]) > 5 - round) break;
    if (round === 1000) {
      throw new MatchSimulationError("match_shootout_unresolved", "A fonte de sorteio não resolveu a disputa mesmo após mil rodadas.");
    }
  }
  append({ type: "period_end" });
  return { homeGoals: goals.home, awayGoals: goals.away };
}

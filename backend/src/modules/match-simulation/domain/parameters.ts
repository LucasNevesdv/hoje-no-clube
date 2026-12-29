import type { TacticalChoice } from "../../tactics/domain/lineup.js";
import type { CupScore } from "../../competition-catalog/domain/cup/tie-resolution.js";
import type { MatchFixture, Side } from "./model.js";

interface Style {
  retention: number;
  progression: number;
  chance: number;
  transition: number;
  exposure: number;
  flank: number;
}

export const styles: Readonly<Record<TacticalChoice["style"], Readonly<Style>>> = {
  reactive: { retention: 0.01, progression: -0.045, chance: -0.035, transition: 0.042, exposure: -0.082, flank: 0.46 },
  counter_attack: { retention: -0.043, progression: -0.034, chance: -0.025, transition: 0.16, exposure: -0.045, flank: 0.56 },
  possession: { retention: 0.078, progression: 0.036, chance: -0.008, transition: -0.024, exposure: 0.022, flank: 0.34 },
  vertical: { retention: -0.035, progression: -0.012, chance: 0.056, transition: 0.06, exposure: 0.062, flank: 0.42 },
  offensive_proposition: { retention: 0.018, progression: 0.018, chance: 0.071, transition: 0.023, exposure: 0.106, flank: 0.61 },
  balanced: { retention: 0, progression: 0, chance: 0, transition: 0.02, exposure: 0, flank: 0.47 }
};

export const tempos: Readonly<Record<TacticalChoice["tempo"], number>> = { controlled: -1, balanced: 0, fast: 1 };
const postures: Readonly<Record<TacticalChoice["posture"], number>> = { defensive: -0.65, balanced: 0, attacking: 0.65 };

export function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

export function probability(value: number): number {
  return clamp(value, 0.025, 0.975);
}

/** Keeps extreme skill gaps from compounding linearly at each stage of the same possession. */
export function competitiveEdge(value: number): number {
  return value / (1 + Math.abs(value) / 0.30);
}

/** V3 applies diminishing returns to the same skill advantage across successive stages. */
export function calibratedEdge(value: number): number {
  return value / (1 + Math.abs(value) / 0.15);
}

export function effectiveAttack(tactic: TacticalChoice, fixture: MatchFixture, side: Side, score: CupScore, minute: number): number {
  let margin = score.homeGoals - score.awayGoals;
  if (fixture.rules.kind === "cup-second-leg") {
    const firstLeg = fixture.rules.firstLeg;
    const firstMargin = firstLeg.homeGoals - firstLeg.awayGoals;
    margin += firstLeg.homeClubId === fixture.homeClubId ? firstMargin : -firstMargin;
  }
  const ownMargin = side === "home" ? margin : -margin;
  const urgency = minute <= 90 ? 0.2 + 0.8 * (minute / 90) ** 2 : 0.65 + 0.35 * ((minute - 90) / 30) ** 2;
  return clamp(postures[tactic.posture] - clamp(ownMargin, -2, 2) * urgency * 0.24, -1, 1);
}

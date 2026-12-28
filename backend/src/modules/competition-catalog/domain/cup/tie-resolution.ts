import type { EvidenceClaim, KnockoutFormat } from "../model.js";

export interface CupScore {
  homeGoals: number;
  awayGoals: number;
}

export interface CupMatchDecisionInput {
  regulation: CupScore;
  extraTime?: CupScore;
  penalties?: CupScore;
  format: KnockoutFormat;
}

export interface CupMatchDecision {
  winnerClubId: string;
  reason: "regulation" | "aggregate" | "away_goals" | "extra_time" | "penalties";
  regulation: CupScore;
  extraTime?: CupScore;
  penalties?: CupScore;
}

export interface CupLegScore extends CupScore {
  homeClubId: string;
  awayClubId: string;
  leg: number;
}

function scoreIsValid(score: CupScore): boolean {
  return Boolean(score && typeof score === "object") && Number.isSafeInteger(score.homeGoals) && score.homeGoals >= 0 &&
    Number.isSafeInteger(score.awayGoals) && score.awayGoals >= 0;
}

export function readEvidenceValue<T>(claim: EvidenceClaim<T> | undefined): T | undefined {
  if (!claim || typeof claim !== "object") return undefined;
  return claim.status === "confirmed" || claim.status === "approved" || claim.status === "adapted"
    ? claim.value : undefined;
}

function requireResolvedBoolean(claim: EvidenceClaim<boolean>): boolean {
  const value = readEvidenceValue(claim);
  if (value === undefined) throw new Error("CUP_RULE_PENDING");
  return value;
}

export function resolveSingleMatch(input: CupMatchDecisionInput): CupMatchDecision {
  const { regulation, extraTime, penalties, format } = input;
  if (!scoreIsValid(regulation) || (extraTime !== undefined && !scoreIsValid(extraTime)) ||
      (penalties !== undefined && !scoreIsValid(penalties))) throw new Error("CUP_INVALID_SCORE");
  if (regulation.homeGoals !== regulation.awayGoals) {
    if (extraTime || penalties) throw new Error("CUP_UNAUTHORIZED_DECIDER");
    return { winnerClubId: regulation.homeGoals > regulation.awayGoals ? "home" : "away",
      reason: "regulation", regulation: { ...regulation } };
  }

  const extraTimeAllowed = requireResolvedBoolean(format.extraTime);
  if (extraTimeAllowed) {
    if (!extraTime) throw new Error("CUP_DECISION_REQUIRED");
    const currentScore = { homeGoals: regulation.homeGoals + extraTime.homeGoals,
      awayGoals: regulation.awayGoals + extraTime.awayGoals };
    if (!scoreIsValid(currentScore)) throw new Error("CUP_SCORE_OVERFLOW");
    if (currentScore.homeGoals !== currentScore.awayGoals) {
      if (penalties) throw new Error("CUP_UNAUTHORIZED_DECIDER");
      return { winnerClubId: currentScore.homeGoals > currentScore.awayGoals ? "home" : "away",
        reason: "extra_time", regulation: { ...regulation }, extraTime: { ...extraTime } };
    }
  } else if (extraTime) {
    throw new Error("CUP_UNAUTHORIZED_DECIDER");
  }

  const penaltiesAllowed = requireResolvedBoolean(format.penalties);
  if (!penaltiesAllowed) {
    if (penalties) throw new Error("CUP_UNAUTHORIZED_DECIDER");
    throw new Error("CUP_DECISION_REQUIRED");
  }
  if (!penalties) throw new Error("CUP_DECISION_REQUIRED");
  if (penalties.homeGoals === penalties.awayGoals) throw new Error("CUP_PENALTIES_TIED");
  return { winnerClubId: penalties.homeGoals > penalties.awayGoals ? "home" : "away", reason: "penalties",
    regulation: { ...regulation }, ...(extraTime ? { extraTime: { ...extraTime } } : {}),
    penalties: { ...penalties } };
}

function totalByClub(legs: readonly CupLegScore[], extraTime?: CupScore): Map<string, number> {
  const totals = new Map<string, number>();
  for (const leg of legs) {
    totals.set(leg.homeClubId, (totals.get(leg.homeClubId) ?? 0) + leg.homeGoals);
    totals.set(leg.awayClubId, (totals.get(leg.awayClubId) ?? 0) + leg.awayGoals);
  }
  if (extraTime && legs.length) {
    const decidingLeg = legs.at(-1)!;
    totals.set(decidingLeg.homeClubId, (totals.get(decidingLeg.homeClubId) ?? 0) + extraTime.homeGoals);
    totals.set(decidingLeg.awayClubId, (totals.get(decidingLeg.awayClubId) ?? 0) + extraTime.awayGoals);
  }
  if ([...totals.values()].some(value => !Number.isSafeInteger(value))) throw new Error("CUP_SCORE_OVERFLOW");
  return totals;
}

function awayGoalsByClub(legs: readonly CupLegScore[], extraTime?: CupScore): Map<string, number> {
  const away = new Map<string, number>();
  for (const leg of legs) away.set(leg.awayClubId, (away.get(leg.awayClubId) ?? 0) + leg.awayGoals);
  if (extraTime && legs.length) {
    const decidingLeg = legs.at(-1)!;
    away.set(decidingLeg.awayClubId, (away.get(decidingLeg.awayClubId) ?? 0) + extraTime.awayGoals);
  }
  if ([...away.values()].some(value => !Number.isSafeInteger(value))) throw new Error("CUP_SCORE_OVERFLOW");
  return away;
}

function winnerFromTotals(totals: ReadonlyMap<string, number>): string | undefined {
  const [[firstClub, firstGoals], [secondClub, secondGoals]] = [...totals.entries()];
  if (firstClub === undefined || secondClub === undefined) throw new Error("CUP_INVALID_TIE_PARTICIPANTS");
  if (firstGoals === secondGoals) return undefined;
  return firstGoals > secondGoals ? firstClub : secondClub;
}

export function resolveTwoLegTie(input: {
  legs: readonly CupLegScore[];
  extraTime?: CupScore;
  penalties?: CupScore;
  format: KnockoutFormat;
  awayGoalsAfterExtraTime?: boolean;
}): CupMatchDecision {
  const { legs, extraTime, penalties, format, awayGoalsAfterExtraTime } = input;
  if (legs.length !== 2 || legs[0]?.leg !== 1 || legs[1]?.leg !== 2) throw new Error("CUP_INVALID_TIE_LEGS");
  const [first, second] = legs;
  if (first.homeClubId === first.awayClubId || second.homeClubId === second.awayClubId ||
      new Set([first.homeClubId, first.awayClubId]).size !== 2 ||
      new Set([second.homeClubId, second.awayClubId]).size !== 2 ||
      new Set([first.homeClubId, first.awayClubId]).size !== new Set([second.homeClubId, second.awayClubId]).size ||
      ![first.homeClubId, first.awayClubId].every(club => [second.homeClubId, second.awayClubId].includes(club))) {
    throw new Error("CUP_INVALID_TIE_PARTICIPANTS");
  }
  if (legs.some(leg => !scoreIsValid(leg))) throw new Error("CUP_INVALID_SCORE");
  if (extraTime && !scoreIsValid(extraTime) || penalties && !scoreIsValid(penalties)) {
    throw new Error("CUP_INVALID_SCORE");
  }
  const aggregate = totalByClub(legs);
  const clubs = [...aggregate.keys()];
  const firstClub = clubs[0]!;
  const secondClub = clubs[1]!;
  const regulationWinner = winnerFromTotals(aggregate);
  if (regulationWinner) {
    if (extraTime || penalties) throw new Error("CUP_UNAUTHORIZED_DECIDER");
    return { winnerClubId: regulationWinner, reason: "aggregate", regulation: {
      homeGoals: aggregate.get(firstClub)!, awayGoals: aggregate.get(secondClub)!
    } };
  }

  const awayGoalsAllowed = requireResolvedBoolean(format.awayGoals);
  if (awayGoalsAllowed && (awayGoalsAfterExtraTime === false ||
      (!requireResolvedBoolean(format.extraTime) && awayGoalsAfterExtraTime === undefined))) {
    const awayTotals = awayGoalsByClub(legs);
    const winner = winnerFromTotals(awayTotals);
    if (winner) {
      if (extraTime || penalties) throw new Error("CUP_UNAUTHORIZED_DECIDER");
      return { winnerClubId: winner, reason: "away_goals",
        regulation: { homeGoals: aggregate.get(firstClub)!, awayGoals: aggregate.get(secondClub)! } };
    }
  }

  const extraTimeAllowed = requireResolvedBoolean(format.extraTime);
  // The missing rule can change which club wins before extra time even begins.
  if (awayGoalsAllowed && extraTimeAllowed && awayGoalsAfterExtraTime === undefined &&
      winnerFromTotals(awayGoalsByClub(legs)) !== undefined) {
    throw new Error("CUP_AWAY_GOALS_STAGE_PENDING");
  }
  if (extraTimeAllowed) {
    if (!extraTime) throw new Error("CUP_DECISION_REQUIRED");
    const finalTotals = totalByClub(legs, extraTime);
    const winner = winnerFromTotals(finalTotals);
    if (winner) {
      if (penalties) throw new Error("CUP_UNAUTHORIZED_DECIDER");
      return { winnerClubId: winner, reason: "extra_time",
        regulation: { homeGoals: aggregate.get(firstClub)!, awayGoals: aggregate.get(secondClub)! },
        extraTime: { ...extraTime } };
    }
  } else if (extraTime) {
    throw new Error("CUP_UNAUTHORIZED_DECIDER");
  }

  if (awayGoalsAllowed) {
    if (awayGoalsAfterExtraTime === undefined && extraTimeAllowed) throw new Error("CUP_AWAY_GOALS_STAGE_PENDING");
    if (awayGoalsAfterExtraTime === true || !extraTimeAllowed) {
      const awayTotals = awayGoalsByClub(legs, extraTime);
      const winner = winnerFromTotals(awayTotals);
      if (winner) {
        if (penalties) throw new Error("CUP_UNAUTHORIZED_DECIDER");
        return { winnerClubId: winner, reason: "away_goals",
          regulation: { homeGoals: aggregate.get(firstClub)!, awayGoals: aggregate.get(secondClub)! },
          ...(extraTime ? { extraTime: { ...extraTime } } : {}) };
      }
    }
  } else if (awayGoalsAfterExtraTime !== undefined) {
    // This knob only has meaning when the edition enables away goals.
    throw new Error("CUP_UNAUTHORIZED_DECIDER");
  }

  const penaltiesAllowed = requireResolvedBoolean(format.penalties);
  if (!penaltiesAllowed) {
    if (penalties) throw new Error("CUP_UNAUTHORIZED_DECIDER");
    throw new Error("CUP_DECISION_REQUIRED");
  }
  if (!penalties) throw new Error("CUP_DECISION_REQUIRED");
  if (penalties.homeGoals === penalties.awayGoals) throw new Error("CUP_PENALTIES_TIED");
  const decidingLeg = legs.at(-1)!;
  return { winnerClubId: penalties.homeGoals > penalties.awayGoals
    ? decidingLeg.homeClubId : decidingLeg.awayClubId, reason: "penalties",
  regulation: { homeGoals: aggregate.get(firstClub)!, awayGoals: aggregate.get(secondClub)! },
  ...(extraTime ? { extraTime: { ...extraTime } } : {}), penalties: { ...penalties } };
}

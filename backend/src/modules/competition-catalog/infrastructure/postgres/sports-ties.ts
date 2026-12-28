import type { SportsMatch, SportsTie } from "../../application/sports-reader.js";
import { resolveSingleMatch, resolveTwoLegTie } from "../../domain/cup/tie-resolution.js";
import type { KnockoutFormat } from "../../domain/model.js";
import type { StoredSportsMatch } from "./postgres-sports-matches.js";

function areTwoLegs(a: StoredSportsMatch, b: StoredSportsMatch, format: KnockoutFormat | undefined) {
  if (a.editionId !== b.editionId || a.phaseId !== b.phaseId || a.groupId !== b.groupId || a.round !== b.round ||
      !a.fixture?.leg || !b.fixture?.leg || a.fixture.leg === b.fixture.leg ||
      !a.homeClubId || !a.awayClubId || a.homeClubId !== b.awayClubId || a.awayClubId !== b.homeClubId) return false;
  if (format?.legsPerTie === 2) return true;
  const first = a.fixture.leg === 1 ? a : b;
  const second = first === a ? b : a;
  return Boolean(second.fixture?.dependencies?.some(item =>
    item.editionId === first.editionId && item.matchId === first.matchId && item.required === "confirmed"));
}

export type SportsKnockoutFormat = KnockoutFormat & { awayGoalsAfterExtraTime?: boolean };

function winnerId(first: SportsMatch, matches: SportsMatch[], format: SportsKnockoutFormat | undefined) {
  const last = matches.at(-1)!;
  const result = last.result!;
  if (!format) {
    const differential = first.result!.homeGoals - first.result!.awayGoals + result.awayGoals - result.homeGoals;
    if (differential && !result.extraTime && !result.penalties) return differential > 0 ? first.home!.id : first.away!.id;
    return undefined;
  }
  try {
    if (matches.length === 1) {
      const decision = resolveSingleMatch({ regulation: result, extraTime: result.extraTime, penalties: result.penalties, format });
      return decision.winnerClubId === "home" ? first.home!.id : first.away!.id;
    }
    return resolveTwoLegTie({ legs: matches.map(match => ({ homeClubId: match.home!.id, awayClubId: match.away!.id,
      leg: match.leg!, homeGoals: match.result!.homeGoals, awayGoals: match.result!.awayGoals })),
      extraTime: result.extraTime, penalties: result.penalties, format, awayGoalsAfterExtraTime: format.awayGoalsAfterExtraTime }).winnerClubId;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("CUP_")) return undefined;
    throw error;
  }
}

export function createSportsTies(rows: StoredSportsMatch[], visible: StoredSportsMatch[],
  matchDto: (row: StoredSportsMatch) => SportsMatch, format?: SportsKnockoutFormat): SportsTie[] {
  const ties: SportsTie[] = [];
  const included = new Set<string>();
  for (const item of visible) {
    const row = rows.find(candidate => candidate.matchId === item.matchId);
    if (!row?.fixture?.leg || included.has(row.matchId)) continue;
    const counterpart = rows.filter(candidate => areTwoLegs(row,candidate,format));
    const legs = [row,...(counterpart.length === 1 ? counterpart : [])].sort((a,b) => a.fixture!.leg! - b.fixture!.leg!);
    for (const leg of legs) included.add(leg.matchId);
    const matches = legs.map(matchDto);
    const first = matches[0]!;
    const complete = (legs.length === 2 || format?.legsPerTie === 1) &&
      matches.every(match => match.status === "confirmed" && match.home && match.away && match.result);
    if (!complete || !first.home || !first.away) {
      ties.push({ matches, aggregate: null, winner: null, pending: true });
      continue;
    }
    const aggregate = { first: first.home, second: first.away, firstGoals: 0, secondGoals: 0 };
    for (const match of matches) {
      const score = match.result!;
      const home = score.homeGoals + (score.extraTime?.homeGoals ?? 0);
      const away = score.awayGoals + (score.extraTime?.awayGoals ?? 0);
      if (match.home?.id === first.home.id) {
        aggregate.firstGoals += home;
        aggregate.secondGoals += away;
      } else {
        aggregate.firstGoals += away;
        aggregate.secondGoals += home;
      }
    }
    const decided = winnerId(first,matches,format);
    const winner = decided === first.home.id ? first.home : decided === first.away.id ? first.away : null;
    ties.push({ matches, aggregate: matches.length > 1 ? aggregate : null, winner, pending: !winner });
  }
  return ties;
}

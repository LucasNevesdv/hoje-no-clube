import type { CompetitionEdition, RoundRobinFormat } from "../../competition-catalog/domain/model.js";
import { leagueFixtures, roundRobinPairings, roundsPerLeg } from "../../competition-catalog/domain/league/fixtures.js";
import { applyScore, emptyStats, rankLeague, type LeagueScore } from "../../competition-catalog/domain/league/standings.js";
import { seededIndex } from "./initial-contracts.js";

export interface ScheduledMatch {
  id: string;
  editionId: string;
  phaseId: string;
  groupId: string;
  round: number;
  date: string;
  home: string;
  away: string;
}
export const LEGACY_PRE_ENTRY_SPORT_VERSION = 1;
export const PRE_ENTRY_SPORT_VERSION = 2;
type PreEntrySportVersion = typeof LEGACY_PRE_ENTRY_SPORT_VERSION | typeof PRE_ENTRY_SPORT_VERSION;
export interface AlignmentDefinition {
  edition: CompetitionEdition;
  datedMatches?: ScheduledMatch[];
  sportRulesVersion?: PreEntrySportVersion;
}

/** Unversioned definitions were materialized before these scheduling and ranking rules. */
export function storedSportVersion(definition: AlignmentDefinition): PreEntrySportVersion {
  const version = definition.sportRulesVersion ?? LEGACY_PRE_ENTRY_SPORT_VERSION;
  if (version !== LEGACY_PRE_ENTRY_SPORT_VERSION && version !== PRE_ENTRY_SPORT_VERSION) {
    throw new Error("UNSUPPORTED_PRE_ENTRY_SPORT_VERSION");
  }
  return version;
}
export interface Standing {
  clubId: string; position?: number; played: number; wins: number; draws: number; losses: number;
  goalsFor: number; goalsAgainst: number; awayGoals?: number; goalDifference: number; points: number;
  redCards?: number; yellowCards?: number;
}
export interface MatchDiscipline { homeRedCards: number; awayRedCards: number; homeYellowCards: number; awayYellowCards: number }
export interface MatchResult extends ScheduledMatch, Partial<MatchDiscipline> { homeGoals: number; awayGoals: number }
export class AlignmentDataMissing extends Error {
  constructor(readonly missing: string[]) { super(missing.join(", ")); }
}

export function prepareSchedule(definition: AlignmentDefinition, version = definition.sportRulesVersion ?? PRE_ENTRY_SPORT_VERSION): ScheduledMatch[] {
  const { edition } = definition;
  if (!edition.phases.length) throw new AlignmentDataMissing(["phases"]);
  const schedule: ScheduledMatch[] = [];
  const legacy = version === LEGACY_PRE_ENTRY_SPORT_VERSION;
  const knownGroups = new Set<string>();
  const phaseIds = new Set<string>();
  const datedByGroup = new Map<string, ScheduledMatch[]>();
  const groupKey = (phaseId: string, groupId: string) => JSON.stringify([phaseId, groupId]);
  if (!legacy) {
    for (const phase of edition.phases) {
      if (!phase.id.trim() || phaseIds.has(phase.id)) throw new Error(`INVALID_ALIGNMENT_PHASE:${phase.id}`);
      phaseIds.add(phase.id);
      for (const group of phase.groups) {
        const key = groupKey(phase.id, group.id);
        if (!group.id.trim() || knownGroups.has(key)) throw new Error(`INVALID_ALIGNMENT_GROUP:${key}`);
        knownGroups.add(key);
      }
    }
    for (const match of definition.datedMatches ?? []) {
      const key = groupKey(match.phaseId, match.groupId);
      if (match.editionId !== edition.id || !knownGroups.has(key)) throw new Error(`ORPHAN_DATED_MATCH:${match.id}`);
      const bucket = datedByGroup.get(key);
      if (bucket) bucket.push(match);
      else datedByGroup.set(key, [match]);
    }
  }
  for (const phase of edition.phases) {
    if (phase.format !== "round_robin" || !phase.roundRobin) throw new AlignmentDataMissing([`phase:${phase.id}:round_robin_regulation`]);
    const regulation = phase.roundRobin;
    if (!Number.isInteger(regulation.legsPerPairing) || regulation.legsPerPairing < 1) throw new AlignmentDataMissing([`phase:${phase.id}:legs`]);
    if (!phase.groups.length) throw new AlignmentDataMissing([`phase:${phase.id}:groups`]);
    for (const group of phase.groups) {
      const teams = [...(group.participantClubIds ?? [])].sort();
      if (teams.length < 2 || new Set(teams).size !== teams.length) throw new AlignmentDataMissing([`group:${group.id}:participants`]);
      const totalRounds = roundsPerLeg(teams.length) * regulation.legsPerPairing;
      const periods = edition.calendar.phasePeriods;
      const period = "value" in periods ? periods.value.find((entry) => entry.phaseId === phase.id)?.period : undefined;
      const dated = legacy
        ? definition.datedMatches?.filter(match => match.phaseId === phase.id && match.groupId === group.id)
        : datedByGroup.get(groupKey(phase.id, group.id));
      if (!legacy && period) {
        assertDate(period.startDate);
        assertDate(period.endDate);
        if (period.endDate < period.startDate) throw new Error(`INVALID_PHASE_PERIOD:${phase.id}`);
      }
      if (!dated?.length && !period) throw new AlignmentDataMissing([`phase:${phase.id}:dates`]);
      if (dated?.length && !legacy) {
        for (const match of dated) {
          if (match.round > totalRounds) throw new Error(`INVALID_MATCH_ROUND:${match.id}`);
        }
        const phaseWithMandates = {
          ...phase, roundRobin: { ...regulation,
            returnHomePolicy: regulation.returnHomePolicy ?? (regulation.legsPerPairing === 2 ? "reverse" as const : undefined) }
        };
        try {
          leagueFixtures(edition.id, phaseWithMandates, group, new Set(teams), dated);
        } catch (error) {
          if (!(error instanceof Error)) throw error;
          throw new Error(`${error.message}:${edition.id}:${phase.id}:${group.id}`, { cause: error });
        }
        schedule.push(...dated);
        continue;
      }
      if (dated?.length) {
        const seen = new Set<string>();
        const appearances = new Set<string>();
        const pairings = new Map<string, number>();
        for (const match of dated) {
          const key = `${match.round}:${match.home}:${match.away}`;
          if (match.editionId !== edition.id || !teams.includes(match.home) || !teams.includes(match.away) || match.home === match.away || seen.has(key)) throw new Error("INVALID_DATED_MATCH");
          assertDate(match.date); seen.add(key); schedule.push(match);
          if (!Number.isInteger(match.round) || match.round < 1 || match.round > totalRounds) throw new Error("INVALID_MATCH_ROUND");
          for (const club of [match.home,match.away]) {
            const appearance = `${match.round}:${club}`;
            if (appearances.has(appearance)) throw new Error("DUPLICATE_ROUND_APPEARANCE");
            appearances.add(appearance);
          }
          const pair = JSON.stringify([match.home,match.away].sort());
          pairings.set(pair,(pairings.get(pair) ?? 0)+1);
        }
        if (dated.length !== teams.length * (teams.length - 1) / 2 * regulation.legsPerPairing) throw new AlignmentDataMissing([`group:${group.id}:complete_schedule`]);
        if (pairings.size !== teams.length*(teams.length-1)/2 || [...pairings.values()].some(count=>count!==regulation.legsPerPairing)) throw new Error("INVALID_PAIRING_COUNT");
        continue;
      }
      assertDate(period!.startDate); assertDate(period!.endDate);
      if (period!.endDate < period!.startDate) throw new Error("INVALID_PHASE_PERIOD");
      const start = Date.parse(`${period!.startDate}T00:00:00Z`);
      const days = (Date.parse(`${period!.endDate}T00:00:00Z`) - start) / 86400000;
      if (!legacy && days + 1 < totalRounds) throw new Error(`PHASE_WINDOW_TOO_SHORT:${phase.id}:${group.id}`);
      const dates = Array.from({ length: totalRounds }, (_, index) =>
        new Date(start + Math.floor(days * index / Math.max(1, totalRounds - 1)) * 86400000).toISOString().slice(0, 10));
      for (const { round, home, away } of roundRobinPairings(teams, regulation.legsPerPairing, legacy ? "legacy" : "balanced")) {
        const date = dates[round - 1]!;
        schedule.push({ id: JSON.stringify([edition.id, phase.id, group.id, round, home, away]), editionId: edition.id, phaseId: phase.id, groupId: group.id, round, date, home, away });
      }
    }
  }
  if (!legacy) validateCivilSchedule(edition, schedule);
  if (new Set(schedule.map((match) => match.id)).size !== schedule.length) throw new Error("DUPLICATE_MATCH_ID");
  return schedule.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function validateCivilSchedule(edition: CompetitionEdition, schedule: ScheduledMatch[]): void {
  const { calendar } = edition;
  const first = "value" in calendar.officialStart ? calendar.officialStart.value : undefined;
  const last = "value" in calendar.officialEnd ? calendar.officialEnd.value : undefined;
  if (first) assertDate(first);
  if (last) assertDate(last);
  if (first && last && last < first) throw new Error(`INVALID_EDITION_WINDOW:${edition.id}`);
  const periods = new Map("value" in calendar.phasePeriods
    ? calendar.phasePeriods.value.map(entry => [entry.phaseId, entry.period]) : []);
  const appearances = new Map<string, string>();
  for (const match of schedule) {
    assertDate(match.date);
    const year = Number(match.date.slice(0, 4));
    const period = periods.get(match.phaseId);
    if ((first ? match.date < first : year < calendar.startYear) ||
        (last ? match.date > last : year > calendar.endYear) ||
        (period && (match.date < period.startDate || match.date > period.endDate))) {
      throw new Error(`MATCH_OUTSIDE_EDITION_OR_PHASE:${match.id}`);
    }
    for (const club of [match.home, match.away]) {
      const key = JSON.stringify([match.date, club]);
      const other = appearances.get(key);
      if (other !== undefined) throw new Error(`CLUB_DATE_COLLISION:${match.id}:${other}:${club}:${match.date}`);
      appearances.set(key, match.id);
    }
  }
}

export function matchRandom(seed: string, matchId: string): () => number {
  let state = seededIndex(seed, `pre-entry-v1:${matchId}`, 0xffffffff) || 1;
  return () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return ((state >>> 0) + 0.5) / 4294967296;
  };
}

/** Replaceable score model; callers own the saved seed and stable match identity. */
export function simulateScore(homeStrength: number, awayStrength: number, homeAdvantage: number, random: () => number): { homeGoals: number; awayGoals: number } {
  if (![homeStrength, awayStrength, homeAdvantage].every(Number.isFinite)) throw new Error("INVALID_CLUB_STRENGTH");
  const difference = (homeStrength - awayStrength) / 40;
  const poisson = (mean: number): number => {
    let probability = 1; let count = 0;
    do { probability *= random(); count += 1; } while (probability > Math.exp(-mean) && count < 20);
    return count - 1;
  };
  return { homeGoals: poisson(Math.max(0.15, Math.min(4, 1.2 + difference + homeAdvantage))), awayGoals: poisson(Math.max(0.15, Math.min(4, 1.2 - difference))) };
}

export function simulateDiscipline(random: () => number): MatchDiscipline {
  return {
    homeRedCards: random() < 0.055 ? 1 : 0,
    awayRedCards: random() < 0.055 ? 1 : 0,
    homeYellowCards: Math.floor(random() * 4),
    awayYellowCards: Math.floor(random() * 4)
  };
}

const preEntryTiebreakers = new Set([
  "wins", "goal_difference", "goals_for", "away_goals", "head_to_head_points", "head_to_head_goal_difference",
  "head_to_head_goals_for", "head_to_head_away_goals", "red_cards", "yellow_cards", "fair_play", "playoff_match", "draw_lots"
]);
function validateStandingRules(regulation: RoundRobinFormat): void {
  if (regulation.tiebreakers.some(criterion => !preEntryTiebreakers.has(criterion))) {
    throw new AlignmentDataMissing(["supported_tiebreakers"]);
  }
}

export function calculateStandings(clubIds: string[], results: MatchResult[], regulation: RoundRobinFormat,
  tieSeed = "standing-v1", version: PreEntrySportVersion = PRE_ENTRY_SPORT_VERSION): Standing[] {
  if (version === LEGACY_PRE_ENTRY_SPORT_VERSION) return calculateLegacyStandings(clubIds, results, regulation, tieSeed);
  validateStandingRules(regulation);
  const table = new Map(clubIds.map(id => [id, emptyStats(id)]));
  if (table.size !== clubIds.length) throw new Error("INVALID_STANDING_PARTICIPANTS");
  const ids = new Set<string>();
  const scores: LeagueScore[] = [];
  for (const result of results) {
    if (ids.has(result.id)) throw new Error("DUPLICATE_RESULT");
    ids.add(result.id);
    const home = table.get(result.home);
    const away = table.get(result.away);
    if (!home || !away || home === away) throw new Error("INVALID_RESULT_PARTICIPANTS");
    const score = {
      ...result,
      homeFairPlay: result.homeRedCards !== undefined && result.homeYellowCards !== undefined
        ? result.homeRedCards * 3 + result.homeYellowCards : undefined,
      awayFairPlay: result.awayRedCards !== undefined && result.awayYellowCards !== undefined
        ? result.awayRedCards * 3 + result.awayYellowCards : undefined
    };
    scores.push(score);
    const [homeAfter, awayAfter] = applyScore(home, away, score, regulation);
    table.set(home.clubId, homeAfter);
    table.set(away.clubId, awayAfter);
  }
  const ranking = rankLeague([...table.values()], scores, regulation, id => seededIndex(tieSeed, `standing-lot:${id}`, 2 ** 32));
  return ranking.rows.map(({ fairPlay, redCards, yellowCards, ...row }) => {
    void fairPlay;
    return { ...row, ...(redCards === null ? {} : { redCards }), ...(yellowCards === null ? {} : { yellowCards }) };
  });
}

type H2HCriterion = "head_to_head_points" | "head_to_head_goal_difference" | "head_to_head_goals_for" | "head_to_head_away_goals";
const h2hCriteria = new Set<H2HCriterion>(["head_to_head_points", "head_to_head_goal_difference", "head_to_head_goals_for", "head_to_head_away_goals"]);

function calculateLegacyStandings(clubIds: string[], results: MatchResult[], regulation: RoundRobinFormat, tieSeed: string): Standing[] {
  const table = new Map(clubIds.map((clubId) => [clubId, { clubId, position: 0, played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, awayGoals: 0, goalDifference: 0, points: 0, redCards: 0, yellowCards: 0 }]));
  const ids = new Set<string>();
  for (const match of results) {
    if (ids.has(match.id)) throw new Error("DUPLICATE_RESULT");
    ids.add(match.id);
    const home = table.get(match.home); const away = table.get(match.away);
    if (!home || !away || home === away) throw new Error("INVALID_RESULT_PARTICIPANTS");
    for (const [row, scored, conceded, redCards, yellowCards, isAway] of [
      [home, match.homeGoals, match.awayGoals, match.homeRedCards ?? 0, match.homeYellowCards ?? 0, false],
      [away, match.awayGoals, match.homeGoals, match.awayRedCards ?? 0, match.awayYellowCards ?? 0, true]
    ] as const) {
      if (!Number.isInteger(scored) || scored < 0) throw new Error("INVALID_RESULT_SCORE");
      if (!Number.isInteger(redCards) || redCards < 0 || !Number.isInteger(yellowCards) || yellowCards < 0) throw new Error("INVALID_RESULT_DISCIPLINE");
      row.played += 1; row.goalsFor += scored; row.goalsAgainst += conceded; row.goalDifference += scored - conceded;
      if (isAway) row.awayGoals += scored;
      row.redCards += redCards; row.yellowCards += yellowCards;
      if (scored > conceded) { row.wins += 1; row.points += regulation.pointsForWin; }
      else if (scored === conceded) { row.draws += 1; row.points += regulation.pointsForDraw; }
      else { row.losses += 1; row.points += regulation.pointsForLoss; }
    }
  }
  validateStandingRules(regulation);
  const advanced = regulation.headToHeadPolicy !== undefined || regulation.tiebreakers.some((criterion) =>
    h2hCriteria.has(criterion as H2HCriterion) || ["away_goals", "red_cards", "yellow_cards", "fair_play", "playoff_match", "draw_lots"].includes(criterion)
  );
  if (!advanced) {
    return [...table.values()].sort((a, b) => {
      if (a.points !== b.points) return b.points - a.points;
      for (const criterion of regulation.tiebreakers) {
        const field = criterion === "wins" ? "wins" : criterion === "goal_difference" ? "goalDifference" : "goalsFor";
        if (a[field] !== b[field]) return b[field] - a[field];
      }
      return a.clubId.localeCompare(b.clubId);
    }).map((row) => {
      const { position, awayGoals, redCards, yellowCards, ...legacy } = row;
      void position; void awayGoals; void redCards; void yellowCards;
      return legacy;
    });
  }
  const h2hIndex = regulation.tiebreakers.findIndex((criterion) => h2hCriteria.has(criterion as H2HCriterion));
  const beforeH2H = h2hIndex < 0 ? regulation.tiebreakers : regulation.tiebreakers.slice(0, h2hIndex);
  const afterH2H = h2hIndex < 0 ? [] : regulation.tiebreakers.slice(h2hIndex).filter((criterion) => !h2hCriteria.has(criterion as H2HCriterion));
  const compareCriterion = (left: Standing, right: Standing, criterion: string, h2h?: Map<string, H2HStanding>): number => {
    const leftDirect = h2h?.get(left.clubId); const rightDirect = h2h?.get(right.clubId);
    const directFields: Record<H2HCriterion, keyof H2HStanding> = {
      head_to_head_points: "points", head_to_head_goal_difference: "goalDifference",
      head_to_head_goals_for: "goalsFor", head_to_head_away_goals: "awayGoals"
    };
    if (criterion in directFields) {
      const field = directFields[criterion as H2HCriterion];
      return (rightDirect?.[field] ?? 0) - (leftDirect?.[field] ?? 0);
    }
    if (criterion === "red_cards") return (left.redCards ?? 0) - (right.redCards ?? 0);
    if (criterion === "yellow_cards") return (left.yellowCards ?? 0) - (right.yellowCards ?? 0);
    if (criterion === "fair_play") return ((left.redCards ?? 0) * 3 + (left.yellowCards ?? 0)) - ((right.redCards ?? 0) * 3 + (right.yellowCards ?? 0));
    if (criterion === "draw_lots") return seededIndex(tieSeed, `standing-lot:${left.clubId}`, 2 ** 32) - seededIndex(tieSeed, `standing-lot:${right.clubId}`, 2 ** 32);
    if (criterion === "playoff_match") return 0;
    const field: Record<string, keyof Standing> = { wins: "wins", goal_difference: "goalDifference", goals_for: "goalsFor", away_goals: "awayGoals" };
    const key = field[criterion];
    if (!key) throw new AlignmentDataMissing(["supported_tiebreakers"]);
    return Number(right[key]) - Number(left[key]);
  };
  const compareBy = (left: Standing, right: Standing, criteria: string[], h2h?: Map<string, H2HStanding>, useTablePoints = true): number => {
    if (useTablePoints && left.points !== right.points) return right.points - left.points;
    for (const criterion of criteria) {
      const compared = compareCriterion(left, right, criterion, h2h);
      if (compared) return compared;
    }
    return 0;
  };
  const groupBy = (rows: Standing[], criteria: string[], h2h?: Map<string, H2HStanding>, useTablePoints = true): Standing[][] => {
    const sorted = [...rows].sort((a, b) => compareBy(a, b, criteria, h2h, useTablePoints) || a.clubId.localeCompare(b.clubId));
    const groups: Standing[][] = [];
    for (const row of sorted) {
      const prior = groups.at(-1);
      if (!prior || compareBy(prior[0]!, row, criteria, h2h, useTablePoints) !== 0) groups.push([row]);
      else prior.push(row);
    }
    return groups;
  };
  const directTable = (clubGroup: Standing[], requireCompleteSeason: boolean): Map<string, H2HStanding> | null => {
    const groupIds = new Set(clubGroup.map((row) => row.clubId));
    const directResults = results.filter((match) => groupIds.has(match.home) && groupIds.has(match.away));
    const expected = clubGroup.length * (clubGroup.length - 1) / 2 * regulation.legsPerPairing;
    if (requireCompleteSeason && directResults.length !== expected) return null;
    const direct = new Map<string, H2HStanding>(clubGroup.map((row) => [row.clubId, { points: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, awayGoals: 0 }]));
    for (const match of directResults) {
      const homeDirect = direct.get(match.home)!; const awayDirect = direct.get(match.away)!;
      homeDirect.goalsFor += match.homeGoals; homeDirect.goalsAgainst += match.awayGoals;
      awayDirect.goalsFor += match.awayGoals; awayDirect.goalsAgainst += match.homeGoals; awayDirect.awayGoals += match.awayGoals;
      if (match.homeGoals > match.awayGoals) { homeDirect.points += regulation.pointsForWin; awayDirect.points += regulation.pointsForLoss; }
      else if (match.homeGoals < match.awayGoals) { awayDirect.points += regulation.pointsForWin; homeDirect.points += regulation.pointsForLoss; }
      else { homeDirect.points += regulation.pointsForDraw; awayDirect.points += regulation.pointsForDraw; }
    }
    for (const row of direct.values()) row.goalDifference = row.goalsFor - row.goalsAgainst;
    return direct;
  };

  const rows = [...table.values()];
  const resolved: Array<{ row: Standing; rank: number }> = [];
  let position = 1;
  for (const pointsGroup of groupBy(rows, beforeH2H)) {
    let subsequentGroups: Standing[][];
    if (h2hIndex < 0) {
      subsequentGroups = groupBy(pointsGroup, []);
    } else {
      const policy = regulation.headToHeadPolicy ?? "exactly_two_clubs";
      const direct = pointsGroup.length > 1 && (policy === "all_tied_clubs" || pointsGroup.length === 2)
        ? directTable(pointsGroup, policy === "all_tied_clubs")
        : null;
      if (direct) {
        subsequentGroups = groupBy(pointsGroup, regulation.tiebreakers.slice(h2hIndex).filter((criterion) => h2hCriteria.has(criterion as H2HCriterion)), direct, false)
          .flatMap((h2hGroup) => groupBy(h2hGroup, afterH2H));
      } else if (regulation.incompleteHeadToHead === "share_position_after_preceding") {
        subsequentGroups = [pointsGroup];
      } else {
        subsequentGroups = groupBy(pointsGroup, afterH2H);
      }
    }
    for (const finalGroup of subsequentGroups) {
      for (const row of finalGroup) resolved.push({ row, rank: position });
      position += finalGroup.length;
    }
  }
  return resolved.map(({ row, rank }) => ({ ...row, position: rank }));
}

interface H2HStanding { points: number; goalsFor: number; goalsAgainst: number; goalDifference: number; awayGoals: number }

function assertDate(date: string): void {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) throw new Error("INVALID_MATCH_DATE");
}

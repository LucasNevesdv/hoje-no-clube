import type { RoundRobinFormat, Tiebreaker } from "../model.js";

export interface LeagueStats {
  clubId: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  awayGoals: number;
  redCards: number | null;
  yellowCards: number | null;
  /** Penalty points supplied by the competition. Fewer points rank higher. */
  fairPlay: number | null;
}

export interface LeagueScore {
  home: string;
  away: string;
  homeGoals: number;
  awayGoals: number;
  homeRedCards?: number;
  awayRedCards?: number;
  homeYellowCards?: number;
  awayYellowCards?: number;
  homeFairPlay?: number;
  awayFairPlay?: number;
}

export interface LeagueRanking {
  rows: (LeagueStats & { position: number })[];
  explanations: { criterion: "points" | Tiebreaker; groups: string[][]; referenceClubIds?: string[] }[];
  pending: { clubIds: string[]; reason: LeagueTieReason; criterion?: Tiebreaker }[];
}

export type LeagueTieReason =
  | "equal_after_all_criteria"
  | "head_to_head_policy_unspecified"
  | "incomplete_head_to_head_policy_unspecified"
  | "incomplete_head_to_head"
  | "head_to_head_reapplication_unspecified"
  | "external_resolution_required"
  | "missing_discipline"
  | "unsupported_criterion";

export function emptyStats(clubId: string): LeagueStats {
  return { clubId, played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0,
    goalDifference: 0, points: 0, awayGoals: 0, redCards: 0, yellowCards: 0, fairPlay: 0 };
}

function natural(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("INVALID_LEAGUE_STAT");
  return value;
}

function accumulate(previous: number | null, next?: number): number | null {
  if (next !== undefined) natural(next);
  if (previous === null || next === undefined) return null;
  return natural(previous + next);
}

function update(row: LeagueStats, scored: number, conceded: number, away: boolean, rules: RoundRobinFormat,
  red: number | undefined, yellow: number | undefined, fairPlay: number | undefined): LeagueStats {
  const win = scored > conceded;
  const draw = scored === conceded;
  const awarded = win ? rules.pointsForWin : draw ? rules.pointsForDraw : rules.pointsForLoss;
  const goalsFor = natural(row.goalsFor + scored);
  const goalsAgainst = natural(row.goalsAgainst + conceded);
  return {
    clubId: row.clubId, played: natural(row.played + 1), wins: natural(row.wins + Number(win)),
    draws: natural(row.draws + Number(draw)), losses: natural(row.losses + Number(!win && !draw)),
    goalsFor, goalsAgainst, goalDifference: goalsFor - goalsAgainst,
    points: natural(row.points + natural(awarded)), awayGoals: natural(row.awayGoals + (away ? scored : 0)),
    redCards: accumulate(row.redCards, red), yellowCards: accumulate(row.yellowCards, yellow),
    fairPlay: accumulate(row.fairPlay, fairPlay)
  };
}

export function applyScore(home: LeagueStats, away: LeagueStats, score: LeagueScore,
  rules: RoundRobinFormat): [LeagueStats, LeagueStats] {
  if (home.clubId === away.clubId || score.home !== home.clubId || score.away !== away.clubId)
    throw new Error("INVALID_LEAGUE_OPPONENTS");
  natural(score.homeGoals);
  natural(score.awayGoals);
  return [
    update(home,score.homeGoals,score.awayGoals,false,rules,score.homeRedCards,score.homeYellowCards,score.homeFairPlay),
    update(away,score.awayGoals,score.homeGoals,true,rules,score.awayRedCards,score.awayYellowCards,score.awayFairPlay)
  ];
}

type DirectCriterion = Extract<Tiebreaker, `head_to_head_${string}`>;
const directFields: Record<DirectCriterion, keyof Pick<LeagueStats, "points" | "goalDifference" | "goalsFor" | "awayGoals">> = {
  head_to_head_points: "points", head_to_head_goal_difference: "goalDifference",
  head_to_head_goals_for: "goalsFor", head_to_head_away_goals: "awayGoals"
};
function isDirect(rule: Tiebreaker): rule is DirectCriterion { return Object.hasOwn(directFields,rule); }

const overallFields = {
  wins: "wins", goal_difference: "goalDifference", goals_for: "goalsFor", away_goals: "awayGoals",
  red_cards: "redCards", yellow_cards: "yellowCards", fair_play: "fairPlay"
} as const;

interface MiniTable {
  start: number;
  rows: Map<string, LeagueStats>;
  complete: boolean;
}
function miniTable(clubs: LeagueStats[], scores: readonly LeagueScore[], rules: RoundRobinFormat, start: number): MiniTable {
  const rows = new Map(clubs.map(row => [row.clubId, emptyStats(row.clubId)]));
  const played = new Map<string, number>();
  for (const score of scores) {
    const home = rows.get(score.home);
    const away = rows.get(score.away);
    if (!home || !away) continue;
    const pair = JSON.stringify([score.home, score.away].sort());
    played.set(pair, (played.get(pair) ?? 0) + 1);
    const [homeAfter, awayAfter] = applyScore(home, away, score, rules);
    rows.set(home.clubId, homeAfter);
    rows.set(away.clubId, awayAfter);
  }
  const complete = played.size === clubs.length * (clubs.length - 1) / 2 &&
    [...played.values()].every(count => count === rules.legsPerPairing);
  return { start, rows, complete };
}

type Groups = LeagueStats[][];
type Trace = Pick<LeagueRanking,"explanations" | "pending">;

function orderedGroups(rows: LeagueStats[], value: (row: LeagueStats) => number): Groups {
  const buckets = new Map<number, LeagueStats[]>();
  for (const row of rows) {
    const key = value(row);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(row);
    else buckets.set(key,[row]);
  }
  return [...buckets.entries()].sort(([a],[b]) => b - a).map(([,group]) => group);
}

function ids(rows: LeagueStats[]): string[] { return rows.map(row => row.clubId); }

export function rankLeague(rows: readonly LeagueStats[], results: readonly LeagueScore[], rules: RoundRobinFormat,
  drawLot?: (clubId: string) => number): LeagueRanking {
  const trace: Trace = { explanations: [], pending: [] };
  // IDs only stabilise presentation within a shared position and the explanations.
  const display = [...rows].sort((a,b) => a.clubId < b.clubId ? -1 : a.clubId > b.clubId ? 1 : 0);
  const byPoints = orderedGroups(display, row => row.points);
  if (byPoints.length > 1) trace.explanations.push({criterion:"points", groups:byPoints.map(ids)});

  function resolve(block: LeagueStats[], index: number, output: Trace, reference?: MiniTable, checkReapplication = true): Groups {
    if (block.length < 2) return [block];
    const criterion = rules.tiebreakers[index];
    const unresolved = (reason: LeagueTieReason): Groups => {
      output.pending.push(criterion ? {clubIds:ids(block),criterion,reason} : {clubIds:ids(block),reason});
      return [block];
    };
    if (!criterion) return unresolved("equal_after_all_criteria");
    let direct = reference;
    let groups: Groups;
    if (isDirect(criterion)) {
      if (!direct) {
        if (block.length !== 2 && !rules.headToHeadPolicy) return unresolved("head_to_head_policy_unspecified");
        if (block.length !== 2 && rules.headToHeadPolicy === "exactly_two_clubs")
          return resolve(block,index+1,output,undefined,checkReapplication);
        direct = miniTable(block,results,rules,index);
      }
      if (!direct.complete) {
        if (rules.incompleteHeadToHead === "continue_other_tiebreakers")
          return resolve(block,index+1,output,undefined,checkReapplication);
        return unresolved(rules.incompleteHeadToHead ? "incomplete_head_to_head" : "incomplete_head_to_head_policy_unspecified");
      }
      const mini = direct.rows;
      groups = orderedGroups(block,row => mini.get(row.clubId)![directFields[criterion]]);
    } else if (criterion === "draw_lots" && drawLot) {
      groups = orderedGroups(block, row => -drawLot(row.clubId));
    } else if (criterion === "draw_lots" || criterion === "playoff_match" || criterion === "other_configured") {
      return unresolved("external_resolution_required");
    } else {
      const field = overallFields[criterion];
      if (!field) return unresolved("unsupported_criterion");
      if (block.some(row => row[field] === null)) return unresolved("missing_discipline");
      const direction = field === "redCards" || field === "yellowCards" || field === "fairPlay" ? -1 : 1;
      groups = orderedGroups(block,row => direction * row[field]!);
    }
    if (groups.length === 1) return resolve(block,index+1,output,direct,checkReapplication);
    const explanation: LeagueRanking["explanations"][number] = { criterion, groups:groups.map(ids) };
    if (isDirect(criterion)) explanation.referenceClubIds = [...direct!.rows.keys()];
    output.explanations.push(explanation);
    return groups.flatMap(group => {
      if (group.length === 1) return [group];
      const branch: Trace = { explanations: [], pending: [] };
      const ordinary = resolve(group,index+1,branch,isDirect(criterion) ? direct : undefined,checkReapplication);
      if (isDirect(criterion) && direct && checkReapplication) {
        // Some leagues restart direct criteria after a partial split, others keep the original
        // mini-table. The catalog has no field choosing between these two regulations.
        const reapplied = resolve(group,direct.start,{explanations:[],pending:[]},undefined,false);
        if (JSON.stringify(reapplied.map(ids)) !== JSON.stringify(ordinary.map(ids))) {
          output.pending.push({clubIds:ids(group),criterion,reason:"head_to_head_reapplication_unspecified"});
          return [group];
        }
      }
      output.pending.push(...branch.pending);
      output.explanations.push(...branch.explanations);
      return ordinary;
    });
  }

  const sorted = byPoints.flatMap(group => resolve(group,0,trace));
  let position = 1;
  const ranked = sorted.flatMap(group => {
    const rankedGroup = group.map(row => ({...row, position}));
    position += group.length;
    return rankedGroup;
  });
  return {rows:ranked,...trace};
}

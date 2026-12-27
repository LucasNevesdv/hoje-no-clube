import { describe, expect, test } from "vitest";
import type { RoundRobinFormat } from "../../src/modules/competition-catalog/domain/model.js";
import { applyScore, emptyStats, rankLeague, type LeagueScore } from "../../src/modules/competition-catalog/domain/league/standings.js";

const base: RoundRobinFormat = {
  legsPerPairing: 1, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0,
  tiebreakers: ["goal_difference", "goals_for"]
};
const match = (home: string, away: string, homeGoals: number, awayGoals: number): LeagueScore =>
  ({ home, away, homeGoals, awayGoals });
function table(clubs: string[], scores: LeagueScore[], overrides: Partial<RoundRobinFormat> = {}) {
  const rules = { ...base, ...overrides };
  const rows = new Map(clubs.map(id => [id, emptyStats(id)]));
  for (const score of scores) {
    const [home, away] = applyScore(rows.get(score.home)!, rows.get(score.away)!, score, rules);
    rows.set(home.clubId, home);
    rows.set(away.clubId, away);
  }
  return rankLeague([...rows.values()], scores, rules);
}

describe("league standings", () => {
  const three = [match("A", "B", 1, 0), match("C", "A", 1, 0), match("B", "C", 4, 0)];
  test("three-way mini-table uses all three games, including the 4–0", () => {
    const ranked = table(["C", "A", "B"], three, { headToHeadPolicy: "all_tied_clubs",
      tiebreakers: ["wins", "head_to_head_points", "head_to_head_goal_difference"] });
    expect(ranked.rows.map(r => [r.clubId, r.position, r.points])).toEqual([["B",1,3], ["A",2,3], ["C",3,3]]);
    expect(ranked.pending).toEqual([]);
    expect(ranked.explanations).toContainEqual({ criterion: "head_to_head_goal_difference",
      groups: [["B"], ["A"], ["C"]], referenceClubIds: ["A","B","C"] });
  });
  test("changing precedence changes the top club in the two-way test", () => {
    const scores = [...three, match("A","D",1,0), match("B","D",5,0), match("D","C",1,0)];
    for (const [criteria, expected] of [
      [["head_to_head_points","goal_difference"], ["A","B","D","C"]],
      [["goal_difference","head_to_head_points"], ["B","A","C","D"]]
    ] as const) {
      const ranked = table(["A","B","C","D"], scores, { tiebreakers:[...criteria], headToHeadPolicy:"exactly_two_clubs" });
      expect(ranked.rows.map(row => row.clubId)).toEqual(expected);
    }
  });
  test("QA-42 preserves an overall criterion placed between two head-to-head criteria", () => {
    const ranked = table(["A","B","C"], [match("A","B",3,0),match("B","A",1,0),match("A","C",1,0),match("B","C",6,0)],
      { legsPerPairing:2, headToHeadPolicy:"all_tied_clubs", tiebreakers:["head_to_head_points","goal_difference","head_to_head_goals_for"] });
    expect(ranked.rows.map(row => row.clubId)).toEqual(["B","A","C"]);
    expect(ranked.explanations.at(-1)?.criterion).toBe("goal_difference");
  });
  test("an incomplete two-leg mini-table obeys each edition's policy", () => {
    const scores = [match("A","B",1,0),match("B","C",5,0)];
    const rule: Partial<RoundRobinFormat> = { legsPerPairing:2, headToHeadPolicy:"exactly_two_clubs",
      tiebreakers:["head_to_head_points","goal_difference"] };
    const next = table(["A","B","C"], scores, {...rule,incompleteHeadToHead:"continue_other_tiebreakers"});
    const share = table(["A","B","C"], scores, {...rule,incompleteHeadToHead:"share_position_after_preceding"});
    expect(next.rows.map(r => r.clubId)).toEqual(["B","A","C"]);
    expect(share.rows.map(r => r.position)).toEqual([1,1,3]);
    expect(share.pending[0]?.reason).toBe("incomplete_head_to_head");
  });
  test("a criterion limited to two teams cannot resolve a three-way tie", () => {
    const ranked = table(["C","B","A"],three,{headToHeadPolicy:"exactly_two_clubs",
      tiebreakers:["head_to_head_goal_difference","away_goals"]});
    expect(ranked.rows.map(r => r.position)).toEqual([1,1,1]);
    expect(ranked.pending).toEqual([{clubIds:["A","B","C"],reason:"equal_after_all_criteria"}]);
    const undeclared = table(["C","B","A"],three,{tiebreakers:["head_to_head_goal_difference"]});
    expect(undeclared.pending[0]?.reason).toBe("head_to_head_policy_unspecified");
  });
  test("regulation needed when recalculating a smaller mini-table would change its standings", () => {
    const scores = [match("A","B",4,3),match("B","C",2,0),match("C","A",3,0),
      match("A","D",3,0),match("B","D",3,0),match("C","D",0,0),match("C","E",0,0),match("C","F",0,0)];
    // A, B and C all have six points. B and C tie on +1 in the complete mini-table.
    // B beat C 2–0. Using all three for goals scored puts B (5) before C (3) as well.
    const rules: Partial<RoundRobinFormat> = { headToHeadPolicy:"all_tied_clubs",
      tiebreakers:["head_to_head_goal_difference","head_to_head_goals_for"] };
    const agreed = table(["A","B","C","D","E","F"],scores,rules);
    expect(agreed.rows.slice(0,3).map(r => [r.clubId,r.position])).toEqual([["B",1],["C",2],["A",3]]);
    // No configured criterion separates them; reapplying the direct difference would.
    const tied = table(["A","B","C","D","E","F"],scores, { ...rules,tiebreakers:["head_to_head_goal_difference"] });
    expect(tied.rows.slice(0,3).map(r => r.position)).toEqual([1,1,3]);
    expect(tied.pending).toContainEqual({clubIds:["B","C"],criterion:"head_to_head_goal_difference",reason:"head_to_head_reapplication_unspecified"});
  });
  test.each(["red_cards","yellow_cards","fair_play"] as const)("only declared %s data separates clubs", criterion => {
    const scores: LeagueScore[] = [{...match("A","B",0,0),homeRedCards:3,awayRedCards:2,homeYellowCards:0,
      awayYellowCards:1,homeFairPlay:5,awayFairPlay:3}];
    expect(table(["A","B"],scores,{tiebreakers:[criterion]}).rows[0]?.clubId)
      .toBe(criterion === "yellow_cards" ? "A" : "B");
    const missing = table(["A","B"], [match("A","B",0,0)], {tiebreakers:[criterion,"wins"]});
    expect(missing.rows.map(r => r.position)).toEqual([1,1]);
    expect(missing.pending[0]?.reason).toBe("missing_discipline");
  });
  test("missing discipline stays unknown after a subsequent match with known cards", () => {
    const first = applyScore(emptyStats("A"),emptyStats("B"),{...match("A","B",0,0),
      homeYellowCards:0,awayRedCards:0,awayFairPlay:0},base);
    const second = applyScore(first[1],first[0],{...match("B","A",0,0),awayRedCards:3,homeRedCards:0,
      awayYellowCards:2,homeYellowCards:1,homeFairPlay:1,awayFairPlay:3},base);
    expect(second[0]).toMatchObject({redCards:0,yellowCards:null,fairPlay:1});
    expect(second[1]).toMatchObject({redCards:null,yellowCards:2,fairPlay:null});
    const ranked=rankLeague(second,[],{...base,tiebreakers:["red_cards","yellow_cards"]});
    expect(ranked.pending[0]).toEqual({clubIds:["A","B"],criterion:"red_cards",reason:"missing_discipline"});
  });
  test.each(["draw_lots","playoff_match","other_configured"] as const)("unresolved %s preserves shared rank", criterion => {
    const ranked = table(["X","Y"],[match("X","Y",0,0)],{tiebreakers:[criterion]});
    expect(ranked.rows.map(r=>r.position)).toEqual([1,1]);
    expect(ranked.pending[0]?.criterion).toBe(criterion);
  });
  test("away goals isolate the visiting club, both generally and within the mini-table", () => {
    const scores = [match("A","B",2,1),match("B","A",1,0)];
    for (const criterion of ["away_goals","head_to_head_away_goals"] as const) {
      expect(table(["A","B"],scores,{legsPerPairing:2,headToHeadPolicy:"exactly_two_clubs",
        tiebreakers:[criterion]}).rows.map(r=>[r.clubId,r.position])).toEqual([["B",1],["A",2]]);
    }
  });
  test("malformed or overflowing results cannot mutate either row", () => {
    const a=emptyStats("A"), b=emptyStats("B");
    for (const score of [match("A","B",-1,1),match("A","B",1.5,0),match("A","B",Infinity,0),
      {...match("A","B",0,0),awayFairPlay:-1},{...match("A","B",0,0),homeYellowCards:null} as unknown as LeagueScore]) {
      expect(()=>applyScore(a,b,score,base)).toThrow();
    }
    expect(()=>applyScore({...a,goalsFor:Number.MAX_SAFE_INTEGER},b,match("A","B",1,0),base)).toThrow();
    expect([a,b]).toEqual([emptyStats("A"),emptyStats("B")]);
  });
});

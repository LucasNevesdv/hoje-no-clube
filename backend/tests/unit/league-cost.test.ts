import { performance } from "node:perf_hooks";
import { expect, test } from "vitest";
import { LeagueEngine } from "../../src/modules/competition-catalog/domain/league/league-engine.js";
import type { CompetitionPhase } from "../../src/modules/competition-catalog/domain/model.js";

test("processes a 380-match league beside 31 independent groups", () => {
  const groups = Array.from({ length:32 }, (_,n) => ({
    id:String(n), name:`Group ${n}`,
    participantClubIds:Array.from({length:20}, (_,c) => `club-${n}-${String(c).padStart(2,"0")}`)
  }));
  const phase: CompetitionPhase = { id:"stage",name:"Stage",format:"round_robin",groups,
    roundRobin:{legsPerPairing:2,pointsForWin:3,pointsForDraw:1,pointsForLoss:0,tiebreakers:["wins","goal_difference"]} };
  const scope = {accountId:"qa",saveId:"qa",editionId:"qa"};
  const league = new LeagueEngine({...scope,rulesVersion:"v1",phases:[phase],
    knownClubs:new Set(groups.flatMap(group => group.participantClubIds))});
  const fixtures = league.listFixtures(phase.id,"0");
  const start = performance.now();
  for (const fixture of fixtures) {
    const homeWins = fixture.home < fixture.away;
    league.applyResult({...scope,phaseId:phase.id,groupId:"0",id:`result/${fixture.id}`,fixtureId:fixture.id,
      date:"2027-12-18",status:"confirmed",home:fixture.home,away:fixture.away,
      homeGoals:homeWins ? 1 : 0,awayGoals:homeWins ? 0 : 1});
  }
  const elapsed = performance.now()-start;
  expect(fixtures).toHaveLength(380);
  expect(league.standings(phase.id,"0").rows.map(row=>row.played)).toEqual(Array(20).fill(38));
  expect(league.events().map(event=>event.type)).toEqual(["league.group-completed"]);
  for (const group of groups.slice(1))
    expect(league.standings(phase.id,group.id).rows.every(row=>row.played === 0)).toBe(true);
  console.info(`League cost: 380 results, 32 groups, 640 clubs, ${elapsed.toFixed(2)} ms (${process.version})`);
});

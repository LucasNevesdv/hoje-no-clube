import { expect, test } from "vitest";
import type { CompetitionPhase } from "../../src/modules/competition-catalog/domain/model.js";
import { LeagueEngine, type LeagueConfig } from "../../src/modules/competition-catalog/domain/league/league-engine.js";

const config: LeagueConfig = {
  accountId: "account", saveId: "save", editionId: "edition", rulesVersion: "2027",
  knownClubs: new Set(["A", "B"]),
  phases: [{
    id: "qualification", name: "Grupos", format: "round_robin",
    groups: [{ id: "division", name: "Divisão" },
      { id: "north", name: "Norte", parentGroupId: "division", participantClubIds: ["A","B"] }],
    roundRobin: { legsPerPairing: 1, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0, tiebreakers: ["wins"] }
  }]
};
const fixture = { id: "one", editionId: "edition", phaseId: "qualification", groupId: "north",
  home: "A", away: "B", leg: 1, round: 1, date: "2027-06-03" };
const result = { ...fixture, id: "result", fixtureId: fixture.id, accountId: "account", saveId: "save",
  status: "confirmed" as const, date: "2027-06-04", homeGoals: 1, awayGoals: 0 };

test.each(["scheduled","postponed","unconfirmed"] as const)("preserves %s before explicit confirmation", status => {
  const league = new LeagueEngine({ ...config, fixtures: [{ ...fixture, status }] });
  expect(league.matches("qualification","north")).toEqual([{ ...fixture, status, result: null }]);
  expect(league.standings("qualification","north").rows.every(row => row.played === 0)).toBe(true);
  expect(league.events()).toEqual([]);
  expect(() => league.applyResult({ ...result, date:"2027-06-02" })).toThrow();
  expect(league.applyResult(result).at(-1)).toMatchObject({ championClubId:"A", effectiveDate:"2027-06-04" });
  expect(league.matches("qualification","north")[0]).toMatchObject({ status:"confirmed",date:"2027-06-03",
    result:{date:"2027-06-04",homeGoals:1,awayGoals:0} });
  expect(league.applyResult(result)).toEqual([]);
});

test("a qualifying group cannot crown the winner of a subsequent knockout phase", () => {
  const knockout: CompetitionPhase = { id:"final", name:"Final", format:"knockout", groups:[] };
  const league = new LeagueEngine({ ...config, fixtures:[fixture], phases:[...config.phases,knockout] });
  expect(league.applyResult(result).map(event => [event.type,event.championClubId])).toEqual([
    ["league.group-completed",null],["league.phase-completed",null]
  ]);
});

test("a declared qualification-only group ends without issuing a league title or an award signal", () => {
  const league = new LeagueEngine({ ...config, fixtures:[fixture], titleGroup:null });
  expect(league.applyResult(result).map(event => [event.type,event.championClubId])).toEqual([
    ["league.group-completed",null],["league.phase-completed",null]
  ]);
  expect(league.applyResult(result)).toEqual([]);
});

test("a published group's fixtures coexist with a generated schedule for a different group", () => {
  const phase = config.phases[0]!;
  const league = new LeagueEngine({ ...config, knownClubs:new Set(["A","B","C","D"]),fixtures:[fixture],
    phases:[{ ...phase, groups:[...phase.groups,{id:"south",name:"Sul",parentGroupId:"division",participantClubIds:["C","D"]}] }] });
  expect(league.listFixtures(phase.id,"north")).toEqual([fixture]);
  expect(league.listFixtures(phase.id,"south")).toMatchObject([{home:"C",away:"D",groupId:"south",round:1}]);
});

test("the transition graph determines the title table regardless of phase array or delivery order", () => {
  const qualifier = config.phases[0]!;
  const final = { ...qualifier, id:"final", name:"Final" };
  const phases = [final,qualifier];
  const transitions = [{fromPhaseId:qualifier.id,toPhaseId:final.id,advancingEntrants:2,
    selection:{kind:"table_positions" as const,positions:[1,2]}}];
  const fixtures = [fixture, {...fixture,phaseId:final.id}];
  const league = new LeagueEngine({...config,phases,transitions,fixtures});
  const winnerB = {...result,id:"final-result",phaseId:final.id,date:"2027-12-24",homeGoals:0,awayGoals:1};
  expect(league.applyResult(winnerB).some(event=>event.championClubId)).toBe(false);
  const closed = league.applyResult(result).at(-1);
  expect(closed).toMatchObject({type:"league.edition-completed",phaseId:final.id,championClubId:"B",effectiveDate:"2027-12-24"});
  const reordered = new LeagueEngine({...config,phases:[qualifier,final],transitions,fixtures});
  reordered.applyResult(result);
  expect(reordered.applyResult(winnerB).at(-1)).toEqual(closed);
  expect(() => new LeagueEngine({...config,phases,transitions,fixtures,titleGroup:{phaseId:qualifier.id,groupId:"north"}}))
    .toThrow("LEAGUE_INVALID_TITLE_GROUP");
  expect(() => new LeagueEngine({...config,phases,transitions:[...transitions,{
    ...transitions[0],fromPhaseId:final.id,toPhaseId:qualifier.id
  }]})).toThrow("transition.cycle");
});

test("invalid phase scoring and a cycle in the catalog fail before any result", () => {
  const phase = config.phases[0]!;
  expect(() => new LeagueEngine({...config,phases:[{...phase,roundRobin:{...phase.roundRobin!,pointsForDraw:10}}]}))
    .toThrow("round-robin.points");
  for (const invalid of [{ tiebreakers:["mando_inventado"] }, { headToHeadPolicy:"invalid" }, { incompleteHeadToHead:"invalid" }]) {
    const rules = { ...phase.roundRobin!, ...invalid } as CompetitionPhase["roundRobin"];
    expect(() => new LeagueEngine({ ...config, phases:[{...phase,roundRobin:rules}] })).toThrow("LEAGUE_INVALID_PHASE");
  }
  expect(() => new LeagueEngine({...config,phases:[{...phase,groups:[
    {...phase.groups[0]!,parentGroupId:"north"},phase.groups[1]!
  ]}]})).toThrow("group.parent-cycle");
});

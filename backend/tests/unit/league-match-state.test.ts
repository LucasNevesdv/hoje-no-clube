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

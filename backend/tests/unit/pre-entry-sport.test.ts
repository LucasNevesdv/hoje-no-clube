import { describe,it,expect } from "vitest";
import { alignmentDefinition } from "../fixtures/catalog/alignment-definition.js";
import { prepareSchedule,simulateScore,matchRandom,calculateStandings,LEGACY_PRE_ENTRY_SPORT_VERSION } from "../../src/modules/world-initialization/domain/pre-entry-sport.js";
import type { RoundRobinFormat } from "../../src/modules/competition-catalog/domain/model.js";
import { resolveSelectedWorldDate,divisionTemporalState } from "../../src/modules/world-initialization/domain/world-calendar.js";
describe("alinhamento anterior à entrada",()=>{
 it("resolve julho por convenção, agosto informado e intervalo após encerramento",()=>{
  const reference={competitionSeason:"2026/27",extraFields:{calendar_start_month:8,calendar_end_date:"2027-05-31"}};
  expect(resolveSelectedWorldDate(reference)).toBe("2027-08-01");
  expect(divisionTemporalState(reference,"2027-07-01")).toMatchObject({temporalState:"completed",calendar:{seasonLabel:"2026/27",endDate:"2027-05-31",monthOrigin:"informed"}});
  expect(divisionTemporalState({competitionSeason:"2026/27",extraFields:{}},"2027-01-01")).toMatchObject({calendar:{seasonLabel:"2026/27",startDate:"2026-07-01"}});
  expect(divisionTemporalState({competitionSeason:"2026/27",extraFields:{}},"2027-07-01")).toMatchObject({calendar:{seasonLabel:"2027/28",startDate:"2027-07-01"}});
 });
 it("gera turno ímpar com folgas e returno apenas conforme regulamento",()=>{
  const definition=alignmentDefinition("annual",2027);delete definition.datedMatches;
  const phase=definition.edition.phases[0]!;phase.groups[0]!.participantClubIds!.pop();phase.roundRobin!.legsPerPairing=1;
  const first=prepareSchedule(definition);expect(first).toHaveLength(3);expect(new Set(first.map(m=>m.round)).size).toBe(3);
  phase.roundRobin!.legsPerPairing=2;const both=prepareSchedule(definition);expect(both).toHaveLength(6);
  for(const match of first)expect(both.some(other=>other.home===match.away&&other.away===match.home)).toBe(true);
  phase.groups.push({...phase.groups[0]!,id:"parallel",participantClubIds:["other-a","other-b"]});expect(prepareSchedule(definition)).toHaveLength(8);
 });
 it("contabiliza 0x0 e reconstrói tabela sem duplicar pontos",()=>{
  const definition=alignmentDefinition("annual",2027),match=prepareSchedule(definition)[0]!;
  const regulation=definition.edition.phases[0]!.roundRobin!;
  const result={...match,homeGoals:0,awayGoals:0};const table=calculateStandings([match.home,match.away],[result],regulation);
  expect(table.every(row=>row.played===1&&row.draws===1&&row.points===1)).toBe(true);
  expect(calculateStandings([match.home,match.away],[result],regulation)).toEqual(table);
  expect(()=>calculateStandings([match.home,match.away],[result,result],regulation)).toThrow("DUPLICATE_RESULT");
 });
 it("mantém empate alemão quando a rodada ainda não completou ida e volta",()=>{
  const regulation:RoundRobinFormat={legsPerPairing:2,pointsForWin:3,pointsForDraw:1,pointsForLoss:0,
   tiebreakers:["goal_difference","goals_for","head_to_head_points","head_to_head_goal_difference","head_to_head_away_goals","away_goals","playoff_match"],
   headToHeadPolicy:"all_tied_clubs",incompleteHeadToHead:"share_position_after_preceding"};
  const match=(id:string,home:string,away:string,homeGoals:number,awayGoals:number)=>({id,editionId:"dfl-2627",phaseId:"league",groupId:"all",round:1,date:"2026-08-29",home,away,homeGoals,awayGoals});
  const standings=calculateStandings(["A","B","C"],[match("ab","A","B",1,0),match("ca","C","A",1,0),match("bc","B","C",1,0)],regulation);
  expect(standings.map(({points,goalDifference,goalsFor,position})=>({points,goalDifference,goalsFor,position}))).toEqual([
   {points:3,goalDifference:0,goalsFor:1,position:1},
   {points:3,goalDifference:0,goalsFor:1,position:1},
   {points:3,goalDifference:0,goalsFor:1,position:1}
  ]);
 });
 it("preserva na versão legada o confronto direto brasileiro já disputado entre dois empatados",()=>{
  const regulation:RoundRobinFormat={legsPerPairing:2,pointsForWin:3,pointsForDraw:1,pointsForLoss:0,
   tiebreakers:["wins","goal_difference","goals_for","head_to_head_points","head_to_head_goal_difference","red_cards","yellow_cards","draw_lots"],
   headToHeadPolicy:"exactly_two_clubs",incompleteHeadToHead:"continue_other_tiebreakers"};
  const match=(id:string,home:string,away:string,homeGoals:number,awayGoals:number)=>({id,editionId:"cbf-2027",phaseId:"league",groupId:"all",round:1,date:"2027-01-27",home,away,homeGoals,awayGoals});
  const standings=calculateStandings(["A","B","C","D"],[
   match("ab","A","B",1,0),match("ca","C","A",1,0),match("bd","B","D",1,0)
  ],regulation,"career-seed",LEGACY_PRE_ENTRY_SPORT_VERSION);
  expect(standings.find(({clubId})=>clubId==="A")!.position).toBeLessThan(standings.find(({clubId})=>clubId==="B")!.position!);
  expect(standings.find(({clubId})=>clubId==="A")?.points).toBe(3);
  expect(standings.find(({clubId})=>clubId==="B")?.points).toBe(3);
 });
 it("reproduz sorteios por identidade e responde a força e mando na distribuição",()=>{
  let strong=0,weak=0,home=0,away=0;const scores=new Set<string>();
  for(let i=0;i<1000;i++){
   const random=()=>matchRandom(`seed-${i}`,"match");
   const a=simulateScore(90,40,0.25,random());expect(simulateScore(90,40,0.25,random())).toEqual(a);
   strong+=a.homeGoals;weak+=a.awayGoals;scores.add(`${a.homeGoals}:${a.awayGoals}`);
   const even=simulateScore(60,60,0.25,random());home+=even.homeGoals;away+=even.awayGoals;
  }
  expect(strong).toBeGreaterThan(weak*2);expect(home).toBeGreaterThan(away);expect(scores.size).toBeGreaterThan(15);
 });
});

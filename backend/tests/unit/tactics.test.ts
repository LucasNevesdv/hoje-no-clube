import {describe,it,expect} from "vitest";
import {formations,validateLineup} from "../../src/modules/tactics/domain/lineup.js";
import {adaptation,eligibility,type AssessmentPlayer} from "../../src/modules/tactics/domain/player-assessment.js";
import {validLineup} from "../fixtures/catalog/tactics-fixture.js";

describe("formation coordinates and player assessments",()=>{
  it("enforces every supported formation, inclusive boundaries and related counts",()=>{
    const lineup=validLineup(15);expect(()=>validateLineup(lineup)).not.toThrow();
    for(const formation of formations){
      const candidate=structuredClone(lineup);candidate.formation=formation.id;
      candidate.starters=[...[{sector:formation.counts.goalkeeper,position:"GK" as const,y:0},{sector:formation.counts.defence,position:"CB" as const,y:0.15},{sector:formation.counts.midfield,position:"CM" as const,y:0.4},{sector:formation.counts.attack,position:"ST" as const,y:1}].flatMap(group=>Array.from({length:group.sector},()=>({position:group.position,x:0,y:group.y})))].map((p,i)=>({...p,occurrenceId:`unit-${i}`}));
      if(formation.id==="4-2-3-1")candidate.starters.slice(7,10).forEach(p=>p.y=0.55);
      expect(()=>validateLineup(candidate)).not.toThrow();
    }
    lineup.starters[1].y=0.4;expect(()=>validateLineup(lineup)).toThrow(/setor/);
    lineup.starters[1].y=0.15;lineup.starters[5].y=0.7;expect(()=>validateLineup(lineup)).toThrow(/setor/);
    const five=validLineup();for(const n of [8,9]){five.starters[n].position="CM";five.starters[n].y=0.5;}
    expect(()=>validateLineup(five)).toThrow(/quantidade/);
    const tooMany=validLineup(16);expect(()=>validateLineup(tooMany)).toThrow(/26/);
  });
  const player:AssessmentPlayer={occurrenceId:"p",clubId:"club",overall:70,primaryPosition:"ST",secondaryPositions:[],attributes:{},overallByPosition:{},initialState:{},contractData:{},contract:{yearsRemaining:1}};
  it("uses positional ratings and documented fallbacks without mutating base data",()=>{
    const original=structuredClone(player);
    expect(adaptation(player,"GK")).toMatchObject({projectedOverall:14,source:"role_fallback_estimate"});
    expect(adaptation({...player,primaryPosition:"CM",secondaryPositions:["CDM"]},"CDM").projectedOverall).toBe(67);
    expect(adaptation({...player,overallByPosition:{GK:8}},"GK")).toMatchObject({projectedOverall:8,source:"effective_overall_by_position"});
    expect(adaptation({...player,attributes:{gk_reflexos:8}},"GK").source).toBe("effective_attributes_estimate");
    expect(player).toEqual(original);
  });
  it("anchors contracts in game time, respects injury recovery and competition edition",()=>{
    const match={matchId:"m",competitionId:"league",editionId:"2027",date:"2027-07-01",opponentClubId:"other"};
    const suspended={...player,initialState:{suspensions:[{competitionId:"league",editionId:"2027",remainingMatches:1}]}};
    expect(eligibility(suspended,"club","2027-01-01","2027-01-01",match).reasons).toEqual(["suspended_in_competition"]);
    expect(eligibility(suspended,"club","2027-01-01","2027-01-01",{...match,competitionId:"cup"}).status).toBe("eligible");
    expect(eligibility(suspended,"club","2027-01-01","2027-01-01",{...match,editionId:"other-edition"}).status).toBe("eligible");
    expect(eligibility(suspended,"club","2027-01-01","2027-01-01",null).status).toBe("competition_pending");
    expect(eligibility(player,"club","2028-01-01","2027-01-01",null).reasons).toContain("contract_not_active_on_date");
    expect(eligibility({...player,initialState:{lesionado:true,injuryUntil:"2027-07-01"}},"club","2027-01-01","2027-01-01",match).reasons).toEqual([]);
    expect(eligibility({...player,initialState:{lesionado:true}},"club","2027-01-01","2027-01-01",match).reasons).toContain("injured");
  });
});

import {describe,it,expect} from "vitest";
import {formations,normalizeLineupRoles,validateLineup} from "../../src/modules/tactics/domain/lineup.js";
import {adaptation,adaptationScore,eligibility,compatibility,maximumPositionOverall,type AssessmentPlayer} from "../../src/modules/tactics/domain/player-assessment.js";
import {recommendLineup} from "../../src/modules/tactics/domain/coach-selection.js";
import {resolveCareerOrigin,type CareerOrigin} from "../../src/modules/tactics/domain/contract-dates.js";
import {validLineup} from "../fixtures/catalog/tactics-fixture.js";

describe("formation coordinates and player assessments",()=>{
  it("enforces every supported formation, inclusive boundaries and related counts",()=>{
    const lineup=validLineup(15);expect(()=>validateLineup(lineup)).not.toThrow();expect(formations).toHaveLength(24);
    for(const formation of formations){
      const candidate=structuredClone(lineup);candidate.formation=formation.id;candidate.reserves=[];
      candidate.starters=formation.slots.map((slot,i)=>({occurrenceId:`unit-${i}`,position:slot.position,x:slot.x,y:slot.y,roleId:slot.id}));
      candidate.rosterOrder=candidate.starters.map(player=>player.occurrenceId);
      expect(()=>validateLineup(candidate)).not.toThrow();
      expect(candidate.starters).toHaveLength(11);expect(new Set(candidate.starters.map(player=>`${player.x}:${player.y}`)).size).toBe(11);
    }
    lineup.starters[1].y=0.4;expect(()=>validateLineup(lineup)).toThrow(/setor/);
    lineup.starters[1].y=0.15;lineup.starters[5].y=0.7;expect(()=>validateLineup(lineup)).toThrow(/setor/);
    const five=validLineup();for(const n of [8,9]){five.starters[n].position="CM";five.starters[n].y=0.5;}
    expect(()=>validateLineup(five)).toThrow(/quantidade/);
    const tooMany=validLineup(16);expect(()=>validateLineup(tooMany)).toThrow(/26/);
  });
  it("validates unique compatible roles, side bounds, legacy band geometry, and shared client/server edges",()=>{
    const legacy=validLineup();legacy.starters[5]!.y=.49;const normalizedLegacy=normalizeLineupRoles(legacy);expect(normalizedLegacy.starters.every(player=>!!player.roleId)).toBe(true);expect(()=>validateLineup(normalizedLegacy)).not.toThrow();
    const split=formations.find(formation=>formation.id==="4-2-3-1")!,partialLegacy=validLineup();partialLegacy.formation=split.id;
    partialLegacy.starters=split.slots.map((slot,index)=>({occurrenceId:`split-${index}`,position:slot.position,x:slot.x,y:slot.sector==="midfield" ? 0.66 : slot.y,...(slot.sector==="midfield"?{}:{roleId:slot.id})}));
    const normalizedSplit=normalizeLineupRoles(partialLegacy);expect(normalizedSplit.starters).toHaveLength(11);expect(new Set(normalizedSplit.starters.map(player=>player.occurrenceId)).size).toBe(11);
    expect(normalizedSplit.starters.every(player=>!!player.roleId)).toBe(true);expect(()=>validateLineup(normalizedSplit)).not.toThrow();
    const duplicate=validLineup();duplicate.starters[1]!.roleId="defence-2";duplicate.starters[2]!.roleId="defence-2";
    expect(()=>validateLineup(duplicate)).toThrow(/apenas um titular/);
    const wrongSide=validLineup();wrongSide.starters[1]!.roleId="defence-4";
    expect(()=>validateLineup(wrongSide)).toThrow(/mesmo setor e respeitar o lado/);
    const changedFunction=validLineup();changedFunction.starters[5]!.position="CM";changedFunction.starters[5]!.roleId="midfield-1";
    expect(()=>validateLineup(normalizeLineupRoles(changedFunction))).not.toThrow();
    const upperEdge=validLineup();upperEdge.starters[4]!.x=.965;expect(()=>validateLineup(upperEdge)).not.toThrow();
    upperEdge.starters[4]!.x=.966;expect(()=>validateLineup(upperEdge)).toThrow(/setor/);
    const movedWithinMidfield=validLineup();movedWithinMidfield.starters[5]!.y=.66;
    const normalized=normalizeLineupRoles(movedWithinMidfield);expect(normalized.starters.every(player=>!!player.roleId)).toBe(true);expect(()=>validateLineup(normalized)).not.toThrow();
  });
  it("builds a stable coach lineup and the available bench for roster sizes",()=>{
    const primary=["GK","CB","LB","RB","CDM","CM","CAM","LM","RW","LW","ST"];
    const makeSquad=(count:number)=>Array.from({length:count},(_,index)=>({...player,occurrenceId:`coach-${String(index).padStart(2,"0")}`,
      primaryPosition:primary[index%primary.length]!,secondaryPositions:index===11?["GK"]:[],overall:60+index%35,
      initialState:{condicao_fisica:70+index%31}}));
    for(const [count,reserveCount] of [[16,5],[22,11],[26,15],[50,15]]){
      const squad=makeSquad(count),rosterOrder=squad.map(item=>item.occurrenceId);
      const input={players:squad,rosterOrder,preferredFormation:"4-3-3",preferredStyle:"contra_ataque"};
      const first=recommendLineup(input),second=recommendLineup(input);
      expect(first).toEqual(second);expect(formations.some(formation=>formation.id===first.formation)).toBe(true);expect(first.starters).toHaveLength(11);
      expect(first.reserves).toHaveLength(reserveCount);expect(new Set([...first.starters.map(item=>item.occurrenceId),...first.reserves]).size).toBe(11+reserveCount);
      expect(first.starters.filter(item=>item.position==="GK")).toHaveLength(1);expect(first.tactic).toEqual({style:"counter_attack",posture:"balanced",tempo:"balanced"});
      expect(first.rosterOrder).toHaveLength(count);expect((first.rosterOrder??[]).slice(0,reserveCount)).toEqual(first.reserves);
      expect(new Set(first.rosterOrder??[])).toEqual(new Set(rosterOrder));
    }
    const noKeeper=makeSquad(11).map(item=>({...item,primaryPosition:"ST",secondaryPositions:[]}));
    const fallback=recommendLineup({players:noKeeper,rosterOrder:noKeeper.map(item=>item.occurrenceId),preferredFormation:"unknown",preferredStyle:null});
    expect(formations.some(item=>item.id===fallback.formation)).toBe(true);expect(fallback.starters).toHaveLength(10);
    expect(fallback.starters.some(item=>item.position==="GK")).toBe(false);
  });
  it("chooses a formation with natural specialists when the coach preference leaves the squad uncovered",()=>{
    const preferredRoles=["GK","CB","CB","CB","LM","CM","CM","LW","ST","RW","LB"];
    const squad=preferredRoles.map((primaryPosition,index)=>({...player,occurrenceId:`coverage-${String(index).padStart(2,"0")}`,primaryPosition,
      secondaryPositions:[],overall:80,initialState:{condicao_fisica:100}}));
    const result=recommendLineup({players:squad,rosterOrder:squad.map(item=>item.occurrenceId),preferredFormation:"6-3-1",preferredStyle:null});
    expect(result.formation).toBe("3-4-3");expect(result.starters.filter(item=>squad.find(player=>player.occurrenceId===item.occurrenceId)?.primaryPosition===item.position)).toHaveLength(10);
    expect(result.starters.find(item=>item.occurrenceId==="coverage-10")?.position).toBe("RM");
  });
  const player:AssessmentPlayer={occurrenceId:"p",clubId:"club",overall:70,primaryPosition:"ST",secondaryPositions:[],attributes:{},overallByPosition:{},initialState:{},contractData:{},contract:{yearsRemaining:1,assignmentKind:"chosen-club-even-split"}};
  const origin:CareerOrigin={date:"2027-01-01",source:"initialization_event",referenceId:"e"};
  it("preserves the full selection when the preferred formation can be proved optimal within 1%",()=>{
    const squad = formations.find(formation => formation.id === "4-3-3")!.slots.map((slot,index) => ({
      ...player, occurrenceId:`squad-${index}`, primaryPosition:slot.position
    }));
    for (const variation of [squad, squad.map((p,index) => ({...p,overall:24+index*3,
      overallByPosition:{ST:88.5,CB:index*9},initialState:{condicao_fisica:35.5+index}})),squad.slice(1)]) {
      for (const formation of formations) {
        const input = {players:variation,rosterOrder:variation.map(p => p.occurrenceId),
          preferredFormation:formation.id,preferredStyle:"contra_ataque"};
        let exhaustiveReads = 0, boundedReads = 0;
        const exhaustive = recommendLineup(input,(p,position) => { exhaustiveReads++; return adaptationScore(p,position); });
        const bounded = recommendLineup(input,(p,position) => { boundedReads++; return adaptationScore(p,position); },maximumPositionOverall);
        expect(bounded).toEqual(exhaustive);
        if (variation === squad && formation.id === "4-3-3") expect(boundedReads).toBeLessThan(exhaustiveReads);
      }
    }
  });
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
    expect(eligibility(suspended,"club","2027-01-01",origin,match).reasons).toEqual(["suspended_in_competition"]);
    expect(eligibility(suspended,"club","2027-01-01",origin,{...match,competitionId:"cup"}).status).toBe("eligible");
    expect(eligibility(suspended,"club","2027-01-01",origin,{...match,editionId:"other-edition"}).status).toBe("eligible");
    expect(eligibility(suspended,"club","2027-01-01",origin,null)).toMatchObject({status:"eligibility_unknown",reasons:["discipline_edition_unknown"]});
    expect(eligibility({...suspended,initialState:{...suspended.initialState,disciplineEditionContexts:[{competitionId:"league",editionId:"2027",status:"active"}]}},"club","2027-01-01",origin,null))
      .toMatchObject({status:"ineligible",reasons:["suspended_pending_competition"]});
    expect(eligibility({...suspended,initialState:{...suspended.initialState,disciplineEditionContexts:[{competitionId:"league",editionId:"2027",status:"closed"}]}},"club","2027-01-01",origin,null))
      .toMatchObject({status:"competition_pending",reasons:[]});
    expect(eligibility(player,"club","2028-01-01",origin,null).reasons).toContain("contract_not_active_on_date");
    expect(eligibility({...player,initialState:{lesionado:true,injuryUntil:"2027-01-10"}},"club","2027-01-01",origin,{...match,date:"2027-01-15"}).reasons).toContain("injured");
    expect(eligibility({...player,initialState:{lesionado:true}},"club","2027-01-01",origin,match).reasons).toContain("injured");
  });
  it("keeps all six coach styles distinct and chooses intentional attributes without changing posture",()=>{
    for(const [source,style] of [["reativo_defensivo","reactive"],["contra_ataque","counter_attack"],["posse_controle","possession"],["proposicao_ofensiva","offensive_proposition"],["vertical","vertical"],["equilibrado","balanced"]] as const) {
      const choice={style,posture:"balanced",tempo:"fast"} as const;
      const lineup={...validLineup(),tactic:choice};expect(()=>validateLineup(lineup)).not.toThrow();
      const result=compatibility(choice,source,[player]);
      expect(result.coach.alignment).toBe("aligned");expect(result.suggestion?.style).toBe(style);
      expect(result.squad.attributes.length).toBeGreaterThan(0);expect(result.squad.score).toBeNull();
      expect(choice).toEqual({style,posture:"balanced",tempo:"fast"});
    }
    const measured={...player,attributes:{passe_curto:80,visao:80,controle_bola:80,drible:20,posicionamento_ataque:20,finalizacao:20,velocidade:90,aceleracao:90,folego:90,passe_longo:10,marcacao:40,desarme:40}};
    const score=(style:Parameters<typeof compatibility>[0])=>compatibility(style,"proposicao_ofensiva",[measured]);
    const possession=score({style:"possession",posture:"balanced",tempo:"fast"});
    const proposition=score({style:"offensive_proposition",posture:"balanced",tempo:"fast"});
    expect(possession.coach.alignment).toBe("different_choice");expect(possession.squad.score).toBe(80);
    expect(proposition.coach.alignment).toBe("aligned");expect(proposition.squad.score).toBe(35);
    expect(score({style:"vertical",posture:"balanced",tempo:"fast"}).squad.score).toBe(50);
    expect(score({style:"counter_attack",posture:"balanced",tempo:"fast"}).squad.score).toBe(90);
    expect(score({style:"balanced",posture:"balanced",tempo:"fast"}).squad.score).toBe(47);
    expect(score({style:"reactive",posture:"balanced",tempo:"fast"}).squad.score).toBe(40);
    expect(compatibility(null,"proposicao_ofensiva",[measured]).squad).toMatchObject({score:null,attributes:[],observations:0});
  });
  it("never fabricates a contract origin and gives agreed dates precedence",()=>{
    const unknown=eligibility(player,"club","2027-02-01",null,null);
    expect(unknown).toMatchObject({status:"eligibility_unknown",reasons:["contract_dates_unknown"],contract:{startsOn:null,endsOn:null,dateSource:"unknown"}});
    const changed={...player,contract:{yearsRemaining:1,assignmentKind:"career-change"}};
    expect(eligibility(changed,"club","2027-02-01",origin,null).contract.startsOn).toBeNull();
    const explicit={...changed,contractData:{startsOn:"2027-02-01",endsOn:"2028-07-01"}};
    expect(eligibility(explicit,"club","2027-02-01",null,null).contract).toMatchObject({startsOn:"2027-02-01",endsOn:"2028-07-01",dateSource:"effective_contract_dates"});
    expect(eligibility({...player,contractData:{startsOn:"2028-02-29"}},"club","2028-03-01",null,null).contract.endsOn).toBe("2029-02-28");
    expect(eligibility({...player,contractData:{endsOn:"2028-07-01"}},"club","2028-07-01",null,null).reasons).toEqual(["contract_not_active_on_date"]);
  });
  it("resolves immutable receipts in recovery data, ignoring invalid dates and unrelated commands",()=>{
    const events=[{event_id:"e",event_type:"save.initialization-requested",payload:{worldDate:"2027-02-30"}}];
    const receipt={command_id:"r",command_type:"save.create",expected_revision:"0",result:{id:"save",worldDate:"2027-01-01"}};
    expect(resolveCareerOrigin("save",events,[receipt])).toEqual({date:"2027-01-01",source:"creation_receipt",referenceId:"r"});
    expect(resolveCareerOrigin("another",events,[receipt])).toBeNull();
    expect(resolveCareerOrigin("save",events,[{...receipt,command_type:"tactics.confirm"}])).toBeNull();
    expect(resolveCareerOrigin("save",[{...events[0],effective_game_date:"2027-01-01"}],[receipt])?.source).toBe("initialization_event");
  });
});

import {it,expect} from "vitest";
import {formations,sectors,tacticalDimensions,validateLineup,type Lineup as DomainLineup} from "../../../backend/src/modules/tactics/domain/lineup.js";
import type {TacticsView} from "../../src/api/tactics-api.js";
import {changeFormation,fromServer,toLineup,assign,allowed,sameLineup,rebuildReserves,swapRosterOrder} from "../../src/features/tactics/lineup-draft.js";
const view={supported:structuredClone({formations,sectors,tacticalDimensions}),confirmed:null,players:[],effectiveLineup:{formation:"4-3-3",starters:[],reserves:[],rosterOrder:[],tactic:{style:"balanced",posture:"balanced",tempo:"balanced"}}} as unknown as TacticsView;
const serverView=(lineup:ReturnType<typeof toLineup>)=>({...view,effectiveLineup:{...lineup,rosterOrder:lineup.rosterOrder??[],starters:lineup.starters.map(player=>({...player}))}}) as unknown as TacticsView;
it("compares persisted JSON independently of property order, retaining bench order and actual field changes",()=>{
  const draft=changeFormation(view,"4-3-3");draft.slots.forEach((p,n)=>p.occurrenceId=String(n));draft.reserves=["a","b"];
  const a=toLineup(draft),b={tactic:{tempo:a.tactic.tempo,posture:a.tactic.posture,style:a.tactic.style},reserves:[...a.reserves],starters:[...a.starters].reverse(),rosterOrder:[...(a.rosterOrder??[])],formation:a.formation};
  expect(sameLineup(a,b)).toBe(true);
  expect(sameLineup(a,{...b,reserves:["b","a"]})).toBe(false);
  expect(sameLineup(a,{...b,starters:b.starters.map((p,n)=>n===0?{...p,x:.42}:p)})).toBe(false);
});
it("builds all 24 server formations with legal bands, preserving identities, bench order and compatible coordinates",()=>{
  let draft=changeFormation(view,"4-3-3");
  draft.slots.forEach((s,n)=>s.occurrenceId=`player-${n}`);draft.reserves=["bench-2","bench-1"];
  draft.slots[5].x=.43;draft.slots[5].y=.51;
  const ids=draft.slots.map(s=>s.occurrenceId).sort();
  for(const formation of formations){
    draft=changeFormation(view,formation.id,draft);
    expect(draft.slots.map(s=>s.occurrenceId).sort()).toEqual(ids);
    expect(draft.reserves).toEqual(["bench-2","bench-1"]);
    expect(()=>validateLineup(toLineup(draft) as DomainLineup)).not.toThrow();
    expect(toLineup(fromServer(serverView(toLineup(draft))))).toEqual(toLineup(draft));
  }
  const bands=changeFormation(view,"4-2-3-1").slots.filter(s=>s.sector==="midfield");
  expect(bands.filter(s=>s.y<.55)).toHaveLength(2);expect(bands.filter(s=>s.y>=.55)).toHaveLength(3);
  expect(allowed(bands[0],.85,.55)).toBe(true);expect(allowed(bands[2],.15,.54)).toBe(true);
  expect(allowed(bands[0],.02,.55)).toBe(false);expect(allowed(bands[0],.5,.7)).toBe(false);
});
it("keeps the lone striker central and moves the outside attacking midfielders into the free 4-3-3 lanes",()=>{
  const source=changeFormation(view,"4-2-3-1");source.slots.forEach((slot,index)=>slot.occurrenceId=`p${index+1}`);
  source.reserves=["bench-a","bench-b"];source.tactic={style:"vertical",posture:"attacking",tempo:"fast"};
  const next=changeFormation(view,"4-3-3",source),byId=new Map(next.slots.map(slot=>[slot.occurrenceId,slot]));
  expect(next.slots.filter(slot=>slot.occurrenceId)).toHaveLength(11);
  expect(new Set(next.slots.map(slot=>slot.occurrenceId)).size).toBe(11);
  expect(byId.get("p11")).toMatchObject({sector:"attack",position:"ST",x:.5});
  expect(byId.get("p8")).toMatchObject({sector:"attack",position:"LW",x:.25});
  expect(byId.get("p10")).toMatchObject({sector:"attack",position:"RW",x:.75});
  expect(byId.get("p9")?.sector).toBe("midfield");
  expect(next.reserves).toEqual(source.reserves);expect(next.tactic).toEqual(source.tactic);
  expect(()=>validateLineup(toLineup(next) as DomainLineup)).not.toThrow();
});
it("transitions between every standard formation and preserves a compatible manual adjustment",()=>{
  const ids=Array.from({length:11},(_,index)=>`transition-${index}`);
  for(const from of formations)for(const to of formations){
    const source=changeFormation(view,from.id);source.slots.forEach((slot,index)=>slot.occurrenceId=ids[index]);source.reserves=["reserve-b","reserve-a"];
    const next=changeFormation(view,to.id,source);
    expect(new Set(next.slots.map(slot=>slot.occurrenceId)).size).toBe(11);
    expect(next.slots.map(slot=>slot.occurrenceId).sort()).toEqual([...ids].sort());
    expect(next.reserves).toEqual(["reserve-b","reserve-a"]);
    expect(()=>validateLineup(toLineup(next) as DomainLineup)).not.toThrow(`${from.id} → ${to.id}`);
  }
  const manual=changeFormation(view,"4-2-3-1");manual.slots.forEach((slot,index)=>slot.occurrenceId=ids[index]);
  const adjusted=manual.slots.find(slot=>slot.position==="CAM"&&slot.x===.5)!;adjusted.x=.53;adjusted.y=.58;
  const next=changeFormation(view,"4-3-3",manual);
  expect(next.slots.find(slot=>slot.occurrenceId===adjusted.occurrenceId)).toMatchObject({sector:"midfield",x:.53,y:.58});
  const bands=changeFormation(view,"4-2-3-1").slots.filter(slot=>slot.sector==="midfield");
  expect(bands.filter(slot=>slot.y>=.4&&slot.y<.55)).toHaveLength(2);
  expect(bands.filter(slot=>slot.y>=.55&&slot.y<.7)).toHaveLength(3);
});
it("opens a legacy save with duplicate marker coordinates unchanged",()=>{
  const draft=changeFormation(view,"4-3-3");draft.slots.forEach((slot,index)=>slot.occurrenceId=`legacy-${index}`);
  const lineup=toLineup(draft);
  lineup.starters[8].x=.5;lineup.starters[8].y=.85;
  lineup.starters[9].x=.5;lineup.starters[9].y=.85;
  const restored=fromServer(serverView(lineup));
  expect(toLineup(restored)).toEqual(lineup);
});
it("swaps starters and reserves without duplication or changing tactics",()=>{
  const draft=changeFormation(view,"4-3-3");draft.slots[0].occurrenceId="Alex-id-a";draft.slots[1].occurrenceId="Alex-id-b";draft.reserves=["reserve-1","reserve-2"];
  const swapped=assign(draft,draft.slots[0].id,"reserve-2");
  expect(swapped.reserves).toEqual(["reserve-1","Alex-id-a"]);expect(swapped.slots[0].occurrenceId).toBe("reserve-2");
  expect(assign(swapped,swapped.slots[0].id,"Alex-id-b").slots.slice(0,2).map(s=>s.occurrenceId)).toEqual(["Alex-id-b","reserve-2"]);
  expect(swapped.tactic).toEqual(draft.tactic);expect(draft.slots[0].occurrenceId).toBe("Alex-id-a");
});
it("swaps bank order by selecting two players and persists their new bench places",()=>{
  const draft=changeFormation(view,"4-3-3");draft.slots[0].occurrenceId="starter-a";draft.rosterOrder=["starter-a","reserve-1","reserve-2","reserve-3"];
  draft.reserves=["reserve-1","reserve-2","reserve-3"];
  const swapped=swapRosterOrder(draft,"reserve-2","reserve-1");
  expect(swapped.rosterOrder).toEqual(["starter-a","reserve-2","reserve-1","reserve-3"]);
  expect(rebuildReserves(swapped,[])).toEqual(["reserve-2","reserve-1","reserve-3"]);
  expect(draft.rosterOrder).toEqual(["starter-a","reserve-1","reserve-2","reserve-3"]);
});
it("keeps same-sector movement and a custom player function through a reload",()=>{
  const draft=changeFormation(view,"4-3-3"),target=draft.slots.find(slot=>slot.position==="CDM")!;target.occurrenceId="captain";
  const lineup=toLineup(draft);lineup.starters.find(player=>player.occurrenceId==="captain")!.position="CM";
  const saved=serverView(lineup),restored=fromServer(saved),slot=restored.slots.find(item=>item.id===target.id)!;
  expect(allowed(slot,.82,.67)).toBe(true);expect(allowed(slot,.82,.71)).toBe(false);
  expect(slot).toMatchObject({occurrenceId:"captain",position:"CM",x:target.x,y:target.y,label:"Meio-campista pela esquerda"});
  expect(toLineup(restored).starters.find(player=>player.occurrenceId==="captain")).toMatchObject({position:"CM",x:target.x,y:target.y,roleId:target.id});
});

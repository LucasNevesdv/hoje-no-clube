import {it,expect} from "vitest";
import {formations,sectors,tacticalDimensions,validateLineup,type Lineup as DomainLineup} from "../../../backend/src/modules/tactics/domain/lineup.js";
import type {TacticsView} from "../../src/api/tactics-api.js";
import {changeFormation,fromServer,toLineup,assign,allowed,sameLineup} from "../../src/features/tactics/lineup-draft.js";
const view={supported:structuredClone({formations,sectors,tacticalDimensions}),confirmed:null} as unknown as TacticsView;
it("compares persisted JSON independently of property order, retaining bench order and actual field changes",()=>{
  const draft=changeFormation(view,"4-3-3");draft.slots.forEach((p,n)=>p.occurrenceId=String(n));draft.reserves=["a","b"];
  const a=toLineup(draft),b={tactic:{tempo:a.tactic.tempo,posture:a.tactic.posture,style:a.tactic.style},reserves:[...a.reserves],starters:[...a.starters].reverse(),formation:a.formation};
  expect(sameLineup(a,b)).toBe(true);
  expect(sameLineup(a,{...b,reserves:["b","a"]})).toBe(false);
  expect(sameLineup(a,{...b,starters:b.starters.map((p,n)=>n===0?{...p,x:.42}:p)})).toBe(false);
});
it("builds all five server formations with legal bands, preserving identities, bench order and compatible coordinates",()=>{
  let draft=changeFormation(view,"4-3-3");
  draft.slots.forEach((s,n)=>s.occurrenceId=`player-${n}`);draft.reserves=["bench-2","bench-1"];
  draft.slots[5].x=.43;draft.slots[5].y=.51;
  const ids=draft.slots.map(s=>s.occurrenceId).sort();
  for(const formation of formations){
    draft=changeFormation(view,formation.id,draft);
    expect(draft.slots.map(s=>s.occurrenceId).sort()).toEqual(ids);
    expect(draft.reserves).toEqual(["bench-2","bench-1"]);
    expect(()=>validateLineup(toLineup(draft) as DomainLineup)).not.toThrow();
    expect(toLineup(fromServer({...view,confirmed:{lineup:toLineup(draft),revision:"3",confirmedWorldDate:"2027-01-01",matchId:null}}))).toEqual(toLineup(draft));
  }
  const bands=changeFormation(view,"4-2-3-1").slots.filter(s=>s.sector==="midfield");
  expect(bands.filter(s=>s.y<.55)).toHaveLength(2);expect(bands.filter(s=>s.y>=.55)).toHaveLength(3);
  expect(allowed(bands[0],.5,.55)).toBe(false);expect(allowed(bands[2],.5,.54)).toBe(false);
});
it("swaps starters and reserves without duplication or changing tactics",()=>{
  const draft=changeFormation(view,"4-3-3");draft.slots[0].occurrenceId="Alex-id-a";draft.slots[1].occurrenceId="Alex-id-b";draft.reserves=["reserve-1","reserve-2"];
  const swapped=assign(draft,draft.slots[0].id,"reserve-2");
  expect(swapped.reserves).toEqual(["reserve-1","Alex-id-a"]);expect(swapped.slots[0].occurrenceId).toBe("reserve-2");
  expect(assign(swapped,swapped.slots[0].id,"Alex-id-b").slots.slice(0,2).map(s=>s.occurrenceId)).toEqual(["Alex-id-b","reserve-2"]);
  expect(swapped.tactic).toEqual(draft.tactic);expect(draft.slots[0].occurrenceId).toBe("Alex-id-a");
});

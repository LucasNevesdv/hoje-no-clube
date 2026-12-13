import type {Lineup, Tactic, TacticsView} from "../../api/tactics-api.js";

export const styles:Record<string,string>={reactive:"Reativo defensivo",counter_attack:"Contra-ataque",possession:"Posse e controle",vertical:"Jogo vertical",offensive_proposition:"Proposição ofensiva",balanced:"Equilibrado"};
export const postures:Record<string,string>={defensive:"Defensiva",balanced:"Equilibrada",attacking:"Ofensiva"};
export const tempos:Record<string,string>={controlled:"Controlado",balanced:"Equilibrado",fast:"Rápido"};
export const sectorNames:Record<string,string>={goalkeeper:"gol",defence:"defesa",midfield:"meio-campo",attack:"ataque"};
export const reasons:Record<string,string>={injured:"Lesionado",suspended_in_competition:"Suspenso nesta competição",not_contracted_to_club:"Sem vínculo com o clube",contract_not_active_on_date:"Contrato fora da vigência",contract_dates_unknown:"Datas do contrato desconhecidas"};
export interface Slot {id:string;sector:string;minimumY:number;maximumY:number;position:string;x:number;y:number;occurrenceId:string|null}
export interface Draft {formation:string;slots:Slot[];reserves:string[];tactic:Tactic}
export function allowed(slot:Slot,x:number,y:number) {
  return x>=0 && x<=1 && y>=slot.minimumY && (slot.maximumY===1?y<=1:y<slot.maximumY);
}
// Presentation slots derive their counts/bounds from the server. The PUT remains authoritative.
export function slotsFor(view:TacticsView,formationId:string):Slot[] {
  const formation=view.supported.formations.find(f=>f.id===formationId)!;
  return view.supported.sectors.flatMap(sector=>{
    const bands=sector.id==="midfield"&&formation.midfieldBands?formation.midfieldBands:[{minimumY:sector.minimumY,maximumY:sector.maximumY,count:formation.counts[sector.id]}];
    return bands.flatMap((band,b)=>Array.from({length:band.count},(_,index)=>{
      const defaults:Record<string,string[]>={goalkeeper:["GK"],defence:band.count===4?["LB","CB","CB","RB"]:band.count===5?["LWB","CB","CB","CB","RWB"]:Array(band.count).fill("CB"),midfield:formation.midfieldBands?Array(band.count).fill(b===0?"CDM":"CAM"):Array(band.count).fill("CM"),attack:band.count===3?["LW","ST","RW"]:Array(band.count).fill("ST")};
      return {id:`${sector.id}-${b}-${index}`,sector:sector.id,minimumY:band.minimumY,maximumY:band.maximumY,position:defaults[sector.id][index],x:(index+1)/(band.count+1),y:(band.minimumY+band.maximumY)/2,occurrenceId:null};
    }));
  });
}
function placementCost(player:Slot,target:Slot):number {
  const sameSector=player.sector===target.sector;
  let role=0;
  if(sameSector&&target.sector==="attack"){
    const playerIsCenter=player.position==="ST"||player.position==="CF";
    const targetIsCenter=target.position==="ST";
    if(playerIsCenter!==targetIsCenter)role=24;
    else if(!playerIsCenter&&player.position!==target.position)role=3;
  }else if(sameSector&&target.sector==="midfield"){
    const defensive=(position:string)=>position==="CDM";
    if(target.position==="CDM"&&!defensive(player.position))role=12;
    else if(target.position==="CAM"&&defensive(player.position))role=12;
  }else if(!sameSector&&player.sector==="midfield"&&target.sector==="attack"){
    if(["CAM","RM","LM"].includes(player.position))role=target.position==="ST"?22:0;
    else if(player.position==="CDM")role=34;
    else role=18;
  }else if(!sameSector&&player.sector==="attack"&&target.sector==="midfield"){
    if(["LW","RW"].includes(player.position))role=target.minimumY>=0.55?0:18;
    else role=target.minimumY>=0.55?9:18;
  }else if(!sameSector)role=30;
  const transition=sameSector?0:12;
  const location=Math.abs(player.x-target.x)*3+Math.abs(player.y-target.y);
  return transition+role+location;
}
function bestSlotAssignments(players:Slot[],slots:Slot[]):number[] {
  const memo=new Map<string,{cost:number;assignments:number[]}>();
  function solve(index:number,mask:number):{cost:number;assignments:number[]} {
    if(index===players.length)return {cost:0,assignments:[]};
    const key=`${index}:${mask}`,cached=memo.get(key);if(cached)return cached;
    let best:{cost:number;assignments:number[]}|undefined;
    for(let target=0;target<slots.length;target++){
      const bit=1<<target;if(mask&bit)continue;
      const tail=solve(index+1,mask|bit),candidate={cost:placementCost(players[index],slots[target])+tail.cost,assignments:[target,...tail.assignments]};
      if(!best||candidate.cost<best.cost)best=candidate;
    }
    if(!best)throw new Error("Não foi possível encaixar os titulares na formação.");
    memo.set(key,best);return best;
  }
  return solve(0,0).assignments;
}
function separateCoveredMarkers(slots:Slot[]):void {
  const placed:Slot[]=[];
  for(const slot of slots){
    if(!slot.occurrenceId)continue;
    const covered=(x:number,y:number)=>placed.some(other=>Math.abs(x-other.x)<0.065&&Math.abs(y-other.y)<0.08);
    if(covered(slot.x,slot.y)){
      const xs=[slot.x,slot.x+0.1,slot.x-0.1,slot.x+0.2,slot.x-0.2,slot.x+0.3,slot.x-0.3,0.1,0.25,0.375,0.5,0.625,0.75,0.9];
      const ys=[slot.y,slot.y+0.05,slot.y-0.05,slot.y+0.1,slot.y-0.1,(slot.minimumY+slot.maximumY)/2];
      const candidates=ys.flatMap(y=>xs.map(x=>({x:Math.max(0,Math.min(1,x)),y}))).filter(p=>allowed(slot,p.x,p.y)&&!covered(p.x,p.y));
      candidates.sort((a,b)=>((a.x-slot.x)**2+(a.y-slot.y)**2)-((b.x-slot.x)**2+(b.y-slot.y)**2));
      if(candidates[0]){slot.x=candidates[0].x;slot.y=candidates[0].y;}
    }
    placed.push(slot);
  }
}
export function changeFormation(view:TacticsView,formation:string,previous?:Draft):Draft {
  const slots=slotsFor(view,formation),players=previous?.slots.filter(s=>s.occurrenceId).map(s=>({...s}))??[];
  const assignments=bestSlotAssignments(players,slots);
  players.forEach((player,index)=>{
    const target=slots[assignments[index]],sameSector=player.sector===target.sector;
    target.occurrenceId=player.occurrenceId;
    if(sameSector){target.position=player.position;if(allowed(target,player.x,player.y)){target.x=player.x;target.y=player.y;}}
  });
  separateCoveredMarkers(slots);
  return {formation,slots,reserves:previous?.reserves.slice()??[],tactic:previous?{...previous.tactic}:{style:"balanced",posture:"balanced",tempo:"balanced"}};
}
export function fromServer(view:TacticsView):Draft {
  const lineup=view.confirmed?.lineup;
  const draft=changeFormation(view,lineup?.formation??view.supported.formations[0].id);
  if(!lineup)return draft;
  const remaining=[...lineup.starters];
  for(const slot of draft.slots){
    const sector=view.supported.sectors.find(s=>s.id===slot.sector)!;
    const index=remaining.findIndex(p=>sector.positions.includes(p.position)&&allowed(slot,p.x,p.y));
    if(index>=0){Object.assign(slot,remaining.splice(index,1)[0]);}
  }
  return {...draft,reserves:[...lineup.reserves],tactic:{...lineup.tactic}};
}
export function toLineup(draft:Draft):Lineup {
  return {formation:draft.formation,starters:draft.slots.flatMap(s=>s.occurrenceId?[{occurrenceId:s.occurrenceId,position:s.position,x:s.x,y:s.y}]:[]),reserves:[...draft.reserves],tactic:{...draft.tactic}};
}
export function sameLineup(a:Lineup,b:Lineup|undefined):boolean {
  return !!b&&a.formation===b.formation&&a.tactic.style===b.tactic.style&&a.tactic.posture===b.tactic.posture&&a.tactic.tempo===b.tactic.tempo&&
    a.reserves.length===b.reserves.length&&a.reserves.every((id,n)=>id===b.reserves[n])&&a.starters.length===b.starters.length&&
    a.starters.every(p=>b.starters.some(q=>p.occurrenceId===q.occurrenceId&&p.position===q.position&&p.x===q.x&&p.y===q.y));
}
export function assign(draft:Draft,slotId:string,occurrenceId:string):Draft {
  const next=structuredClone(draft),target=next.slots.find(s=>s.id===slotId)!;
  const previous=target.occurrenceId,other=next.slots.find(s=>s.occurrenceId===occurrenceId&&s.id!==slotId);
  const reserve=next.reserves.indexOf(occurrenceId);
  if(other)other.occurrenceId=previous;
  if(reserve>=0){if(previous)next.reserves[reserve]=previous;else next.reserves.splice(reserve,1);}
  target.occurrenceId=occurrenceId;
  return next;
}

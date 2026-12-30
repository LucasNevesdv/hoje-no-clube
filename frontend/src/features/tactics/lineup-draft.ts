import type {EffectiveLineup,FormationSlot,Lineup,TacticsPlayer,TacticsView,Tactic} from "../../api/tactics-api.js";
import {positionName} from "../squad/position-presentation.js";

export const styles:Record<string,string>={reactive:"Reativo defensivo",counter_attack:"Contra-ataque",possession:"Posse e controle",vertical:"Jogo vertical",offensive_proposition:"Proposição ofensiva",balanced:"Equilibrado"};
export const postures:Record<string,string>={defensive:"Defensiva",balanced:"Equilibrada",attacking:"Ofensiva"};
export const tempos:Record<string,string>={controlled:"Controlado",balanced:"Equilibrado",fast:"Rápido"};
export const reasons:Record<string,string>={injured:"Contundido",suspended_in_competition:"Suspenso nesta competição",suspended_pending_competition:"Suspensão pendente nesta competição",not_contracted_to_club:"Atleta transferido ou sem vínculo com o clube",contract_not_active_on_date:"Contrato fora da vigência",contract_dates_unknown:"Datas do contrato desconhecidas",
  health_state_unknown:"Estado de saúde desconhecido",health_state_invalid:"Estado de saúde não pôde ser confirmado",
  health_condition_unknown:"Condição física desconhecida",health_condition_invalid:"Condição física não pôde ser confirmada",
  health_injury_unknown:"Estado de lesão desconhecido",health_injury_invalid:"Estado de lesão não pôde ser confirmado",
  discipline_state_unknown:"Situação disciplinar desconhecida",discipline_state_invalid:"Situação disciplinar não pôde ser confirmada",
  discipline_edition_unknown:"Vigência da edição não confirmada",insufficient_eligible_players:"Sem atleta elegível para esta posição"};
export const availabilityReason=(reason:string):string=>reasons[reason]??"Disponibilidade não confirmada";
export interface Slot extends FormationSlot {occurrenceId:string|null;blockedPlayerId?:string|null;blockedPlayerName?:string|null;blockingReasons?:string[]}
export interface Draft {formation:string;slots:Slot[];reserves:string[];rosterOrder:string[];tactic:Tactic}
export const isEligible=(player:TacticsPlayer|undefined)=>!!player&&["eligible","competition_pending"].includes(player.availability.status)&&player.availability.reasons.length===0;
const sectorBounds:Record<string,[number,number]>={goalkeeper:[0,.15],defence:[.15,.4],midfield:[.4,.7],attack:[.7,1]};
const sideForPosition=(position:string)=>["LB","LWB","LM","LW"].includes(position)?"left":["RB","RWB","RM","RW"].includes(position)?"right":null;
function positionSector(position:string){return ({GK:"goalkeeper",CB:"defence",RB:"defence",LB:"defence",RWB:"defence",LWB:"defence",CDM:"midfield",CM:"midfield",CAM:"midfield",RM:"midfield",LM:"midfield",RW:"attack",LW:"attack",CF:"attack",ST:"attack"} as Record<string,string>)[position];}
function roleLabel(position:string,side:string){
  if(position==="CB")return side==="left"?"Zagueiro pela esquerda":side==="right"?"Zagueiro pela direita":"Zagueiro central";
  if(position==="CM")return side==="left"?"Meio-campista pela esquerda":side==="right"?"Meio-campista pela direita":"Meio-campista central";
  return positionName(position);
}
function compatibleRole(position:string,slot:FormationSlot){return positionSector(position)===slot.sector&&(!sideForPosition(position)||sideForPosition(position)===slot.side);}
export function allowed(slot:Slot,x:number,y:number){const [minimumY,maximumY]=sectorBounds[slot.sector]??[slot.minimumY,slot.maximumY];return x>=.035&&x<=.965&&y>=minimumY&&(maximumY===1?y<=1:y<maximumY);}
export function slotsFor(view:TacticsView,formationId:string):Slot[]{
  const formation=view.supported.formations.find(item=>item.id===formationId)??view.supported.formations[0];
  return formation.slots.map(slot=>({...slot,occurrenceId:null}));
}
function placementCost(player:Slot,target:Slot):number {
  const sameSector=player.sector===target.sector;
  const primaryLike=(position:string)=>["GK","CB","LB","RB","LWB","RWB","CDM"].includes(position);
  const forward=(position:string)=>["LW","RW","CF","ST"].includes(position);
  const role=sameSector?player.position===target.position?0:2:player.sector==="attack"&&target.sector==="midfield"&&forward(player.position)?7:
    player.sector==="midfield"&&target.sector==="attack"&&!primaryLike(player.position)?9:24;
  const side=Math.abs(player.x-target.x)*3+Math.abs(player.y-target.y);
  return (sameSector?0:14)+role+side;
}
function bestSlotAssignments(players:Slot[],slots:Slot[]):number[]{
  const memo=new Map<string,{cost:number;assignments:number[]}>();
  function solve(index:number,mask:number):{cost:number;assignments:number[]} {
    if(index===players.length)return {cost:0,assignments:[]};const key=`${index}:${mask}`,cached=memo.get(key);if(cached)return cached;
    let best:{cost:number;assignments:number[]}|undefined;
    for(let target=0;target<slots.length;target++){const bit=1<<target;if(mask&bit)continue;const tail=solve(index+1,mask|bit),candidate={cost:placementCost(players[index],slots[target])+tail.cost,assignments:[target,...tail.assignments]};if(!best||candidate.cost<best.cost)best=candidate;}
    if(!best)throw new Error("Não foi possível encaixar os titulares na formação.");memo.set(key,best);return best;
  }
  return solve(0,0).assignments;
}
function pointsOverlap(a:{x:number;y:number},b:{x:number;y:number}):boolean {
  return Math.abs(a.x-b.x)<0.025&&Math.abs(a.y-b.y)<0.025;
}
export function changeFormation(view:TacticsView,formation:string,previous?:Draft):Draft {
  const slots=slotsFor(view,formation),players=previous?.slots.filter(slot=>slot.occurrenceId||slot.blockedPlayerId).map(slot=>({...slot}))??[];
  const assignments=bestSlotAssignments(players,slots);
  const retained:Array<{x:number;y:number}> = [];
  players.forEach((player,index)=>{
    const target=slots[assignments[index]];target.occurrenceId=player.occurrenceId;target.blockedPlayerId=player.blockedPlayerId;target.blockedPlayerName=player.blockedPlayerName;target.blockingReasons=player.blockingReasons;
    const basePosition=target.position;if(compatibleRole(player.position,target)){target.position=player.position;if(player.position!==basePosition)target.label=roleLabel(player.position,target.side);}
    const previousPoint={x:player.x,y:player.y};
    const conflictsWithTarget=slots.some((slot,slotIndex)=>slotIndex!==assignments[index]&&pointsOverlap(previousPoint,slot));
    const conflictsWithRetained=retained.some(point=>pointsOverlap(previousPoint,point));
    if(allowed(target,player.x,player.y)&&!conflictsWithTarget&&!conflictsWithRetained){target.x=player.x;target.y=player.y;retained.push(previousPoint);}
  });
  return {formation,slots,reserves:previous?.reserves.slice()??[],rosterOrder:previous?.rosterOrder.slice()??[],tactic:previous?{...previous.tactic}:{style:"balanced",posture:"balanced",tempo:"balanced"}};
}
function hydrate(view:TacticsView,lineup:EffectiveLineup):Draft {
  const draft=changeFormation(view,lineup.formation);
  const remaining=lineup.starters.map(player=>({...player}));
  for(const slot of draft.slots){
    const index=remaining.findIndex(player=>player.roleId===slot.id);
    if(index>=0){const [player]=remaining.splice(index,1),initial={x:slot.x,y:slot.y},basePosition=slot.position;Object.assign(slot,player,{position:player.position,roleId:slot.id});slot.label=player.position===basePosition?slot.label:roleLabel(player.position,slot.side);if(!allowed(slot,player.x,player.y)){slot.x=initial.x;slot.y=initial.y;}}
  }
  const open=draft.slots.filter(slot=>!slot.occurrenceId&&!slot.blockedPlayerId);
  if(remaining.length&&open.length){
    const sectorByPosition:Record<string,string>={GK:"goalkeeper",CB:"defence",RB:"defence",LB:"defence",RWB:"defence",LWB:"defence",CDM:"midfield",CM:"midfield",CAM:"midfield",RM:"midfield",LM:"midfield",RW:"attack",LW:"attack",CF:"attack",ST:"attack"};
    const candidates=remaining.map(player=>({...player,sector:sectorByPosition[player.position]??"unknown"} as Slot));
    const assignments=bestSlotAssignments(candidates,open);
    const retained:Array<{x:number;y:number}> = [];
    remaining.forEach((player,index)=>{
      const slot=open[assignments[index]]!,initial={x:slot.x,y:slot.y};
      Object.assign(slot,player,{position:slot.position,roleId:slot.id});
      if(allowed(slot,player.x,player.y)&&!retained.some(point=>pointsOverlap(point,player))){slot.x=player.x;slot.y=player.y;retained.push(player);}else{slot.x=initial.x;slot.y=initial.y;}
    });
  }
  return {...draft,reserves:rebuildReserves({formation:draft.formation,slots:draft.slots,reserves:lineup.reserves,rosterOrder:lineup.rosterOrder,tactic:{...lineup.tactic}},view.players),rosterOrder:[...lineup.rosterOrder],tactic:{...lineup.tactic}};
}
export function fromServer(view:TacticsView):Draft{return hydrate(view,view.effectiveLineup);}
export function fromChoice(view:TacticsView,choice:EffectiveLineup):Draft{return hydrate(view,choice);}
export function toLineup(draft:Draft,players:TacticsPlayer[]=[]):Lineup {
  const starters=draft.slots.flatMap(slot=>slot.occurrenceId?[{occurrenceId:slot.occurrenceId,position:slot.position,x:slot.x,y:slot.y,roleId:slot.id}]:[]),reserves=rebuildReserves(draft,players);
  return {formation:draft.formation,starters,reserves,rosterOrder:[...new Set([...draft.rosterOrder,...starters.map(player=>player.occurrenceId),...reserves])],tactic:{...draft.tactic}};
}
export function rebuildReserves(draft:Draft,players:TacticsPlayer[]):string[]{
  const byId=new Map(players.map(player=>[player.occurrenceId,player])),starters=new Set(draft.slots.flatMap(slot=>slot.occurrenceId?[slot.occurrenceId]:[]));
  const order=[...new Set([...draft.rosterOrder,...players.map(player=>player.occurrenceId),...draft.reserves])];
  const eligible=order.filter(id=>!starters.has(id)&&(!players.length||isEligible(byId.get(id))));
  return eligible.slice(0,15);
}
export function sameLineup(a:Lineup,b:Lineup|undefined):boolean {
  return !!b&&a.formation===b.formation&&a.tactic.style===b.tactic.style&&a.tactic.posture===b.tactic.posture&&a.tactic.tempo===b.tactic.tempo&&
    a.reserves.length===b.reserves.length&&a.reserves.every((id,n)=>id===b.reserves[n])&&a.starters.length===b.starters.length&&
    a.starters.every(p=>b.starters.some(q=>p.occurrenceId===q.occurrenceId&&p.position===q.position&&p.roleId===q.roleId&&p.x===q.x&&p.y===q.y))&&
    (a.rosterOrder??[]).join("\u0000")===(b.rosterOrder??[]).join("\u0000");
}
export function assign(draft:Draft,slotId:string,occurrenceId:string):Draft {
  const next=structuredClone(draft),target=next.slots.find(slot=>slot.id===slotId)!;const previous=target.occurrenceId;
  const other=next.slots.find(slot=>slot.occurrenceId===occurrenceId&&slot.id!==slotId);
  if(other){other.occurrenceId=previous;other.blockedPlayerId=null;other.blockedPlayerName=null;other.blockingReasons=undefined;}
  else if(previous&&previous!==occurrenceId){
    const reserveIndex=next.reserves.indexOf(occurrenceId);
    next.reserves=next.reserves.filter(id=>id!==occurrenceId);
    if(reserveIndex>=0)next.reserves.splice(Math.min(reserveIndex,next.reserves.length),0,previous);else next.reserves.push(previous);
    const previousIndex=next.rosterOrder.indexOf(previous),incomingIndex=next.rosterOrder.indexOf(occurrenceId);
    if(previousIndex>=0&&incomingIndex>=0)[next.rosterOrder[previousIndex],next.rosterOrder[incomingIndex]]=[next.rosterOrder[incomingIndex]!,next.rosterOrder[previousIndex]!];
  }
  target.occurrenceId=occurrenceId;target.blockedPlayerId=null;target.blockedPlayerName=null;target.blockingReasons=undefined;
  return next;
}
export function removeStarter(draft:Draft,slotId:string):Draft {
  const next=structuredClone(draft),slot=next.slots.find(item=>item.id===slotId)!;slot.occurrenceId=null;slot.blockedPlayerId=null;slot.blockedPlayerName=null;slot.blockingReasons=undefined;return next;
}
export function swapRosterOrder(draft:Draft,firstId:string,secondId:string):Draft {
  const next=structuredClone(draft),first=next.rosterOrder.indexOf(firstId),second=next.rosterOrder.indexOf(secondId);
  if(first<0||second<0||first===second)return next;
  [next.rosterOrder[first],next.rosterOrder[second]]=[next.rosterOrder[second]!,next.rosterOrder[first]!];return next;
}
export function revalidateDraft(draft:Draft,view:TacticsView):Draft {
  const byId=new Map(view.players.map(player=>[player.occurrenceId,player]));
  const slots=draft.slots.map(slot=>{
    const id=slot.occurrenceId??slot.blockedPlayerId;if(!id)return slot;
    const player=byId.get(id);if(isEligible(player))return {...slot,occurrenceId:id,blockedPlayerId:null,blockedPlayerName:null,blockingReasons:undefined};
    return {...slot,blockedPlayerId:id,blockedPlayerName:player?.name??slot.blockedPlayerName??null,
      blockingReasons:player?.availability.reasons??["not_contracted_to_club"],occurrenceId:null};
  });
  const next={...draft,slots,rosterOrder:[...new Set([...draft.rosterOrder,...view.players.map(player=>player.occurrenceId)])]};
  return {...next,reserves:rebuildReserves(next,view.players)};
}
export function applyLineup(view:TacticsView,draft:Draft,lineup:EffectiveLineup,preservePosture:boolean):Draft {
  const applied=hydrate(view,lineup),order=[...lineup.rosterOrder];
  return {...applied,rosterOrder:order.length?order:applied.rosterOrder,reserves:rebuildReserves({...applied,rosterOrder:order.length?order:applied.rosterOrder},view.players),
    tactic:{...applied.tactic,style:draft.tactic.style,tempo:draft.tactic.tempo,...(preservePosture?{posture:draft.tactic.posture}:{})}};
}

import {useLayoutEffect,useMemo,useRef,useState,type PointerEvent} from "react";
import {PlayerPortrait} from "../player-portrait/player-portrait.js";
import {positionGroup,positionName} from "../squad/position-presentation.js";
import type {TacticsPlayer} from "../../api/tactics-api.js";
import {allowed,type Slot} from "./lineup-draft.js";

export const visualPoint=(x:number,y:number)=>({left:`${6+88*x}%`,top:`${8+84*(1-y)}%`});
interface MarkerPlacement {dx:number;dy:number;width:number;height:number}
function fieldContentBox(element:HTMLDivElement){
  const rect=element.getBoundingClientRect(),style=window.getComputedStyle(element);
  const leftBorder=Number.parseFloat(style.borderLeftWidth)||0,topBorder=Number.parseFloat(style.borderTopWidth)||0;
  const rightBorder=Number.parseFloat(style.borderRightWidth)||0,bottomBorder=Number.parseFloat(style.borderBottomWidth)||0;
  return {left:rect.left+leftBorder,top:rect.top+topBorder,width:rect.width-leftBorder-rightBorder,height:rect.height-topBorder-bottomBorder};
}
export function layoutFieldMarkers(slots:Slot[],width:number,height:number,defaultWidth:number,defaultHeight:number):Map<string,MarkerPlacement> {
  const placed:Array<{x:number;y:number;width:number;height:number}>=[],result=new Map<string,MarkerPlacement>();
  const directions:[[number,number],[number,number],[number,number],[number,number],[number,number],[number,number],[number,number],[number,number]]=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
  for(const slot of slots){
    const baseX=(.06+.88*slot.x)*width,baseY=(.08+.84*(1-slot.y))*height;
    const sectorBounds:Record<string,[number,number]>={goalkeeper:[0,.15],defence:[.15,.4],midfield:[.4,.7],attack:[.7,1]},[minimumY,maximumY]=sectorBounds[slot.sector]??[slot.minimumY,slot.maximumY];
    let chosen:({dx:number;dy:number;x:number;y:number;width:number;height:number})|null=null;
    for(let markerWidth=defaultWidth,markerHeight=defaultHeight;!chosen&&markerWidth>=36&&markerHeight>=40;markerWidth-=4,markerHeight-=4){
      const minX=Math.max(markerWidth/2+2,(.06+.88*.035)*width),maxX=Math.min(width-markerWidth/2-2,(.06+.88*.965)*width);
      const minGameY=Math.max(.035,minimumY+.002),maxGameY=Math.min(.965,maximumY-.002);
      const minY=Math.max(markerHeight/2+2,(.08+.84*(1-maxGameY))*height),maxY=Math.min(height-markerHeight/2-2,(.08+.84*(1-minGameY))*height);
      const candidates:Array<[number,number]>=[[baseX,baseY]];
      for(let radius=12;radius<=Math.max(width,height);radius+=12)for(const [dx,dy] of directions)candidates.push([baseX+dx*radius,baseY+dy*radius]);
      const gridX:number[]=[],gridY:number[]=[];
      for(let x=minX;x<=maxX;x+=markerWidth+4)gridX.push(x);
      for(let y=minY;y<=maxY;y+=markerHeight+4)gridY.push(y);
      if(maxX-minX>markerWidth)gridX.push(maxX);if(maxY-minY>markerHeight)gridY.push(maxY);
      for(const x of gridX)for(const y of gridY)candidates.push([x,y]);
      candidates.sort((a,b)=>((a[0]-baseX)**2+(a[1]-baseY)**2)-((b[0]-baseX)**2+(b[1]-baseY)**2));
      for(const [x,y] of candidates){
        if(x<minX||x>maxX||y<minY||y>maxY)continue;
        const gameX=(x/width-.06)/.88,gameY=1-(y/height-.08)/.84;
        if(gameX<.035||gameX>.965||gameY<minimumY||gameY>=maximumY)continue;
        const overlapsPlaced=placed.some(item=>Math.abs(item.x-x)<(item.width+markerWidth)/2+2&&Math.abs(item.y-y)<(item.height+markerHeight)/2+2);
        if(overlapsPlaced)continue;
        chosen={dx:x-baseX,dy:y-baseY,x,y,width:markerWidth,height:markerHeight};break;
      }
    }
    // Eleven hit targets fit within the four tactical sectors at the supported viewport sizes.
    // Keep the smallest accessible hit target if a malformed legacy formation is unusually dense.
    chosen??={dx:0,dy:0,x:baseX,y:baseY,width:36,height:40};
    result.set(slot.id,{dx:chosen.dx,dy:chosen.dy,width:chosen.width,height:chosen.height});placed.push(chosen);
  }
  return result;
}
function previewText(player:TacticsPlayer,position:string,label=positionName(position)){
  const adapted=player.adaptation.find(item=>item.position===position);if(!adapted)return "";
  const difference=adapted.projectedOverall-adapted.generalOverall,delta=difference<0?`−${Math.abs(difference)}`:difference>0?`+${difference}`:"0";
  return `Como ${label}: OVR ${adapted.projectedOverall} (${delta})`;
}
export function TacticsField({slots,players,selectedPlayerId,selectedSlotId,disabled,onSelectSlot,onMove,onMessage}: {
  slots:Slot[];players:TacticsPlayer[];selectedPlayerId:string|null;selectedSlotId:string|null;disabled:boolean;
  onSelectSlot:(id:string)=>void;onMove:(id:string,x:number,y:number)=>void;onMessage:(text:string)=>void;
}) {
  const field=useRef<HTMLDivElement>(null),drag=useRef<{id:string;startX:number;startY:number;moved:boolean}|null>(null),suppressClick=useRef(false),previewFrame=useRef<number|null>(null),queuedPreview=useRef<{id:string;x:number;y:number}|null>(null);
  const [preview,setPreview]=useState<{id:string;x:number;y:number}|null>(null),[place,setPlace]=useState(false),[hovered,setHovered]=useState<string|null>(null);
  const [fieldSize,setFieldSize]=useState({width:0,height:0});
  useLayoutEffect(()=>{const element=field.current;if(!element)return;const update=()=>{const box=fieldContentBox(element);setFieldSize({width:box.width,height:box.height});};update();const observer=new ResizeObserver(update);observer.observe(element);return()=>observer.disconnect();},[]);
  const compact=window.innerHeight<=500,defaultWidth=compact?Math.min(48,Math.max(44,window.innerWidth*.055)):Math.min(window.innerWidth<721?64:96,Math.max(52,window.innerWidth*(window.innerWidth<721?.075:.072))),defaultHeight=compact?52:window.innerWidth<721?58:74;
  const placements=useMemo(()=>layoutFieldMarkers(slots,fieldSize.width,fieldSize.height,defaultWidth,defaultHeight),[slots,fieldSize,defaultWidth,defaultHeight]);
  const coincidentGroups=useMemo(()=>{
    const grouped=new Map<string,Slot[]>();
    for(const slot of slots){const key=`${slot.x.toFixed(4)}:${slot.y.toFixed(4)}`,group=grouped.get(key)??[];group.push(slot);grouped.set(key,group);}
    return [...grouped.entries()].filter(([,group])=>group.length>1).map(([coordinate,group])=>({coordinate,slots:group}));
  },[slots]);
  const point=(clientX:number,clientY:number,id?:string)=>{const box=fieldContentBox(field.current!),visual=id?placements.get(id)??{dx:0,dy:0}:{dx:0,dy:0};return {x:((clientX-visual.dx-box.left)/box.width-.06)/.88,y:1-((clientY-visual.dy-box.top)/box.height-.08)/.84};};
  function finish(event:PointerEvent<HTMLButtonElement>,cancel=false) {
    const current=drag.current;if(!current)return;drag.current=null;setPreview(null);
    if(previewFrame.current!==null){cancelAnimationFrame(previewFrame.current);previewFrame.current=null;}queuedPreview.current=null;
    if(current.moved&&!cancel){const p=point(event.clientX,event.clientY,current.id);onMove(current.id,p.x,p.y);suppressClick.current=true;setTimeout(()=>{suppressClick.current=false;},0);}
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  }
  return <div className="field-area">
    <div className="field-heading"><div><span className="field-kicker">MAPA TÁTICO</span><strong>Campo · ataque para cima</strong></div>
      <button type="button" disabled={!selectedSlotId||disabled} aria-pressed={place} onClick={()=>{const next=!place;setPlace(next);onMessage(next?"Toque no gramado para mover o atleta dentro do setor destacado.":"Ajuste por toque encerrado.");}}>Ajustar por toque</button></div>
    <div ref={field} className={`tactics-field${place?" placing":""}`} aria-label="Campo tático; ataque para cima" onClick={event=>{
      if(!place||!selectedSlotId||disabled)return;const p=point(event.clientX,event.clientY);onMove(selectedSlotId,p.x,p.y);setPlace(false);
    }}>
      <div className="pitch-outline" aria-hidden="true"><i className="pitch-half"/><i className="pitch-circle"/><i className="pitch-box top"/><i className="pitch-box bottom"/></div>
      {slots.map(slot=>{
        const player=players.find(item=>item.occurrenceId===slot.occurrenceId),moving=preview?.id===slot.id?preview:slot;
        const current=player?.adaptation.find(item=>item.position===slot.position);
        const previewPlayer=selectedPlayerId?players.find(item=>item.occurrenceId===selectedPlayerId):player;
        const previewValue=previewPlayer?previewText(previewPlayer,slot.position,slot.label):"";
        const targetHint=selectedPlayerId?previewValue:null;
        const origin=player?.primaryPosition??"unknown";
        const emptyCopy=slot.blockedPlayerId?`Vaga aberta · ${slot.label}`:`Escolher ${slot.label}`;
        const blockerLabel=(slot.blockingReasons??[]).map(reason=>reason==="injured"?"Contundido":reason==="suspended_in_competition"?"Suspenso nesta competição":reason==="suspended_pending_competition"?"Suspensão pendente":reason==="insufficient_eligible_players"?"Sem atleta elegível para esta posição":"Sem vínculo ativo").join(" · ");
        const blocked=slot.blockedPlayerId?`${slot.blockedPlayerName??"Atleta transferido"} · ${blockerLabel}`:"";
        const openReason=!slot.blockedPlayerId?blockerLabel:"";
        const visual=placements.get(slot.id)??{dx:0,dy:0,width:defaultWidth,height:defaultHeight};
        return <button type="button" key={slot.id} className={`field-player${selectedSlotId===slot.id?" selected":""}${preview?.id===slot.id&&!allowed(slot,moving.x,moving.y)?" invalid-destination":""}${slot.blockedPlayerId?" field-player-pending":""}`}
          style={{left:`calc(${6+88*moving.x}% + ${visual.dx}px)`,top:`calc(${8+84*(1-moving.y)}% + ${visual.dy}px)`,width:`${visual.width}px`,height:`${visual.height}px`,minHeight:`${visual.height}px`}} data-slot-id={slot.id} data-player-id={slot.occurrenceId??""} data-position={slot.position} data-x={slot.x} data-y={slot.y} data-visual-dx={visual.dx} data-visual-dy={visual.dy} data-overall={player?.overall??""} data-projected-overall={current?.projectedOverall??""}
          aria-label={player?`${slot.label}: ${player.name}, ${positionName(player.primaryPosition)}, OVR ${player.overall}, Como ${slot.label}: OVR ${current?.projectedOverall??"indisponível"}`:`${emptyCopy}${blocked?`, ${blocked}`:openReason?`, ${openReason}`:""}`}
          aria-pressed={selectedSlotId===slot.id} title={`${slot.label}${player?` · Origem: ${positionName(player.primaryPosition)}`:""}${blocked?` · ${blocked}`:""}`}
          disabled={disabled} onMouseEnter={()=>setHovered(slot.id)} onMouseLeave={()=>setHovered(null)} onFocus={()=>setHovered(slot.id)} onBlur={()=>setHovered(null)}
          onClick={event=>{if(suppressClick.current){suppressClick.current=false;event.preventDefault();event.stopPropagation();return;}if(place)return;event.stopPropagation();onSelectSlot(slot.id);}}
          onPointerDown={event=>{if(event.button!==0||disabled||place)return;drag.current={id:slot.id,startX:event.clientX,startY:event.clientY,moved:false};event.currentTarget.setPointerCapture(event.pointerId);}}
          onPointerMove={event=>{if(!drag.current||drag.current.id!==slot.id)return;const p=point(event.clientX,event.clientY,slot.id);if(Math.hypot(event.clientX-drag.current.startX,event.clientY-drag.current.startY)>5)drag.current.moved=true;if(drag.current.moved){queuedPreview.current={id:slot.id,...p};if(previewFrame.current===null)previewFrame.current=requestAnimationFrame(()=>{previewFrame.current=null;if(queuedPreview.current)setPreview(queuedPreview.current);});}}}
          onPointerUp={event=>finish(event)} onPointerCancel={event=>finish(event,true)}
          onKeyDown={event=>{const direction:Record<string,[number,number]>={ArrowLeft:[-.025,0],ArrowRight:[.025,0],ArrowUp:[0,.025],ArrowDown:[0,-.025]};const d=direction[event.key];if(d){event.preventDefault();onMove(slot.id,slot.x+d[0],slot.y+d[1]);}}}>
          <span className="field-role">{slot.label}</span>
          {player?<span className={`position-origin position-origin--${positionGroup(origin)}`}><PlayerPortrait occurrenceId={player.occurrenceId} size={36}/></span>:<span className="empty-shirt" aria-hidden="true">＋</span>}
          <span className="field-name">{player?.name??emptyCopy}</span>
          {blocked&&<span className="field-blocked">{blocked}</span>}
          {openReason&&<span className="field-blocked">{openReason}</span>}
          {player&&<span className="field-rating"><strong>OVR {player.overall}</strong></span>}
          {selectedPlayerId&&selectedPlayerId!==slot.occurrenceId&&targetHint&&<span className="field-preview">{targetHint}</span>}
          {!selectedPlayerId&&hovered===slot.id&&player&&<span className="field-preview">{positionName(slot.position)} · OVR {current?.projectedOverall??"—"}</span>}
        </button>;
      })}
    </div>
    {coincidentGroups.length>0&&<aside className="field-conflict-chooser" role="group" aria-label="Vagas com coordenadas de origem coincidentes">
      <h3>Vagas salvas na mesma posição</h3><p>Escolha pelo nome; esses controles não alteram as coordenadas da carreira.</p>
      {coincidentGroups.map(group=><div className="field-conflict-chooser-group" key={group.coordinate}>{group.slots.map(slot=>{
        const player=players.find(item=>item.occurrenceId===slot.occurrenceId),name=player?.name??slot.blockedPlayerName??"Vaga aberta";
        return <button key={slot.id} type="button" disabled={disabled||place} aria-pressed={selectedSlotId===slot.id} onClick={()=>onSelectSlot(slot.id)}>{slot.label} · {name}</button>;
      })}</div>)}
    </aside>}
    <p className="field-help">Selecione dois atletas para trocar entre o campo e o banco. “Ajustar por toque” muda a posição sem sair do setor; no computador, também é possível arrastar o marcador. A cor identifica a posição de origem.</p>
  </div>;
}

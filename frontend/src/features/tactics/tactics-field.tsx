import {useRef,useState,type PointerEvent} from "react";
import {PlayerPortrait} from "../player-portrait/player-portrait.js";
import {positionGroup,positionName} from "../squad/position-presentation.js";
import type {TacticsPlayer} from "../../api/tactics-api.js";
import {allowed,type Slot} from "./lineup-draft.js";

export const visualPoint=(x:number,y:number)=>({left:`${6+88*x}%`,top:`${8+84*(1-y)}%`});
function previewText(player:TacticsPlayer,position:string,label=positionName(position)){
  const adapted=player.adaptation.find(item=>item.position===position);if(!adapted)return "";
  const difference=adapted.projectedOverall-adapted.generalOverall,delta=difference<0?`−${Math.abs(difference)}`:difference>0?`+${difference}`:"0";
  return `Como ${label}: OVR ${adapted.projectedOverall} (${delta})`;
}
export function TacticsField({slots,players,selectedPlayerId,selectedSlotId,disabled,onSelectSlot,onMove,onDropPlayer,onMessage}: {
  slots:Slot[];players:TacticsPlayer[];selectedPlayerId:string|null;selectedSlotId:string|null;disabled:boolean;
  onSelectSlot:(id:string)=>void;onMove:(id:string,x:number,y:number)=>void;onDropPlayer:(slotId:string,playerId:string)=>void;onMessage:(text:string)=>void;
}) {
  const field=useRef<HTMLDivElement>(null),drag=useRef<{id:string;startX:number;startY:number;moved:boolean}|null>(null);
  const [preview,setPreview]=useState<{id:string;x:number;y:number}|null>(null),[place,setPlace]=useState(false),[hovered,setHovered]=useState<string|null>(null);
  const point=(clientX:number,clientY:number)=>{const rect=field.current!.getBoundingClientRect();return {x:((clientX-rect.left)/rect.width-.06)/.88,y:1-((clientY-rect.top)/rect.height-.08)/.84};};
  function finish(event:PointerEvent<HTMLButtonElement>,cancel=false) {
    const current=drag.current;if(!current)return;drag.current=null;setPreview(null);
    if(current.moved&&!cancel){const p=point(event.clientX,event.clientY);onMove(current.id,p.x,p.y);}
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  }
  return <div className="field-area">
    <div className="field-heading"><div><span className="field-kicker">MAPA TÁTICO</span><strong>Campo · ataque para cima</strong></div>
      <button type="button" disabled={!selectedSlotId||disabled} aria-pressed={place} onClick={()=>{setPlace(!place);onMessage("Toque no gramado para ajustar a posição dentro da linha do esquema.");}}>Ajustar por toque</button></div>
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
        return <button type="button" key={slot.id} className={`field-player${selectedSlotId===slot.id?" selected":""}${preview?.id===slot.id&&!allowed(slot,moving.x,moving.y)?" invalid-destination":""}${slot.blockedPlayerId?" field-player-pending":""}`}
          style={visualPoint(moving.x,moving.y)} data-slot-id={slot.id} data-player-id={slot.occurrenceId??""} data-position={slot.position} data-x={slot.x} data-y={slot.y} data-overall={player?.overall??""} data-projected-overall={current?.projectedOverall??""}
          aria-label={player?`${slot.label}: ${player.name}, ${positionName(player.primaryPosition)}, OVR ${player.overall}, Como ${slot.label}: OVR ${current?.projectedOverall??"indisponível"}`:`${emptyCopy}${blocked?`, ${blocked}`:openReason?`, ${openReason}`:""}`}
          aria-pressed={selectedSlotId===slot.id} title={`${slot.label}${player?` · Origem: ${positionName(player.primaryPosition)}`:""}${blocked?` · ${blocked}`:""}`}
          disabled={disabled} onMouseEnter={()=>setHovered(slot.id)} onMouseLeave={()=>setHovered(null)} onFocus={()=>setHovered(slot.id)} onBlur={()=>setHovered(null)}
          onClick={event=>{if(place)return;event.stopPropagation();onSelectSlot(slot.id);}}
          onDragOver={event=>{if(!disabled){event.preventDefault();setHovered(slot.id);}}}
          onDrop={event=>{event.preventDefault();const id=event.dataTransfer.getData("text/player-occurrence");if(id&&!disabled)onDropPlayer(slot.id,id);setHovered(null);}}
          onPointerDown={event=>{if(event.button!==0||disabled||place)return;drag.current={id:slot.id,startX:event.clientX,startY:event.clientY,moved:false};event.currentTarget.setPointerCapture(event.pointerId);}}
          onPointerMove={event=>{if(!drag.current||drag.current.id!==slot.id)return;const p=point(event.clientX,event.clientY);if(Math.hypot(event.clientX-drag.current.startX,event.clientY-drag.current.startY)>5)drag.current.moved=true;if(drag.current.moved)setPreview({id:slot.id,...p});}}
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
    <p className="field-help">Toque em um atleta e depois numa posição, arraste para trocar ou use as setas do teclado para ajustar o marcador. A cor identifica a posição de origem.</p>
  </div>;
}

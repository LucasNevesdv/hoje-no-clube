import {useRef,useState,type PointerEvent} from "react";
import {PlayerPortrait} from "../player-portrait/player-portrait.js";
import type {TacticsPlayer} from "../../api/tactics-api.js";
import {allowed,sectorNames,type Slot} from "./lineup-draft.js";

export const visualPoint=(x:number,y:number)=>({left:`${6+88*x}%`,top:`${8+84*(1-y)}%`});
export function TacticsField({slots,players,selected,disabled,onSelect,onMove,onMessage}: {
  slots:Slot[];players:TacticsPlayer[];selected:string|null;disabled:boolean;
  onSelect:(id:string)=>void;onMove:(id:string,x:number,y:number)=>void;onMessage:(text:string)=>void;
}) {
  const field=useRef<HTMLDivElement>(null),drag=useRef<{id:string;startX:number;startY:number;moved:boolean}|null>(null);
  const [preview,setPreview]=useState<{id:string;x:number;y:number}|null>(null),[place,setPlace]=useState(false);
  const point=(clientX:number,clientY:number)=>{const rect=field.current!.getBoundingClientRect();return {x:((clientX-rect.left)/rect.width-.06)/.88,y:1-((clientY-rect.top)/rect.height-.08)/.84};};
  const active=slots.find(s=>s.id===(preview?.id??selected));
  function finish(event:PointerEvent<HTMLButtonElement>,cancel=false) {
    const current=drag.current;if(!current)return;drag.current=null;setPreview(null);
    if(current.moved&&!cancel){const p=point(event.clientX,event.clientY);onMove(current.id,p.x,p.y);}
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  }
  return <div className="field-area"><div className="field-heading"><span>ATAQUE ↑</span><button type="button" disabled={!selected||disabled} aria-pressed={place} onClick={()=>{setPlace(!place);onMessage("Toque no gramado para posicionar a vaga selecionada dentro da faixa destacada.");}}>Posicionar por toque</button></div>
    <div ref={field} className={`tactics-field${place?" placing":""}`} aria-label="Campo tático; ataque para cima" onClick={event=>{
      if(!place||!selected||disabled)return;const p=point(event.clientX,event.clientY);onMove(selected,p.x,p.y);setPlace(false);
    }}>
      <div className="pitch-outline" aria-hidden="true"><i className="pitch-half"/><i className="pitch-circle"/><i className="pitch-box top"/><i className="pitch-box bottom"/></div>
      {active&&<div className="allowed-sector" data-sector={active.sector} aria-hidden="true" style={{top:`${8+84*(1-active.maximumY)}%`,height:`${84*(active.maximumY-active.minimumY)}%`}}><span>{sectorNames[active.sector]}</span></div>}
      {slots.map((slot,index)=>{
        const player=players.find(p=>p.occurrenceId===slot.occurrenceId),moving=preview?.id===slot.id?preview:slot;
        const adaptation=player?.adaptation.find(a=>a.position===slot.position);
        return <button type="button" key={slot.id} className={`field-player${selected===slot.id?" selected":""}${preview?.id===slot.id&&!allowed(slot,moving.x,moving.y)?" invalid-destination":""}`}
          disabled={disabled} style={visualPoint(moving.x,moving.y)} data-slot-id={slot.id} data-player-id={slot.occurrenceId??""} data-position={slot.position} data-x={slot.x} data-y={slot.y}
          aria-label={`Vaga ${index+1}, ${slot.position}: ${player?.name??"Escolher jogador"}`} aria-pressed={selected===slot.id}
          onClick={event=>{if(place)return;event.stopPropagation();onSelect(slot.id);}}
          onPointerDown={event=>{if(event.button!==0||disabled||place)return;event.stopPropagation();onSelect(slot.id);drag.current={id:slot.id,startX:event.clientX,startY:event.clientY,moved:false};event.currentTarget.setPointerCapture(event.pointerId);}}
          onPointerMove={event=>{if(!drag.current||drag.current.id!==slot.id)return;const p=point(event.clientX,event.clientY);if(Math.hypot(event.clientX-drag.current.startX,event.clientY-drag.current.startY)>5)drag.current.moved=true;if(drag.current.moved)setPreview({id:slot.id,...p});}}
          onPointerUp={event=>finish(event)} onPointerCancel={event=>finish(event,true)}
          onKeyDown={event=>{const direction:Record<string,[number,number]>={ArrowLeft:[-.025,0],ArrowRight:[.025,0],ArrowUp:[0,.025],ArrowDown:[0,-.025]};const d=direction[event.key];if(d){event.preventDefault();onSelect(slot.id);onMove(slot.id,slot.x+d[0],slot.y+d[1]);}}}>
          <span className="field-role">{slot.position}</span>{slot.occurrenceId?<PlayerPortrait occurrenceId={slot.occurrenceId} size={36}/>:<span className="empty-shirt" aria-hidden="true">＋</span>}
          <span className="field-name">{player?.name??(slot.occurrenceId?"Fora do elenco":"Escolher")}</span>
          {adaptation&&<span className="field-rating">OVR {adaptation.generalOverall} · posição {adaptation.projectedOverall}</span>}
        </button>;
      })}
    </div><p className="field-help">Selecione uma vaga. Arraste ou use as setas do teclado. A faixa destacada mantém a formação.</p></div>;
}

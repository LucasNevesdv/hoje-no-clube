import {useRef,useState} from "react";
import type {SaveView} from "../../api/saves-api.js";
import {navigateCareer} from "../squad/squad-screen.js";
import {positionGroup,positionName} from "../squad/position-presentation.js";
import {PlayerPortrait} from "../player-portrait/player-portrait.js";
import {ClubCrest} from "../club-crest/club-crest.js";
import {TacticsField} from "./tactics-field.js";
import {useLineupEditor} from "./use-lineup-editor.js";
import {allowed,assign,changeFormation,isEligible,postures,rebuildReserves,reasons,removeStarter,sameLineup,styles,swapRosterOrder,tempos,toLineup,type Draft} from "./lineup-draft.js";
import "../squad/position-presentation.css";
import "./tactics.css";

function returnDate(value:string|null|undefined){if(!value)return null;const parsed=new Date(`${value}T12:00:00`);return Number.isNaN(parsed.getTime())?null:new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"short",year:"numeric"}).format(parsed);}
function reasonsFor(player:{availability:{reasons:string[];returnDate?:string|null;competitionName?:string|null;suspendedCompetitions?:Array<{competitionName:string}>}}){
  return player.availability.reasons.map(reason=>{
    if(reason==="injured"){const when=returnDate(player.availability.returnDate);return when?`Contundido · retorno previsto ${when}`:"Contundido · retorno ainda não informado";}
    if(reason==="suspended_in_competition")return `Suspenso para ${player.availability.competitionName??"esta competição"}`;
    if(reason==="suspended_pending_competition")return `Suspensão pendente · ${player.availability.suspendedCompetitions?.map(item=>item.competitionName).join(", ")??"competição não identificada"}`;
    return reasons[reason]??"Disponibilidade não confirmada";
  });
}
function sideForRole(position:string):"left"|"right"|null {
  if(["LB","LWB","LM","LW"].includes(position))return "left";
  if(["RB","RWB","RM","RW"].includes(position))return "right";
  return null;
}
function roleOptions(slot:Draft["slots"][number],view:{supported:{sectors:Array<{id:string;positions:string[]}>;positions:string[]}}){
  return view.supported.positions.filter(position=>view.supported.sectors.find(sector=>sector.positions.includes(position))?.id===slot.sector&&(!sideForRole(position)||sideForRole(position)===slot.side));
}
function roleLabel(position:string,side:string){
  if(position==="CB")return side==="left"?"Zagueiro pela esquerda":side==="right"?"Zagueiro pela direita":"Zagueiro central";
  if(position==="CM")return side==="left"?"Meio-campista pela esquerda":side==="right"?"Meio-campista pela direita":"Meio-campista central";
  return positionName(position);
}

export function TacticsScreen({save,search}:{save:SaveView;search:string}) {
  const editor=useLineupEditor(save.id),{view,draft}=editor;
  const [selectedPlayerId,setSelectedPlayerId]=useState<string|null>(null),[selectedSlotId,setSelectedSlotId]=useState<string|null>(null),[filter,setFilter]=useState("");
  const [choiceSlot,setChoiceSlot]=useState(1),[choiceName,setChoiceName]=useState(""),[replaceConfirmation,setReplaceConfirmation]=useState("");
  const choiceEditorRef=useRef<HTMLDetailsElement>(null);
  const back=`/career/${save.id}/squad${search}`;
  if(!view||!draft)return <section className="tactics-screen"><a href={back} onClick={navigateCareer}>← Voltar ao elenco</a>{editor.error?<div role="alert"><p>{editor.error}</p><button onClick={editor.retry}>Tentar novamente</button></div>:<p role="status">Consultando escalação…</p>}</section>;
  const currentView=view,currentDraft=draft;
  const disabled=editor.pending||editor.uncertain||editor.conflict;
  const selectedSlot=draft.slots.find(slot=>slot.id===selectedSlotId)??null;
  const starters=draft.slots.filter(slot=>slot.occurrenceId),starterIds=new Set(starters.map(slot=>slot.occurrenceId!));
  const reserves=rebuildReserves(draft,view.players),reserveIndex=new Map(reserves.map((id,index)=>[id,index]));
  const unchanged=sameLineup(toLineup(draft,view.players),view.confirmed?.lineup);
  const order=new Map(draft.rosterOrder.map((id,index)=>[id,index]));
  const ordered=[...view.players].sort((a,b)=>(order.get(a.occurrenceId)??Number.MAX_SAFE_INTEGER)-(order.get(b.occurrenceId)??Number.MAX_SAFE_INTEGER)||a.name.localeCompare(b.name,"pt-BR")||a.occurrenceId.localeCompare(b.occurrenceId));
  const query=filter.trim().toLocaleLowerCase("pt-BR");
  const searched=(player:typeof view.players[number])=>!query||player.name.toLocaleLowerCase("pt-BR").includes(query)||positionName(player.primaryPosition).toLocaleLowerCase("pt-BR").includes(query)||player.secondaryPositions.some(position=>positionName(position).toLocaleLowerCase("pt-BR").includes(query));
  const eligibleOrdered=ordered.filter(player=>isEligible(player)&&!starterIds.has(player.occurrenceId));
  const available=eligibleOrdered.filter(searched);
  const injured=ordered.filter(player=>player.availability.reasons.includes("injured")&&searched(player));
  const suspended=ordered.filter(player=>!player.availability.reasons.includes("injured")&&player.availability.reasons.some(reason=>reason.startsWith("suspended_"))&&searched(player));
  const otherUnavailable=ordered.filter(player=>!isEligible(player)&&!player.availability.reasons.includes("injured")&&!player.availability.reasons.some(reason=>reason.startsWith("suspended_"))&&searched(player));
  const selectedChoice=view.choices.find(choice=>choice.slotNumber===choiceSlot);
  const canReplace=!selectedChoice||replaceConfirmation===selectedChoice.name;
  const availabilityMessage=(player:typeof view.players[number])=>reasonsFor(player).join(" · ");
  function edit(next:Draft){editor.edit({...next,reserves:rebuildReserves(next,currentView.players)});}
  function move(id:string,x:number,y:number){
    const slot=draft!.slots.find(item=>item.id===id)!;x=Math.round(x*10000)/10000;y=Math.round(y*10000)/10000;
    if(!allowed(slot,x,y)){editor.setNotice(`Mantenha ${slot.label} dentro do setor destacado. A posição anterior foi restaurada.`);return;}
    editor.edit({...draft!,slots:draft!.slots.map(item=>item.id===id?{...item,x,y}:item)});setSelectedPlayerId(null);setSelectedSlotId(null);
  }
  function changeRole(slotId:string,position:string){
    const slot=currentDraft.slots.find(item=>item.id===slotId);if(!slot||!roleOptions(slot,currentView).includes(position))return;
    const player=currentView.players.find(item=>item.occurrenceId===slot.occurrenceId),next={...currentDraft,slots:currentDraft.slots.map(item=>item.id===slotId?{...item,position,label:roleLabel(position,item.side)}:item)};
    edit(next);setSelectedPlayerId(null);editor.setNotice(player?`${player.name} agora exerce ${positionName(position)}. A posição no campo foi mantida.`:"Função atualizada. A posição no campo foi mantida.");
  }
  function placePlayer(slotId:string,playerId:string){
    const selected=currentView.players.find(player=>player.occurrenceId===playerId);if(!selected||!isEligible(selected)){editor.setNotice("Este atleta não pode ser relacionado enquanto estiver contundido ou suspenso nesta competição.");return;}
    const target=currentDraft.slots.find(slot=>slot.id===slotId),previous=target?.occurrenceId,movingFrom=currentDraft.slots.find(slot=>slot.occurrenceId===playerId&&slot.id!==slotId),previousName=currentView.players.find(player=>player.occurrenceId===previous)?.name;
    if(previous===playerId){setSelectedPlayerId(null);setSelectedSlotId(null);editor.setNotice("Seleção cancelada.");return;}
    const next=assign(currentDraft,slotId,playerId);edit(next);setSelectedPlayerId(null);setSelectedSlotId(null);
    editor.setNotice(previous&&movingFrom?`${selected.name} e ${previousName??"o titular"} trocaram de lugar.`:previous?`${selected.name} entrou no campo; ${previousName??"o titular"} foi para o banco.`:`${selected.name} entrou na vaga selecionada.`);
  }
  function selectSlot(slotId:string){
    const slot=currentDraft.slots.find(item=>item.id===slotId)!;
    if(selectedPlayerId&&slot.occurrenceId===selectedPlayerId){setSelectedPlayerId(null);setSelectedSlotId(null);editor.setNotice("Seleção cancelada.");return;}
    if(selectedPlayerId){placePlayer(slotId,selectedPlayerId);return;}
    setSelectedSlotId(slotId);
    if(slot.occurrenceId){setSelectedPlayerId(slot.occurrenceId);editor.setNotice(`Selecionado ${currentView.players.find(player=>player.occurrenceId===slot.occurrenceId)?.name??"atleta"}. Selecione outro titular ou alguém do banco para trocar de lugar.`);}
    else editor.setNotice(`Posição selecionada: ${slot.label}. Escolha um atleta disponível para preenchê-la.`);
  }
  function selectPlayer(playerId:string){
    if(selectedSlotId){if(currentDraft.slots.find(slot=>slot.id===selectedSlotId)?.occurrenceId===playerId){setSelectedPlayerId(null);setSelectedSlotId(null);editor.setNotice("Seleção cancelada.");return;}placePlayer(selectedSlotId,playerId);return;}
    if(selectedPlayerId&&selectedPlayerId!==playerId){
      const first=currentView.players.find(player=>player.occurrenceId===selectedPlayerId),second=currentView.players.find(player=>player.occurrenceId===playerId);
      if(first&&second&&isEligible(first)&&isEligible(second)){edit(swapRosterOrder(currentDraft,selectedPlayerId,playerId));setSelectedPlayerId(null);setSelectedSlotId(null);editor.setNotice(`${first.name} e ${second.name} trocaram de ordem. O banco foi atualizado.`);return;}
    }
    const cancelling=selectedPlayerId===playerId;setSelectedPlayerId(cancelling?null:playerId);
    const player=currentView.players.find(item=>item.occurrenceId===playerId);editor.setNotice(cancelling?"Seleção cancelada.":player?`${player.name} selecionado. A prévia do OVR aparece nas posições antes da troca.`:"Atleta selecionado.");
  }
  function editChoice(slotNumber:number){setChoiceSlot(slotNumber);setReplaceConfirmation("");if(choiceEditorRef.current)choiceEditorRef.current.open=true;requestAnimationFrame(()=>document.getElementById("save-choice-name")?.focus());}
  const numberOfVacancies=11-starters.length;
  const availableCount=ordered.filter(player=>isEligible(player)&&!starterIds.has(player.occurrenceId)).length;
  const outCount=Math.max(0,availableCount-reserves.length);
  return <section className="tactics-screen" aria-label="Editor de escalação">
    <nav className="squad-nav"><a href={back} onClick={navigateCareer}>← Voltar ao elenco</a><a href={`/career/${save.id}`} onClick={navigateCareer}>Central da carreira</a><span>{save.club.name} · {view.worldDate}</span></nav>
    <header className="tactics-heading"><div className="club-identity"><ClubCrest catalogVersion={save.catalogVersion} clubId={save.club.id} name={save.club.name} size={48}/><div><p className="career-eyebrow">Elenco e táticas</p><h1>Escalação</h1></div></div>
      <div className="lineup-status"><strong>{starters.length}/11 titulares · Reservas · {reserves.length}/15</strong><p>{unchanged?"Escalação confirmada":numberOfVacancies?`${numberOfVacancies} vaga(s) em aberto no rascunho`:"Rascunho · alterações ainda não salvas"}</p></div></header>
    <div className="tactics-context-row"><label>Disponibilidade para<select aria-label="Disponibilidade para partida" value={editor.activeMatchId??""} disabled={disabled} onChange={event=>void editor.chooseMatch(event.target.value||null)}>
      <option value="">Time-base · competição pendente</option>{view.matches.map(match=><option key={match.matchId} value={match.matchId}>{match.competitionName} · {returnDate(match.date)} · {match.opponentClubName??match.opponentClubId}</option>)}
    </select></label><p className="tactics-context">{view.context.match?`${view.context.match.competitionName} · ${returnDate(view.context.match.date)} · ${save.club.name} x ${view.context.match.opponentClubName??view.context.match.opponentClubId}`:`Time-base · ${view.worldDate} · suspensões pendentes permanecem bloqueadas até a competição ser definida.`}</p></div>
    {editor.error&&<div role="alert" className="tactics-message error"><span>{editor.error}</span>{editor.retryAvailable&&<button type="button" disabled={editor.pending} onClick={editor.retry}>Tentar novamente</button>}</div>}
    <p role="status" className="tactics-message">{editor.notice||"Selecione um atleta e depois outro para trocar de lugar."}</p>
    {editor.conflict&&<section className="tactics-conflict"><h2>Outra aba alterou a carreira</h2><p>Seu rascunho permanece aqui. Compare as versões antes de decidir.</p><button disabled={editor.pending} onClick={()=>void editor.compare()}>Carregar versão atual para comparar</button>
      {editor.comparison&&<><div className="comparison-grid">{(["server","draft"] as const).map(side=>{
        const isServer=side==="server",lineup=isServer?editor.comparison!.effectiveLineup:toLineup(draft,view.players),players=isServer?editor.comparison!.players:view.players;
        const names=new Map(players.map(player=>[player.occurrenceId,player.name]));
        const startersForLineup=isServer?editor.comparison!.effectiveLineup.starters.filter(player=>player.occurrenceId):lineup.starters;
        const reserveIds=isServer?editor.comparison!.effectiveLineup.reserves:lineup.reserves;
        const selectedIds=new Set(startersForLineup.map(player=>player.occurrenceId));
        return <div key={side} className="comparison-version"><h3>{isServer?"Versão do servidor":"Seu rascunho"}</h3><p><strong>Formação:</strong> {lineup.formation} · <strong>Estilo:</strong> {styles[lineup.tactic.style]} · <strong>Postura:</strong> {postures[lineup.tactic.posture]} · <strong>Ritmo:</strong> {tempos[lineup.tactic.tempo]}</p>
          <h4>Titulares</h4><ol>{startersForLineup.map(player=><li key={player.occurrenceId??player.roleId}>{positionName(player.position)} · {player.occurrenceId?names.get(player.occurrenceId)??"Atleta":("blockedPlayerName" in player?player.blockedPlayerName:null)??"Vaga em aberto"}</li>)}</ol>
          <h4>Banco · {reserveIds.length}/15</h4><ol>{reserveIds.map(id=><li key={id}>{names.get(id)??"Atleta"}</li>)}</ol>
          <h4>Ordem dos disponíveis</h4><p>{(lineup.rosterOrder??[]).filter(id=>!selectedIds.has(id)).map(id=>names.get(id)??"Atleta").join(" · ")}</p></div>;
      })}</div><button onClick={()=>editor.resolveConflict(false)}>Usar versão do servidor</button><button onClick={()=>editor.resolveConflict(true)}>Manter meu rascunho para revisão</button></>}
    </section>}
    <fieldset disabled={disabled} className="tactics-controls"><legend>Formação e maneira de jogar</legend>
      <label>Formação<select aria-label="Formação" value={draft.formation} onChange={event=>{const next=changeFormation(view,event.target.value,draft);edit(next);setSelectedPlayerId(null);setSelectedSlotId(null);editor.setNotice(`Formação ${event.target.value} aplicada. Atletas compatíveis e seus lados foram mantidos; confira as vagas.`);}}>{view.supported.formations.map(formation=><option key={formation.id} value={formation.id}>{formation.id}</option>)}</select></label>
      <label>Estilo<select aria-label="Estilo" value={draft.tactic.style} onChange={event=>edit({...draft,tactic:{...draft.tactic,style:event.target.value}})}>{view.supported.tacticalDimensions.styles.map(style=><option value={style} key={style}>{styles[style]}</option>)}</select></label>
      <label>Postura<select aria-label="Postura" value={draft.tactic.posture} onChange={event=>edit({...draft,tactic:{...draft.tactic,posture:event.target.value}})}>{view.supported.tacticalDimensions.postures.map(posture=><option value={posture} key={posture}>{postures[posture]}</option>)}</select></label>
      <label>Ritmo<select aria-label="Ritmo" value={draft.tactic.tempo} onChange={event=>edit({...draft,tactic:{...draft.tactic,tempo:event.target.value}})}>{view.supported.tacticalDimensions.tempos.map(tempo=><option value={tempo} key={tempo}>{tempos[tempo]}</option>)}</select></label>
      <div className="coach-actions"><button type="button" disabled={disabled} onClick={editor.applyCoach}>Escolha do técnico</button>{editor.undoDraft&&<button type="button" disabled={disabled} onClick={()=>void editor.undo()}>Desfazer</button>}</div>
    </fieldset>
    <div className="saved-choice-tools">
      <details className="saved-choice-list"><summary>Escolhas salvas · {view.choices.length}/3</summary>
        {!view.choices.length?<p>Nenhuma escolha guardada para este clube. O time-base do técnico continua disponível.</p>:<ul>{view.choices.map(choice=><li key={choice.slotNumber}>
          <div><strong>{choice.name} · {choice.formation} · {postures[choice.posture]}</strong><small>{choice.effective.starters.filter(player=>player.occurrenceId).length}/11 posições aptas</small></div>
          <div className="choice-actions"><button type="button" disabled={disabled} onClick={()=>editor.loadChoice(choice)}>Carregar</button><button type="button" disabled={disabled} onClick={()=>editChoice(choice.slotNumber)}>Substituir</button><button type="button" className="danger-button" disabled={disabled} onClick={()=>void editor.removeChoice(choice.slotNumber)}>Excluir</button></div>
        </li>)}</ul>}
      </details>
      <details ref={choiceEditorRef} className="saved-choice-editor"><summary>Salvar escolha técnica</summary>
        <label>Vaga<select aria-label="Vaga de escolha técnica" value={choiceSlot} onChange={event=>{setChoiceSlot(Number(event.target.value));setReplaceConfirmation("");}}>{[1,2,3].map(slot=><option key={slot} value={slot}>Escolha {slot}{view.choices.some(choice=>choice.slotNumber===slot)?" · ocupada":" · livre"}</option>)}</select></label>
        <label>Nome (opcional)<input id="save-choice-name" value={choiceName} onChange={event=>setChoiceName(event.target.value)} maxLength={80} placeholder={`Escolha ${choiceSlot}`}/></label>
        {selectedChoice&&<label>Para substituir, digite o nome atual: <strong>{selectedChoice.name}</strong><input aria-label={`Confirme a substituição de ${selectedChoice.name}`} value={replaceConfirmation} onChange={event=>setReplaceConfirmation(event.target.value)}/></label>}
        <button type="button" disabled={disabled||starters.length!==11||!canReplace} onClick={()=>void editor.saveChoice(choiceSlot,choiceName,!!selectedChoice)}>Salvar escolha técnica</button>
      </details>
    </div>
    <div className="tactics-layout">
      <TacticsField slots={draft.slots} players={view.players} selectedPlayerId={selectedPlayerId} selectedSlotId={selectedSlotId} disabled={disabled} onSelectSlot={selectSlot} onMove={move} onMessage={editor.setNotice}/>
      <aside className="tactics-roster" aria-label="Relação de atletas">
        <div className="roster-header"><div><p className="field-kicker">RELAÇÃO</p><h2>Atletas</h2></div><span>{starters.length}/11 no campo</span></div>
        <label className="tactics-search">Buscar por nome ou posição<input type="search" value={filter} onChange={event=>setFilter(event.target.value)} placeholder="Ex.: volante"/></label>
        <section className="roster-section roster-available"><header><h3>Disponíveis</h3><strong>Reservas · {reserves.length}/15</strong></header>
          <p className="roster-guidance">Selecione dois atletas para trocar a ordem. Os primeiros quinze ficam no banco.</p>
          {available.length?available.map(player=>{
            const reserve=reserveIndex.get(player.occurrenceId),group=positionGroup(player.primaryPosition);
            return <article key={player.occurrenceId} className={`roster-player${selectedPlayerId===player.occurrenceId?" selected":""}`} data-player-id={player.occurrenceId}>
              <button type="button" className="roster-select" data-player-id={player.occurrenceId} disabled={disabled} aria-pressed={selectedPlayerId===player.occurrenceId} onClick={()=>selectPlayer(player.occurrenceId)}>
                <span className={`position-origin position-origin--${group}`}><PlayerPortrait occurrenceId={player.occurrenceId} size={42}/></span><span className="roster-copy"><strong>{player.name}</strong><small>{positionName(player.primaryPosition)}{player.secondaryPositions.length?` · também ${player.secondaryPositions.map(positionName).join(", ")}`:""}</small><span className="roster-overall">OVR <strong>{player.overall}</strong>{selectedPlayerId===player.occurrenceId&&<em> · escolhido</em>}</span></span>
                <span className="roster-status">{reserve!==undefined?`Reserva · ${reserve+1}/15`:"Fora da relação"}</span>
              </button>
            </article>;
          }):<p className="roster-empty">{filter?"Nenhum atleta disponível corresponde à busca.":"Não há atletas disponíveis fora do campo."}</p>}
          {outCount>0&&<p className="roster-footnote">{outCount} atleta(s) fora da relação.</p>}
        </section>
        {injured.length>0&&<section className="roster-section roster-injured"><header><h3>Contundidos</h3><span>{injured.length}</span></header>{injured.map(player=><article key={player.occurrenceId} className="roster-player unavailable" data-player-id={player.occurrenceId}>
          <span className={`position-origin position-origin--${positionGroup(player.primaryPosition)}`}><PlayerPortrait occurrenceId={player.occurrenceId} size={42}/></span><div className="roster-copy"><strong>{player.name}</strong><small>{positionName(player.primaryPosition)}</small><span>{availabilityMessage(player)}</span></div><span className="roster-disabled-label">Indisponível</span>
        </article>)}</section>}
        {suspended.length>0&&<section className="roster-section roster-suspended"><header><h3>{view.context.match?"Suspensos para esta partida":"Suspensões pendentes"}</h3><span>{suspended.length}</span></header>{suspended.map(player=><article key={player.occurrenceId} className="roster-player unavailable" data-player-id={player.occurrenceId}>
          <span className={`position-origin position-origin--${positionGroup(player.primaryPosition)}`}><PlayerPortrait occurrenceId={player.occurrenceId} size={42}/></span><div className="roster-copy"><strong>{player.name}</strong><small>{positionName(player.primaryPosition)}</small><span>{availabilityMessage(player)}</span></div><span className="roster-disabled-label">Indisponível</span>
        </article>)}</section>}
        {otherUnavailable.length>0&&<section className="roster-section roster-suspended"><header><h3>Outras indisponibilidades</h3><span>{otherUnavailable.length}</span></header>{otherUnavailable.map(player=><article key={player.occurrenceId} className="roster-player unavailable">
          <span className={`position-origin position-origin--${positionGroup(player.primaryPosition)}`}><PlayerPortrait occurrenceId={player.occurrenceId} size={42}/></span><div className="roster-copy"><strong>{player.name}</strong><small>{positionName(player.primaryPosition)}</small><span>{availabilityMessage(player)}</span></div><span className="roster-disabled-label">Indisponível</span>
        </article>)}</section>}
      </aside>
    </div>
    {selectedSlot&&<div className="selected-slot-actions"><p><strong>{selectedSlot.label}</strong>{selectedSlot.occurrenceId?` · ${view.players.find(player=>player.occurrenceId===selectedSlot.occurrenceId)?.name??"Atleta"}`:" · vaga aberta"}</p>
      {selectedSlot.occurrenceId&&<><label>Função do atleta<select aria-label={`Função de ${view.players.find(player=>player.occurrenceId===selectedSlot.occurrenceId)?.name??"titular"}`} disabled={disabled} value={selectedSlot.position} onChange={event=>changeRole(selectedSlot.id,event.target.value)}>{roleOptions(selectedSlot,view).map(position=><option value={position} key={position}>{positionName(position)}</option>)}</select></label><button type="button" disabled={disabled} onClick={()=>{edit(removeStarter(draft,selectedSlot.id));setSelectedPlayerId(null);setSelectedSlotId(null);}}>Devolver titular à lista</button></>}
      {selectedPlayerId&&<button type="button" disabled={disabled} onClick={()=>{setSelectedPlayerId(null);setSelectedSlotId(null);}}>Cancelar seleção</button>}
    </div>}
    <div className="tactics-save"><p>{starters.length}/11 titulares · {reserves.length}/15 reservas · {availableCount} disponíveis · {numberOfVacancies?`${numberOfVacancies} vaga(s) abertas`:"relação pronta"}. {view.confirmed?"A escalação confirmada continua valendo até você salvar.":"O padrão do técnico pode ser ajustado antes de confirmar."}</p>
      <button className="primary-button" disabled={editor.pending||editor.conflict||starters.length!==11} onClick={()=>void editor.save()}>{editor.pending?"Salvando…":editor.uncertain?"Tentar novamente o salvamento":"Salvar escalação"}</button></div>
  </section>;
}

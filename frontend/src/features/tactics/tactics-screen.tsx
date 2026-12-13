import {useState} from "react";
import type {SaveView} from "../../api/saves-api.js";
import {navigateCareer} from "../squad/squad-screen.js";
import {PlayerPortrait} from "../player-portrait/player-portrait.js";
import {ClubCrest} from "../club-crest/club-crest.js";
import {TacticsField} from "./tactics-field.js";
import {useLineupEditor} from "./use-lineup-editor.js";
import {allowed,assign,changeFormation,styles,postures,tempos,reasons,sectorNames,toLineup,sameLineup} from "./lineup-draft.js";
import "./tactics.css";

export function TacticsScreen({save,search}:{save:SaveView;search:string}) {
  const editor=useLineupEditor(save.id),{view,draft}=editor;
  const [selected,setSelected]=useState<string|null>(null),[filter,setFilter]=useState("");
  const back=`/career/${save.id}/squad${search}`;
  if(!view||!draft)return <section className="tactics-screen"><a href={back} onClick={navigateCareer}>← Voltar ao elenco</a>{editor.error?<div role="alert"><p>{editor.error}</p><button onClick={editor.retry}>Tentar novamente</button></div>:<p role="status">Consultando escalação…</p>}</section>;
  const disabled=editor.pending||editor.uncertain||editor.conflict;
  const slot=draft.slots.find(s=>s.id===selected),player=view.players.find(p=>p.occurrenceId===slot?.occurrenceId);
  const adaptation=player?.adaptation.find(a=>a.position===slot?.position);
  const starters=draft.slots.filter(s=>s.occurrenceId),ids=new Set([...starters.map(s=>s.occurrenceId),...draft.reserves]);
  const unchanged=sameLineup(toLineup(draft),view.confirmed?.lineup);
  const availability=(id:string)=>view.players.find(p=>p.occurrenceId===id)?.availability??view.confirmedAvailability.find(p=>p.occurrenceId===id);
  const availabilityText=(id:string)=>{const a=availability(id);if(!a)return "Disponibilidade não confirmada";return a.reasons.length?a.reasons.map(r=>reasons[r]??"Disponibilidade não confirmada").join(" · "):["eligible","competition_pending"].includes(a.status)?"Apto no time-base · competição pendente":"Disponibilidade não confirmada";};
  const name=(id:string)=>view.players.find(p=>p.occurrenceId===id)?.name??`Atleta fora do elenco (${id})`;
  function move(id:string,x:number,y:number){
    const s=draft!.slots.find(s=>s.id===id)!;
    x=Math.round(x*10000)/10000;y=Math.round(y*10000)/10000;
    if(!allowed(s,x,y)){editor.setNotice(`Nesta formação ${draft!.formation}, a vaga de ${sectorNames[s.sector]} deve permanecer na faixa destacada${draft!.formation==="4-2-3-1"&&s.sector==="midfield"?" (dois meias recuados e três avançados)":""}. Posição anterior restaurada.`);return;}
    editor.edit({...draft!,slots:draft!.slots.map(s=>s.id===id?{...s,x:Math.round(x*10000)/10000,y:Math.round(y*10000)/10000}:s)});
  }
  const selectedNumber=slot?draft.slots.indexOf(slot)+1:null;
  return <section className="tactics-screen" aria-label="Editor de escalação">
    <nav className="squad-nav"><a href={back} onClick={navigateCareer}>← Voltar ao elenco</a><a href={`/career/${save.id}`} onClick={navigateCareer}>Central da carreira</a><span>{save.club.name} · {view.worldDate}</span></nav>
    <header className="tactics-heading"><div className="club-identity"><ClubCrest catalogVersion={save.catalogVersion} clubId={save.club.id} name={save.club.name} size={48}/><div><p className="career-eyebrow">Elenco e táticas</p><h1>Escalação</h1></div></div><div><strong>{starters.length}/11 titulares · {draft.reserves.length}/15 reservas</strong><p>{unchanged?"Escalação confirmada":"Rascunho · alterações ainda não salvas"}</p></div></header>
    <p className="tactics-context">Time-base · {view.worldDate} · Sem avaliação de confronto. Você pode salvar; suspensões serão verificadas na competição da partida.</p>
    {editor.error&&<div role="alert" className="tactics-message error">{editor.error}</div>}
    <p role="status" className="tactics-message">{editor.notice||"Monte os onze titulares e escolha até quinze reservas."}</p>
    {editor.conflict&&<section className="tactics-conflict"><h2>Outra aba alterou a carreira</h2><p>Seu rascunho permanece aqui. Compare as versões antes de decidir.</p><button disabled={editor.pending} onClick={()=>void editor.compare()}>Carregar versão atual para comparar</button>
      {editor.comparison&&<><div className="comparison-grid"><div><h3>Versão do servidor</h3><p>{editor.comparison.confirmed?.lineup.formation??"Sem escalação"} · {styles[editor.comparison.confirmed?.lineup.tactic.style??""]} · {postures[editor.comparison.confirmed?.lineup.tactic.posture??""]} · {tempos[editor.comparison.confirmed?.lineup.tactic.tempo??""]}</p><ul>{editor.comparison.confirmed?.lineup.starters.map(p=><li key={p.occurrenceId}>{p.position} · {name(p.occurrenceId)} · {p.x.toFixed(2)}, {p.y.toFixed(2)}</li>)}</ul><p>Banco: {editor.comparison.confirmed?.lineup.reserves.map(name).join(" → ")||"Sem reservas"}</p></div><div><h3>Seu rascunho</h3><p>{draft.formation} · {styles[draft.tactic.style]} · {postures[draft.tactic.posture]} · {tempos[draft.tactic.tempo]}</p><ul>{starters.map(p=><li key={p.id}>{p.position} · {name(p.occurrenceId!)} · {p.x.toFixed(2)}, {p.y.toFixed(2)}</li>)}</ul><p>Banco: {draft.reserves.map(name).join(" → ")||"Sem reservas"}</p></div></div><button onClick={()=>editor.resolveConflict(false)}>Usar versão do servidor</button><button onClick={()=>editor.resolveConflict(true)}>Manter meu rascunho para revisão</button></>}
    </section>}
    <fieldset disabled={disabled} className="tactics-controls"><legend>Formação e maneira de jogar</legend>
      <label>Formação<select aria-label="Formação" value={draft.formation} onChange={e=>{editor.edit(changeFormation(view,e.target.value,draft));setSelected(null);editor.setNotice("Formação alterada no rascunho. Titulares reaproveitados; posições incompatíveis foram ajustadas à nova faixa. Confira a adaptação antes de salvar.");}}>{view.supported.formations.map(f=><option key={f.id}>{f.id}</option>)}</select></label>
      <label>Estilo<select aria-label="Estilo" value={draft.tactic.style} onChange={e=>editor.edit({...draft,tactic:{...draft.tactic,style:e.target.value}})}>{view.supported.tacticalDimensions.styles.map(s=><option value={s} key={s}>{styles[s]}</option>)}</select></label>
      <label>Postura<select aria-label="Postura" value={draft.tactic.posture} onChange={e=>editor.edit({...draft,tactic:{...draft.tactic,posture:e.target.value}})}>{view.supported.tacticalDimensions.postures.map(s=><option value={s} key={s}>{postures[s]}</option>)}</select></label>
      <label>Ritmo<select aria-label="Ritmo" value={draft.tactic.tempo} onChange={e=>editor.edit({...draft,tactic:{...draft.tactic,tempo:e.target.value}})}>{view.supported.tacticalDimensions.tempos.map(s=><option value={s} key={s}>{tempos[s]}</option>)}</select></label>
    </fieldset>
    <div className="tactics-layout"><TacticsField key={draft.formation} slots={draft.slots} players={view.players} selected={selected} disabled={disabled} onSelect={setSelected} onMove={move} onMessage={editor.setNotice}/>
      <aside className="tactics-selection"><h2>{slot?`Vaga ${selectedNumber} · ${slot.position}`:"Escolha uma vaga no campo"}</h2>
        <label className="slot-picker">Selecionar vaga no campo<select aria-label="Selecionar vaga no campo" value={selected??""} onChange={e=>setSelected(e.target.value||null)}><option value="">Escolha uma vaga</option>{draft.slots.map((candidate,index)=><option key={candidate.id} value={candidate.id}>{`Vaga ${index+1} · ${candidate.position} · ${candidate.occurrenceId?name(candidate.occurrenceId):"Vaga vazia"} · ${candidate.occurrenceId??"sem atleta"}`}</option>)}</select></label>
        {slot&&<><p className="selected-player">{player?.name??(slot.occurrenceId?"Atleta fora do elenco":"Vaga sem jogador")}</p>{adaptation&&<p className="adaptation">OVR geral <strong>{adaptation.generalOverall}</strong> · Na posição <strong>{adaptation.projectedOverall}</strong> · Perda {adaptation.loss}<br/>{adaptation.role==="primary"?"Posição habitual":adaptation.role==="secondary"?"Posição alternativa":"Improvisação permitida"}</p>}
          {slot.occurrenceId&&<p className="availability">{availabilityText(slot.occurrenceId)}</p>}
          <fieldset disabled={disabled} className="slot-controls"><legend>Ajustar a vaga selecionada</legend><label>Posição da vaga<select aria-label="Posição da vaga" value={slot.position} onChange={e=>editor.edit({...draft,slots:draft.slots.map(s=>s.id===slot.id?{...s,position:e.target.value}:s)})}>{view.supported.sectors.find(s=>s.id===slot.sector)!.positions.map(p=><option key={p}>{p}</option>)}</select></label>
            <div className="direction-controls">{[["Esquerda",-.025,0,"←"],["Avançar",0,.025,"↑"],["Recuar",0,-.025,"↓"],["Direita",.025,0,"→"]].map(([label,x,y,icon])=><button key={String(label)} aria-label={String(label)} onClick={()=>move(slot.id,slot.x+Number(x),slot.y+Number(y))}>{icon}</button>)}</div>
            {slot.occurrenceId&&<button onClick={()=>editor.edit({...draft,slots:draft.slots.map(s=>s.id===slot.id?{...s,occurrenceId:null}:s)})}>Retirar titular da relação</button>}
          </fieldset></>}
        <label className="tactics-search">Buscar atleta<input type="search" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
        <p>{view.players.length} profissionais · {view.players.filter(p=>!ids.has(p.occurrenceId)).length} fora da relação</p>
        <div className="tactics-player-list" aria-label="Atletas disponíveis para escolha">{view.players.filter(p=>p.name.toLocaleLowerCase("pt-BR").includes(filter.toLocaleLowerCase("pt-BR"))).map(p=>{
          const where=draft.slots.find(s=>s.occurrenceId===p.occurrenceId),reserve=draft.reserves.includes(p.occurrenceId),a=p.adaptation.find(a=>a.position===slot?.position)??p.adaptation.find(a=>a.role==="primary")??p.adaptation[0];
          return <article className="tactics-candidate" key={p.occurrenceId} data-candidate-id={p.occurrenceId}><PlayerPortrait occurrenceId={p.occurrenceId} size={40}/><div><strong>{p.name}</strong><small>ID: {p.occurrenceId}</small><span>OVR {a.generalOverall}{slot?` · posição ${a.projectedOverall} · perda ${a.loss}`:""}</span><small>{where?`Titular · ${where.position}`:reserve?`Reserva ${draft.reserves.indexOf(p.occurrenceId)+1}`:"Fora da relação"} · {availabilityText(p.occurrenceId)}</small></div><div className="candidate-actions">
            <button disabled={disabled||!slot||slot.occurrenceId===p.occurrenceId} onClick={()=>{if(slot)editor.edit(assign(draft,slot.id,p.occurrenceId));}}>{where||reserve?"Trocar com esta vaga":"Escalar nesta vaga"}</button>
            {!where&&<button disabled={disabled} onClick={()=>{if(reserve)editor.edit({...draft,reserves:draft.reserves.filter(id=>id!==p.occurrenceId)});else if(draft.reserves.length>=15)editor.setNotice("Limite de 26 relacionados: retire um reserva antes de adicionar outro.");else editor.edit({...draft,reserves:[...draft.reserves,p.occurrenceId]});}}>{reserve?"Retirar reserva":"Adicionar ao banco"}</button>}
          </div></article>;
        })}</div>
      </aside></div>
    <section className="tactics-bench"><h2>Banco · ordem de entrada na relação</h2>{draft.reserves.length===0?<p>Nenhum reserva relacionado.</p>:<ol>{draft.reserves.map((id,index)=><li key={id} data-reserve-id={id}><PlayerPortrait occurrenceId={id} size={40}/><div><strong>{name(id)}</strong><small>{availabilityText(id)}</small></div><button disabled={disabled||index===0} aria-label={`Subir reserva ${index+1}`} onClick={()=>{const reserves=[...draft.reserves];[reserves[index-1],reserves[index]]=[reserves[index],reserves[index-1]];editor.edit({...draft,reserves});}}>↑</button><button disabled={disabled} aria-label={`Retirar reserva ${index+1}`} onClick={()=>editor.edit({...draft,reserves:draft.reserves.filter(r=>r!==id)})}>Retirar</button></li>)}</ol>}</section>
    <section className="tactics-coach"><h2>Treinador e compatibilidade</h2><p>Sugestão de estilo: {styles[view.compatibility.suggestion?.style??""]??"Sem preferência disponível"}.</p><button disabled={disabled||!view.compatibility.suggestion} onClick={()=>{editor.edit({...draft,tactic:{...draft.tactic,style:view.compatibility.suggestion!.style}});editor.setNotice("Sugestão de estilo aplicada somente ao rascunho. Formação, jogadores, postura e ritmo foram mantidos.");}}>Aplicar estilo sugerido</button>
      <p>Escolha no rascunho: {styles[draft.tactic.style]} · {draft.tactic.style===view.compatibility.coach.preferredStyle?"alinhada à preferência do treinador":"escolha livre do gestor"}.</p>
      <p>Avaliação da escalação confirmada: {view.confirmed?styles[view.confirmed.lineup.tactic.style]:"ainda sem confirmação"}. Compatibilidade do elenco: {view.compatibility.squad.score===null?"sem índice disponível":`${view.compatibility.squad.score}/100 (${view.compatibility.squad.observations} observações)`}. {unchanged?"":"Este índice não avalia as alterações do rascunho."}</p>
    </section>
    <div className="tactics-save"><p>{starters.length}/11 titulares · {ids.size}/26 relacionados. {view.confirmed?"O time confirmado continua valendo até você salvar.":"Nenhum time confirmado ainda."}</p><button className="primary-button" disabled={editor.pending||editor.conflict} onClick={()=>void editor.save()}>{editor.pending?"Salvando…":editor.uncertain?"Tentar novamente o salvamento":"Salvar escalação"}</button></div>
  </section>;
}

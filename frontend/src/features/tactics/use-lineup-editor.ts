import {useEffect,useRef,useState} from "react";
import {deleteTacticsChoice,getTactics,putTactics,putTacticsChoice,type SavedChoice,type TacticsCommand,type TacticsView} from "../../api/tactics-api.js";
import {SavesApiError} from "../../api/saves-api.js";
import {applyLineup,fromServer,reasons,revalidateDraft,toLineup,type Draft} from "./lineup-draft.js";

const draftCache=new Map<string,Draft>();
function rememberDraft(saveId:string,draft:Draft){draftCache.set(saveId,structuredClone(draft));}

function reasonLabel(reason:string,competitionName?:string|null){
  if(reason==="suspended_in_competition"||reason==="suspended_pending_competition")return `${reasons[reason]}${competitionName?` · ${competitionName}`:""}`;
  return reasons[reason]??"Disponibilidade não confirmada";
}
export function useLineupEditor(saveId:string) {
  const [view,setView]=useState<TacticsView|null>(null),[draft,setDraft]=useState<Draft|null>(null),[undoDraft,setUndoDraft]=useState<Draft|null>(null);
  const [error,setError]=useState(""),[notice,setNotice]=useState(""),[attempt,setAttempt]=useState(0);
  const [pending,setPending]=useState(false),[uncertain,setUncertain]=useState(false),[conflict,setConflict]=useState(false);
  const [comparison,setComparison]=useState<TacticsView|null>(null);
  const command=useRef<{key:string;body:TacticsCommand}|null>(null),busy=useRef(false),alive=useRef(true);
  useEffect(()=>{alive.current=true;const controller=new AbortController();
    getTactics(saveId,controller.signal).then(value=>{if(!controller.signal.aborted){setView(value);const cached=draftCache.get(saveId),initial=cached?revalidateDraft(cached,value):fromServer(value);setDraft(initial);rememberDraft(saveId,initial);setError("");setUndoDraft(null);}})
      .catch(()=>{if(!controller.signal.aborted)setError("Não foi possível consultar a escalação. Tente novamente.");});
    return()=>{alive.current=false;controller.abort();};
  },[saveId,attempt]);
  const edit=(next:Draft)=>{if(busy.current||uncertain||conflict)return;setDraft(next);rememberDraft(saveId,next);setNotice("");setError("");};
  const activeMatchId=view?.context.match?.matchId??null;
  async function save() {
    if(!draft||!view||busy.current||conflict)return;
    if(draft.slots.filter(slot=>slot.occurrenceId).length!==11){setError("Preencha as onze posições antes de salvar a escalação.");return;}
    busy.current=true;setPending(true);setError("");setNotice("");
    command.current??={key:crypto.randomUUID(),body:{expectedRevision:view.revision,lineup:toLineup(draft,view.players),matchId:activeMatchId}};
    try {
      const acknowledged=await putTactics(saveId,command.current.key,command.current.body);
      const current=await getTactics(saveId,undefined,activeMatchId);
      if(!alive.current)return;
      const newer=current.confirmed?.revision!==acknowledged.confirmed.revision;
      const next=fromServer(current);setView(current);setDraft(next);rememberDraft(saveId,next);setUncertain(false);command.current=null;
      setNotice(newer?"Comando confirmado. Uma escalação mais recente foi salva em outra aba; ela está exibida abaixo.":activeMatchId?"Escalação salva para esta partida.":"Time-base salvo.");
    }catch(err){
      if(!alive.current)return;
      if(err instanceof SavesApiError&&err.status===409){setConflict(true);setUncertain(false);command.current=null;setError("A carreira foi alterada em outra aba. Carregue a versão atual e compare antes de salvar novamente.");}
      else if(err instanceof SavesApiError&&err.status===422){
        command.current=null;setUncertain(false);const issues=Array.isArray(err.details)?err.details as {occurrenceId:string;name?:string;reasons:string[]}[]:[];
        setError([err.serverMessage??"Revise os titulares e reservas.",...issues.map(issue=>`${issue.name??view.players.find(player=>player.occurrenceId===issue.occurrenceId)?.name??"Atleta"}: ${issue.reasons.map(reason=>reasonLabel(reason,view.context.match?.competitionName)).join(", ")}.`)].join(" "));
      }else{setUncertain(true);setError("Não foi possível confirmar a resposta do servidor. Seu rascunho está preservado. Tente novamente para verificar o mesmo salvamento.");}
    }finally{busy.current=false;if(alive.current)setPending(false);}
  }
  function applyCoach() {
    if(!draft||!view||busy.current)return;
    const next=applyLineup(view,draft,view.recommendation,true);setUndoDraft(structuredClone(draft));setDraft(next);rememberDraft(saveId,next);setNotice("Escolha do técnico aplicada ao rascunho. Estilo, postura e ritmo foram preservados; confira as vagas em aberto.");setError("");
  }
  async function loadChoice(choice:SavedChoice) {
    if(!draft||!view||busy.current)return;
    busy.current=true;setPending(true);setError("");
    try{
      const current=await getTactics(saveId,undefined,activeMatchId),fresh=current.choices.find(item=>item.slotNumber===choice.slotNumber);
      if(!fresh)throw new Error("A escolha guardada foi removida em outra aba.");
      const next=applyLineup(current,draft,fresh.effective,false);
      if(alive.current){setView(current);setUndoDraft(structuredClone(draft));setDraft(next);rememberDraft(saveId,next);setNotice(`${fresh.name} aplicada e revalidada para a disponibilidade atual. A alternativa guardada continua intacta.`);}
    }catch(err){if(alive.current)setError(err instanceof SavesApiError?err.serverMessage??"Não foi possível revalidar a escolha técnica.":err instanceof Error?err.message:"Não foi possível revalidar a escolha técnica.");}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function undo() {
    if(!undoDraft||busy.current||!view)return;
    busy.current=true;setPending(true);
    try{const current=await getTactics(saveId,undefined,activeMatchId);if(alive.current){const next=revalidateDraft(undoDraft,current);setView(current);setDraft(next);rememberDraft(saveId,next);setUndoDraft(null);setError("");setNotice("Rascunho anterior restaurado e revalidado para a disponibilidade atual.");}}
    catch{if(alive.current)setError("Não foi possível revalidar a escolha. O rascunho atual foi preservado.");}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function chooseMatch(matchId:string|null) {
    if(busy.current||!view)return;busy.current=true;setPending(true);
    try{const current=await getTactics(saveId,undefined,matchId);if(alive.current){const next=draft?revalidateDraft(draft,current):fromServer(current);setView(current);setDraft(next);rememberDraft(saveId,next);setError("");setNotice(matchId?`Disponibilidade reavaliada para ${current.context.match?.competitionName??"a partida selecionada"}.`:"Time-base reavaliado; suspensões pendentes estão identificadas pela competição.");}}
    catch(err){if(alive.current)setError(err instanceof SavesApiError?err.serverMessage??"Não foi possível consultar esta partida.":"Não foi possível consultar esta partida.");}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function saveChoice(slotNumber:number,name:string,replaceExisting:boolean) {
    if(!draft||!view||busy.current)return;
    if(draft.slots.filter(slot=>slot.occurrenceId).length!==11){setError("Preencha as onze posições para guardar uma escolha técnica.");return;}
    busy.current=true;setPending(true);setError("");
    try{await putTacticsChoice(saveId,slotNumber,crypto.randomUUID(),{expectedRevision:view.revision,name:name.trim()||null,replaceExisting,lineup:toLineup(draft,view.players)});
      const current=await getTactics(saveId,undefined,activeMatchId);if(alive.current){setView(current);setNotice(`${name.trim()||`Escolha ${slotNumber}`} guardada para ${view.clubName}.`);}}
    catch(err){if(alive.current){if(err instanceof SavesApiError&&err.status===409)setConflict(true);setError(err instanceof SavesApiError?err.serverMessage??"Não foi possível guardar a escolha técnica.":"Não foi possível guardar a escolha técnica.");}}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function removeChoice(slotNumber:number) {
    if(!view||busy.current)return;busy.current=true;setPending(true);setError("");
    try{const result=await deleteTacticsChoice(saveId,slotNumber,crypto.randomUUID(),view.revision);const current=await getTactics(saveId,undefined,activeMatchId);if(alive.current){setView(current);setNotice(`Escolha ${result.deletedSlot} excluída. A vaga está livre.`);}}
    catch(err){if(alive.current){if(err instanceof SavesApiError&&err.status===409)setConflict(true);setError(err instanceof SavesApiError?err.serverMessage??"Não foi possível excluir a escolha.":"Não foi possível excluir a escolha.");}}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function compare() {
    if(busy.current)return;busy.current=true;setPending(true);
    try{const current=await getTactics(saveId,undefined,activeMatchId);if(alive.current){setComparison(current);setError("");}}
    catch{if(alive.current)setError("Não foi possível carregar a versão atual. Seu rascunho continua preservado.");}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  function resolveConflict(keep:boolean){if(!comparison)return;setView(comparison);if(!keep){const next=fromServer(comparison);setDraft(next);rememberDraft(saveId,next);}else if(draft)rememberDraft(saveId,draft);setComparison(null);setConflict(false);setNotice(keep?"Rascunho preservado sobre a revisão atual. Confira os atletas e salve quando decidir.":"Escalação atual carregada. Nenhuma alteração foi gravada.");}
  return {view,draft,edit,error,notice,setNotice,pending,uncertain,conflict,comparison,undoDraft,activeMatchId,save,applyCoach,loadChoice,undo,chooseMatch,saveChoice,removeChoice,compare,resolveConflict,retry:()=>setAttempt(n=>n+1)};
}

import {useEffect,useRef,useState} from "react";
import {deleteTacticsChoice,getTactics,putTactics,putTacticsChoice,type SavedChoice,type TacticsCommand,type TacticsView} from "../../api/tactics-api.js";
import {SavesApiError} from "../../api/saves-api.js";
import {applyLineup,fromServer,reasons,revalidateDraft,toLineup,type Draft} from "./lineup-draft.js";

type PendingCommand={key:string;body:TacticsCommand};
type DraftCacheEntry={draft:Draft;sourceRevision:string;matchId:string|null;dirty:boolean;uncertainCommand:PendingCommand|null;undoDraft:Draft|null};
type RetryAction="initial"|"coach"|"undo"|"compare"|null;
const draftCache=new Map<string,DraftCacheEntry>();
// Only the unconfirmed browser-tab draft is cached here; the career remains persisted by the server.
const draftStorageKey=(saveId:string)=>`futebas:tactics-draft:v1:${saveId}`;
function activeMatch(view:TacticsView):string|null{return view.context.match?.matchId??null;}
function isDraft(value:unknown):value is Draft{
  if(!value||typeof value!=="object")return false;
  const draft=value as Partial<Draft>;
  return typeof draft.formation==="string"&&Array.isArray(draft.slots)&&draft.slots.length===11&&
    draft.slots.every(slot=>!!slot&&typeof slot.id==="string"&&typeof slot.position==="string"&&Number.isFinite(slot.x)&&Number.isFinite(slot.y))&&
    Array.isArray(draft.reserves)&&draft.reserves.every(id=>typeof id==="string")&&Array.isArray(draft.rosterOrder)&&draft.rosterOrder.every(id=>typeof id==="string")&&
    !!draft.tactic&&typeof draft.tactic==="object";
}
function readRememberedDraft(saveId:string):DraftCacheEntry|null{
  const memory=draftCache.get(saveId);if(memory)return structuredClone(memory);
  if(typeof window==="undefined")return null;
  const key=draftStorageKey(saveId);
  try{
    const raw=window.sessionStorage.getItem(key);if(!raw)return null;
    const parsed=JSON.parse(raw) as {version?:unknown;entry?:unknown};
    if(parsed.version!==1||!parsed.entry||typeof parsed.entry!=="object")throw new Error("invalid draft cache");
    const entry=parsed.entry as Partial<DraftCacheEntry>;
    if(!isDraft(entry.draft)||typeof entry.sourceRevision!=="string"||!(entry.matchId===null||typeof entry.matchId==="string")||typeof entry.dirty!=="boolean"||
      !(entry.uncertainCommand===null||entry.uncertainCommand===undefined||(typeof entry.uncertainCommand.key==="string"&&!!entry.uncertainCommand.body))||
      !(entry.undoDraft===null||entry.undoDraft===undefined||isDraft(entry.undoDraft)))throw new Error("invalid draft cache");
    const restored={draft:entry.draft,sourceRevision:entry.sourceRevision,matchId:entry.matchId,dirty:entry.dirty,
      uncertainCommand:entry.uncertainCommand??null,undoDraft:entry.undoDraft??null};
    draftCache.set(saveId,structuredClone(restored));return restored;
  }catch{
    try{window.sessionStorage.removeItem(key);}catch{/* Storage may be unavailable in restricted browser contexts. */}
    return null;
  }
}
function rememberDraft(saveId:string,draft:Draft,view:TacticsView,options:{dirty:boolean;sourceRevision?:string;uncertainCommand?:PendingCommand|null;undoDraft?:Draft|null}){
  const previous=draftCache.get(saveId),uncertainCommand=options.uncertainCommand===undefined?previous?.uncertainCommand??null:options.uncertainCommand;
  const entry={draft:structuredClone(draft),sourceRevision:options.sourceRevision??uncertainCommand?.body.expectedRevision??previous?.sourceRevision??view.revision,
    matchId:activeMatch(view),dirty:options.dirty,uncertainCommand:uncertainCommand?structuredClone(uncertainCommand):null,
    undoDraft:options.undoDraft===undefined?previous?.undoDraft?structuredClone(previous.undoDraft):null:options.undoDraft?structuredClone(options.undoDraft):null};
  draftCache.set(saveId,entry);
  if(typeof window!=="undefined")try{
    const key=draftStorageKey(saveId);
    if(!entry.dirty&&!entry.uncertainCommand)window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key,JSON.stringify({version:1,entry}));
  }catch{/* In-memory draft retention remains available when session storage is disabled. */}
}

function reasonLabel(reason:string,competitionName?:string|null){
  if(reason==="suspended_in_competition"||reason==="suspended_pending_competition")return `${reasons[reason]}${competitionName?` · ${competitionName}`:""}`;
  return reasons[reason]??"Disponibilidade não confirmada";
}
export function useLineupEditor(saveId:string) {
  const [view,setView]=useState<TacticsView|null>(null),[draft,setDraft]=useState<Draft|null>(null),[undoDraft,setUndoDraft]=useState<Draft|null>(null);
  const [error,setError]=useState(""),[notice,setNotice]=useState(""),[attempt,setAttempt]=useState(0);
  const [pending,setPending]=useState(false),[uncertain,setUncertain]=useState(false),[conflict,setConflict]=useState(false);
  const [comparison,setComparison]=useState<TacticsView|null>(null),[retryAction,setRetryAction]=useState<RetryAction>(null);
  const command=useRef<PendingCommand|null>(null),busy=useRef(false),alive=useRef(true);
  useEffect(()=>{alive.current=true;busy.current=false;command.current=null;setPending(false);setUncertain(false);setConflict(false);setComparison(null);setRetryAction(null);
    const controller=new AbortController();
    getTactics(saveId,controller.signal).then(value=>{
      if(controller.signal.aborted)return;
      const cached=readRememberedDraft(saveId),pendingCommand=cached?.uncertainCommand??null,changedContext=!!cached&&cached.matchId!==activeMatch(value),changedRevision=!!cached&&cached.sourceRevision!==value.revision;
      command.current=pendingCommand?structuredClone(pendingCommand):null;setView(value);setNotice("");setUndoDraft(cached?.undoDraft?structuredClone(cached.undoDraft):null);
      if(cached?.dirty&&(changedContext||changedRevision)&&!pendingCommand){
        setDraft(structuredClone(cached.draft));setComparison(value);setConflict(true);setError("A carreira mudou enquanto este rascunho estava fora da tela. Compare as versões antes de decidir.");
        rememberDraft(saveId,cached.draft,value,{dirty:true,sourceRevision:cached.sourceRevision,uncertainCommand:null,undoDraft:cached.undoDraft});
      }else{
        const initial=cached?revalidateDraft(cached.draft,value):fromServer(value);setDraft(initial);setUncertain(!!pendingCommand);setConflict(false);setComparison(null);setError(pendingCommand?"Um salvamento anterior ainda precisa ser confirmado. Repita a mesma operação para verificar o resultado.":"");
        rememberDraft(saveId,initial,value,{dirty:cached?.dirty??false,sourceRevision:cached?.dirty?cached.sourceRevision:value.revision,uncertainCommand:pendingCommand,undoDraft:cached?.undoDraft??null});
      }
      setRetryAction(null);
    }).catch(()=>{if(!controller.signal.aborted){setRetryAction("initial");setError("Não foi possível consultar a escalação. Tente novamente.");}});
    return()=>{alive.current=false;controller.abort();};
  },[saveId,attempt]);
  const edit=(next:Draft)=>{
    if(busy.current||uncertain||conflict||!view)return;
    setDraft(next);rememberDraft(saveId,next,view,{dirty:true,sourceRevision:draftCache.get(saveId)?.sourceRevision??view.revision,uncertainCommand:command.current,undoDraft});setNotice("");setError("");setRetryAction(null);
  };
  const activeMatchId=view?activeMatch(view):null;
  function beginConflict(current:TacticsView,message:string){
    setComparison(current);setConflict(true);setError(message);setRetryAction(null);
    if(draft&&view)rememberDraft(saveId,draft,view,{dirty:true,sourceRevision:draftCache.get(saveId)?.sourceRevision??view.revision,uncertainCommand:null,undoDraft});
  }
  async function save() {
    if(!draft||!view||busy.current||conflict)return;
    if(draft.slots.filter(slot=>slot.occurrenceId).length!==11){setError("Preencha as onze posições antes de salvar a escalação.");return;}
    busy.current=true;setPending(true);setError("");setNotice("");setRetryAction(null);
    const pendingCommand=command.current??{key:crypto.randomUUID(),body:{expectedRevision:view.revision,lineup:toLineup(draft,view.players),matchId:activeMatchId}};
    command.current=pendingCommand;rememberDraft(saveId,draft,view,{dirty:true,sourceRevision:pendingCommand.body.expectedRevision,uncertainCommand:pendingCommand,undoDraft});
    try {
      const acknowledged=await putTactics(saveId,pendingCommand.key,pendingCommand.body);
      const current=await getTactics(saveId,undefined,activeMatchId);
      if(!alive.current)return;
      const newer=current.confirmed?.revision!==acknowledged.confirmed.revision;
      const next=fromServer(current);setView(current);setDraft(next);setUndoDraft(null);rememberDraft(saveId,next,current,{dirty:false,sourceRevision:current.revision,uncertainCommand:null,undoDraft:null});setUncertain(false);command.current=null;
      setNotice(newer?"Comando confirmado. Uma escalação mais recente foi salva em outra aba; ela está exibida abaixo.":activeMatchId?"Escalação salva para esta partida.":"Time-base salvo.");
    }catch(err){
      if(!alive.current)return;
      if(err instanceof SavesApiError&&err.status===409){setConflict(true);setUncertain(false);command.current=null;setError("A carreira foi alterada em outra aba. Carregue a versão atual e compare antes de salvar novamente.");rememberDraft(saveId,draft,view,{dirty:true,sourceRevision:draftCache.get(saveId)?.sourceRevision??view.revision,uncertainCommand:null,undoDraft});}
      else if(err instanceof SavesApiError&&err.status===422){
        command.current=null;setUncertain(false);rememberDraft(saveId,draft,view,{dirty:true,sourceRevision:view.revision,uncertainCommand:null,undoDraft});
        const issues=Array.isArray(err.details)?err.details as {occurrenceId:string;name?:string;reasons:string[]}[]:[];
        setError([err.serverMessage??"Revise os titulares e reservas.",...issues.map(issue=>`${issue.name??view.players.find(player=>player.occurrenceId===issue.occurrenceId)?.name??"Atleta"}: ${issue.reasons.map(reason=>reasonLabel(reason,view.context.match?.competitionName)).join(", ")}.`)].join(" "));
      }else{setUncertain(true);rememberDraft(saveId,draft,view,{dirty:true,sourceRevision:pendingCommand.body.expectedRevision,uncertainCommand:pendingCommand,undoDraft});setError("Não foi possível confirmar a resposta do servidor. Seu rascunho está preservado. Tente novamente para verificar o mesmo salvamento.");}
    }finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function applyCoach() {
    if(!draft||!view||busy.current||uncertain||conflict)return;
    busy.current=true;setPending(true);setError("");setNotice("");setRetryAction(null);
    try{
      const current=await getTactics(saveId,undefined,activeMatchId);
      if(!alive.current)return;
      if(current.revision!==view.revision||activeMatch(current)!==activeMatchId){beginConflict(current,"A carreira ou a partida mudou. Compare as versões antes de aplicar a escolha do técnico.");return;}
      const previous=structuredClone(draft),next=applyLineup(current,draft,current.recommendation,true);
      setView(current);setUndoDraft(previous);setDraft(next);rememberDraft(saveId,next,current,{dirty:true,sourceRevision:current.revision,uncertainCommand:null,undoDraft:previous});
      setNotice("Escolha atual do técnico aplicada ao rascunho. Estilo, postura e ritmo foram preservados; confira as vagas em aberto ou desfaça.");
    }catch{if(alive.current){setRetryAction("coach");setError("Não foi possível consultar a escolha atual do técnico. Seu rascunho foi preservado; tente novamente.");}}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function loadChoice(choice:SavedChoice) {
    if(!draft||!view||busy.current||uncertain||conflict)return;
    busy.current=true;setPending(true);setError("");setRetryAction(null);
    try{
      const current=await getTactics(saveId,undefined,activeMatchId);
      if(!alive.current)return;
      if(current.revision!==view.revision||activeMatch(current)!==activeMatchId){beginConflict(current,"A carreira mudou em outra aba. Compare as versões antes de carregar esta escolha.");return;}
      const fresh=current.choices.find(item=>item.slotNumber===choice.slotNumber);
      if(!fresh)throw new Error("A escolha guardada foi removida em outra aba.");
      const previous=structuredClone(draft),next=applyLineup(current,draft,fresh.effective,false);
      setView(current);setUndoDraft(previous);setDraft(next);rememberDraft(saveId,next,current,{dirty:true,sourceRevision:current.revision,uncertainCommand:null,undoDraft:previous});setNotice(`${fresh.name} aplicada e revalidada para a disponibilidade atual. A alternativa guardada continua intacta.`);
    }catch(err){if(alive.current)setError(err instanceof SavesApiError?err.serverMessage??"Não foi possível revalidar a escolha técnica.":err instanceof Error?err.message:"Não foi possível revalidar a escolha técnica.");}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function undo() {
    if(!undoDraft||busy.current||!view||uncertain||conflict)return;
    busy.current=true;setPending(true);setError("");setRetryAction(null);
    try{
      const current=await getTactics(saveId,undefined,activeMatchId);
      if(!alive.current)return;
      if(current.revision!==view.revision||activeMatch(current)!==activeMatchId){beginConflict(current,"A carreira mudou antes de desfazer. Compare as versões; o rascunho e a opção de desfazer foram preservados.");return;}
      const next=revalidateDraft(undoDraft,current);setView(current);setDraft(next);setUndoDraft(null);rememberDraft(saveId,next,current,{dirty:true,sourceRevision:current.revision,uncertainCommand:null,undoDraft:null});setError("");setNotice("Rascunho anterior restaurado e revalidado para a disponibilidade atual.");
    }catch{if(alive.current){setRetryAction("undo");setError("Não foi possível revalidar a escolha. O rascunho atual foi preservado; tente novamente.");}}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function chooseMatch(matchId:string|null) {
    if(busy.current||!view||uncertain||conflict)return;busy.current=true;setPending(true);setRetryAction(null);
    try{
      const current=await getTactics(saveId,undefined,matchId);
      if(!alive.current)return;
      if(current.revision!==view.revision){beginConflict(current,"A carreira mudou em outra aba. Compare as versões antes de mudar a partida.");return;}
      const next=draft?revalidateDraft(draft,current):fromServer(current);setView(current);setDraft(next);rememberDraft(saveId,next,current,{dirty:draftCache.get(saveId)?.dirty??false,sourceRevision:current.revision,uncertainCommand:null,undoDraft});setError("");setNotice(matchId?`Disponibilidade reavaliada para ${current.context.match?.competitionName??"a partida selecionada"}.`:"Time-base reavaliado; suspensões pendentes estão identificadas pela competição.");
    }catch(err){if(alive.current)setError(err instanceof SavesApiError?err.serverMessage??"Não foi possível consultar esta partida.":"Não foi possível consultar esta partida.");}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function saveChoice(slotNumber:number,name:string,replaceExisting:boolean) {
    if(!draft||!view||busy.current||uncertain||conflict)return;
    if(draft.slots.filter(slot=>slot.occurrenceId).length!==11){setError("Preencha as onze posições para guardar uma escolha técnica.");return;}
    busy.current=true;setPending(true);setError("");
    try{
      await putTacticsChoice(saveId,slotNumber,crypto.randomUUID(),{expectedRevision:view.revision,name:name.trim()||null,replaceExisting,lineup:toLineup(draft,view.players)});
      const current=await getTactics(saveId,undefined,activeMatchId);
      if(alive.current){setView(current);rememberDraft(saveId,draft,current,{dirty:draftCache.get(saveId)?.dirty??true,sourceRevision:current.revision,uncertainCommand:null,undoDraft});setNotice(`${name.trim()||`Escolha ${slotNumber}`} guardada para ${view.clubName}.`);}
    }catch(err){if(alive.current){if(err instanceof SavesApiError&&err.status===409)setConflict(true);setError(err instanceof SavesApiError?err.serverMessage??"Não foi possível guardar a escolha técnica.":"Não foi possível guardar a escolha técnica.");}}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function removeChoice(slotNumber:number) {
    if(!view||busy.current||uncertain||conflict)return;busy.current=true;setPending(true);setError("");
    try{
      const result=await deleteTacticsChoice(saveId,slotNumber,crypto.randomUUID(),view.revision),current=await getTactics(saveId,undefined,activeMatchId);
      if(alive.current){setView(current);if(draft)rememberDraft(saveId,draft,current,{dirty:draftCache.get(saveId)?.dirty??false,sourceRevision:current.revision,uncertainCommand:null,undoDraft});setNotice(`Escolha ${result.deletedSlot} excluída. A vaga está livre.`);}
    }catch(err){if(alive.current){if(err instanceof SavesApiError&&err.status===409)setConflict(true);setError(err instanceof SavesApiError?err.serverMessage??"Não foi possível excluir a escolha.":"Não foi possível excluir a escolha.");}}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function compare() {
    if(busy.current)return;busy.current=true;setPending(true);setRetryAction(null);
    try{const current=await getTactics(saveId,undefined,activeMatchId);if(alive.current){setComparison(current);setError("");}}
    catch{if(alive.current){setRetryAction("compare");setError("Não foi possível carregar a versão atual. Seu rascunho continua preservado; tente novamente.");}}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  function resolveConflict(keep:boolean){
    if(!comparison)return;
    setView(comparison);command.current=null;setUncertain(false);setComparison(null);setConflict(false);setRetryAction(null);setError("");
    if(!keep){const next=fromServer(comparison);setDraft(next);setUndoDraft(null);rememberDraft(saveId,next,comparison,{dirty:false,sourceRevision:comparison.revision,uncertainCommand:null,undoDraft:null});setNotice("Escalação atual carregada. Nenhuma alteração foi gravada.");}
    else if(draft){const next=revalidateDraft(draft,comparison);setDraft(next);rememberDraft(saveId,next,comparison,{dirty:true,sourceRevision:comparison.revision,uncertainCommand:null,undoDraft});setNotice("Rascunho preservado e revalidado sobre a revisão atual. Confira os atletas e salve quando decidir.");}
  }
  function retry(){
    if(retryAction==="coach"){void applyCoach();return;}
    if(retryAction==="undo"){void undo();return;}
    if(retryAction==="compare"){void compare();return;}
    setAttempt(value=>value+1);
  }
  return {view,draft,edit,error,notice,setNotice,pending,uncertain,conflict,comparison,undoDraft,activeMatchId,save,applyCoach,loadChoice,undo,chooseMatch,saveChoice,removeChoice,compare,resolveConflict,retry,retryAvailable:retryAction!==null};
}

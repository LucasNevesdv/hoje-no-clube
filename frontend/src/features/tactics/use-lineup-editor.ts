import {useEffect,useRef,useState} from "react";
import {getTactics,putTactics,type TacticsCommand,type TacticsView} from "../../api/tactics-api.js";
import {SavesApiError} from "../../api/saves-api.js";
import {fromServer,toLineup,reasons,type Draft} from "./lineup-draft.js";

export function useLineupEditor(saveId:string) {
  const [view,setView]=useState<TacticsView|null>(null),[draft,setDraft]=useState<Draft|null>(null);
  const [error,setError]=useState(""),[notice,setNotice]=useState(""),[attempt,setAttempt]=useState(0);
  const [pending,setPending]=useState(false),[uncertain,setUncertain]=useState(false),[conflict,setConflict]=useState(false);
  const [comparison,setComparison]=useState<TacticsView|null>(null);
  const command=useRef<{key:string;body:TacticsCommand}|null>(null),busy=useRef(false),alive=useRef(true);
  useEffect(()=>{alive.current=true;const controller=new AbortController();
    getTactics(saveId,controller.signal).then(v=>{if(!controller.signal.aborted){setView(v);setDraft(fromServer(v));setError("");}})
      .catch(()=>{if(!controller.signal.aborted)setError("Não foi possível consultar a escalação. Tente novamente.");});
    return()=>{alive.current=false;controller.abort();};
  },[saveId,attempt]);
  const edit=(next:Draft)=>{if(busy.current||uncertain||conflict)return;setDraft(next);setNotice("");setError("");};
  async function save() {
    if(!draft||!view||busy.current||conflict)return;
    busy.current=true;setPending(true);setError("");setNotice("");
    command.current??={key:crypto.randomUUID(),body:{expectedRevision:view.revision,lineup:toLineup(draft),matchId:null}};
    try {
      const acknowledged=await putTactics(saveId,command.current.key,command.current.body);
      // GET after acknowledgement also detects a newer confirmation by another tab after a replay.
      const current=await getTactics(saveId);
      if(!alive.current)return;
      const newer=current.confirmed?.revision!==acknowledged.confirmed.revision;
      setView(current);setDraft(fromServer(current));setUncertain(false);command.current=null;
      setNotice(newer?"Comando confirmado. Uma escalação mais recente já foi salva em outra aba; ela está exibida abaixo.":"Escalação salva. Seu time-base está confirmado.");
    }catch(err){
      if(!alive.current)return;
      if(err instanceof SavesApiError&&err.status===409){setConflict(true);setUncertain(false);command.current=null;setError("A carreira foi alterada em outra aba. Carregue a versão atual e compare antes de salvar novamente.");}
      else if(err instanceof SavesApiError&&err.status===422){
        command.current=null;setUncertain(false);
        const issues=Array.isArray(err.details)?err.details as {occurrenceId:string;reasons:string[]}[]:[];
        setError([err.serverMessage??"Revise os onze titulares e os reservas.",...issues.map(i=>`${view.players.find(p=>p.occurrenceId===i.occurrenceId)?.name??i.occurrenceId}: ${i.reasons.map(r=>reasons[r]??"Disponibilidade não confirmada").join(", ")}.`)].join(" "));
      }else{setUncertain(true);setError("Não foi possível confirmar a resposta do servidor. Seu rascunho está preservado. Tente novamente para verificar o mesmo salvamento.");}
    }finally{busy.current=false;if(alive.current)setPending(false);}
  }
  async function compare() {
    if(busy.current)return;busy.current=true;setPending(true);
    try{const current=await getTactics(saveId);if(alive.current){setComparison(current);setError("");}}
    catch{if(alive.current)setError("Não foi possível carregar a versão atual. Seu rascunho continua preservado.");}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  function resolveConflict(keep:boolean){if(!comparison)return;setView(comparison);if(!keep)setDraft(fromServer(comparison));setComparison(null);setConflict(false);setNotice(keep?"Rascunho preservado sobre a revisão atual. Confira os atletas e salve quando decidir.":"Escalação atual carregada. Nenhuma alteração foi gravada.");}
  return {view,draft,edit,error,notice,setNotice,pending,uncertain,conflict,comparison,save,compare,resolveConflict,retry:()=>setAttempt(n=>n+1)};
}

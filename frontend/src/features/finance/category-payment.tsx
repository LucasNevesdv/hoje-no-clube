import { useEffect, useRef, useState } from "react";
import { SavesApiError } from "../../api/saves-api.js";
import { money, payCategory, type CategoryPayment, type Overview, type PaymentAttempt } from "./finance-api.js";
export function categoryLabel(value:string) {
 return ({salario_jogadores:"Salários dos jogadores",salario_funcionarios:"Salários dos funcionários",direitos_tv:"Direitos de TV",patrocinio:"Patrocínio"} as Record<string,string>)[value]??value;
}
const storageKey=(saveId:string)=>`futebas:pending-finance-payment:${saveId}`;
function remember(attempt:PaymentAttempt|null,saveId:string) {
 try{if(attempt)sessionStorage.setItem(storageKey(saveId),JSON.stringify(attempt));else sessionStorage.removeItem(storageKey(saveId));}catch{/* The live attempt remains available even when browser storage is disabled. */}
}
function restore(overview:Overview):PaymentAttempt|null {
 try{const raw=sessionStorage.getItem(storageKey(overview.saveId));if(!raw)return null;
  const value=JSON.parse(raw) as PaymentAttempt;
  return value.saveId===overview.saveId && value.clubId===overview.clubId && typeof value.key==="string" &&
   typeof value.body?.category==="string" && /^\d+$/.test(value.body.expectedRevision)?value:null;
 }catch{return null;}
}
export function CategoryPaymentPanel({overview,refresh,refreshing}:{overview:Overview;refresh:()=>void;refreshing:boolean}) {
 const [attempt,setAttempt]=useState<PaymentAttempt|null>(()=>restore(overview));
 const [uncertain,setUncertain]=useState(()=>attempt!==null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [result,setResult]=useState<CategoryPayment|null>(null),[confirm,setConfirm]=useState<string|null>(null);
 const dialog=useRef<HTMLDialogElement>(null),opener=useRef<HTMLButtonElement|null>(null),mounted=useRef(true),locked=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{if(confirm!==null){dialog.current?.showModal();}else{dialog.current?.close();opener.current?.focus();}},[confirm]);
 const groups=new Map<string,{count:number;cents:bigint}>();
 for(const row of overview.agenda??[])if(row.direction==="payable" && row.state==="overdue"){
  const current=groups.get(row.category)??{count:0,cents:0n};current.count++;current.cents+=BigInt(row.cents);groups.set(row.category,current);
 }
 async function submit() {
  if(locked.current || !confirm)return;
  const command=attempt??{saveId:overview.saveId,clubId:overview.clubId,key:crypto.randomUUID(),body:{expectedRevision:overview.revision,category:confirm}};
  locked.current=true;setBusy(true);setError("");setAttempt(command);remember(command,overview.saveId);
  try{
   const payment=await payCategory(command);remember(null,command.saveId);
   if(!mounted.current)return;
   setAttempt(null);setUncertain(false);setConfirm(null);setResult(payment);refresh();
  }catch(err){
   if(!mounted.current)return;
   const failure=err instanceof SavesApiError?err:null;
   if(!failure || failure.status===null || failure.status>=500 || failure.code==="invalid_response"){
    setUncertain(true);setError("A resposta do pagamento não foi confirmada. Tente novamente para consultar a mesma operação, sem duplicá-la.");
   }else if(failure.status===401){setUncertain(true);setError("Sua sessão expirou. Entre novamente para conferir a mesma tentativa.");}
   else{remember(null,command.saveId);setAttempt(null);setUncertain(false);setConfirm(null);refresh();
    setError(failure.status===409?"O financeiro mudou em outra operação. Confira os valores atualizados e confirme novamente.":failure.serverMessage??"O pagamento não foi realizado. Atualize o financeiro e confira a categoria.");}
  }finally{locked.current=false;if(mounted.current)setBusy(false);}
 }
 return <section className="finance-section" aria-labelledby="category-payment-heading"><h2 id="category-payment-heading">Pagar atrasados por categoria</h2>
  <p>Caixa disponível: <strong>{money(overview.summary.cashCents)}</strong>. Cada obrigação é paga integralmente em ordem alfabética. O pagamento para no primeiro valor que não cabe no caixa.</p>
  {groups.size?[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([category,value])=><div className="finance-category" key={category}><div><strong>{categoryLabel(category)}</strong><p>{value.count} {value.count===1?"obrigação":"obrigações"} · {money(value.cents.toString())}</p></div>
   <button disabled={busy||refreshing||uncertain} onClick={event=>{opener.current=event.currentTarget;setConfirm(category);setError("");}}>Pagar {categoryLabel(category)}</button></div>):<p>Sem categorias em atraso para pagar.</p>}
  {uncertain&&attempt&&<p role="alert">Há um pagamento a conferir de {categoryLabel(attempt.body.category)}. <button disabled={busy||refreshing} onClick={event=>{opener.current=event.currentTarget;setConfirm(attempt.body.category);}}>Conferir tentativa anterior</button></p>}
  {error&&<p role="alert">{error}</p>}
  {result&&<div role="status" className="finance-payment-result"><h3>{result.paid.length?"Pagamento conferido":"Nenhuma obrigação foi paga"}</h3>
   <p>Caixa anterior: {money(result.initialCashCents)} · Caixa final: <strong>{money(result.finalCashCents)}</strong></p>
   <p>Pagos: {result.paid.length} · Pendentes nesta categoria: {result.pending.length}</p>
   {result.paid.map(row=><p key={row.obligationId}>Pago: {row.beneficiaryName} · {money(row.amountCents)}</p>)}
   {result.firstUnpaid&&<p>Primeiro não pago: {result.firstUnpaid.beneficiaryName} · {money(result.firstUnpaid.amountCents)}</p>}
   {result.pending.map(row=><p key={row.obligationId}>Pendente: {row.beneficiaryName} · {money(row.amountCents)}</p>)}
   <p>Total ainda em atraso: {money(result.remainingOverdueCents)}. Categorias: {result.remainingCategories.length?result.remainingCategories.map(categoryLabel).join(", "):"nenhuma"}.</p>
  </div>}
  <dialog ref={dialog} aria-labelledby="payment-confirm-heading" onCancel={event=>{event.preventDefault();if(!busy)setConfirm(null);}}>
   <h3 id="payment-confirm-heading">{uncertain?"Conferir pagamento anterior":"Confirmar pagamento"}</h3><p>{categoryLabel(confirm??"")}</p>
   <p>{uncertain?"Será consultada a mesma tentativa, com a chave e os valores originais.":`Caixa disponível ${money(overview.summary.cashCents)}. A categoria soma ${money((groups.get(confirm??"")?.cents??0n).toString())}. O sistema para no primeiro item impossível, sem pular os seguintes.`}</p>
   <div className="finance-actions"><button disabled={busy} onClick={()=>setConfirm(null)} autoFocus>Voltar</button><button className="primary-button" disabled={busy||refreshing} onClick={()=>void submit()}>{busy?"Conferindo pagamento…":uncertain?"Tentar a mesma operação":"Confirmar pagamento da categoria"}</button></div>
  </dialog>
 </section>;
}

import { CategoryPaymentPanel, categoryLabel } from "./category-payment.js";
import { useEffect, useState } from "react";
import type { SaveView } from "../../api/saves-api.js";
import { navigateCareer } from "../squad/squad-screen.js";
import { getFinance, money, simulateImpact, type ImpactResult, type Overview, type Projection } from "./finance-api.js";
import { decimalCents, type Impact } from "./impact.js";
import "./finance.css";

/** Reusable preview for a proposal: accepts signed immediate amounts, dated installments and monthly payroll. */
export function ImpactComparison({overview,impact}:{overview:Overview;impact:Impact}) {
  const [result,setResult]=useState<ImpactResult|null>(null),[error,setError]=useState("");
  useEffect(()=>{const controller=new AbortController();setResult(null);setError("");
    simulateImpact(overview,impact,controller.signal).then(value=>{if(!controller.signal.aborted){
      if(value.revision!==overview.revision||value.gameDate!==overview.gameDate)setError("A carreira mudou. Atualize o financeiro e compare novamente.");else setResult(value);
    }}).catch(()=>{if(!controller.signal.aborted)setError("Não foi possível comparar. Confira a sessão e tente novamente.");});return()=>controller.abort();
  },[overview.saveId,overview.clubId,overview.revision,overview.gameDate,impact]);
  const immediate=BigInt(overview.summary.cashCents)+BigInt(impact.immediateCents);
  if(error)return <p role="alert">{error}</p>;
  if(!result)return <p role="status">Calculando a simulação na carreira…</p>;
  return <div role="status"><h4>Antes / Com a simulação</h4>
    <p>Caixa imediato: {money(overview.summary.cashCents)} / <strong>{money(immediate.toString())}</strong></p>
    {immediate<0n&&<p className="finance-risk">Atenção: a simulação deixa o caixa imediato negativo. A decisão continua disponível.</p>}
    {overview.projections?.map(p=>{const delta=BigInt(result.impacts.find(row=>row.end===p.end)!.deltaCents),after=BigInt(p.contractedCents)+delta;
      return <div key={p.end}><p>{p.end} · Base contratada: {money(p.contractedCents)} / <strong>{money(after.toString())}</strong>
        {after<0n&&<span className="finance-risk"> Atenção: saldo projetado negativo. A decisão continua disponível.</span>}</p>
        <details><summary>Impacto nos três cenários</summary>{p.scenarios.map(s=><p key={s.name}>{s.name}: {money(s.balanceCents)} / {money((BigInt(s.balanceCents)+delta).toString())}</p>)}</details>
      </div>;})}
  </div>;
}

export function FinancePreview({save}:{save:SaveView}) {
  const [result,setResult]=useState<Overview|null>(null),[error,setError]=useState(false);
  useEffect(()=>{const controller=new AbortController();setResult(null);setError(false);
    getFinance(save.id,save.club.id,'month','summary',1,controller.signal).then(value=>{if(!controller.signal.aborted)setResult(value);}).catch(()=>{if(!controller.signal.aborted)setError(true);});
    return()=>controller.abort();},[save.id,save.club.id,save.revision]);
  return <div className="finance-preview"><p className="career-panel-cash"><span>Caixa atual</span><strong className="money-value">{result?money(result.summary.cashCents):save.clubCashCents!==null?money(save.clubCashCents):'Saldo indisponível'}</strong></p>
    {result&&<><p>Líquido do mês <strong>{money(result.summary.netCents)}</strong></p><p>{result.summary.overdueCents!=='0'?`Em atraso: ${money(result.summary.overdueCents)}`:result.summary.pendingProcessingCents!=='0'?`Vencido · aguardando processamento: ${money(result.summary.pendingProcessingCents)}`:result.summary.next?`Próximo vencimento: ${result.summary.next.date} · ${money(result.summary.next.cents)}`:'Sem próxima obrigação'}</p></>}
    {!result&&<p>{error?'Não foi possível atualizar o movimento e os vencimentos.':'Consultando movimento e vencimentos…'}</p>}</div>;
}

export function ImpactSimulator({overview}:{overview:Overview}) {
  const [preset,setPreset]=useState('Contratação'),[upfront,setUpfront]=useState('0'),[salary,setSalary]=useState('0');
  const [salaryEnd,setSalaryEnd]=useState(String(Number(overview.gameDate.slice(0,4))+1)+'-01-01');
  const [rows,setRows]=useState<{date:string;value:string}[]>([]),[impact,setImpact]=useState<Impact|null>(null),[error,setError]=useState('');
  const clear=()=>{setUpfront('0');setSalary('0');setSalaryEnd(String(Number(overview.gameDate.slice(0,4))+1)+'-01-01');setRows([]);setImpact(null);setError('');};
  return <section className="finance-impact" aria-labelledby="impact-heading"><h3 id="impact-heading">Simular impacto</h3><p>Compare antes de decidir. Esta simulação não realiza operações. Valores em reais; parcelas e folha nas datas indicadas, sem juros adicionados.</p>
    <form onSubmit={event=>{event.preventDefault();try{
      const input:Impact={immediateCents:(BigInt(decimalCents(upfront))*(preset==='Financiamento'?1n:-1n)).toString(),
        installments:rows.map(row=>{if(!row.date||row.date<overview.gameDate)throw new Error('A parcela deve vencer a partir da data da carreira.');return{date:row.date,cents:(-BigInt(decimalCents(row.value))).toString()};}),
        monthlySalaryCents:preset==='Contratação'?decimalCents(salary):'0',salaryStartsOn:overview.gameDate,salaryEndsOn:salaryEnd};
      if(input.monthlySalaryCents!=='0'&&salaryEnd<=overview.gameDate)throw new Error('Revise o término da folha.');
      setImpact(input);setError('');
    }catch(err){setError((err as Error).message);setImpact(null);}}}>
      <label>Tipo de simulação<select value={preset} onChange={event=>{setPreset(event.target.value);clear();}}>{['Contratação','Obra','Financiamento'].map(name=><option key={name}>{name}</option>)}</select></label>
      <label>{preset==='Financiamento'?'Crédito à vista (R$)':'Pagamento à vista (R$)'}<input inputMode="decimal" value={upfront} onChange={e=>{setUpfront(e.target.value);setImpact(null);}}/></label>
      {preset==='Contratação'&&<><label>Folha mensal (R$)<input inputMode="decimal" value={salary} onChange={e=>{setSalary(e.target.value);setImpact(null);}}/></label><label>Fim da responsabilidade (exclusivo)<input type="date" min={overview.gameDate} value={salaryEnd} onChange={e=>{setSalaryEnd(e.target.value);setImpact(null);}}/></label><p>Folha proporcional aos dias desde {overview.gameDate}, paga no último dia do mês. A data de término não está incluída.</p></>}
      {rows.map((row,index)=><fieldset key={index}><legend>Parcela {index+1}</legend><label>Vencimento<input type="date" min={overview.gameDate} value={row.date} onChange={e=>{setRows(rows.map((r,i)=>i===index?{...r,date:e.target.value}:r));setImpact(null);}} required/></label><label>Valor (R$)<input inputMode="decimal" value={row.value} onChange={e=>{setRows(rows.map((r,i)=>i===index?{...r,value:e.target.value}:r));setImpact(null);}}/></label><button type="button" onClick={()=>{setRows(rows.filter((_,i)=>i!==index));setImpact(null);}}>Remover parcela {index+1}</button></fieldset>)}
      <div className="finance-actions"><button type="button" onClick={()=>{setRows([...rows,{date:overview.gameDate,value:'0'}]);setImpact(null);}}>Adicionar parcela</button><button className="primary-button" type="submit">Comparar simulação</button><button type="button" onClick={clear}>Cancelar e limpar</button></div>
    </form>{error&&<p role="alert">{error}</p>}
    {impact&&<ImpactComparison overview={overview} impact={impact}/>}
  </section>;
}
function ProjectionView({value}:{value:Projection}) {
  const [scenario,setScenario]=useState('Provável');const selected=value.scenarios.find(row=>row.name===scenario)!;
  return <article><h3>Até {value.end}</h3><p>Base contratada <strong>{money(value.contractedCents)}</strong></p><p>Recebíveis {money(value.receivablesCents)} · Pagamentos {money(value.payablesCents)}</p><p>Inclui pendências vencidas em aberto. Parcelas já liquidadas estão no caixa.</p>
    <p>{value.insufficientHistory?'Histórico insuficiente':`Janela: ${value.history.start} a ${value.history.end} · ${value.history.months} meses civis fechados`}</p>
    <label>Cenário<select value={scenario} onChange={e=>setScenario(e.target.value)}>{value.scenarios.map(row=><option key={row.name}>{row.name}</option>)}</select></label>
    <p>Estimativas sem contrato: receitas {selected.incomePercent}% e despesas {selected.expensePercent}% da média. Salário, TV e patrocínio contratados não são extrapolados.</p><p>Estimado: {money(selected.estimatedCents)} · Saldo: <strong>{money(selected.balanceCents)}</strong></p></article>;
}
export function FinanceScreen({save}:{save:SaveView}) {return <FinanceScreenContent key={save.id+":"+save.club.id} save={save}/>;}
function FinanceScreenContent({save}:{save:SaveView}) {
  const [period,setPeriod]=useState<'month'|'year'>('month'),[page,setPage]=useState(1),[pageSize,setPageSize]=useState(25),[attempt,setAttempt]=useState(0);
  const [data,setData]=useState<Overview|null>(null),[error,setError]=useState(false),[refreshing,setRefreshing]=useState(true);
  useEffect(()=>{const controller=new AbortController();setRefreshing(true);setError(false);
    getFinance(save.id,save.club.id,period,'full',page,controller.signal,pageSize).then(value=>{if(!controller.signal.aborted){setData(value);setRefreshing(false);}}).catch(()=>{if(!controller.signal.aborted){setError(true);setRefreshing(false);}});
    return()=>controller.abort();},[save.id,save.club.id,period,page,pageSize,attempt]);
  useEffect(()=>{document.getElementById('finance-heading')?.focus();},[save.id]);
  return <main className="finance-screen"><a href={`/career/${save.id}`} onClick={navigateCareer}>← Voltar à central</a><header><p className="auth-eyebrow">{save.club.name} · {data?.gameDate??save.worldDate}</p><h1 id="finance-heading" tabIndex={-1}>Financeiro</h1></header>
    <div className="finance-actions"><label>Período<select aria-label="Período" value={period} onChange={e=>{setPeriod(e.target.value as 'month'|'year');setPage(1);}}><option value="month">Mês civil</option><option value="year">Ano civil</option></select></label><button onClick={()=>setAttempt(a=>a+1)}>Atualizar financeiro</button></div>
    {error?<div role="alert"><p>Não foi possível consultar o financeiro desta carreira.</p><button onClick={()=>setAttempt(a=>a+1)}>Tentar novamente</button></div>:!data?<p role="status">Consultando o livro financeiro…</p>:<>
      <section className="finance-summary" aria-label="Resumo financeiro"><div><span>Caixa disponível</span><strong>{money(data.summary.cashCents)}</strong><small>Compromissos futuros não bloqueiam o caixa.</small></div><div><span>Líquido do período</span><strong>{money(data.summary.netCents)}</strong><small>{data.period.start} a {data.gameDate}</small></div><div><span>Receita operacional</span><strong>{money(data.summary.revenueCents)}</strong><small>Despesa: {money(data.summary.expenseCents)}</small></div></section>
      <CategoryPaymentPanel key={data.saveId} overview={data} refreshing={refreshing} refresh={()=>setAttempt(a=>a+1)}/>
      {data.composition&&<section className="finance-section" aria-labelledby="composition-heading"><h2 id="composition-heading">Composição do período</h2>
        {data.composition.categories.map(row=><div className="finance-category" key={row.category}><strong>{categoryLabel(row.category)}</strong><p>Receitas {money(row.revenueCents)} · Despesas {money(row.expenseCents)} · Resultado {money(row.resultCents)}</p></div>)}
        <p>Resultado operacional: <strong>{money(data.composition.operationalResultCents)}</strong></p>
        <p>Movimentos não operacionais: {money(data.composition.nonOperationalCents)} · Inclui financiamento: {money(data.composition.financingCents)}</p>
        <p>Líquido no caixa: <strong>{money(data.composition.netCents)}</strong>. Resultado operacional + movimentos não operacionais.</p>
      </section>}
      <section className="finance-section" aria-labelledby="statement-heading"><h2 id="statement-heading">Extrato</h2><p>Abertura {money(data.summary.openingCents)} · Valores realizados até {data.gameDate}</p>
        <div className="finance-ledger">{data.entries?.length?data.entries.map(row=><article key={row.id}><time>{row.date}</time><div><strong>{row.classification}</strong><p>{categoryLabel(row.category)}</p>{row.originalTransactionId&&<small>Estorno de {row.originalClassification??"movimento"} · {categoryLabel(row.category)} · {row.originalDate??"data indisponível"}</small>}</div><strong className={BigInt(row.cents)<0n?'finance-negative':'finance-positive'}>{money(row.cents)}</strong></article>):<p>Sem movimentos neste período.</p>}</div>
        <nav className="finance-actions" aria-label="Paginação do extrato"><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page} de {Math.max(1,Math.ceil(data.pagination.total/pageSize))} · {data.pagination.total} movimentos</span><button disabled={page*pageSize>=data.pagination.total} onClick={()=>setPage(p=>p+1)}>Próxima</button><label>Movimentos por página<select value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1);}}>{[1,10,25,50].map(n=><option key={n}>{n}</option>)}</select></label></nav>
      </section>
      <section className="finance-section"><h2>Agenda</h2>{['Vence hoje','Em atraso','A vencer'].map(group=>{const rows=data.agenda?.filter(row=>group==='Vence hoje'?row.date===data.gameDate:group==='Em atraso'?row.date<data.gameDate:row.date>data.gameDate)??[];return <div key={group}><h3>{group}</h3>{rows.length?rows.map(row=><p className="finance-due" key={row.id}><time>{row.date}</time> · {row.direction==='payable'?'Pagar':'Receber'} · {row.beneficiary} · {categoryLabel(row.category)} <strong>{money(row.cents)}</strong>{row.date<data.gameDate&&<small>{row.state==='overdue'?'Atraso registrado':'Vencido · aguardando processamento'}</small>}</p>):<p>Sem obrigações neste grupo.</p>}</div>;})}</section>
      <section className="finance-section"><h2>Projeções</h2><div className="finance-projections">{data.projections?.map((value,i)=><ProjectionView key={i} value={value}/>)}</div><ImpactSimulator key={data.saveId+data.revision} overview={data}/></section>
    </>}
  </main>;
}

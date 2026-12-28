import { CategoryPaymentPanel, categoryLabel } from "./category-payment.js";
import { useEffect, useRef, useState } from "react";
import type { SaveView } from "../../api/saves-api.js";
import { navigateCareer } from "../squad/squad-screen.js";
import { getAiPayrollDetails, getAiRevenueDetails, getFinance, money, searchFinanceClubs, simulateImpact,
  type AiPayrollDetailsPage, type AiRevenueDetailsPage, type FinanceClubSearch, type ImpactResult, type Overview, type Projection } from "./finance-api.js";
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

export function FinancePreview({save,confirmedOverview,onNewerOverview}: {
  save:SaveView;confirmedOverview?:Overview|null;
  onNewerOverview(previousRevision: string, overview: Overview, signal: AbortSignal): Promise<boolean>;
}) {
  const [result,setResult]=useState<Overview|null>(null),[error,setError]=useState(false);
  const reconciliation = useRef({ saveId: save.id, attempted: false });
  useEffect(()=>{const controller=new AbortController();setResult(null);setError(false);
    if (reconciliation.current.saveId !== save.id) reconciliation.current = { saveId: save.id, attempted: false };
    if(confirmedOverview?.saveId===save.id&&confirmedOverview.clubId===save.club.id&&
      confirmedOverview.revision===save.revision&&confirmedOverview.gameDate===save.worldDate){setResult(confirmedOverview);return()=>controller.abort();}
    getFinance(save.id,save.club.id,'month','summary',1,controller.signal).then(async value => {
      if (controller.signal.aborted) return;
      const matchesCareer = value.saveId === save.id && value.clubId === save.club.id &&
        value.gameDate === save.worldDate && value.period.kind === "month";
      if (matchesCareer && value.revision === save.revision) {
        setResult(value);
        return;
      }
      if (!reconciliation.current.attempted && matchesCareer && value.summary.cashCents === save.clubCashCents &&
          /^\d+$/.test(value.revision) && /^\d+$/.test(save.revision) && BigInt(value.revision) > BigInt(save.revision)) {
        reconciliation.current.attempted = true;
        if (await onNewerOverview(save.revision, value, controller.signal)) return;
      }
      if (!controller.signal.aborted) setError(true);
    }).catch(()=>{if(!controller.signal.aborted)setError(true);});
    return()=>controller.abort();},[save.id,save.club.id,save.revision,save.worldDate,save.clubCashCents,confirmedOverview,onNewerOverview]);
  const currentResult=result?.saveId===save.id&&result.clubId===save.club.id&&
    result.revision===save.revision&&result.gameDate===save.worldDate&&
    (save.clubCashCents===null||result.summary.cashCents===save.clubCashCents)?result:null;
  const cashMismatch=Boolean(result?.saveId===save.id&&result.clubId===save.club.id&&result.revision===save.revision&&result.gameDate===save.worldDate&&
    save.clubCashCents!==null&&result.summary.cashCents!==save.clubCashCents);
  return <div className="finance-preview" data-game-date={currentResult?.gameDate}
    data-revision={currentResult?.revision} data-cash-cents={currentResult?.summary.cashCents}><p className="career-panel-cash"><span>Caixa atual</span><strong className="money-value">{currentResult?money(currentResult.summary.cashCents):save.clubCashCents!==null?money(save.clubCashCents):'Saldo indisponível'}</strong></p>
    {currentResult&&<><p>Líquido do mês <strong>{money(currentResult.summary.netCents)}</strong></p><p>{currentResult.summary.overdueCents!=='0'?`Em atraso: ${money(currentResult.summary.overdueCents)}`:currentResult.summary.pendingProcessingCents!=='0'?`Vencido · aguardando processamento: ${money(currentResult.summary.pendingProcessingCents)}`:currentResult.summary.next?`${currentResult.summary.next.state==='projected'?'Próximo vencimento previsto':'Próximo vencimento'}: ${currentResult.summary.next.date} · ${money(currentResult.summary.next.cents)}`:'Sem próxima obrigação'}</p></>}
    {!currentResult&&<p>{cashMismatch?'O caixa do clube não confere. Atualize a carreira.':error?'Movimento e vencimentos indisponíveis. Abra o financeiro para tentar novamente.':'Consultando movimento e vencimentos…'}</p>}</div>;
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
function PayrollDetailDisclosure({saveId,clubId,obligationId}:{saveId:string;clubId:string;obligationId:string}) {
  const [opened,setOpened]=useState(false),[page,setPage]=useState(1);
  const [result,setResult]=useState<AiPayrollDetailsPage|null>(null),[error,setError]=useState(false);
  useEffect(()=>{if(!opened)return;const controller=new AbortController();setResult(null);setError(false);
    getAiPayrollDetails(saveId,clubId,obligationId,page,controller.signal)
      .then(value=>{if(!controller.signal.aborted)setResult(value);})
      .catch(()=>{if(!controller.signal.aborted)setError(true);});
    return()=>controller.abort();},[opened,page,saveId,clubId,obligationId]);
  return <details className="finance-payroll-details" onToggle={event=>setOpened(event.currentTarget.open)}>
    <summary>Ver folha salarial</summary>
    {opened&&(error?<p role="alert">Não foi possível consultar os salários. Feche e abra para tentar novamente.</p>:!result?
      <p role="status">Consultando os salários desta folha…</p>:<>
        <p>{result.detailsMode === "aggregate" ? `${result.total} salários agrupados` : `${result.total} salários`} · Total {money(result.amountCents)} · Vencimento {result.dueDate}</p>
        {result.detailsMode === "aggregate"
          ? <p>{result.aggregateBeforeManagement ? "Folha agregada anterior à sua gestão" : "Folha dos clubes da IA apresentada em valor agregado"}; não há discriminação individual neste extrato.</p>
          : <>
              <ul>{result.details.map(row=><li key={`${row.sourceType}:${row.sourceId}:${row.installmentNumber}`}>
                <span>{row.beneficiaryName}</span><strong>{money(row.amountCents)}</strong>
              </li>)}</ul>
              <nav className="finance-actions" aria-label="Paginação dos salários individuais">
                <button type="button" disabled={page<=1} onClick={()=>setPage(value=>value-1)}>Anterior</button>
                <span>Página {page} de {Math.max(1,Math.ceil(result.total/result.pageSize))}</span>
                <button type="button" disabled={page*result.pageSize>=result.total} onClick={()=>setPage(value=>value+1)}>Próxima</button>
              </nav>
            </>}
      </>)}
  </details>;
}
function RevenueDetailDisclosure({saveId,clubId,obligationId}:{saveId:string;clubId:string;obligationId:string}) {
  const [opened,setOpened]=useState(false),[page,setPage]=useState(1);
  const [result,setResult]=useState<AiRevenueDetailsPage|null>(null),[error,setError]=useState(false);
  useEffect(()=>{if(!opened)return;const controller=new AbortController();setResult(null);setError(false);
    getAiRevenueDetails(saveId,clubId,obligationId,page,controller.signal)
      .then(value=>{if(!controller.signal.aborted)setResult(value);})
      .catch(()=>{if(!controller.signal.aborted)setError(true);});
    return()=>controller.abort();},[opened,page,saveId,clubId,obligationId]);
  return <details className="finance-payroll-details" onToggle={event=>setOpened(event.currentTarget.open)}>
    <summary>Ver TV e patrocínios deste crédito</summary>
    {opened&&(error?<p role="alert">Não foi possível consultar as receitas. Feche e abra para tentar novamente.</p>:!result?
      <p role="status">Consultando as receitas deste crédito…</p>:<>
        <p>{result.total} receitas · Total {money(result.amountCents)} · Vencimento {result.dueDate}</p>
        {result.detailsMode==='aggregate'?<p>Este clube era gerido pela IA neste mês. O valor foi guardado por clube, sem detalhes individuais anteriores à sua chegada.</p>:<><ul>{result.details.map(row=><li key={`${row.sourceType}:${row.sourceId}:${row.installmentNumber}`}>
          <span>{categoryLabel(row.category)} · {row.counterpartyName}</span><strong>{money(row.amountCents)}</strong>
        </li>)}</ul>
        <nav className="finance-actions" aria-label="Paginação das receitas individuais">
          <button type="button" disabled={page<=1} onClick={()=>setPage(value=>value-1)}>Anterior</button>
          <span>Página {page} de {Math.max(1,Math.ceil(result.total/result.pageSize))}</span>
          <button type="button" disabled={page*result.pageSize>=result.total} onClick={()=>setPage(value=>value+1)}>Próxima</button>
        </nav></>}
      </>)}
  </details>;
}
export function FinanceScreen({save}:{save:SaveView}) {return <FinanceScreenContent key={save.id+":"+save.club.id} save={save}/>;}
function FinanceScreenContent({save}:{save:SaveView}) {
  const [period,setPeriod]=useState<'month'|'year'>('month'),[page,setPage]=useState(1),[pageSize,setPageSize]=useState(25),[attempt,setAttempt]=useState(0);
  const [viewClub,setViewClub]=useState(save.club),[clubSearch,setClubSearch]=useState(''),[clubSearchAttempt,setClubSearchAttempt]=useState(0);
  const [clubResults,setClubResults]=useState<FinanceClubSearch|null>(null),[clubSearchError,setClubSearchError]=useState(false),[clubSearching,setClubSearching]=useState(false);
  const [data,setData]=useState<Overview|null>(null),[error,setError]=useState(false),[refreshing,setRefreshing]=useState(true);
  useEffect(()=>{const controller=new AbortController();setRefreshing(true);setError(false);
    getFinance(save.id,viewClub.id,period,'full',page,controller.signal,pageSize).then(value=>{if(!controller.signal.aborted){setData(value);setRefreshing(false);}}).catch(()=>{if(!controller.signal.aborted){setError(true);setRefreshing(false);}});
    return()=>controller.abort();},[save.id,viewClub.id,period,page,pageSize,attempt]);
  useEffect(()=>{if(!clubSearchAttempt)return;const controller=new AbortController();setClubSearching(true);setClubSearchError(false);
    searchFinanceClubs(save.id,clubSearch.trim(),controller.signal).then(value=>{if(!controller.signal.aborted){setClubResults(value);setClubSearching(false);}})
      .catch(()=>{if(!controller.signal.aborted){setClubSearchError(true);setClubSearching(false);}});
    return()=>controller.abort();},[save.id,clubSearchAttempt]);
  useEffect(()=>{document.getElementById('finance-heading')?.focus();},[save.id]);
  const isControlled=viewClub.id===save.club.id;
  const selectClub=(club:{id:string;name:string})=>{setViewClub(club);setPage(1);setData(null);setError(false);setClubResults(null);};
  return <main className="finance-screen"><a href={`/career/${save.id}`} onClick={navigateCareer}>← Voltar à central</a><header><p className="auth-eyebrow">{viewClub.name} · {data?.gameDate??save.worldDate}</p><h1 id="finance-heading" tabIndex={-1}>Financeiro</h1></header>
    <section className="finance-club-lookup" aria-label="Consultar finanças de outro clube">
      <form onSubmit={event=>{event.preventDefault();setClubSearchAttempt(value=>value+1);}}>
        <label>Consultar clube da IA<input value={clubSearch} maxLength={80} onChange={event=>setClubSearch(event.target.value)} placeholder="Nome do clube"/></label>
        <button type="submit">Buscar clube</button>
        {!isControlled&&<button type="button" onClick={()=>selectClub(save.club)}>Voltar ao meu clube</button>}
      </form>
      {clubSearching&&<p role="status">Buscando clubes…</p>}
      {clubSearchError&&<p role="alert">Não foi possível buscar clubes. Tente novamente.</p>}
      {clubResults&&<div className="finance-club-results"><p>{clubResults.total} clubes encontrados. Mostrando até 20.</p>
        {clubResults.items.length?clubResults.items.map(club=><button key={club.id} type="button" onClick={()=>selectClub(club)}>
          {club.name} <small>{club.countryName} · {club.divisionName}</small>
        </button>):<p>Nenhum clube encontrado. Confira o nome.</p>}
      </div>}
    </section>
    <div className="finance-actions"><label>Período<select aria-label="Período" value={period} onChange={e=>{setPeriod(e.target.value as 'month'|'year');setPage(1);}}><option value="month">Mês civil</option><option value="year">Ano civil</option></select></label><button onClick={()=>setAttempt(a=>a+1)}>Atualizar financeiro</button></div>
    {error?<div role="alert"><p>Não foi possível consultar o financeiro desta carreira.</p><button onClick={()=>setAttempt(a=>a+1)}>Tentar novamente</button></div>:!data?<p role="status">Consultando o livro financeiro…</p>:<>
      <section className="finance-summary" aria-label="Resumo financeiro"><div><span>Caixa disponível</span><strong>{money(data.summary.cashCents)}</strong><small>Compromissos futuros não bloqueiam o caixa.</small></div><div><span>Líquido do período</span><strong>{money(data.summary.netCents)}</strong><small>{data.period.start} a {data.gameDate}</small></div><div><span>Receita operacional</span><strong>{money(data.summary.revenueCents)}</strong><small>Despesa: {money(data.summary.expenseCents)}</small></div></section>
      {isControlled?<CategoryPaymentPanel key={data.saveId} overview={data} refreshing={refreshing} refresh={()=>setAttempt(a=>a+1)}/>:
        <p>Consulta do clube da IA. Os pagamentos deste clube são processados pelo calendário.</p>}
      {data.composition&&<section className="finance-section" aria-labelledby="composition-heading"><h2 id="composition-heading">Composição do período</h2>
        {data.composition.categories.map(row=><div className="finance-category" key={row.category}><strong>{categoryLabel(row.category)}</strong><p>Receitas {money(row.revenueCents)} · Despesas {money(row.expenseCents)} · Resultado {money(row.resultCents)}</p></div>)}
        <p>Resultado operacional: <strong>{money(data.composition.operationalResultCents)}</strong></p>
        <p>Movimentos não operacionais: {money(data.composition.nonOperationalCents)} · Inclui financiamento: {money(data.composition.financingCents)}</p>
        <p>Líquido no caixa: <strong>{money(data.composition.netCents)}</strong>. Resultado operacional + movimentos não operacionais.</p>
      </section>}
      <section className="finance-section" aria-labelledby="statement-heading"><h2 id="statement-heading">Extrato</h2><p>Abertura {money(data.summary.openingCents)} · Valores realizados até {data.gameDate}</p>
        <div className="finance-ledger">{data.entries?.length?data.entries.map(row=><article key={row.id}><time>{row.date}</time><div><strong>{row.classification}</strong><p>{categoryLabel(row.category)}</p>{row.originalTransactionId&&<small>Estorno de {row.originalClassification??"movimento"} · {categoryLabel(row.category)} · {row.originalDate??"data indisponível"}</small>}{row.groupObligationId&&<PayrollDetailDisclosure saveId={save.id} clubId={viewClub.id} obligationId={row.groupObligationId}/>} {row.revenueGroupObligationId&&<RevenueDetailDisclosure saveId={save.id} clubId={viewClub.id} obligationId={row.revenueGroupObligationId}/>}</div><strong className={BigInt(row.cents)<0n?'finance-negative':'finance-positive'}>{money(row.cents)}</strong></article>):<p>Sem movimentos neste período.</p>}</div>
        <nav className="finance-actions" aria-label="Paginação do extrato"><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page} de {Math.max(1,Math.ceil(data.pagination.total/pageSize))} · {data.pagination.total} movimentos</span><button disabled={page*pageSize>=data.pagination.total} onClick={()=>setPage(p=>p+1)}>Próxima</button><label>Movimentos por página<select value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1);}}>{[1,10,25,50].map(n=><option key={n}>{n}</option>)}</select></label></nav>
      </section>
      <section className="finance-section"><h2>Agenda</h2>{['Vence hoje','Em atraso','A vencer'].map(group=>{const rows=data.agenda?.filter(row=>group==='Vence hoje'?row.date===data.gameDate:group==='Em atraso'?row.date<data.gameDate:row.date>data.gameDate)??[];return <div key={group}><h3>{group}</h3>{rows.length?rows.map(row=><p className="finance-due" key={row.id}><time>{row.date}</time> · {row.state==='projected'?'Previsto para':'Vence em'} · {row.direction==='payable'?'Pagar':'Receber'} · {row.beneficiary} · {categoryLabel(row.category)} <strong>{money(row.cents)}</strong>{row.date<data.gameDate&&<small>{row.state==='overdue'?'Atraso registrado':'Vencido · aguardando processamento'}</small>}</p>):<p>Sem obrigações neste grupo.</p>}</div>;})}</section>
      <section className="finance-section"><h2>Projeções</h2><div className="finance-projections">{data.projections?.map((value,i)=><ProjectionView key={i} value={value}/>)}</div>{isControlled&&<ImpactSimulator key={data.saveId+data.revision} overview={data}/>}</section>
    </>}
  </main>;
}

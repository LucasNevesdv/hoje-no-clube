import { useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, BadgeDollarSign, Banknote,
  CalendarDays, Check, ChevronRight, CircleHelp, Clock3, Coins, HeartPulse,
  MapPin, Megaphone, ShieldAlert, Star, Ticket, Trophy, Wallet,
} from 'lucide-react';
import { controlledClub, matchTimeline, nextOpponent, scenario, type CalendarItem, type NewsItem } from '../data/scenario';
import { allPlayers, corinthiansLoanedOut, corinthiansPlayers, palmeirasLoanedOut, palmeirasPlayers, type ClubId, type PlayerRecord } from '../data/rosters';
import { bankOffers, operationKey, parseBrlInput, simulateBankLoan, type LoanQuote } from '../domain/banking';
import { getCalendarItems, getDestination, getSuspendedPlayers, getWeeklyNews } from '../domain/queries';
import { ClubCrest } from '../components/ClubCrest';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { computeProjectedCash, getProjectedDebt, useSession } from '../state/SessionProvider';
import styles from './DestinationPage.module.css';

const currency = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const compactCurrency = (cents: number) => currency(cents).replace(',00', '');
const dateShort = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', timeZone: 'UTC' });

function PageHeading({ title, kicker, description }: { title: string; kicker: string; description: string }) {
  return <header className={styles.heading}>
    <Link to="/" className={styles.backLink}><ArrowLeft size={14} /> Hoje no clube <span>· {scenario.shortDate}</span></Link>
    <div className={styles.headingKicker}>{kicker} <i /> CENÁRIO DEMONSTRATIVO</div>
    <h1>{title}<span>.</span></h1><p>{description}</p>
  </header>;
}

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`${styles.card} ${className}`}>{children}</section>;
}

function CardTitle({ eyebrow, children, trailing }: { eyebrow?: string; children: ReactNode; trailing?: ReactNode }) {
  return <div className={styles.cardTitle}><div>{eyebrow && <span>{eyebrow}</span>}<h2>{children}</h2></div>{trailing}</div>;
}

function Tag({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'green' | 'red' | 'gold' }) {
  return <span className={`${styles.tag} ${styles[tone]}`}>{children}</span>;
}

function Info({ children }: { children: ReactNode }) {
  return <div className={styles.infoStrip}><CircleHelp size={17} /><p>{children}</p></div>;
}

function Action({ children, onClick, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return <button type="button" className={`${styles.controlButton} ${className}`} onClick={onClick} {...props}>{children}</button>;
}

function Toggle({ options, value, onChange, label }: { options: Array<{ value: string; label: string }>; value: string; onChange: (value: string) => void; label: string }) {
  return <div className={styles.controlTabs} role="group" aria-label={label}>{options.map((option) =>
    <button key={option.value} type="button" aria-pressed={value === option.value} className={value === option.value ? styles.controlActive : ''} onClick={() => onChange(option.value)}>{option.label}</button>,
  )}</div>;
}

function CalendarPage() {
  const [month, setMonth] = useState(2);
  const items = month === 2 ? getCalendarItems() : [];
  const label = new Date(Date.UTC(2026, month, 1)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return <>
    <Card className={styles.calendarCard}>
      <CardTitle eyebrow="TEMPORADA 2026" trailing={<Tag tone="green">AGENDA LOCAL</Tag>}>Agenda do Palmeiras</CardTitle>
      <div className={styles.controlRow}><Action aria-label="Mês anterior" onClick={() => setMonth((value) => Math.max(0, value - 1))}>‹</Action><strong className={styles.periodLabel}>{label}</strong><Action aria-label="Próximo mês" onClick={() => setMonth((value) => Math.min(11, value + 1))}>›</Action></div>
      <div className={styles.calendarLegend}><span><i className={styles.greenDot} /> Jogo confirmado</span><span><i className={styles.goldDot} /> Adversário a definir</span><span><i className={styles.grayDot} /> Marco após eliminação</span></div>
      {items.length ? <div className={styles.calendarList}>{items.map((item) => <CalendarRow key={item.id} item={item} />)}</div> : <div className={styles.emptyState}>Nenhum evento local cadastrado para {label}.</div>}
    </Card>
    <Info>Uma fase com adversário indefinido não abre partida. Marcos de uma competição após eliminação ficam visíveis apenas como informação.</Info>
  </>;
}

function CalendarRow({ item }: { item: CalendarItem }) {
  const row = <>
    <span className={`${styles.calendarMarker} ${item.state === 'confirmed' ? styles.markerGreen : item.state === 'awaiting-opponent' ? styles.markerGold : styles.markerGray}`} />
    <span className={styles.calendarDate}><b>{item.date.split(' ')[1]?.replace(',', '')}</b><small>{item.date.split(' ')[0]} · {item.date.includes('abr') ? 'ABR' : 'MAR'}</small></span>
    <span className={styles.calendarEvent}><small>{item.competition.toUpperCase()}</small><strong>{item.stage}</strong><span>{item.opponent ?? item.venue}</span></span>
    <span className={styles.calendarStatus}>{item.state === 'confirmed' && <Tag tone="green">CONFIRMADO</Tag>}{item.state === 'awaiting-opponent' && <Tag tone="gold">ADVERSÁRIO A DEFINIR</Tag>}{item.state === 'eliminated' && <Tag>CLUBE ELIMINADO</Tag>}</span>
    {item.opensMatch ? <Link to="/partida" aria-label="Abrir pré-jogo Palmeiras contra Corinthians"><ChevronRight size={17} /></Link> : <span className={styles.infoOnly} aria-label="Marco informativo, sem partida"><CircleHelp size={16} /></span>}
  </>;
  return <div className={`${styles.calendarRow} ${item.state === 'eliminated' ? styles.calendarMuted : ''}`}>{row}</div>;
}

function AcademyPage() {
  const [view, setView] = useState('staff');
  const [detail, setDetail] = useState('');
  return <>
    <Card>
      <CardTitle eyebrow="FORMAÇÃO · CENÁRIO LOCAL">Base do clube</CardTitle>
      <Toggle label="Área da base" value={view} onChange={(value) => { setView(value); setDetail(''); }} options={[{ value: 'staff', label: 'Comissão de captação' }, { value: 'juniors', label: 'Juniores' }]} />
      {view === 'staff' ? <div className={styles.detailGrid}>
        <div className={styles.staffCard}><div className={styles.staffInitials}>LC</div><div><strong>Luiz Carlos</strong><span>Coordenador de captação · Sudeste</span></div><div className={styles.stars}><Star /><b>4,2</b></div></div>
        <div className={styles.reportRow}><span>SUB-17 · meia ofensivo</span><b>Potencial alto</b><span>Relatório · 15 mar</span><Action onClick={() => setDetail('Relatório SUB-17: o observador recomenda novo acompanhamento em abril.')}>Abrir relatório</Action></div>
        <div className={styles.reportRow}><span>SUB-15 · zagueiro</span><b>Em observação</b><span>Visita · 19 mar</span></div>
      </div> : <div className={styles.detailGrid}>
        {['Pedro Leme · MAT · 17 anos', 'Vitor Hugo · ZAG · 18 anos'].map((name) => <Action key={name} className={styles.fullAction} onClick={() => setDetail(`${name} · atleta demonstrativo da categoria Sub-20; avaliação e treino pertencem ao cenário local.`)}>Abrir {name.split(' · ')[0]}</Action>)}
      </div>}
      {detail && <div className={styles.detailPanel} role="status">{detail}</div>}
    </Card>
    <Info>A lista da base é demonstrativa. Promoção e contratação serão integradas às tasks T25 e T26.</Info>
  </>;
}

function TransfersPage() {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<PlayerRecord | null>(null);
  const choices = useMemo(() => allPlayers.filter((player) => player.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 12), [query]);
  return <>
    <Card>
      <CardTitle eyebrow="BUSCA LOCAL DE ATLETAS">Mercado do elenco</CardTitle>
      <label className={styles.field}>Pesquisar atleta ou operação<input className={styles.textInput} value={query} onChange={(event) => { setQuery(event.target.value); setSelected(null); }} placeholder="Ex.: Lucas Evangelista" /></label>
      <div className={styles.resultList}>
        {choices.length ? choices.map((player) => <button className={styles.resultRow} key={player.id} onClick={() => setSelected(player)}><PlayerAvatar player={player} size="small" /><span><b>{player.name}</b><small>{player.position} · {player.clubId === 'palmeiras' ? 'Palmeiras' : 'Corinthians'} · {player.situation === 'loaned-out' ? 'cedido' : 'registro no cenário'}</small></span><ChevronRight size={15} /></button>) : <div className={styles.emptyState}>Nenhum atleta encontrado para “{query}”.</div>}
      </div>
      {selected && <div className={styles.detailPanel} aria-live="polite"><strong>{selected.name} · detalhes do registro</strong><p>{selected.position} · {selected.situation === 'loaned-out' ? `cedido ao ${selected.loan?.club} até ${selected.loan?.until}` : 'atleta do cenário local'}</p><span>Operação de demonstração: interesse sujeito à análise do clube. Nenhuma negociação é gravada.</span></div>}
    </Card>
    <Info>Propostas e valores desta tela são demonstrativos; compra, venda e empréstimo de jogadores entram em T21–T24. Empréstimo de jogador não é empréstimo bancário.</Info>
  </>;
}

function FinancePage() {
  const session = useSession();
  const [category, setCategory] = useState('all');
  const entries = session.ledger.filter((entry) => category === 'all' || (category === 'receitas' ? entry.kind === 'credit' : category === 'despesas' ? entry.kind === 'debit' : Boolean(entry.loanId)));
  const monthlyRevenue = session.ledger.filter((entry) => entry.kind === 'credit').reduce((sum, entry) => sum + entry.amountCents, 0);
  const monthlyExpenses = session.ledger.filter((entry) => entry.kind === 'debit').reduce((sum, entry) => sum + entry.amountCents, 0);
  return <>
    <div className={styles.statGrid}>
      <div className={styles.stat}><span><Wallet />CAIXA ATUAL</span><strong>{compactCurrency(session.cashCents)}</strong><small>saldo disponível na sessão</small></div>
      <div className={styles.stat}><span><ArrowUpRight />CRÉDITOS</span><strong>{compactCurrency(monthlyRevenue)}</strong><small>inclui operações confirmadas</small></div>
      <div className={styles.stat}><span><ArrowDownRight />DÉBITOS</span><strong>{compactCurrency(monthlyExpenses)}</strong><small>lançamentos demonstrativos</small></div>
      <div className={styles.stat}><span><Coins />PROJEÇÃO</span><strong>{compactCurrency(computeProjectedCash(session))}</strong><small>caixa menos parcelas futuras</small></div>
    </div>
    <Card>
      <CardTitle eyebrow="EXTRATO DA SESSÃO" trailing={<Tag tone="green">{session.ledger.length} LANÇAMENTOS</Tag>}>Movimento financeiro</CardTitle>
      <Toggle label="Categoria do extrato" value={category} onChange={setCategory} options={[{ value: 'all', label: 'Tudo' }, { value: 'receitas', label: 'Receitas' }, { value: 'despesas', label: 'Despesas' }, { value: 'emprestimos', label: 'Crédito bancário' }]} />
      {entries.length ? entries.map((entry) => <div className={styles.ledgerRow} key={entry.id}><span><span className={styles.ledgerIcon}><Banknote /></span><span><b>{entry.label}</b><small>{entry.kind === 'credit' ? 'Crédito' : 'Débito'} · {entry.date}{entry.loanId ? ' · operação vinculada' : ''}</small></span></span><strong className={entry.kind === 'credit' ? styles.positive : ''}>{entry.kind === 'credit' ? '+' : '−'} {currency(entry.amountCents)}</strong></div>) : <div className={styles.emptyState}>Nenhum lançamento nesta categoria.</div>}
    </Card>
    <BankLoanPanel />
  </>;
}

function BankLoanPanel() {
  const session = useSession();
  const [offerId, setOfferId] = useState(bankOffers[0]!.id);
  const [amount, setAmount] = useState('12000');
  const [months, setMonths] = useState(12);
  const [quote, setQuote] = useState<LoanQuote | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inFlight = useRef(false);
  const offer = bankOffers.find((item) => item.id === offerId) ?? bankOffers[0]!;
  const debts = getProjectedDebt(session);
  const submitted = quote ? session.loans.some((loan) => loan.operationKey === operationKey(offer.id, quote)) : false;

  const runSimulation = () => {
    setError(''); setNotice(''); setQuote(null);
    const cents = parseBrlInput(amount);
    if (cents === null) { setError('Informe um valor em reais com até duas casas decimais.'); return; }
    try { setQuote(simulateBankLoan(offer, cents, months)); }
    catch { setError(`Esta proposta aceita valores entre ${currency(offer.minimumCents)} e ${currency(offer.maximumCents)} e prazos de ${offer.terms.join(', ')} meses.`); }
  };
  const contract = () => {
    if (!quote || inFlight.current || submitted) return;
    inFlight.current = true;
    const result = session.contractLoan(offer.id, offer.name, quote);
    setNotice(result.message);
    setError(result.ok ? '' : result.message);
    inFlight.current = false;
  };

  return <Card className={styles.bankPanel}>
    <CardTitle eyebrow="FINANÇAS · CONDIÇÕES DE DEMONSTRAÇÃO" trailing={<Tag tone="gold">BANCO FICTÍCIO</Tag>}>Empréstimos bancários</CardTitle>
    <div className={styles.formGrid}>
      <label className={styles.field}>Proposta<select className={styles.textInput} value={offerId} onChange={(event) => { setOfferId(event.target.value); setQuote(null); }}>
        {bankOffers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label className={styles.field}>Valor solicitado (R$)<input className={styles.textInput} aria-label="Valor solicitado em reais" inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setQuote(null); }} /></label>
      <label className={styles.field}>Prazo<select className={styles.textInput} value={months} onChange={(event) => { setMonths(Number(event.target.value)); setQuote(null); }}>
        {offer.terms.map((term) => <option key={term} value={term}>{term} meses</option>)}
      </select></label>
      <div className={styles.rateInfo}><span>TAXA NOMINAL</span><strong>{offer.monthlyRate.toLocaleString('pt-BR')}% ao mês</strong><small>juros compostos · parcelas mensais</small></div>
    </div>
    <div className={styles.controlRow}><Action onClick={runSimulation}>Simular proposta</Action><Action className={styles.secondaryAction} onClick={() => { setQuote(null); setError(''); setNotice('Simulação cancelada. Caixa e dívidas não foram alterados.'); }}>Cancelar simulação</Action></div>
    {error && <div className={styles.validationError} role="alert">{error}</div>}
    {notice && !error && <div className={styles.detailPanel} role="status">{notice}</div>}
    {quote && <div className={styles.quotePanel} aria-live="polite">
      <div className={styles.quoteSummary}><div><span>PRINCIPAL</span><b>{currency(quote.principalCents)}</b></div><div><span>TOTAL A PAGAR</span><b>{currency(quote.totalCents)}</b></div><div><span>JUROS</span><b>{currency(quote.interestCents)}</b></div></div>
      <div className={styles.scheduleHead}><strong>Vencimentos e parcelas</strong><span>{quote.installments.length} pagamentos</span></div>
      <div className={styles.installmentList}>{quote.installments.map((installment) => <div key={installment.number}><span>Parcela {String(installment.number).padStart(2, '0')} · {dateShort(installment.dueDate)}</span><small>juros {currency(installment.interestCents)}</small><b>{currency(installment.totalCents)}</b></div>)}</div>
      <Action onClick={contract} disabled={submitted}>{submitted ? 'Proposta já contratada' : 'Confirmar contratação'}</Action>
    </div>}
    <div className={styles.activeLoans}>
      <div className={styles.scheduleHead}><strong>Empréstimos bancários em andamento</strong><span>{session.loans.length}</span></div>
      {session.loans.length ? session.loans.map((loan) => <div className={styles.loanRow} key={loan.id}><span><b>{loan.offerName}</b><small>Crédito recebido {currency(loan.quote.principalCents)} · {loan.quote.installments.length} parcelas</small></span><strong>{currency(loan.quote.totalCents)}</strong></div>) : <p>Nenhuma dívida bancária contratada nesta sessão.</p>}
      <p className={styles.projectionNote}>Projeção das parcelas futuras: {currency(debts.reduce((sum, installment) => sum + installment.totalCents, 0))}. Esse valor não reduz o caixa disponível.</p>
    </div>
  </Card>;
}

function StadiumPage() {
  const session = useSession();
  const [opened, setOpened] = useState(false);
  return <>
    <Card className={styles.stadiumHero}><div className={styles.stadiumImage}><span>NUBANK<br />PARQUE</span><span className={styles.stadiumCapacity}>CAPACIDADE ATUAL<br /><b>{session.stadiumCapacity.toLocaleString('pt-BR')}</b></span></div><div className={styles.stadiumInfo}><span className={styles.eyebrow}>CASA DO PALMEIRAS</span><h2>Nubank Parque</h2><p><MapPin size={14} /> Água Branca · São Paulo, SP</p><div className={styles.stadiumStats}><div><span>OCUPAÇÃO MÉDIA</span><b>91%</b></div><div><span>PRÓXIMO JOGO</span><b>21 mar</b></div></div></div></Card>
    <Card className={styles.building}><CardTitle eyebrow="INFRAESTRUTURA" trailing={<Tag tone={session.constructionProposal ? 'green' : 'gold'}>{session.constructionProposal ? 'PROPOSTA NO CENÁRIO' : 'EM ESTUDO'}</Tag>}>Ampliação do setor norte</CardTitle><p>Proposta local para ampliar a área coberta e melhorar os acessos.</p><Action onClick={() => setOpened((value) => !value)}>{opened ? 'Fechar proposta' : 'Ver proposta de obra'}</Action>{opened && <div className={styles.detailPanel} role="region" aria-label="Proposta de ampliação"><strong>R$ 9,8 mi · 11 meses</strong><p>A capacidade estimada passa de {session.stadiumCapacity.toLocaleString('pt-BR')} para {(session.stadiumCapacity + (session.constructionProposal ? 0 : 2800)).toLocaleString('pt-BR')} lugares.</p><Action onClick={session.acceptConstructionProposal} disabled={session.constructionProposal}>{session.constructionProposal ? 'Capacidade demonstrativa atualizada' : 'Aplicar efeito demonstrativo'}</Action></div>}</Card>
    <Info>Obra aplicada somente à sessão demonstrativa; orçamento, mando temporário e calendário entram em T30.</Info>
  </>;
}

const competitionOptions = [
  { id: 'brasileirao', name: 'Campeonato Brasileiro', hint: 'Setor visitante liberado' },
  { id: 'copa', name: 'Copa do Brasil', hint: 'Preço configurado para a temporada' },
  { id: 'paulistao', name: 'Campeonato Paulista', hint: 'Clube eliminado nesta edição' },
];

function TicketPage() {
  const session = useSession();
  const [selected, setSelected] = useState('brasileirao');
  const [finalId, setFinalId] = useState('finalCopaBrasil');
  const [draft, setDraft] = useState('110');
  const [notice, setNotice] = useState('');
  const save = (id: string) => {
    const cents = parseBrlInput(draft);
    if (cents === null || cents < 2500 || cents > 100000) { setNotice('Informe um preço entre R$ 25 e R$ 1.000, com até duas casas decimais.'); return; }
    session.setTicketPrice(id, cents); setNotice(`Preço salvo para a sessão: ${currency(cents)}.`);
  };
  const current = competitionOptions.find((item) => item.id === selected)!;
  const ticketPrice = (id: string) => session.ticketPrices[id] ?? 0;
  return <>
    <Card><CardTitle eyebrow="INGRESSOS DE MANDANTE">Preço por competição</CardTitle>
      {competitionOptions.map((item) => <button key={item.id} className={styles.priceRowButton} onClick={() => { setSelected(item.id); setDraft((ticketPrice(item.id) / 100).toString()); setNotice(''); }}><span><Ticket /><span><b>{item.name}</b><small>{item.hint}</small></span></span><strong>{currency(ticketPrice(item.id))}</strong></button>)}
      <div className={styles.inlineForm}><label className={styles.field}>Novo preço · {current.name}<input className={styles.textInput} aria-label="Novo preço do ingresso" inputMode="decimal" value={draft} onChange={(event) => setDraft(event.target.value)} /></label><Action onClick={() => save(selected)}>Confirmar preço</Action></div>
      <div className={styles.detailPanel}><strong>Revisão da sessão</strong><p>{current.name}: {currency(ticketPrice(selected))} por ingresso.</p></div>
      {notice && <div className={notice.startsWith('Informe') ? styles.validationError : styles.detailPanel} role={notice.startsWith('Informe') ? 'alert' : 'status'}>{notice}</div>}
    </Card>
    <Card className={styles.finalRule}><span className={styles.finalIcon}><CalendarDays /></span><div><span className={styles.eyebrow}>PRÉ-JOGO DE FINAL · CENÁRIO</span><h2>Preço específico para a final</h2><p>Ao selecionar uma final de mando administrada pelo clube, o valor próprio da partida substitui o padrão da competição.</p><div className={styles.inlineForm}><label className={styles.field}>Final<select className={styles.textInput} aria-label="Final de mando" onChange={(event) => { setFinalId(event.target.value); setDraft((ticketPrice(event.target.value) / 100).toString()); }} value={finalId}><option value="finalCopaBrasil">Copa do Brasil · final de exemplo</option><option value="finalLibertadores">Libertadores · final de exemplo</option></select></label><label className={styles.field}>Preço específico<input className={styles.textInput} aria-label="Preço da final" value={(ticketPrice(finalId) / 100).toString()} onChange={(event) => setDraft(event.target.value)} /></label><Action onClick={() => save(finalId)}>Salvar preço da final</Action></div></div></Card>
    <Info>Configurações são mantidas durante a sessão. Aplicação no pré-jogo da final e receitas reais entram em T29.</Info>
  </>;
}

function TrophiesPage() {
  const [view, setView] = useState('club');
  return <Card><CardTitle eyebrow="GALERIA DE CONQUISTAS">Troféus</CardTitle><Toggle label="Galeria" value={view} onChange={setView} options={[{ value: 'club', label: 'Clube' }, { value: 'manager', label: 'Dirigente' }]} />
    {view === 'club' ? <><div className={styles.trophyBig}><Trophy size={34} /><strong>26</strong><small>acervo histórico demonstrativo</small></div><div className={styles.trophyRows}><span>Libertadores <b>3</b></span><span>Campeonato Brasileiro <b>12</b></span><span>Copa do Brasil <b>4</b></span></div></> : <div className={styles.emptyState} role="status">Lucas Marcelino Neves ainda não tem títulos nesta carreira demonstrativa.</div>}
  </Card>;
}

function StatisticsPage() {
  const [view, setView] = useState('club');
  const [competition, setCompetition] = useState('Brasileirão');
  const values: Record<string, { games: string; wins: string; goals: string; conceded: string }> = {
    Brasileirão: { games: '8', wins: '6', goals: '17', conceded: '6' },
    Paulista: { games: '4', wins: '3', goals: '8', conceded: '3' },
    'Copa do Brasil': { games: '0', wins: '0', goals: '0', conceded: '0' },
  };
  const stats = values[competition];
  return <>
    <Card><CardTitle eyebrow="TEMPORADA 2026">Números do clube</CardTitle><div className={styles.formGrid}>
      <label className={styles.field}>Competição<select className={styles.textInput} aria-label="Filtrar competição" value={competition} onChange={(event) => setCompetition(event.target.value)}><option>Brasileirão</option><option>Paulista</option><option>Copa do Brasil</option></select></label>
      <Toggle label="Visão de estatísticas" value={view} onChange={setView} options={[{ value: 'club', label: 'Clube' }, { value: 'players', label: 'Atletas' }]} />
    </div>
      {stats ? <div className={styles.statGrid}><div className={styles.stat}><span><Check />JOGOS</span><strong>{stats.games}</strong><small>{competition}</small></div><div className={styles.stat}><span><ArrowUpRight />VITÓRIAS</span><strong>{stats.wins}</strong><small>dados locais demonstrativos</small></div><div className={styles.stat}><span><BadgeDollarSign />GOLS MARCADOS</span><strong>{view === 'players' ? '17' : stats.goals}</strong><small>{view === 'players' ? 'soma de atletas' : competition}</small></div><div className={styles.stat}><span><ShieldAlert />GOLS SOFRIDOS</span><strong>{stats.conceded}</strong><small>cenário de teste</small></div></div> : <div className={styles.emptyState}>Sem jogos de Copa do Brasil no recorte local selecionado.</div>}
      {view === 'players' && <div className={styles.detailPanel}>Destaque: Marlon Freitas · VOL · dados estatísticos de exemplo do cenário.</div>}
    </Card><Info>Resultados, cartões, minutos e classificação definitivos entram em T08, T15 e T38.</Info>
  </>;
}

function NewsPage() {
  const [selected, setSelected] = useState<string | null>(null);
  const news = getWeeklyNews();
  return <Card className={styles.feedCard}><CardTitle eyebrow="16 — 22 MARÇO 2026" trailing={<Tag tone="green">{news.length} NOTAS</Tag>}>Jornal da semana</CardTitle>
    <div className={styles.feedList}>{news.map((item) => <NewsCard key={item.id} item={item} open={selected === item.id} onOpen={() => setSelected((current) => current === item.id ? null : item.id)} />)}</div>
    <div className={styles.infoStripInner}><Megaphone size={16} /><span>Repercussões são ilustrativas. Reler consulta a mesma nota e não soma moral novamente.</span></div>
  </Card>;
}

function NewsCard({ item, open, onOpen }: { item: NewsItem; open: boolean; onOpen: () => void }) {
  const label = item.source === 'partida' ? 'PARTIDA' : item.source === 'jogador' ? 'JOGADOR' : 'COLETIVA';
  return <article className={styles.feedItem}><div className={styles.feedRail}><span /><i /></div><div className={styles.feedBody}>
    <div className={styles.feedMeta}><Tag tone={item.source === 'coletiva' ? 'gold' : 'neutral'}>{label}</Tag><time>{item.time}</time></div><h3>{item.title}</h3><p>{item.excerpt}</p>
    <div className={styles.feedSubject}><span>{item.subject}</span>{item.mood && <span className={styles.moodPill}><HeartPulse size={12} /> {item.mood.label} +{item.mood.amount}</span>}</div>
    <Action onClick={onOpen} aria-expanded={open}>{open ? 'Fechar matéria' : 'Abrir matéria'}</Action>
    {open && <div className={styles.detailPanel} role="region" aria-label="Detalhes da notícia"><strong>Origem: {label.toLowerCase()} do cenário local</strong><p>Repercussão registrada: {item.mood ? `${item.mood.label} +${item.mood.amount}` : 'sem alteração de moral'}.</p><small>Consulta repetida não reaplica esse efeito.</small></div>}
  </div></article>;
}

function RosterPage() {
  const [searchParams] = useSearchParams();
  const initialId = searchParams.get('player') ?? '';
  const [clubId, setClubId] = useState<ClubId>(initialId.startsWith('corinthians-') ? 'corinthians' : 'palmeiras');
  const [group, setGroup] = useState('professional');
  const [selectedId, setSelectedId] = useState(initialId);
  const players = clubId === 'palmeiras' ? palmeirasPlayers : corinthiansPlayers;
  const loaned = clubId === 'palmeiras' ? palmeirasLoanedOut : corinthiansLoanedOut;
  const visiblePlayers = group === 'professional' ? players : loaned;
  const selected = [...players, ...loaned].find((player) => player.id === selectedId);
  const suspended = getSuspendedPlayers()[0];
  const availabilityText: Record<string, string> = { traveling: 'Relacionado · 25 nov', suspended: 'Suspenso · 25 nov', injured: 'Lesionado · fonte datada', 'not-traveled': 'Não viajou · status não indica saída', 'not-confirmed': 'Registro CBF 2026 · vínculo no corte não confirmado' };
  return <>
    {searchParams.get('view') === 'escalacao' && <div className={styles.focusBanner}><ShieldAlert size={16} /><span>A indisponibilidade de {suspended?.name ?? 'Marlon Freitas'} é um evento demonstrativo do save; a ficha usa o registro e o retrato do atleta real.</span></div>}
    <Card><CardTitle eyebrow="ELENCO RECONCILIADO · 26 NOV 2026" trailing={<Tag tone="green">FONTE POR ATLETA</Tag>}>{clubId === 'palmeiras' ? 'Elenco profissional' : 'Registros do Corinthians'}</CardTitle>
      <Toggle label="Clube" value={clubId} onChange={(value) => { setClubId(value as ClubId); setGroup('professional'); setSelectedId(''); }} options={[{ value: 'palmeiras', label: 'Palmeiras' }, { value: 'corinthians', label: 'Corinthians' }]} />
      <Toggle label="Situação no clube" value={group} onChange={(value) => { setGroup(value); setSelectedId(''); }} options={[{ value: 'professional', label: `${clubId === 'palmeiras' ? 'Profissionais' : 'Registros CBF'} (${players.length})` }, { value: 'loaned-out', label: `Cedido (${loaned.length})` }]} />
      {clubId === 'corinthians' && group === 'professional' && <div className={styles.rosterAudit}><b>24 relacionados</b><span>·</span><b>7 ausências descritas</b><span>·</span><b>8 registros CBF pendentes</b></div>}
      <div className={styles.rosterGrid}>{visiblePlayers.map((player) => <button className={`${styles.rosterCard} ${selectedId === player.id ? styles.rosterSelected : ''}`} key={player.id} onClick={() => setSelectedId(player.id)}>
        <PlayerAvatar player={player} size="medium" /><span><b>{player.name}</b><small>{player.number ? `#${player.number} · ` : ''}{player.position}</small><small>{player.situation === 'loaned-out' ? `Cedido · ${player.loan?.club}` : availabilityText[player.availability]}</small></span><ChevronRight size={14} />
      </button>)}</div>
      {selected && <PlayerDetails player={selected} />}
      {clubId === 'corinthians' && <p className={styles.projectionNote}>A lista CBF de 2026 contém jogadores sem confirmação de vínculo profissional no corte. Eles permanecem identificados como pendentes; ausência em súmula não foi tratada como saída.</p>}
    </Card>
    <Info>Escalação, cartões e disponibilidade por partida continuam demonstrativos; os dados de registro e empréstimo acima vêm das fontes datadas no manifesto.</Info>
  </>;
}

function PlayerDetails({ player }: { player: PlayerRecord }) {
  const availability: Record<string, string> = { traveling: 'Relacionado com o Corinthians em 25/11/2026', suspended: 'Suspenso naquele jogo', injured: 'Lesão reportada na semana', 'not-traveled': 'Não viajou; isso não prova saída', 'not-confirmed': 'Nome no recorte CBF 2026; status individual a confirmar' };
  const portraitLabel = player.portraitStatus === 'verified'
    ? 'Retrato individual verificado e empacotado no projeto.'
    : player.portraitStatus === 'technical-error'
      ? 'A fonte do retrato foi encontrada, mas o corte técnico não passou na revisão; ícone genérico mantido.'
      : 'Retrato individual não revisado no pacote atual; ícone genérico mantido.';
  return <div className={styles.detailPanel} aria-live="polite"><div className={styles.playerDetailTop}><PlayerAvatar player={player} size="large" /><div><span className={styles.eyebrow}>{player.clubId === 'palmeiras' ? 'PALMEIRAS' : 'CORINTHIANS'} · {player.position}</span><strong>{player.name}</strong><small>{player.number ? `Camisa ${player.number}` : 'Número não confirmado'} · {player.situation === 'loaned-out' ? 'emprestado para outro clube' : player.situation === 'loaned-in' ? 'emprestado ao clube' : 'registro profissional / CBF'}</small></div></div><p>{player.situation === 'loaned-out' ? `${player.loan?.club} até ${player.loan?.until}. ${player.loan?.note ?? ''}` : availability[player.availability]}</p><small>{portraitLabel}</small></div>;
}

function MatchPage() {
  const [mode, setMode] = useState<'quick' | 'live' | null>(null);
  return <>
    <Card className={styles.preMatchCard}>
      <div className={styles.preMatchTop}><span className={styles.eyebrow}>BRASILEIRÃO · RODADA 8</span><Tag tone="gold">PRÉ-JOGO · DEMONSTRAÇÃO</Tag></div>
      <div className={styles.preMatchTeams}><div><ClubCrest club={controlledClub} size="large" /><strong>{controlledClub.shortName}</strong><small>MANDANTE</small></div><span className={styles.preMatchVs}>VS</span><div><ClubCrest club={nextOpponent} size="large" /><strong>{nextOpponent.shortName}</strong><small>VISITANTE</small></div></div>
      <div className={styles.preMatchDetails}><span><CalendarDays /> Sáb, 21 mar 2026 · 18:30</span><span><MapPin /> Allianz Parque</span><span><Clock3 /> 3 dias de descanso</span><span><ShieldAlert /> 1 suspensão demonstrativa</span></div>
    </Card>
    <Card className={styles.simModes}><CardTitle eyebrow="ESCOLHA COMO ACOMPANHAR">Modos de simulação</CardTitle><div className={styles.modeGrid}>
      <button className={`${styles.modeCard} ${mode === 'quick' ? styles.modeSelected : ''}`} onClick={() => setMode('quick')} type="button"><span className={styles.modeIcon}><ArrowRight /></span><span><b>Simulação rápida</b><small>Resumo final, placar e destaques em um painel.</small></span><ChevronRight /></button>
      <button className={`${styles.modeCard} ${mode === 'live' ? styles.modeSelected : ''}`} onClick={() => setMode('live')} type="button"><span className={styles.modeIcon}><Clock3 /></span><span><b>Acompanhar minuto a minuto</b><small>Linha do tempo com a sequência dos lances.</small></span><ChevronRight /></button>
    </div>
    {mode && <div className={styles.previewResult} aria-live="polite"><div className={styles.previewBanner}><span className={styles.sparkline}>✦</span><span>PRÉVIA DETERMINÍSTICA · NÃO GRAVA RESULTADO</span><Action onClick={() => setMode(null)}>Fechar</Action></div>{mode === 'quick' ? <div className={styles.quickScore}><span>Palmeiras</span><strong>{scenario.match.deterministicScore}</strong><span>Corinthians</span><p>Resumo rápido: vitória ilustrativa com dois gols e uma alteração no segundo tempo.</p></div> : <div className={styles.timeline}>{matchTimeline.map((event) => <div key={event.minute}><b>{event.minute}</b><span><strong>{event.event}</strong><small>{event.player}</small></span></div>)}</div>}</div>}
    </Card><Info>Os dois modos são prévias determinísticas. Motor, resultado persistente e súmula pertencem às tasks de partida.</Info>
  </>;
}

function StaffPage() {
  const [selected, setSelected] = useState('');
  const staff = [{ id: 'abel', name: 'Abel Ferreira', role: 'Treinador principal', detail: 'Comanda treino, formação e decisões técnicas. Vínculo divulgado até dezembro de 2027; remuneração não divulgada.' }, { id: 'anderson', name: 'Anderson Barros', role: 'Diretor de futebol', detail: 'Responsável pela direção de futebol e recomendações de mercado. Termos financeiros não publicados.' }];
  const item = staff.find((person) => person.id === selected);
  return <Card><CardTitle eyebrow="PALMEIRAS · CORTE 26 NOV 2026" trailing={<Tag tone="green">COMISSÃO VERIFICADA</Tag>}>Comissão e direção</CardTitle>
    {staff.map((person) => <div className={styles.employee} key={person.id}><span className={styles.employeeAvatar}>{person.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><div><strong>{person.name}</strong><small>{person.role}</small><span className={styles.staffMeta}>Função específica do cargo · consulta demonstrativa</span></div><Action onClick={() => setSelected(person.id)} aria-expanded={selected === person.id}>Ver vínculo</Action></div>)}
    {item && <div className={styles.detailPanel} role="region" aria-label={`Vínculo de ${item.name}`}><strong>{item.name} · {item.role}</strong><p>{item.detail}</p><small>Fonte: Palmeiras e notícias datadas registradas no manifesto de T01.</small></div>}
    <Info>Rescisão, negociação e atributos de staff entram nas tasks próprias de funcionários.</Info>
  </Card>;
}

const contractDemo = new Map<string, { salary: number; term: string; penalty: number }>([
  ['palmeiras-marlon-freitas', { salary: 55000000, term: '31 dez 2027', penalty: 3000000000 }],
  ['palmeiras-gustavo-gomez', { salary: 90000000, term: '31 dez 2027', penalty: 10000000000 }],
  ['palmeiras-lucas-evangelista', { salary: 42000000, term: '31 dez 2028', penalty: 2500000000 }],
]);

function ContractsPage() {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('palmeiras-marlon-freitas');
  const players = palmeirasPlayers.filter((player) => player.name.toLowerCase().includes(query.toLowerCase()));
  const selected = palmeirasPlayers.find((player) => player.id === selectedId);
  const terms = selected ? contractDemo.get(selected.id) ?? { salary: 28000000, term: '31 dez 2027', penalty: 1200000000 } : null;
  return <Card><CardTitle eyebrow="VÍNCULOS DO ELENCO">Consulta de contratos</CardTitle>
    <label className={styles.field}>Buscar jogador<input className={styles.textInput} aria-label="Buscar contrato por jogador" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome do atleta" /></label>
    <div className={styles.resultList}>{players.slice(0, 12).map((player) => <button className={styles.resultRow} key={player.id} onClick={() => setSelectedId(player.id)}><PlayerAvatar player={player} size="small" /><span><b>{player.name}</b><small>{player.position} · camisa {player.number}</small></span><ChevronRight size={15} /></button>)}</div>
    {selected && terms && <div className={styles.contractFacts}><div><span>ATLETA</span><strong>{selected.name}</strong></div><div><span>SALÁRIO MENSAL · DEMO</span><strong>{currency(terms.salary)}</strong></div><div><span>VENCIMENTO · DEMO</span><strong>{terms.term}</strong></div><div><span>MULTA · DEMO</span><strong>{compactCurrency(terms.penalty)}</strong></div></div>}
    <div className={styles.contractNotice}><FileSignatureIcon /><span>Salários, prazo e multa acima são exemplos da T01 ligados ao ID selecionado; não são dados contratuais divulgados.</span></div>
    <Info>Renovação, confirmação de condições e dispensa entram em T22, T23 e T37.</Info>
  </Card>;
}

function FileSignatureIcon() { return <span aria-hidden="true">✎</span>; }

function SponsorsPage() {
  const [selected, setSelected] = useState('');
  const partners = [
    { id: 'master', type: 'MASTER', name: 'Patrocinador principal', value: 'R$ 12,5 mi', goal: 'Meta de exposição · bônus demonstrativo de R$ 1,2 mi' },
    { id: 'kit', type: 'PARCEIRO', name: 'Material esportivo', value: 'R$ 6,2 mi', goal: 'Bônus ilustrativo por título' },
    { id: 'health', type: 'PARCEIRO', name: 'Saúde e performance', value: 'R$ 2,4 mi', goal: 'Meta de exposição da marca' },
    { id: 'offer', type: 'OFERTA', name: 'Nova oferta demonstrativa', value: 'R$ 3,1 mi', goal: 'Fixo por temporada · meta de cinco ativações' },
  ];
  const item = partners.find((partner) => partner.id === selected);
  return <Card><CardTitle eyebrow="CONTRATOS COMERCIAIS">Patrocinadores</CardTitle>
    {partners.map((partner) => <button className={styles.sponsorRowButton} key={partner.id} onClick={() => setSelected(partner.id)}><span className={styles.sponsorMark}>{partner.type[0]}</span><span><small>{partner.type}</small><b>{partner.name}</b><i>{partner.id === 'offer' ? 'Oferta para analisar' : 'Contrato demonstrativo'}</i></span><strong>{partner.value}</strong></button>)}
    {item && <div className={styles.detailPanel} role="region" aria-label={`Termos ${item.name}`}><strong>{item.name} · {item.type}</strong><p>Valor fixo: {item.value} por temporada. {item.goal}.</p><small>Termos ilustrativos do cenário T01; nenhuma assinatura é efetivada.</small></div>}
  </Card>;
}

function OtherCompetitionsPage() {
  const [association, setAssociation] = useState('Portugal');
  const table: { league: string; rows: Array<[string, string, string, string]> } = association === 'Portugal'
    ? { league: 'Primeira Liga', rows: [['1', 'Benfica', '26', '62'], ['2', 'Sporting CP', '26', '60'], ['3', 'FC Porto', '26', '57']] }
    : { league: 'LaLiga', rows: [['1', 'Real Madrid', '28', '68'], ['2', 'Barcelona', '28', '64'], ['3', 'Atlético de Madrid', '28', '58']] };
  return <><Card><CardTitle eyebrow="CONSULTA DO MUNDO LOCAL" trailing={<Tag>18 MAR 2026</Tag>}>Outras competições</CardTitle>
    <label className={styles.field}>Associação<select className={styles.textInput} aria-label="Selecionar associação" value={association} onChange={(event) => setAssociation(event.target.value)}><option>Portugal</option><option>Espanha</option></select></label>
    <div className={styles.foreignCompetition}><span className={styles.countryMark}>{association === 'Portugal' ? 'PT' : 'ES'}</span><div><span className={styles.eyebrow}>{association.toUpperCase()} · TABELA DO CENÁRIO</span><h2>{table.league}</h2><p>Temporada 2025/26 · consulta local demonstrativa</p></div></div>
    <div className={styles.tableHead}><span>POS</span><span>CLUBE</span><span>J</span><span>PTS</span></div>{table.rows.map(([pos, name, games, points]) => <div className={styles.foreignRow} key={name}><span>{pos}</span><b><span className={styles.clubMini}>{name.slice(0, 1)}</span>{name}</b><span>{games}</span><strong>{points}</strong></div>)}
    <div className={styles.foreignFoot}><span>CONSULTA SOMENTE LEITURA</span><span>Snapshot fictício T01</span></div>
  </Card><Info>Os números são dados de demonstração, não uma classificação histórica validada. Competições e tabelas do mundo simulado entram em T13, T15, T16 e T40.</Info></>;
}

function DestinationContent({ slug }: { slug: string }) {
  switch (slug) {
    case 'calendario': return <CalendarPage />;
    case 'base': return <AcademyPage />;
    case 'transferencias': return <TransfersPage />;
    case 'financeiro': return <FinancePage />;
    case 'estadio': return <StadiumPage />;
    case 'bilheteria': return <TicketPage />;
    case 'trofeus': return <TrophiesPage />;
    case 'estatisticas': return <StatisticsPage />;
    case 'redes-sociais': return <NewsPage />;
    case 'elenco': return <RosterPage />;
    case 'partida': return <MatchPage />;
    case 'funcionarios': return <StaffPage />;
    case 'contratos': return <ContractsPage />;
    case 'patrocinadores': return <SponsorsPage />;
    case 'outras-competicoes': return <OtherCompetitionsPage />;
    default: return <Card><CardTitle>Esta rota não está no menu do clube</CardTitle><Link to="/" className={styles.backHome}>Voltar para Hoje no clube <ArrowRight size={15} /></Link></Card>;
  }
}

export function DestinationPage() {
  const { slug = '' } = useParams();
  const destination = getDestination(slug);
  if (!destination) return <div className={styles.page}><DestinationContent slug="" /></div>;
  return <div className={styles.page}>
    <PageHeading title={destination.title} kicker={destination.eyebrow} description={slug === 'partida' ? `A partida contra ${nextOpponent.shortName} está no centro do dia.` : destination.description} />
    <div className={`${styles.content} ${slug === 'partida' ? styles.contentWide : ''}`}><DestinationContent slug={slug} /></div>
  </div>;
}

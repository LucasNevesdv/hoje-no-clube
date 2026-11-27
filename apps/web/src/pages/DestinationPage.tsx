import { useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, BadgeDollarSign, Banknote,
  CalendarDays, Check, ChevronRight, CircleHelp, Clock3, Coins, FileSignature,
  HeartPulse, MapPin, Megaphone, ShieldAlert, Star, Ticket, Trophy, UsersRound, Wallet,
} from 'lucide-react';
import { controlledClub, matchTimeline, nextOpponent, scenario, type CalendarItem, type DemoPlayer, type NewsItem } from '../data/scenario';
import { getCalendarItems, getDestination, getSuspendedPlayers, getWeeklyNews } from '../domain/queries';
import { ClubCrest } from '../components/ClubCrest';
import { PlayerAvatar } from '../components/PlayerAvatar';
import styles from './DestinationPage.module.css';

function PageHeading({ title, kicker, description }: { title: string; kicker: string; description: string }) {
  return (
    <header className={styles.heading}>
      <Link to="/" className={styles.backLink}><ArrowLeft size={14} /> Hoje no clube <span>· 18 mar 2026</span></Link>
      <div className={styles.headingKicker}>{kicker} <i /> CENÁRIO DEMONSTRATIVO</div>
      <h1>{title}<span>.</span></h1>
      <p>{description}</p>
    </header>
  );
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

function Stat({ label, value, detail, icon }: { label: string; value: string; detail: string; icon: ReactNode }) {
  return <div className={styles.stat}><span>{icon}{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}

function CalendarPage() {
  const items = getCalendarItems();
  return (
    <>
      <Card className={styles.calendarCard}>
        <CardTitle eyebrow="MARÇO — ABRIL 2026" trailing={<Tag tone="green">TEMPORADA ANUAL</Tag>}>Agenda do Palmeiras</CardTitle>
        <div className={styles.calendarLegend}><span><i className={styles.greenDot} /> Jogo do clube</span><span><i className={styles.goldDot} /> Fase aguardando definição</span><span><i className={styles.grayDot} /> Marco informativo</span></div>
        <div className={styles.calendarList}>
          {items.map((item) => <CalendarRow key={item.id} item={item} />)}
        </div>
      </Card>
      <div className={styles.infoStrip}><CircleHelp size={17} /><p>As fases futuras continuam visíveis. Um marco sem adversário ainda não é um compromisso de jogo. A final paulista permanece no calendário como informação porque o clube já foi eliminado.</p></div>
    </>
  );
}

function CalendarRow({ item }: { item: CalendarItem }) {
  const row = (
    <>
      <span className={`${styles.calendarMarker} ${item.state === 'confirmed' ? styles.markerGreen : item.state === 'awaiting-opponent' ? styles.markerGold : styles.markerGray}`} />
      <span className={styles.calendarDate}><b>{item.date.split(' ')[1]?.replace(',', '')}</b><small>{item.date.split(' ')[0]} · {item.date.includes('abr') ? 'ABR' : 'MAR'}</small></span>
      <span className={styles.calendarEvent}>
        <small>{item.competition.toUpperCase()}</small>
        <strong>{item.stage}</strong>
        <span>{item.opponent ?? item.venue}</span>
      </span>
      <span className={styles.calendarStatus}>
        {item.state === 'confirmed' && <Tag tone="green">CONFIRMADO</Tag>}
        {item.state === 'awaiting-opponent' && <Tag tone="gold">ADVERSÁRIO A DEFINIR</Tag>}
        {item.state === 'eliminated' && <Tag>CLUBE ELIMINADO</Tag>}
      </span>
      {item.opensMatch ? <Link to="/partida" aria-label="Abrir pré-jogo Palmeiras contra Corinthians"><ChevronRight size={17} /></Link> : <span className={styles.infoOnly} aria-label="Marco informativo, sem partida"><CircleHelp size={16} /></span>}
    </>
  );
  return <div className={`${styles.calendarRow} ${item.state === 'eliminated' ? styles.calendarMuted : ''}`}>{row}</div>;
}

function AcademyPage() {
  return (
    <>
      <div className={styles.featureGrid}>
        <Card>
          <CardTitle eyebrow="OBSERVAÇÃO REGIONAL" trailing={<Tag tone="green">2 RELATÓRIOS</Tag>}>Comissão de captação</CardTitle>
          <div className={styles.staffCard}><div className={styles.staffInitials}>LC</div><div><strong>Luiz Carlos</strong><span>Coordenador de captação · Sudeste</span></div><div className={styles.stars}><Star /><b>4,2</b></div></div>
          <div className={styles.reportRow}><span>SUB-17 · meia ofensivo</span><b>Potencial alto</b><span>Relatório · 15 mar</span></div>
          <div className={styles.reportRow}><span>SUB-15 · zagueiro</span><b>Em observação</b><span>Visita · 19 mar</span></div>
        </Card>
        <Card>
          <CardTitle eyebrow="ELENCO SUB-20" trailing={<Tag>JUNIORES</Tag>}>Acompanhar de perto</CardTitle>
          <div className={styles.juniorRow}><PlayerAvatar player={{ name: 'Pedro Leme' }} /><span><strong>Pedro Leme</strong><small>MAT · 17 anos · treino com o profissional</small></span><b>68 <small>OVR</small></b></div>
          <div className={styles.juniorRow}><PlayerAvatar player={{ name: 'Vitor Hugo' }} /><span><strong>Vitor Hugo</strong><small>ZG · 18 anos · titular Sub-20</small></span><b>65 <small>OVR</small></b></div>
          <Link to="/elenco" className={styles.cardAction}>Ver grupo de juniores <ArrowRight size={14} /></Link>
        </Card>
      </div>
      <div className={styles.infoStrip}><UsersRound size={17} /><p>Esta vista demonstra a turma anual de captação e a lista de juniores acompanhados. Promoção e contratação ainda não alteram o cenário da carreira.</p></div>
    </>
  );
}

function TransfersPage() {
  const watched = scenario.players.find((player) => player.id === 'rafael-dias');
  return (
    <>
      <Card className={styles.operationCard}>
        <div className={styles.operationTop}><span className={styles.eyebrow}>OPERAÇÃO EM ANDAMENTO</span><Tag tone="gold">RESPOSTA ATÉ HOJE · 23:59</Tag></div>
        <div className={styles.transferTarget}><PlayerAvatar player={watched ?? { name: 'Atleta observado' }} size="large" /><div><small>ALVO ACOMPANHADO</small><h2>Raphinha</h2><p>PD · perfil ofensivo · jogador real</p></div><div className={styles.marketStatus}><span>SONDAGEM</span><b>Sem oferta formal</b></div></div>
        <div className={styles.transferFacts}><div><span>PROPOSTA RECEBIDA</span><strong>R$ 8,4 mi</strong><small>Lucas Esteves · clube interessado</small></div><div><span>SITUAÇÃO</span><strong className={styles.goldText}>Análise pendente</strong><small>Vence hoje, 23:59</small></div><div><span>IMPACTO NO ELENCO</span><strong>Reposição necessária</strong><small>LE · rotação</small></div></div>
      </Card>
      <div className={styles.infoStrip}><BadgeDollarSign size={17} /><p>Os valores e os nomes desta negociação são demonstração. Nenhuma proposta foi enviada ou confirmada.</p></div>
    </>
  );
}

function FinancePage() {
  return (
    <>
      <div className={styles.statGrid}>
        <Stat label="CAIXA ATUAL" value="R$ 24,8 mi" detail="disponível para operações" icon={<Wallet />} />
        <Stat label="RECEITAS DO MÊS" value="R$ 18,2 mi" detail="bilheteria, TV e patrocínio" icon={<ArrowUpRight />} />
        <Stat label="DESPESAS DO MÊS" value="R$ 16,6 mi" detail="folha, operação e parcelas" icon={<ArrowDownRight />} />
        <Stat label="PROJEÇÃO ANUAL" value="+ R$ 6,1 mi" detail="resultado estimado ao fim da época" icon={<Coins />} />
      </div>
      <Card><CardTitle eyebrow="MARÇO DE 2026" trailing={<Tag tone="green">SALDO POSITIVO</Tag>}>Movimento resumido</CardTitle><div className={styles.ledgerRow}><span><span className={styles.ledgerIcon}><Banknote /></span><span><b>Cota de transmissão</b><small>Receita · 10 mar</small></span></span><strong className={styles.positive}>+ R$ 12,0 mi</strong></div><div className={styles.ledgerRow}><span><span className={styles.ledgerIcon}><UsersRound /></span><span><b>Folha do elenco</b><small>Despesa · 15 mar</small></span></span><strong>− R$ 9,7 mi</strong></div><div className={styles.ledgerRow}><span><span className={styles.ledgerIcon}><Ticket /></span><span><b>Bilheteria · rodada 7</b><small>Receita · 16 mar</small></span></span><strong className={styles.positive}>+ R$ 3,1 mi</strong></div><div className={styles.balanceLine}><span>Resultado do período</span><b>+ R$ 1,6 mi</b></div></Card>
    </>
  );
}

function StadiumPage() {
  return (
    <>
      <Card className={styles.stadiumHero}><div className={styles.stadiumImage}><span>ALLIANZ<br />PARQUE</span><span className={styles.stadiumCapacity}>CAPACIDADE<br /><b>43.713</b></span></div><div className={styles.stadiumInfo}><span className={styles.eyebrow}>CASA DO PALMEIRAS</span><h2>Allianz Parque</h2><p><MapPin size={14} /> Água Branca · São Paulo, SP</p><div className={styles.stadiumStats}><div><span>OCUPAÇÃO MÉDIA</span><b>91%</b></div><div><span>PRÓXIMO JOGO</span><b>21 mar</b></div></div></div></Card>
      <Card className={styles.building}><CardTitle eyebrow="INFRAESTRUTURA" trailing={<Tag tone="gold">EM ESTUDO</Tag>}>Ampliação de setor</CardTitle><p>Plano preliminar para ampliar a área coberta e melhorar os acessos do setor norte.</p><div className={styles.progressTrack}><i /></div><div className={styles.buildingFoot}><span>Projeto e orçamento · estimativa de 11 meses</span><b>12%</b></div></Card>
    </>
  );
}

function TicketPage() {
  return (
    <>
      <Card><CardTitle eyebrow="INGRESSOS DE MANDANTE" trailing={<Tag tone="green">CONFIGURAÇÃO ATIVA</Tag>}>Preço por competição</CardTitle><div className={styles.priceRow}><span><Ticket /><span><b>Campeonato Brasileiro</b><small>Setor visitante liberado</small></span></span><strong>R$ 110</strong></div><div className={styles.priceRow}><span><Ticket /><span><b>Copa do Brasil</b><small>Preço configurado para a temporada</small></span></span><strong>R$ 95</strong></div><div className={styles.priceRow}><span><Ticket /><span><b>Campeonato Paulista</b><small>Clube eliminado nesta edição</small></span></span><strong>R$ 80</strong></div></Card>
      <Card className={styles.finalRule}><span className={styles.finalIcon}><CalendarDays /></span><div><span className={styles.eyebrow}>REGRA DE FINAL</span><h2>Preço específico no pré-jogo</h2><p>Em cada final em que o clube for mandante e administrar a bilheteria, o preço daquela partida pode ser definido antes da simulação.</p></div></Card>
    </>
  );
}

function TrophiesPage() {
  return (
    <div className={styles.featureGrid}>
      <Card><CardTitle eyebrow="ACERVO DO CLUBE" trailing={<Tag>HISTÓRICO</Tag>}>Sociedade Esportiva Palmeiras</CardTitle><div className={styles.trophyBig}><Trophy size={34} /><strong>26</strong><small>conquistas nacionais e internacionais</small></div><div className={styles.trophyRows}><span>Libertadores <b>3</b></span><span>Campeonato Brasileiro <b>12</b></span><span>Copa do Brasil <b>4</b></span></div></Card>
      <Card><CardTitle eyebrow="CARREIRA DO DIRIGENTE" trailing={<Tag tone="green">EM ANDAMENTO</Tag>}>Lucas Marcelino Neves</CardTitle><div className={styles.personalRecord}><span className={styles.personalMedal}>L</span><div><b>Palmeiras · 2026</b><small>Temporada atual · sem título definido</small></div></div><div className={styles.personalRecord}><span className={`${styles.personalMedal} ${styles.mutedMedal}`}>—</span><div><b>Histórico pessoal</b><small>Conquistas se acumulam ao longo da carreira</small></div></div></Card>
    </div>
  );
}

function StatisticsPage() {
  return (
    <>
      <Card><CardTitle eyebrow="TEMPORADA 2026 · TODAS AS COMPETIÇÕES" trailing={<Tag tone="green">8 JOGOS</Tag>}>Números do clube</CardTitle><div className={styles.statGrid}><Stat label="VITÓRIAS" value="6" detail="1 empate · 1 derrota" icon={<Check />} /><Stat label="GOLS MARCADOS" value="17" detail="média de 2,1 por jogo" icon={<ArrowUpRight />} /><Stat label="GOLS SOFRIDOS" value="6" detail="3 jogos sem sofrer gol" icon={<ShieldAlert />} /><Stat label="POSSE MÉDIA" value="58%" detail="últimos 8 jogos" icon={<Clock3 />} /></div></Card>
      <Card><CardTitle eyebrow="DESTAQUES INDIVIDUAIS" trailing={<Tag>ELENCO</Tag>}>Atletas na temporada</CardTitle><div className={styles.tableHead}><span>JOGADOR</span><span>MIN</span><span>GOLS</span><span>AST</span><span>NOTA</span></div><PlayerStat name="Raphael Veiga" pos="MAT" mins="624’" goals="5" assists="3" rating="8,1" /><PlayerStat name="Caio Nascimento" pos="VOL" mins="588’" goals="1" assists="2" rating="7,4" /><PlayerStat name="Luan Garcia" pos="ZG" mins="702’" goals="1" assists="0" rating="7,3" /></Card>
    </>
  );
}

function PlayerStat({ name, pos, mins, goals, assists, rating }: { name: string; pos: string; mins: string; goals: string; assists: string; rating: string }) {
  return <Link to="/elenco" className={styles.playerStat}><span><b>{name}</b><small>{pos} · abrir no elenco</small></span><span>{mins}</span><span>{goals}</span><span>{assists}</span><strong>{rating}</strong></Link>;
}

function NewsPage() {
  const news = getWeeklyNews();
  return (
    <Card className={styles.feedCard}>
      <CardTitle eyebrow="16 — 22 MARÇO 2026" trailing={<Tag tone="green">3 NOTAS</Tag>}>Jornal da semana</CardTitle>
      <div className={styles.feedList}>{news.map((item) => <NewsCard key={item.id} item={item} />)}</div>
      <div className={styles.infoStripInner}><Megaphone size={16} /><span>As notas consultam eventos confirmados do cenário. Nesta demonstração, ler não altera a moral novamente.</span></div>
    </Card>
  );
}

function NewsCard({ item }: { item: NewsItem }) {
  const label = item.source === 'partida' ? 'PARTIDA' : item.source === 'jogador' ? 'JOGADOR' : 'COLETIVA';
  return <article className={styles.feedItem}><div className={styles.feedRail}><span /><i /></div><div className={styles.feedBody}><div className={styles.feedMeta}><Tag tone={item.source === 'coletiva' ? 'gold' : 'neutral'}>{label}</Tag><time>{item.time}</time></div><h3>{item.title}</h3><p>{item.excerpt}</p><div className={styles.feedSubject}>{item.source === 'jogador' && <PlayerAvatar player={{ name: item.subject }} size="small" />}<span>{item.subject}</span>{item.mood && <span className={styles.moodPill}><HeartPulse size={12} /> {item.mood.label} +{item.mood.amount}</span>}</div></div></article>;
}

function RosterPage() {
  const suspended = getSuspendedPlayers();
  const [searchParams] = useSearchParams();
  const focused = searchParams.get('view') === 'escalacao';
  const startingLineup: DemoPlayer[] = [
    { id: 'mateus-silva', name: 'Mateus Silva', position: 'GOL', number: 1, status: 'titular', provenance: 'generated-demo' },
    { id: 'luan-garcia', name: 'Luan Garcia', position: 'ZG', number: 4, status: 'titular', provenance: 'generated-demo' },
    ...suspended,
    { id: 'raphael-veiga', name: 'Raphael Veiga', position: 'MAT', number: 23, status: 'titular', provenance: 'generated-demo' },
    { id: 'dudu-santos', name: 'Dudu Santos', position: 'PE', number: 7, status: 'reserva', provenance: 'generated-demo' },
  ];
  return (
    <>
      {focused && <div className={styles.focusBanner}><ShieldAlert size={16} /><span>O aviso abriu a vista de escalação. Caio está suspenso por acúmulo de três cartões amarelos e não pode ser selecionado para o próximo jogo.</span></div>}
      <Card><CardTitle eyebrow="FORMAÇÃO 4-2-3-1 · JOGO DE 21 MAR" trailing={<Tag tone="gold">1 INDISPONÍVEL</Tag>}>Escalação provável</CardTitle><div className={styles.pitch}><span className={styles.pitchLine} /><div className={styles.pitchFront}><PitchPlayer name="Dudu Santos" pos="PE" /><PitchPlayer name="Raphael Veiga" pos="MAT" /><PitchPlayer name="Estevão Lima" pos="PD" /></div><div className={styles.pitchMid}><PitchPlayer name="Caio Nascimento" pos="VOL" suspended /><PitchPlayer name="André Farias" pos="VOL" /></div><div className={styles.pitchBack}><PitchPlayer name="Vitor Gomes" pos="LE" /><PitchPlayer name="Luan Garcia" pos="ZG" /><PitchPlayer name="Murilo Alves" pos="ZG" /><PitchPlayer name="Marcos Rocha" pos="LD" /></div><div className={styles.pitchKeeper}><PitchPlayer name="Mateus Silva" pos="GOL" /></div><span className={styles.pitchBadge}>4 — 2 — 3 — 1</span></div>
        <div className={styles.rosterList}>{startingLineup.map((player) => <RosterPlayer key={player.id} player={player} />)}</div>
      </Card>
      <div className={styles.infoStrip}><UsersRound size={17} /><p>Esta escalação é ilustrativa. O titular suspenso aparece indisponível; consultar ou voltar à central mantém a data em 18 de março.</p></div>
    </>
  );
}

function PitchPlayer({ name, pos, suspended = false }: { name: string; pos: string; suspended?: boolean }) {
  return <span className={`${styles.pitchPlayer} ${suspended ? styles.pitchUnavailable : ''}`}><b>{pos}</b><small>{name.split(' ')[0]}</small>{suspended && <i>!</i>}</span>;
}

function RosterPlayer({ player }: { player: DemoPlayer }) {
  const isSuspended = player.id === 'caio-nascimento';
  return <div className={styles.rosterPlayer}><PlayerAvatar player={player} /><span><b>{player.name}</b><small>{player.position} · {player.status === 'titular' ? 'titular' : player.status}</small></span>{isSuspended ? <Tag tone="red">3º AMARELO · SUSPENSO</Tag> : <Tag tone="green">DISPONÍVEL</Tag>}</div>;
}

function MatchPage() {
  const [mode, setMode] = useState<'quick' | 'live' | null>(null);
  return (
    <>
      <Card className={styles.preMatchCard}>
        <div className={styles.preMatchTop}><span className={styles.eyebrow}>BRASILEIRÃO · RODADA 8</span><Tag tone="gold">PRÉ-JOGO · DEMONSTRAÇÃO</Tag></div>
        <div className={styles.preMatchTeams}><div><ClubCrest club={controlledClub} size="large" /><strong>{controlledClub.shortName}</strong><small>MANDANTE</small></div><span className={styles.preMatchVs}>VS</span><div><ClubCrest club={nextOpponent} size="large" /><strong>{nextOpponent.shortName}</strong><small>VISITANTE</small></div></div>
        <div className={styles.preMatchDetails}><span><CalendarDays /> Sáb, 21 mar 2026 · 18:30</span><span><MapPin /> Allianz Parque</span><span><Clock3 /> Palmeiras · 3 dias de descanso</span><span><ShieldAlert /> 1 titular suspenso</span></div>
      </Card>
      <Card className={styles.simModes}><CardTitle eyebrow="ESCOLHA COMO ACOMPANHAR">Modos de simulação</CardTitle><div className={styles.modeGrid}><button className={`${styles.modeCard} ${mode === 'quick' ? styles.modeSelected : ''}`} onClick={() => setMode('quick')} type="button"><span className={styles.modeIcon}><ArrowRight /></span><span><b>Simulação rápida</b><small>Veja o resultado e os principais lances após a partida.</small></span><ChevronRight /></button><button className={`${styles.modeCard} ${mode === 'live' ? styles.modeSelected : ''}`} onClick={() => setMode('live')} type="button"><span className={styles.modeIcon}><Clock3 /></span><span><b>Acompanhar minuto a minuto</b><small>Leia a linha do tempo e acompanhe os acontecimentos.</small></span><ChevronRight /></button></div>
        {mode && <div className={styles.previewResult} aria-live="polite"><div className={styles.previewBanner}><SparklineIcon /><span>PRÉVIA DETERMINÍSTICA · NÃO GRAVA RESULTADO</span><button type="button" onClick={() => setMode(null)}>Fechar</button></div>{mode === 'quick' ? <div className={styles.quickScore}><span>Palmeiras</span><strong>{scenario.match.deterministicScore}</strong><span>Corinthians</span><p>Prévia ilustrativa da simulação rápida.</p></div> : <div className={styles.timeline}>{matchTimeline.map((event) => <div key={event.minute}><b>{event.minute}</b><span><strong>{event.event}</strong><small>{event.player}</small></span></div>)}</div>}</div>}
      </Card>
      <div className={styles.infoStrip}><CircleHelp size={17} /><p>Os modos exibem uma prévia local determinística. A simulação oficial, a súmula e a gravação do resultado pertencem às próximas tasks de partida e salvamento.</p></div>
    </>
  );
}

function SparklineIcon() { return <span className={styles.sparkline}>✦</span>; }

function StaffPage() {
  return <Card><CardTitle eyebrow="QUADRO PROFISSIONAL" trailing={<Tag tone="green">VÍNCULOS ATIVOS</Tag>}>Comissão e direção</CardTitle><div className={styles.employee}><span className={styles.employeeAvatar}>AB</span><div><strong>Abel Ferreira</strong><small>Treinador · estilo equilibrado</small><span className={styles.staffMeta}>Contrato até dez/2026 · R$ 1,2 mi/mês</span></div><span className={styles.quality}><b>86</b><small>TÉCNICO</small></span></div><div className={styles.employee}><span className={`${styles.employeeAvatar} ${styles.altAvatar}`}>AS</span><div><strong>Anderson Barros</strong><small>Diretor de futebol · 4 estrelas em contatos</small><span className={styles.staffMeta}>Contrato até dez/2026 · R$ 180 mil/mês</span></div><span className={styles.quality}><b>★★★★<i>★</i></b><small>CONTATOS</small></span></div><div className={styles.staffRecommendation}><span><Megaphone size={15} /> RECOMENDAÇÃO DA COMISSÃO</span><p>Manter a linha defensiva compacta e observar o desgaste dos laterais.</p></div></Card>;
}

function ContractsPage() {
  return <Card><CardTitle eyebrow="VÍNCULOS DO ELENCO" trailing={<Tag tone="gold">1 VENCE EM 2026</Tag>}>Contrato em destaque</CardTitle><div className={styles.contractHero}><PlayerAvatar player={{ name: 'Raphael Veiga' }} size="large" /><div><span className={styles.eyebrow}>MEIA · CAMISA 23</span><h2>Raphael Veiga</h2><p>Vínculo profissional · titular</p></div><Tag tone="green">ATIVO</Tag></div><div className={styles.contractFacts}><div><span>SALÁRIO MENSAL</span><strong>R$ 1.080.000</strong></div><div><span>VENCIMENTO</span><strong>31 dez 2027</strong></div><div><span>MULTA RESCISÓRIA</span><strong>R$ 80 mi</strong></div><div><span>BÔNUS REGISTRADOS</span><strong>R$ 150 mil</strong></div></div><div className={styles.contractNotice}><FileSignature size={16} /><span>Condições e valores deste contrato são exemplos da T01. Renovação e dispensa ainda não estão habilitadas.</span></div></Card>;
}

function SponsorsPage() {
  return <><Card><CardTitle eyebrow="CONTRATOS COMERCIAIS" trailing={<Tag tone="green">3 ATIVOS</Tag>}>Patrocinadores do clube</CardTitle><SponsorRow type="MASTER" name="Patrocinador principal" value="R$ 12,5 mi" detail="por temporada · meta de exposição" accent /><SponsorRow type="PARCEIRO" name="Parceiro de material esportivo" value="R$ 6,2 mi" detail="por temporada · bônus por título" /><SponsorRow type="PARCEIRO" name="Parceiro de saúde" value="R$ 2,4 mi" detail="por temporada · contrato ativo" /></Card><Card className={styles.offerCard}><div><span className={styles.eyebrow}>JANELA DE RENOVAÇÃO</span><strong>Uma nova oferta pode ser comparada</strong><small>Compare valor fixo, metas e bônus antes de fechar.</small></div><Tag tone="gold">SEM PROPOSTAS</Tag></Card></>;
}

function SponsorRow({ type, name, value, detail, accent = false }: { type: string; name: string; value: string; detail: string; accent?: boolean }) {
  return <div className={styles.sponsorRow}><span className={`${styles.sponsorMark} ${accent ? styles.sponsorMaster : ''}`}>{accent ? 'P' : type.slice(0,1)}</span><span><small>{type}</small><b>{name}</b><i>{detail}</i></span><strong>{value}</strong></div>;
}

function OtherCompetitionsPage() {
  const [competition, setCompetition] = useState<'Portugal' | 'Espanha'>('Portugal');
  const standings: Array<[string, string, string, string]> = competition === 'Portugal'
    ? [['1','Benfica','26','62'],['2','Sporting CP','26','60'],['3','FC Porto','26','57']]
    : [['1','Real Madrid','28','68'],['2','Barcelona','28','64'],['3','Atlético de Madrid','28','58']];
  return <><Card><CardTitle eyebrow="CONSULTA DO MUNDO SIMULADO" trailing={<Tag>18 MAR 2026</Tag>}>Uma janela para outras ligas</CardTitle><div className={styles.competitionTabs} role="tablist" aria-label="Associação"><button role="tab" aria-selected={competition === 'Portugal'} onClick={() => setCompetition('Portugal')}>Portugal</button><button role="tab" aria-selected={competition === 'Espanha'} onClick={() => setCompetition('Espanha')}>Espanha</button></div><div className={styles.foreignCompetition}><span className={styles.countryMark}>{competition === 'Portugal' ? 'PT' : 'ES'}</span><div><span className={styles.eyebrow}>{competition === 'Portugal' ? 'PORTUGAL · LIGA PORTUGAL' : 'ESPANHA · LALIGA EA SPORTS'}</span><h2>{competition === 'Portugal' ? 'Primeira Liga' : 'LaLiga'}</h2><p>Temporada 2025/26 · tabela na data do cenário</p></div></div><div className={styles.tableHead}><span>POS</span><span>CLUBE</span><span>J</span><span>PTS</span></div>{standings.map(([pos,name,games,points]) => <div className={styles.foreignRow} key={name}><span>{pos}</span><b><span className={styles.clubMini}>{name.slice(0,1)}</span>{name}</b><span>{games}</span><strong>{points}</strong></div>)}<div className={styles.foreignFoot}><span>CONSULTA DE SOMENTE LEITURA</span><span>Dados demonstrativos · sem atualização externa</span></div></Card><div className={styles.infoStrip}><CircleHelp size={17} /><p>Esta consulta representa outra associação e não altera o calendário do Palmeiras. Tabelas e pontuações são ilustrativas.</p></div></>;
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
    default: return <NotFoundPage />;
  }
}

function NotFoundPage() {
  return <Card><CardTitle>Esta rota não está no menu do clube</CardTitle><p className={styles.notFound}>Use os destinos disponíveis para continuar consultando o cenário.</p><Link to="/" className={styles.backHome}>Voltar para Hoje no clube <ArrowRight size={15} /></Link></Card>;
}

export function DestinationPage() {
  const { slug = '' } = useParams();
  const destination = getDestination(slug);
  if (!destination) return <NotFoundPage />;
  return <div className={styles.page}>
    <PageHeading title={destination.title} kicker={destination.eyebrow} description={slug === 'partida' ? `A partida contra ${nextOpponent.shortName} já está no centro do dia.` : destination.description} />
    <div className={`${styles.content} ${slug === 'partida' ? styles.contentWide : ''}`}>
      <DestinationContent slug={slug} />
    </div>
  </div>;
}

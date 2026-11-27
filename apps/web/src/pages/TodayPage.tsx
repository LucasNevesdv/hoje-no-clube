import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronRight,
  Clock3, HeartPulse, Megaphone, ShieldAlert,
} from 'lucide-react';
import { controlledClub, nextOpponent, scenario } from '../data/scenario';
import { getNotices, getWeeklyNews } from '../domain/queries';
import { ClubCrest } from '../components/ClubCrest';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { useSession } from '../state/SessionProvider';
import styles from './TodayPage.module.css';

type ReadState = 'loading' | 'ready' | 'error';

function LoadingState() {
  return (
    <section className={styles.loading} aria-label="Carregando dados do clube" aria-live="polite">
      <div className={styles.spinner} />
      <span>Carregando o cenário da carreira…</span>
    </section>
  );
}

function ReadError({ retry }: { retry: () => void }) {
  return (
    <section className={styles.readError} role="alert">
      <ShieldAlert size={22} />
      <div><strong>Não foi possível ler o cenário</strong><p>Os dados locais não foram alterados. Tente carregar esta tela novamente.</p></div>
      <button type="button" onClick={retry}>Tentar de novo</button>
    </section>
  );
}

function MatchCard() {
  return (
    <section className={styles.matchCard} aria-labelledby="next-match-title">
      <div className={styles.matchTopline}>
        <span className={styles.matchKicker}><span /> PRÓXIMO COMPROMISSO</span>
        <span className={styles.roundLabel}>RODADA 08 <i /> BRASILEIRÃO</span>
      </div>
      <div className={styles.matchTeams}>
        <div className={styles.team}>
          <ClubCrest club={controlledClub} size="large" />
          <strong>{controlledClub.shortName}</strong>
          <span>MANDANTE</span>
        </div>
        <div className={styles.matchVs}>
          <span>VS</span>
          <i />
          <small>SÁB · 18:30</small>
        </div>
        <div className={styles.team}>
          <ClubCrest club={nextOpponent} size="large" />
          <strong>{nextOpponent.shortName}</strong>
          <span>VISITANTE</span>
        </div>
      </div>
      <div className={styles.matchMeta}>
        <span><CalendarDays size={14} /> 21 MAR 2026</span>
        <span><span className={styles.stadiumIcon}>⌂</span> Allianz Parque</span>
        <span><Clock3 size={14} /> {scenario.match.restDays} dias de descanso</span>
      </div>
      <Link id="next-match-title" className={styles.matchButton} to="/partida">
        Próxima partida · {nextOpponent.shortName}<ArrowRight size={17} />
      </Link>
      <span className={styles.demoWatermark}>CENÁRIO DEMONSTRATIVO</span>
    </section>
  );
}

function DecisionPanel({ empty }: { empty: boolean }) {
  const notices = getNotices(!empty);
  return (
    <section className={styles.card} aria-labelledby="decisions-title">
      <div className={styles.sectionHeading}>
        <div><span className={styles.eyebrow}>PARA HOJE</span><h2 id="decisions-title">Decisões do dia</h2></div>
        <span className={styles.alertCount}>{empty ? '0' : notices.length.toString().padStart(2, '0')}</span>
      </div>
      {empty ? (
        <div className={styles.noAlerts}><span className={styles.checkCircle}><Check size={16} /></span><div><strong>Nenhum alerta urgente</strong><p>O clube está em dia. Você pode consultar o calendário ou seguir para a preparação.</p></div></div>
      ) : (
        <div className={styles.noticeList}>
          {notices.map((notice) => (
            <Link className={styles.notice} key={notice.id} to={notice.to}>
              <span className={`${styles.noticeIcon} ${notice.kind === 'suspension' ? styles.redIcon : styles.goldIcon}`}>
                {notice.kind === 'suspension' ? <ShieldAlert size={17} /> : <Clock3 size={17} />}
              </span>
              <span className={styles.noticeCopy}><strong>{notice.title}</strong><small>{notice.detail}</small></span>
              <ChevronRight size={16} />
            </Link>
          ))}
        </div>
      )}
      <div className={styles.dayFooter}><span>Dia esportivo preservado</span><span>18 MAR · 2026</span></div>
    </section>
  );
}

function CalendarPeek() {
  return (
    <section className={`${styles.card} ${styles.calendarPeek}`}>
      <div className={styles.sectionHeading}>
        <div><span className={styles.eyebrow}>PRÓXIMOS DIAS</span><h2>Agenda rápida</h2></div>
        <Link className={styles.inlineLink} to="/calendario" aria-label="Abrir calendário completo"><ArrowRight size={17} /></Link>
      </div>
      <Link to="/partida" className={styles.agendaRow}>
        <span className={styles.agendaDate}><b>21</b><small>MAR</small></span>
        <span className={styles.agendaCopy}><strong>Palmeiras × Corinthians</strong><small>Brasileirão · Allianz Parque</small></span>
        <span className={styles.agendaState}>18:30</span>
      </Link>
      <Link to="/calendario" className={styles.agendaRow}>
        <span className={styles.agendaDate}><b>29</b><small>MAR</small></span>
        <span className={styles.agendaCopy}><strong>Final do Paulista</strong><small>Marco de fase · clube eliminado</small></span>
        <span className={styles.eliminatedTag}>INFO</span>
      </Link>
    </section>
  );
}

function NewsPeek() {
  const news = getWeeklyNews();
  const first = news[0];
  if (!first) return null;
  return (
    <section className={styles.newsCard}>
      <div className={styles.newsHeader}>
        <div><span className={styles.eyebrow}>O CLUBE NA SEMANA</span><h2>Termômetro do vestiário</h2></div>
        <Link className={styles.inlineLink} to="/redes-sociais" aria-label="Ler jornal semanal"><ArrowRight size={17} /></Link>
      </div>
      <div className={styles.newsFeature}>
        <span className={styles.newsTag}><Megaphone size={12} /> {first.source === 'partida' ? 'DEPOIS DO JOGO' : 'JORNAL DA SEMANA'}</span>
        <h3>{first.title}</h3>
        <p>{first.excerpt}</p>
        {first.mood && <span className={styles.moodUp}><ArrowUpRight size={14} /> {first.mood.label} +{first.mood.amount}</span>}
      </div>
      <div className={styles.newsBottom}>
        <span><span className={styles.liveDot} /> 3 notas novas nesta semana</span>
        <Link to="/redes-sociais">Abrir redes sociais <ChevronRight size={14} /></Link>
      </div>
    </section>
  );
}

function Snapshot() {
  const { cashCents } = useSession();
  const cash = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(cashCents / 100);
  return (
    <section className={styles.snapshot} aria-label="Resumo da temporada">
      <div className={styles.snapshotHeading}><span className={styles.eyebrow}>RETRATO DA TEMPORADA</span><span>BRASILEIRÃO · RODADA 8</span></div>
      <div className={styles.snapshotGrid}>
        <div><span>POSIÇÃO</span><strong className={styles.bigNumber}>2<span>º</span></strong><small>na tabela</small></div>
        <div><span>FORMA</span><strong className={styles.formDots}><i>V</i><i>V</i><i>E</i><i>V</i><i>D</i></strong><small>últimos 5 jogos</small></div>
        <div><span>CAIXA DISPONÍVEL</span><strong className={styles.money}>{cash}</strong><small>saldo disponível na sessão</small><Link className={styles.cashShortcut} to="/financeiro?panel=emprestimos">Empréstimos bancários <ChevronRight size={12} /></Link></div>
        <div><span>CLIMA DO GRUPO</span><strong className={styles.moodScore}><HeartPulse size={19} /> 76<span>/100</span></strong><small>bom momento</small></div>
      </div>
    </section>
  );
}

export function TodayPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const previewState = searchParams.get('estado');
  const [readState, setReadState] = useState<ReadState>('loading');

  useEffect(() => {
    setReadState('loading');
    const timer = window.setTimeout(() => setReadState(previewState === 'erro' ? 'error' : 'ready'), 240);
    return () => window.clearTimeout(timer);
  }, [previewState]);

  if (readState === 'loading') return <LoadingState />;
  if (readState === 'error') return <ReadError retry={() => setSearchParams({})} />;

  const noAlerts = previewState === 'sem-alertas';

  return (
    <div className={styles.page}>
      <div className={styles.pageTop}>
        <div>
          <div className={styles.pageEyebrow}><span className={styles.liveDot} /> QUARTA-FEIRA · 18 MARÇO 2026 <i /> TEMPORADA 2026</div>
          <h1>Hoje no clube<span>.</span></h1>
          <p>A quarta-feira começa em ritmo de clássico. Estas são as prioridades do Palmeiras.</p>
        </div>
        <div className={styles.clubStamp}><ClubCrest club={controlledClub} size="medium" /><span><strong>{controlledClub.shortName}</strong><small>São Paulo · Brasil</small></span></div>
      </div>

      <div className={styles.topGrid}>
        <MatchCard />
        <div className={styles.rightColumn}>
          <DecisionPanel empty={noAlerts} />
          <CalendarPeek />
        </div>
      </div>

      <div className={styles.bottomGrid}>
        <NewsPeek />
        <Snapshot />
      </div>

      <details className={styles.statePreview}>
        <summary>Prévia de estados da central <ChevronRight size={14} /></summary>
        <div><Link to="/?estado=sem-alertas">Ver dia sem alertas</Link><Link to="/?estado=erro">Ver falha recuperável de leitura</Link></div>
      </details>
    </div>
  );
}

export function SuspensionInline() {
  const player = scenario.players[0];
  if (!player) return null;
  return <span className={styles.inlinePlayer}><PlayerAvatar player={player} size="small" />{player.name}</span>;
}

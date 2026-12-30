import { ClubCrest } from "../club-crest/club-crest.js";
import { PlayerPortrait } from "../player-portrait/player-portrait.js";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { SaveView } from "../../api/saves-api.js";
import { getPlayer, getRoster, type SquadPlayer, type PlayerProfile } from "./squad-api.js";
import {getTacticsSummary,type TacticsSummary} from "../../api/tactics-api.js";
import {positionGroup,positionName,positionNames as positions} from "./position-presentation.js";
import "./squad.css";

function plainNavigation(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

export function navigateCareer(event: MouseEvent<HTMLAnchorElement>) {
  if (!plainNavigation(event)) return;
  event.preventDefault();
  window.history.pushState({}, "", event.currentTarget.href);
  window.dispatchEvent(new Event("futebas:navigate"));
  window.scrollTo(0, 0);
}
export function SquadPreview({ save }: { save: SaveView }) {
  const [result, setResult] = useState<{ saveId: string; total?: number; formation?:string|null; confirmation?:TacticsSummary["confirmation"]; starters?:TacticsSummary["starters"]; error?: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    getTacticsSummary(save.id, controller.signal).then(value => {
      if (!controller.signal.aborted) setResult({ saveId: save.id, total: value.total,formation:value.formation,confirmation:value.confirmation,starters:value.starters });
    }).catch(() => { if (!controller.signal.aborted) setResult({ saveId: save.id, error: true }); });
    return () => controller.abort();
  }, [save.id, save.club.id]);
  return <><p className="squad-preview" role="status">{result?.saveId !== save.id ? "Consultando elenco…" : result.error ? "Prévia indisponível · abrir elenco" : <>{result.total} profissionais · {result.formation?<span className="squad-preview-formation">{result.formation}</span>:"Formação não definida"} · {result.confirmation==="confirmed"?"Escalação confirmada":"Sugestão do técnico"}</>}</p>
    {result?.saveId===save.id&&!result.error&&(result.starters?.length?<div className="lineup-preview" aria-label={result.confirmation==="confirmed"?"Titulares confirmados":"Sugestão do técnico"}>{result.starters.map(p=><span key={p.occurrenceId} className="lineup-preview-player" data-player-id={p.occurrenceId} data-x={p.x} data-y={p.y} title={`${p.position} · ${p.name}`} style={{left:`${6+88*p.x}%`,top:`${8+84*(1-p.y)}%`}}><PlayerPortrait occurrenceId={p.occurrenceId} size={20}/><span>{p.position} · {p.name}</span></span>)}</div>:<span className="lineup-preview-empty">Definir escalação</span>)}
  </>;
}
export function money(cents: string) {
  const amount = BigInt(cents); const absolute = amount < 0n ? -amount : amount;
  return `${amount < 0n ? "−" : ""}R$ ${new Intl.NumberFormat("pt-BR").format(absolute / 100n)},${String(absolute % 100n).padStart(2, "0")}`;
}
const labels: Record<string,string> = { gk_elasticidade:"Elasticidade", gk_manejo:"Defesa com as mãos", gk_reposicao:"Reposição", gk_posicionamento:"Posicionamento no gol", gk_reflexos:"Reflexos", cruzamento:"Cruzamento", finalizacao:"Finalização", cabeceio:"Cabeceio", passe_curto:"Passe curto", short_pass:"Passe curto", pace:"Velocidade", passing:"Passe", voleio:"Voleio", drible:"Drible", curva:"Curva", falta:"Cobrança de falta", passe_longo:"Passe longo", controle_bola:"Controle de bola", aceleracao:"Aceleração", velocidade:"Velocidade", agilidade:"Agilidade", reacao:"Reação", equilibrio:"Equilíbrio", forca_chute:"Força do chute", impulsao:"Impulsão", folego:"Fôlego", forca:"Força", chute_longe:"Chute de longe", agressividade:"Agressividade", interceptacao:"Interceptação", posicionamento_ataque:"Posicionamento ofensivo", visao:"Visão de jogo", penalti:"Pênalti", compostura:"Compostura", marcacao:"Marcação", desarme:"Desarme", carrinho:"Carrinho" };
function physical(player?: SquadPlayer) {
  const state = player?.initialState;
  const condition = typeof state?.condicao_fisica === "number" ? `Condição física ${state.condicao_fisica}%` : "Condição não informada";
  return state?.lesionado === true ? `Lesionado · ${condition}` : condition;
}

function PlayerAttributes({ profile }: { profile: PlayerProfile }) {
  const isKeeper = profile.primaryPosition === "GK";
  const priorities = isKeeper
    ? ["gk_reflexos", "gk_elasticidade", "gk_manejo", "gk_posicionamento", "gk_reposicao"]
    : ["CB", "RB", "LB", "CDM", "RWB", "LWB"].includes(profile.primaryPosition)
      ? ["marcacao", "desarme", "interceptacao", "cabeceio", "forca", "folego", "velocidade", "passe_curto"]
      : ["finalizacao", "drible", "controle_bola", "visao", "passe_curto", "passe_longo", "velocidade", "folego"];
  const entries = Object.entries(profile.attributes ?? {}).filter(([key]) => labels[key] && (isKeeper || !key.startsWith("gk_")));
  const highlighted = priorities.flatMap(key => entries.filter(([name]) => name === key));
  // Legacy catalogs can have only generic attributes; still display their real values.
  const primary = highlighted.length ? highlighted : entries;
  const secondary = entries.filter(([key]) => !primary.some(([name]) => key === name));
  const values = (items: [string, number][]) => <dl className="player-attributes">{items.map(([key, value]) =>
    <div key={key}><dt>{labels[key]}</dt><dd>{value}</dd></div>
  )}</dl>;
  return <section className="player-block">
    <h2>{isKeeper ? "Fundamentos do goleiro" : "Qualidade técnica"}</h2>
    {primary.length ? values(primary) : <p>Atributos individuais não informados.</p>}
    {secondary.length > 0 && <details className="player-more-attributes">
      <summary>Outros fundamentos · {secondary.length}</summary>
      {values(secondary)}
    </details>}
  </section>;
}
export function SquadScreen({ save, occurrenceId, search }: { save: SaveView; occurrenceId?: string; search: string }) {
  const [players, setPlayers] = useState<SquadPlayer[] | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [error, setError] = useState(false); const [profileError, setProfileError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lastPlayer = useRef<string | null>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const rosterLoading = useRef(true);
  const base = `/career/${save.id}/squad`;
  const query = new URLSearchParams(search); const name = query.get("name") ?? ""; const position = query.get("position") ?? "";
  const sort = ["name", "age", "overall"].includes(query.get("sort") ?? "") ? query.get("sort")! : "name";
  useEffect(() => {
    const controller = new AbortController(); rosterLoading.current = true; setPlayers(null); setError(false);
    getRoster(save.id, save.club.id, controller.signal).then(result => {
      if (!controller.signal.aborted) { rosterLoading.current = false; setPlayers(result.players); }
    })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [save.id, save.club.id, attempt, !!occurrenceId]);
  useEffect(() => {
    setProfile(null); setProfileError(false);
    if (!occurrenceId) return;
    const controller = new AbortController(); lastPlayer.current = occurrenceId;
    getPlayer(save.id, occurrenceId, controller.signal).then(result => { if (!controller.signal.aborted) setProfile(result); })
      .catch(() => { if (!controller.signal.aborted) setProfileError(true); });
    return () => controller.abort();
  }, [save.id, occurrenceId, attempt]);
  useEffect(() => {
    if (occurrenceId || !players || rosterLoading.current) return;
    // A player can resume typing before the returning roster request completes.
    if (filtersRef.current?.contains(document.activeElement)) return;
    const state = window.history.state;
    const fromCurrentList = state?.squadPath === window.location.pathname + window.location.search;
    const returningTo = lastPlayer.current ?? (fromCurrentList ? state?.squadReturnPlayer : null);
    if (!returningTo) return;
    const playerLink = document.getElementById("player-" + returningTo);
    if (!playerLink) return;
    playerLink.focus({ preventScroll: true });
    lastPlayer.current = null;
    if (fromCurrentList && Number.isFinite(state.squadScrollY)) window.scrollTo(0, state.squadScrollY);
  }, [occurrenceId, players]);
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(window.location.search); if (value) next.set(key, value); else next.delete(key);
    const filters = next.toString();
    window.history.replaceState(window.history.state, "", base + (filters ? "?" + filters : ""));
    window.dispatchEvent(new Event("futebas:navigate"));
  };
  const folded = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
  const needle = folded(name.trim());
  const filtered = (players ?? []).filter(p => folded(p.name).includes(needle) && (!position || p.primaryPosition === position || p.secondaryPositions.includes(position)))
    .sort((a,b) => (sort === "overall" ? b.overall - a.overall : sort === "age" ? (a.ageYears ?? Infinity) - (b.ageYears ?? Infinity) : a.name.localeCompare(b.name,"pt-BR")) || a.occurrenceId.localeCompare(b.occurrenceId));
  const openProfile = (event: MouseEvent<HTMLAnchorElement>, playerId: string) => {
    if (!plainNavigation(event)) return;
    event.preventDefault();
    window.history.replaceState({ ...window.history.state, squadPath: base + search, squadScrollY: window.scrollY, squadReturnPlayer: playerId }, "");
    window.history.pushState({ fromSquad: base + search }, "", event.currentTarget.href);
    window.dispatchEvent(new Event("futebas:navigate"));
    window.scrollTo(0, 0);
  };
  const returnToSquad = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!plainNavigation(event)) return;
    if (window.history.state?.fromSquad !== base + search) {
      navigateCareer(event);
      return;
    }
    event.preventDefault();
    window.history.back();
  };
  const selected = players?.find(p => p.occurrenceId === occurrenceId);
  const retry = <button className="primary-button" onClick={() => setAttempt(v => v + 1)}>Tentar novamente</button>;
  return <section className="squad-screen" aria-label="Elenco profissional">
    <nav className="squad-nav"><a href={occurrenceId ? `${base}${search}` : `/career/${save.id}`} onClick={occurrenceId ? returnToSquad : navigateCareer}>{occurrenceId ? "← Voltar ao elenco" : "← Central da carreira"}</a><span>{save.club.name} · {save.worldDate}</span></nav>
    {!occurrenceId ? <>
      <nav className="squad-tabs" aria-label="Elenco e táticas"><span aria-current="page">Elenco</span><a href={`${base}/lineup${search}`} onClick={navigateCareer}>Escalação</a></nav>
      <header className="squad-heading"><div className="club-identity"><ClubCrest catalogVersion={save.catalogVersion} clubId={save.club.id} name={save.club.name} size={56} /><div><p className="career-eyebrow">{save.club.name}</p><h1>Elenco profissional</h1></div></div><strong>{players ? `${players.length} profissionais` : "Consultando elenco"}</strong></header>
      <div ref={filtersRef} className="squad-filters" onFocusCapture={() => { lastPlayer.current = null; }}><label>Buscar jogador<input value={name} onChange={e => update("name",e.target.value)} type="search" /></label><label>Posição<select aria-label="Posição" value={position} onChange={e => update("position",e.target.value)}><option value="">Todas as posições</option>{Object.entries(positions).map(([code,label]) => <option key={code} value={code}>{label}</option>)}</select></label><label>Ordenar por<select aria-label="Ordenar por" value={sort} onChange={e => update("sort",e.target.value)}><option value="name">Nome</option><option value="age">Idade</option><option value="overall">Overall</option></select></label></div>
      {error ? <div role="alert" className="panel-state"><p>Não foi possível consultar o elenco.</p>{retry}</div> : !players ? <p role="status" className="panel-state">Carregando elenco…</p> : <>
        <p className="squad-count" role="status">{filtered.length} de {players.length} atletas</p>
        {!players.length ? <p className="panel-state">Este clube ainda não tem profissionais registrados.</p> : !filtered.length ? <div className="panel-state"><p>Nenhum jogador corresponde aos filtros.</p><a href={base} onClick={navigateCareer}>Limpar filtros</a></div> : <div className="squad-table" role="list" aria-label="Jogadores do clube">{filtered.map(p => <div role="listitem" key={p.occurrenceId}><a id={`player-${p.occurrenceId}`} className="squad-row" href={`${base}/players/${encodeURIComponent(p.occurrenceId)}${search}`} onClick={event => openProfile(event, p.occurrenceId)}>
          <span className={`position-origin position-origin--${positionGroup(p.primaryPosition)}`}><PlayerPortrait occurrenceId={p.occurrenceId} /></span><span className="squad-name"><strong>{p.name}</strong><small>{positionName(p.primaryPosition)} · {p.ageYears === null ? "Idade desconhecida" : `${p.ageYears} anos${p.ageBasis === "base_age_2026_estimate" ? " (estimada)" : ""}`}</small></span><span className="squad-overall" aria-label={`Overall técnico ${p.overall}`}><span>OVR</span> <strong>{p.overall}</strong></span><span className={p.initialState?.lesionado === true ? "squad-injured" : ""}>{physical(p)}</span><span>{p.contract ? money(p.contract.monthlySalaryCents) : "Sem contrato"}<small>{p.contract?.remaining.text ?? ""}</small></span><span aria-hidden="true">↗</span>
        </a></div>)}</div>}
      </>}
    </> : profileError || error ? <div className="panel-state" role="alert"><h1>Ficha indisponível</h1><p>Não foi possível consultar este jogador.</p>{retry}</div> : !profile || profile.occurrenceId !== occurrenceId || !players ? <p role="status" className="panel-state">Carregando ficha…</p> : profile.club?.id !== save.club.id ? <div className="panel-state"><h1>{profile.name}</h1><p>Este jogador não faz mais parte do seu clube.</p><a href={`${base}${search}`} onClick={navigateCareer}>Consultar elenco atualizado</a></div> : <>
      <header className="player-hero"><span className={`position-origin position-origin--${positionGroup(profile.primaryPosition)}`}><PlayerPortrait occurrenceId={profile.occurrenceId} size={144} /></span><div className="player-identity"><p className="career-eyebrow">{profile.club.name} · {positionName(profile.primaryPosition)}</p><h1>{profile.name}</h1><p>{profile.ageYears === null ? "Idade desconhecida" : `${profile.ageYears} anos${profile.ageBasis === "base_age_2026_estimate" ? " (estimada)" : ""}`} · {physical(selected)}</p></div><div className="player-quality" aria-label={`Overall técnico ${profile.overall}`}><span>OVR</span><strong>{profile.overall}</strong><span>Overall técnico</span></div></header>
      <div className="player-grid"><PlayerAttributes profile={profile} />
      <section className="player-block"><h2>Momento do atleta</h2><dl><dt>Condição física</dt><dd>{physical(selected)}</dd><dt>Moral</dt><dd>{typeof selected?.initialState?.moral === "number" ? `${selected.initialState.moral}/100` : "Não informada"}</dd><dt>Forma recente</dt><dd>Sem avaliação recente disponível</dd><dt>Posições alternativas</dt><dd>{profile.secondaryPositions.map(positionName).join(" · ") || "Nenhuma informada"}</dd></dl></section>
      <section className="player-block"><h2>Potencial estimado</h2><p className="player-potential">{profile.potential.status === "known" ? `${profile.potential.minimum}–${profile.potential.maximum}` : "Ainda sem estimativa"}</p>{profile.potential.confidence !== null && <p>Confiança: {Math.round(profile.potential.confidence * 100)}%</p>}</section>
      <section className="player-block"><h2>Contrato</h2>{profile.contract ? <><p className="player-salary">{money(profile.contract.monthlySalaryCents)}<small> por mês</small></p><p>{profile.contract.remaining.text}</p>{profile.contract.remaining.state !== "unknown" && profile.contract.remaining.endsOn && <p>Vigência até {profile.contract.remaining.endsOn}</p>}</> : <p>Sem contrato ativo</p>}</section>
      <section className="player-block"><h2>Histórico anterior à carreira</h2><p>Não há registros individuais disponíveis deste período.</p></section><section className="player-block"><h2>Histórico nesta carreira</h2><p>Ainda não há participações individuais registradas nesta carreira.</p></section></div>
    </>}
  </section>;
}

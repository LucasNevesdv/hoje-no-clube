import type { ReactNode } from "react";
import { ClubCrest } from "../club-crest/club-crest.js";
import type { SaveView } from "../../api/saves-api.js";
import type { SportsContext } from "./sports-contract.js";
import type { SportsClub, SportsMatch, SportsStanding, SportsTie } from "./sports-query.js";
import { matchHref, rememberSportsLink, sportsBack } from "./sports-navigation.js";
import "./sports.css";

const days = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
export function sportsDate(date: string | null) {
  return date ? days.format(new Date(date + "T00:00:00Z")) : "Sem data";
}
export function sportsPresentation(save: SaveView, context?: SportsContext): SaveView {
  return context ? { ...save, worldDate: context.worldDate, club: context.club } : save;
}

export const months = Array.from({ length: 12 }, (_, month) => new Intl.DateTimeFormat("pt-BR",
  { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000,month,1))));
export const statusText = {
  confirmed: "Confirmado", today: "Hoje", upcoming: "Agendado", overdue: "Atrasado sem resultado",
  postponed: "Adiado sem data", "awaiting-opponent": "Aguardando adversário"
} as const;
const venueText = { home: "Casa", away: "Fora", neutral: "Neutro" } as const;

export function ClubName({ club, version, size = 23 }: { club: SportsClub | null; version: string; size?: number }) {
  if (!club) return <span>Adversário a definir</span>;
  const name = club.name ?? "Clube sem nome registrado";
  return <span className="sports-team"><ClubCrest catalogVersion={version} clubId={club.id} name={name} size={size}/><span>{name}</span></span>;
}

export function SportsState({ error, retry, loading }: { error?: string; retry(): void; loading: string }) {
  return error ? <div className="sports-state" role="alert"><p>{error}</p><button type="button" onClick={retry}>Tentar novamente</button></div>
    : <p className="sports-state" role="status">{loading}</p>;
}

export function SportsLayout({ save, title, back, children }: {
  save: SaveView; title: string; back?: string; children: ReactNode;
}) {
  return <section className="sports-screen" aria-labelledby="sports-screen-heading">
    <nav className="sports-top" aria-label="Navegação da carreira">
      <a href={back ?? "/career/" + save.id} onClick={sportsBack}>{back ? "← Voltar" : "← Central da carreira"}</a>
      <ClubName club={save.club} version={save.catalogVersion}/>
    </nav>
    <header className="sports-header"><h1 id="sports-screen-heading" tabIndex={-1}>{title}</h1>
      {save.worldDate && <time dateTime={save.worldDate}>{sportsDate(save.worldDate)} {save.worldDate.slice(0,4)}</time>}</header>
    {children}
  </section>;
}

export function RemainingPages({ total, page, size, label, change }: {
  total: number; page: number; size: number; label: string; change(page: number): void;
}) {
  if (total <= size && page === 1) return null;
  const last = Math.max(1,Math.ceil(total / size));
  return <nav className="sports-pagination" aria-label={label}>
    {page > last ? <>
      <span role="status">Esta página não está disponível na seleção atual.</span>
      <button type="button" onClick={() => change(last)}>Voltar à última página disponível</button>
    </> : <>
      <button type="button" disabled={page <= 1} onClick={() => change(page - 1)}>Anterior</button>
      <span aria-live="polite">Página {page} de {last}</span>
      <button type="button" disabled={page >= last} onClick={() => change(page + 1)}>Próxima</button>
    </>}
  </nav>;
}

export function matchScore(match: SportsMatch) {
  const result = match.result;
  return result ? { home: result.homeGoals + (result.extraTime?.homeGoals ?? 0),
    away: result.awayGoals + (result.extraTime?.awayGoals ?? 0) } : null;
}

export function MatchRow({ match, save, source }: { match: SportsMatch; save: SaveView; source: string }) {
  const home = match.home?.id === save.club.id;
  const away = match.away?.id === save.club.id;
  const score = matchScore(match);
  const differential = home && score ? score.home - score.away : away && score ? score.away - score.home : null;
  const outcome = differential === null ? undefined : differential > 0 ? "win" : differential < 0 ? "loss" : "draw";
  return <li className="sports-fixture" data-sports-status={match.status} data-current-day={match.date === save.worldDate || undefined}>
    <a id={"sports-match-" + match.id} href={matchHref(save.id,match.editionId,match.id,source)} onClick={rememberSportsLink}>
      <span className="sports-match-date">{match.date ? <time dateTime={match.date}>{sportsDate(match.date)}</time> : "Sem data"}
        {match.venue && <small>{venueText[match.venue]}</small>}</span>
      <span className="sports-match-context"><span>{match.competitionName}</span>
        <small>{[match.phaseName,match.round && "Rodada " + match.round,match.leg && (match.leg === 1 ? "Ida" : "Volta")].filter(Boolean).join(" · ")}</small></span>
      <span className="sports-match-teams">
        <ClubName club={match.home} version={save.catalogVersion}/>
        <span className="sports-score" data-outcome={outcome}>
          {score ? score.home + " × " + score.away : <span aria-label="Sem placar">–</span>}
        </span>
        <ClubName club={match.away} version={save.catalogVersion}/>
      </span>
      <span className="sports-match-status">{outcome && <span className="visually-hidden">{outcome === "win" ? "Vitória do seu clube" :
        outcome === "loss" ? "Derrota do seu clube" : "Empate do seu clube"}. </span>}{statusText[match.status]}
        {match.rescheduled && <small>Remarcado</small>}{match.result?.penalties && <small>Pênaltis {match.result.penalties.homeGoals} × {match.result.penalties.awayGoals}</small>}</span>
    </a>
  </li>;
}

const columns = [
  ["P", "Pontos", "points"], ["J", "Jogos", "played"], ["V", "Vitórias", "wins"], ["E", "Empates", "draws"],
  ["D", "Derrotas", "losses"], ["GP", "Gols pró", "goalsFor"], ["GC", "Gols contra", "goalsAgainst"], ["SG", "Saldo de gols", "goalDifference"]
] as const;
export function Standings({ rows, save, caption }: { rows: SportsStanding[]; save: SaveView; caption: string }) {
  return <div className="sports-table-wrap" tabIndex={0} aria-label={"Tabela " + caption}>
    <table className="sports-table"><caption>{caption}</caption>
      <thead><tr><th scope="col"><abbr title="Posição">Pos.</abbr></th><th scope="col">Clube</th>
        {columns.map(([short,long,key]) => <th key={key} scope="col" data-stat={key}><abbr title={long}>{short}</abbr></th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.club.id} data-own={row.club.id === save.club.id || undefined}>
        <td>{row.position ?? "—"}</td><th scope="row"><ClubName club={row.club} version={save.catalogVersion}/>
          {row.club.id === save.club.id && <small className="sports-managed">Seu clube</small>}</th>
        {columns.map(([, , key]) => <td data-stat={key} key={key}>{row[key]}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

export function TieFacts({ tie, save }: { tie: SportsTie; save: SaveView }) {
  return <div className="sports-tie">
    {tie.aggregate && <p><strong>Agregado</strong><span>{tie.aggregate.first.name ?? "Clube"} {tie.aggregate.firstGoals}
      {" × "}{tie.aggregate.secondGoals} {tie.aggregate.second.name ?? "Clube"}</span></p>}
    {tie.winner && <p><strong>Vencedor</strong><ClubName club={tie.winner} version={save.catalogVersion}/></p>}
    {tie.pending && <p>Confronto em aberto</p>}
  </div>;
}

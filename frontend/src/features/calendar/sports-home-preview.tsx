import type { SaveView } from "../../api/saves-api.js";
import { ClubName, sportsDate, statusText, sportsPresentation, matchScore } from "./sports-components.js";
import type { SportsMatch, SportsSummary } from "./sports-query.js";

function MatchPreview({ match, save }: { match: SportsMatch; save: SaveView }) {
  const opponent = match.home?.id === save.club.id ? match.away : match.home;
  return <div className="sports-preview-match" data-sports-status={match.status}>
    <ClubName club={opponent} version={save.catalogVersion}/>
    <small>{sportsDate(match.date)}{match.venue && " · " + { home: "Casa", away: "Fora", neutral: "Neutro" }[match.venue]} · {match.competitionName}</small>
  </div>;
}

export function SportsHomePreview({ section, save, summary, error }: {
  section: "calendar" | "competitions" | "next-match"; save: SaveView; summary?: SportsSummary; error?: string;
}) {
  if (!summary) return <p className="career-panel-description">{error ? "Dados esportivos indisponíveis" : "Consultando dados esportivos…"}</p>;
  const displayed = sportsPresentation(save,summary.context);
  if (section === "competitions") {
    if (summary.preview.kind === "table") return <div className="sports-home-preview">
      <p>{summary.preview.competition.name}</p>
      <ul aria-label="Classificação resumida">{summary.preview.rows.map(row =>
        <li key={row.club.id} data-own={row.club.id === displayed.club.id || undefined}>
          <span>{row.position ?? "—"}º</span><ClubName club={row.club} version={save.catalogVersion} size={17}/>
          <span>{row.points} pts</span>{row.club.id === displayed.club.id && <span className="visually-hidden">Seu clube</span>}
        </li>)}</ul>
    </div>;
    if (summary.preview.kind === "tie") {
      const { match } = summary.preview;
      const score = matchScore(match);
      return <div className="sports-home-preview"><MatchPreview match={match} save={displayed}/>
        {match.phaseName && <p>{match.phaseName}</p>}
        {score && <p>{match.home?.name} {score.home} × {score.away} {match.away?.name}</p>}</div>;
    }
    return <p className="career-panel-description">Classificação indisponível nesta carreira.</p>;
  }
  if (section === "next-match") return summary.nextMatch ? <MatchPreview match={summary.nextMatch} save={displayed}/> :
    <p className="career-panel-description">Não há próximo jogo com data confirmada.</p>;
  return <div className="sports-home-preview">
    <p>Data mundial <time dateTime={summary.context.worldDate}>{sportsDate(summary.context.worldDate)}</time></p>
    {summary.nextMatch ? <MatchPreview match={summary.nextMatch} save={displayed}/> : <p>Sem próximo jogo com data confirmada.</p>}
    {summary.overdueMatch && <p className="sports-home-alert">{statusText.overdue} · {sportsDate(summary.overdueMatch.date)}</p>}
    {summary.pendingMatch && <p className="sports-home-alert">{statusText[summary.pendingMatch.status]} · {summary.pendingMatch.competitionName}</p>}
  </div>;
}

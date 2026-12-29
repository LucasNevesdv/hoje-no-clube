import type { SaveView } from "../../api/saves-api.js";
import { ClubName, MatchRow, SportsLayout, SportsState, TieFacts, matchScore, sportsDate, sportsPresentation, statusText } from "./sports-components.js";
import { editionParams, jumpToSportsSection, resolveReturn, sportsHref, useSportsFocus } from "./sports-navigation.js";
import { matchPhaseLabel } from "./sports-labels.js";
import { useSports, type MatchResponse } from "./sports-query.js";

export function MatchScreen({ save, search, editionId, matchId }: { save: SaveView; search: string; editionId: string; matchId: string }) {
  const query = new URLSearchParams(search);
  const { data, error, retry } = useSports<MatchResponse>(save, "competitions/" + editionId + "/matches/" + matchId);
  const match = data?.match;
  const displayed = sportsPresentation(save,data?.context);
  const score = match ? matchScore(match) : null;
  const competition = data ? editionParams(data.competition, "results", data.match)
    : new URLSearchParams({ edition: editionId, tab: "results" });
  const back = resolveReturn(save.id,query.get("from"),competition);
  const current = location.pathname + search;
  useSportsFocus(Boolean(data),current);
  return <SportsLayout save={displayed} title="Ficha da partida" back={back}>
    {!data || !match ? <SportsState error={error} retry={retry} loading="Consultando partida…"/> : <>
      <section className="sports-scoreboard">
        <header><a id="sports-match-competition" href={sportsHref(save.id,"competitions",competition)}
          onClick={event => jumpToSportsSection(event,"sports-edition-heading")}>{match.competitionName}</a>
          <p>{matchPhaseLabel(match)}</p></header>
        <div className="sports-scoreboard-clubs">
          <ClubName club={match.home} version={data.context.catalogVersion} size={44}/>
          <strong>{score ? score.home + " × " + score.away : "×"}</strong>
          <ClubName club={match.away} version={data.context.catalogVersion} size={44}/>
        </div>
        <p>{statusText[match.status]} · {match.date ? sportsDate(match.date) + " " + match.date.slice(0,4) : "Sem data"}
          {match.venue && " · " + { home: "Casa", away: "Fora", neutral: "Campo neutro" }[match.venue]}</p>
        {match.result?.extraTime && <p>Prorrogação {match.result.extraTime.homeGoals} × {match.result.extraTime.awayGoals}</p>}
        {match.result?.penalties && <p>Pênaltis {match.result.penalties.homeGoals} × {match.result.penalties.awayGoals}</p>}
        {match.rescheduled && <p>Remarcado{match.previousDate ? " · Data anterior " + sportsDate(match.previousDate) : ""}</p>}
        {!match.date && match.previousDate && <p>Data anterior {sportsDate(match.previousDate)}</p>}
        {match.reason && <p>{match.reason}</p>}
      </section>
      {data.tie && <section className="sports-round"><h2>Confronto</h2>
        <TieFacts tie={data.tie} save={displayed}/>{data.tie.matches.length > 1 && <ul className="sports-fixtures">
          {data.tie.matches.filter(item => item.id !== match.id).map(item => <MatchRow key={item.id} match={item} save={displayed} source={back}/>)}
        </ul>}</section>}
    </>}
  </SportsLayout>;
}

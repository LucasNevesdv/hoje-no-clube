import type { SaveView } from "../../api/saves-api.js";
import { MatchRow, RemainingPages, SportsLayout, SportsState, months, sportsPresentation } from "./sports-components.js";
import { changeSportsUrl, sportsHref, useSportsFocus } from "./sports-navigation.js";
import { useSports, type CalendarResponse, type SportsMatch } from "./sports-query.js";

const states = [
  ["confirmed", "Confirmados"], ["today", "Hoje"], ["upcoming", "Agendados"], ["overdue", "Atrasados"],
  ["rescheduled", "Remarcados"], ["postponed", "Adiados sem data"], ["awaiting-opponent", "Aguardando adversário"]
];

export function CalendarScreen({ save, search }: { save: SaveView; search: string }) {
  const params = new URLSearchParams(search);
  const month = params.get("month") ?? "";
  const path = new URLSearchParams();
  for (const key of ["year","month","competitionId","state","venue","page","pendingPage"]) {
    const value = params.get(key);
    if (value) path.set(key,value);
  }
  const { data, error, retry } = useSports<CalendarResponse>(save,"calendar?" + path);
  const displayed = sportsPresentation(save,data?.context);
  const worldYear = Number(displayed.worldDate?.slice(0,4));
  const year = Number(params.get("year") ?? worldYear);
  const source = sportsHref(save.id,"calendar",params);
  useSportsFocus(Boolean(data),source);
  function filter(key: string,value: string) {
    if (value) params.set(key,value);
    else params.delete(key);
    if (key !== "page" && key !== "pendingPage") {
      params.delete("page");
      params.delete("pendingPage");
    }
    changeSportsUrl(sportsHref(save.id,"calendar",params));
  }
  const grouped = new Map<number,SportsMatch[]>();
  for (const item of data?.items ?? []) {
    const monthNumber = Number(item.date?.slice(5,7));
    const current = grouped.get(monthNumber) ?? [];
    current.push(item);
    grouped.set(monthNumber,current);
  }
  const selectedName = new Map(data?.competitions.map(item => [item.id,item.name]));
  const selected = params.get("competitionId") ?? "";
  return <SportsLayout save={displayed} title="Calendário">
    <div className="sports-period">
      <button type="button" aria-label="Ano anterior" disabled={year <= 1000} onClick={() => filter("year",String(year - 1))}>‹</button>
      <strong>{year}</strong>
      <button type="button" aria-label="Próximo ano" disabled={year >= 9998} onClick={() => filter("year",String(year + 1))}>›</button>
      {displayed.worldDate && <button type="button" onClick={() => {
        changeSportsUrl(sportsHref(save.id,"calendar",new URLSearchParams({
          year: String(worldYear), month: String(Number(displayed.worldDate!.slice(5,7)))
        })));
      }}>Hoje</button>}
    </div>
    <div className="sports-months" role="group" aria-label="Meses do calendário">
      <button type="button" aria-pressed={!month} onClick={() => filter("month","")}>Ano inteiro</button>
      {months.map((monthName,index) => <button key={monthName} type="button" aria-label={monthName}
        aria-pressed={month === String(index + 1)} onClick={() => filter("month",String(index + 1))}>
        {monthName.slice(0,3)}</button>)}
    </div>
    <div className="sports-filters">
      <label>Competição<select value={selected} onChange={event => filter("competitionId",event.target.value)}>
        <option value="">Todas as competições</option>
        {selected && !selectedName.has(selected) && <option value={selected}>Competição selecionada</option>}
        {data?.competitions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Situação<select value={params.get("state") ?? ""} onChange={event => filter("state",event.target.value)}>
        <option value="">Todas as situações</option>{states.map(([id,name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>Mando<select value={params.get("venue") ?? ""} onChange={event => filter("venue",event.target.value)}>
        <option value="">Qualquer mando</option><option value="home">Casa</option><option value="away">Fora</option><option value="neutral">Neutro</option>
      </select></label>
    </div>
    {!data ? <SportsState error={error} retry={retry} loading="Consultando calendário…"/> : <>
      {!data.items.length && data.page === 1 && <p className="sports-state">Não há jogos neste período com os filtros selecionados.</p>}
      {[...grouped].map(([key,items]) => <section key={key} className="sports-month-section">
        <h2>{months[key - 1]}</h2><ul className="sports-fixtures">
          {items.map(match => <MatchRow key={match.id} match={match} save={displayed} source={source}/>)}</ul>
      </section>)}
      <RemainingPages total={data.total} page={data.page} size={data.pageSize} label="Páginas de jogos" change={page => filter("page",String(page))}/>
      <section className="sports-undated"><h2>Pendências sem data</h2>
        {data.pending.length ? <ul className="sports-fixtures">
          {data.pending.map(match => <MatchRow key={match.id} match={match} save={displayed} source={source}/>)}</ul>
          : data.pendingPage === 1 && <p>Nenhuma pendência sem data.</p>}
        <RemainingPages total={data.pendingTotal} page={data.pendingPage} size={data.pageSize}
          label="Páginas de pendências" change={page => filter("pendingPage",String(page))}/>
      </section>
    </>}
  </SportsLayout>;
}

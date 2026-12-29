import { useLayoutEffect, useRef, useState } from "react";
import type { SaveView } from "../../api/saves-api.js";
import { sportsGroupName } from "../calendar/sports-labels.js";
import { CatalogPicker } from "../saves/catalog-picker.js";
import { countryFlagPath } from "../saves/country-flags.js";
import {
  MatchRow, RemainingPages, SportsLayout, SportsState, Standings, TieFacts, sportsPresentation
} from "../calendar/sports-components.js";
import { changeSportsUrl, competitionArea, editionParams, sportsHref, jumpToSportsSection, useSportsFocus } from "../calendar/sports-navigation.js";
import { useSports, type CompetitionsResponse, type EditionResponse, type SportsCompetition } from "../calendar/sports-query.js";

const scopes = [
  ["national","Nacionais"], ["continental","Continentais"], ["intercontinental","Intercontinentais"]
] as const;
const availability = {
  available: "", partial: "Calendário parcial", calendar_unconfigured: "Esta edição ainda não tem calendário",
  alignment_data_missing: "Esta edição aguarda os dados de alinhamento"
};

const editionFilters = ["phaseId","groupId","round","page","pendingPage"] as const;
function searchOf(params: URLSearchParams, keys: readonly string[]) {
  const selected = new URLSearchParams();
  for (const key of keys) {
    const value = params.get(key);
    if (value) selected.set(key,value);
  }
  return selected;
}

function competitionHref(save: SaveView, params: URLSearchParams, value: SportsCompetition) {
  const next = editionParams(value, value.kind === "cup" ? "results" : "table");
  if (params.has("q")) next.set("q", params.get("q")!);
  const sameArea = ["scope","countryId","region"].every(key => params.get(key) === next.get(key));
  if (sameArea && params.has("catalogPage")) next.set("catalogPage", params.get("catalogPage")!);
  return sportsHref(save.id,"competitions",next);
}

export function CompetitionsScreen({ save, search }: { save: SaveView; search: string }) {
  const params = new URLSearchParams(search);
  const selectedEdition = params.get("edition");
  const details = useSports<EditionResponse>(save,selectedEdition
    ? "competitions/" + selectedEdition + "?" + searchOf(params,editionFilters) : null);
  const edition = details.data;
  const original = sportsHref(save.id,"competitions",params);
  if (edition) {
    const area = competitionArea(edition.competition);
    if (params.get("scope") !== area.get("scope") ||
      ["countryId","region"].some(key => params.has(key) && params.get(key) !== area.get(key))) {
      for (const key of ["scope","countryId","region","catalogPage"]) params.delete(key);
      area.forEach((value, key) => params.set(key, value));
    }
  }
  const source = sportsHref(save.id,"competitions",params);
  useLayoutEffect(() => {
    if (source !== original) changeSportsUrl(source, true);
  }, [source, original]);
  const scope = params.get("scope") ?? (selectedEdition ? null : "national");
  const catalogQuery = searchOf(params,["countryId","region","q"]);
  if (scope) catalogQuery.set("scope",scope);
  catalogQuery.set("pageSize","16");
  if (params.get("catalogPage")) catalogQuery.set("page",params.get("catalogPage")!);
  const awaitingScope = selectedEdition && !scope && !edition && !details.error;
  const catalog = useSports<CompetitionsResponse>(save,awaitingScope ? null : "competitions?" + catalogQuery);
  useSportsFocus(Boolean(catalog.data && (!selectedEdition || details.data)),source);
  const appliedSearch = params.get("q") ?? "";
  const [draft, setDraft] = useState({ source, value: appliedSearch });
  if (draft.source !== source) setDraft({ source, value: appliedSearch });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useLayoutEffect(() => () => clearTimeout(timer.current),[source]);

  function filter(key: string, value: string, typedSearch?: string) {
    const next = new URLSearchParams(params);
    const before = next.get(key) ?? "";
    if (before === value) return;
    if (value) next.set(key,value);
    else next.delete(key);
    const clear = (...keys: string[]) => keys.forEach(name => next.delete(name));
    if (key === "scope") {
      clear("countryId","region","edition","catalogPage","tab",...editionFilters);
    } else if (key === "countryId" || key === "region") {
      clear("catalogPage");
      const competition = details.data?.competition;
      if (!competition || value && (key === "countryId" ? competition.countryId : competition.region) !== value) {
        clear("edition","tab",...editionFilters);
      }
    } else if (key === "edition") clear(...editionFilters);
    else if (key === "q") clear("catalogPage");
    else if (key === "phaseId") clear("groupId","round","page","pendingPage");
    else if (key === "groupId" || key === "round") clear("page","pendingPage");
    const href = sportsHref(save.id,"competitions",next);
    if (typedSearch !== undefined) setDraft({ source: href, value: typedSearch });
    changeSportsUrl(href,typedSearch !== undefined);
  }

  const displayed = sportsPresentation(save,edition?.context ?? catalog.data?.context);
  const phase = edition?.phases.find(item => item.id === edition.selectedPhaseId);
  const tab = params.get("tab") ?? (edition?.competition.kind === "cup" ? "results" : "table");
  const editionName = edition?.competition.editionName;
  return <SportsLayout save={displayed} title="Competições">
    <nav className="sports-tabs" aria-label="Alcance">
      {scopes.map(([value,name]) => <button key={value} type="button" aria-pressed={scope === value} onClick={() => filter("scope",value)}>{name}</button>)}
    </nav>
    {edition && !scope && <p>Alcance não informado para esta edição.</p>}
    <div className="sports-filters">
      {scope === "national" && <CatalogPicker id="sports-country" label="País" placeholder="Buscar país"
        options={[{ id: "", name: "Todos os países" }, ...(catalog.data?.countries ?? [])]} selectedId={params.get("countryId") ?? ""}
        disabled={!catalog.data} showFlags onChange={id => filter("countryId",id)}/>}
      {scope === "continental" && <label>Confederação<select value={params.get("region") ?? ""} onChange={event => filter("region",event.target.value)}>
        <option value="">Todas as confederações</option>{catalog.data?.regions.map(name => <option key={name}>{name}</option>)}</select></label>}
      <label>Buscar competição<input type="search" maxLength={80} value={draft.source === source ? draft.value : appliedSearch}
        placeholder="Nome do torneio" onChange={event => {
          const value = event.currentTarget.value;
          const inputUrl = location.href;
          setDraft({ source, value });
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            if (location.href === inputUrl) filter("q",value.trim(),value);
          },275);
        }}/></label>
    </div>
    {!catalog.data ? <SportsState error={catalog.error} retry={catalog.retry} loading="Consultando competições…"/> :
      <section className="sports-directory" aria-label="Torneios e edições">
        {!catalog.data.items.length && catalog.data.page === 1 && <p className="sports-state">{scope === "national" ? "Nenhuma competição corresponde aos filtros."
          : "Não há torneios cadastrados para este alcance e filtros nesta carreira."}</p>}
        {catalog.data.items.length > 0 && <ul>{catalog.data.items.map(item => {
          const flag = item.countryId ? countryFlagPath(item.countryId) : null;
          const content = <>{flag && <img src={flag} alt="" width={22} height={16}/>}
            <span><strong>{item.name}</strong>{item.editionName && item.editionName !== item.name && <small>{item.editionName}</small>}
              {item.availability !== "available" && <small>{availability[item.availability]}</small>}</span></>;
          return <li key={(item.editionId ?? item.competitionId) + "|" + item.availability}>{item.editionId
            ? <a id={"sports-edition-" + item.editionId} href={competitionHref(save,params,item)}
              aria-current={item.editionId === selectedEdition ? "page" : undefined} onClick={event => jumpToSportsSection(event,"sports-edition-heading")}>{content}</a> : <div>{content}</div>}</li>;
        })}</ul>}
        <RemainingPages total={catalog.data.total} page={catalog.data.page} size={catalog.data.pageSize}
          label="Páginas de competições" change={page => filter("catalogPage",String(page))}/>
      </section>}
    {selectedEdition && (!edition ? <><SportsState error={details.error} retry={details.retry} loading="Consultando edição…"/>
      {details.error && editionFilters.some(key => params.has(key)) && <button type="button" onClick={() => {
        const next = new URLSearchParams(params);
        for (const filter of editionFilters) next.delete(filter);
        changeSportsUrl(sportsHref(save.id,"competitions",next));
      }}>Limpar filtros da edição</button>}</> :
      <section className="sports-edition" aria-labelledby="sports-edition-heading">
        <header><h2 id="sports-edition-heading" tabIndex={-1}>{edition.competition.name}</h2>{editionName && <p>{editionName}</p>}
          {edition.competition.availability !== "available" && <p>{availability[edition.competition.availability]}.</p>}</header>
        <nav className="sports-tabs" aria-label="Conteúdo da edição">
          <button type="button" aria-pressed={tab === "table"} onClick={() => filter("tab","table")}>Classificação</button>
          <button type="button" aria-pressed={tab === "results"} onClick={() => filter("tab","results")}>Fases e resultados</button>
        </nav>
        <div className="sports-filters">
          {edition.relatedEditions.length > 1 && <label>Edição<select value={selectedEdition}
            onChange={event => filter("edition",event.target.value)}>
            {edition.relatedEditions.map(item => <option key={item.editionId} value={item.editionId ?? ""}>
              {item.editionName ?? item.name}</option>)}</select></label>}
          {edition.phases.length > 0 && <label>Fase<select value={edition.selectedPhaseId ?? ""}
            onChange={event => filter("phaseId",event.target.value)}>{edition.phases.map((item,index) => <option key={item.id} value={item.id}>
              {item.name ?? "Fase " + (index + 1)}</option>)}</select></label>}
          {phase?.groups.length ? <label>Grupo<select value={params.get("groupId") ?? ""} onChange={event => filter("groupId",event.target.value)}>
            <option value="">Todos os grupos</option>{phase.groups.map((group,index) => <option key={group.id} value={group.id}>
              {group.name ? sportsGroupName(group.name) : "Grupo " + (index + 1)}</option>)}</select></label> : null}
          {tab === "results" && phase?.rounds.length ? <label>Rodada<select value={params.get("round") ?? ""}
            onChange={event => filter("round",event.target.value)}><option value="">Todas as rodadas</option>
            {phase.rounds.map(round => <option key={round} value={round}>Rodada {round}</option>)}</select></label> : null}
        </div>
        {phase?.waitingFor.length ? <p className="sports-state">Aguardando {phase.waitingFor.map((id,index) => edition.phases.find(item => item.id === id)?.name ?? "fase anterior " + (index + 1)).join(", ")}.</p> : null}
        {phase?.advancesTo.length ? <ul className="sports-transitions">
          {phase.advancesTo.map(next => <li key={next.phaseId}>{next.entrants} {next.entrants === 1 ? "vaga" : "vagas"} para {
            edition.phases.find(item => item.id === next.phaseId)?.name ?? "a próxima fase"}</li>)}</ul> : null}
        {tab === "table" ? <>
          {edition.tables.length ? edition.tables.map(table => <Standings key={table.phaseId + "|" + table.groupId}
            rows={table.rows} save={displayed} caption={table.groupName ? sportsGroupName(table.groupName) : "Classificação"}/>) :
            <p className="sports-state">Classificação indisponível nesta fase.</p>}
        </> : <>
          {edition.ties.length > 0 && <section className="sports-round"><h3>Chaveamento</h3>{edition.ties.map(tie =>
            <TieFacts key={tie.matches[0]!.id} tie={tie} save={displayed}/>)}</section>}
          {edition.items.length ? <ul className="sports-fixtures">
            {edition.items.map(match => <MatchRow key={match.id} match={match} save={displayed} source={source}/>)}</ul> :
            edition.page === 1 && <p className="sports-state">{edition.competition.availability === "calendar_unconfigured"
              ? "Esta edição ainda não tem calendário." : "Não há jogos nesta seleção."}</p>}
          <RemainingPages total={edition.total} page={edition.page} size={edition.pageSize} label="Páginas de jogos"
            change={page => filter("page",String(page))}/>
          {(edition.pendingTotal > 0 || edition.pendingPage > 1) && <section className="sports-undated"><h3>Pendências sem data</h3>
            {edition.pending.length > 0 && <ul className="sports-fixtures">
              {edition.pending.map(match => <MatchRow key={match.id} match={match} save={displayed} source={source}/>)}</ul>}
            <RemainingPages total={edition.pendingTotal} page={edition.pendingPage} size={edition.pageSize} label="Páginas de pendências"
              change={page => filter("pendingPage",String(page))}/>
          </section>}
        </>}
      </section>)}
  </SportsLayout>;
}

import { ClubCrest } from "../club-crest/club-crest.js";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createSave,
  deleteSave,
  getCatalogCountries,
  getSave,
  listSaves,
  previewClubCalendar,
  renameSave,
  retrySave,
  SavesApiError,
  searchCatalogClubs,
  type CatalogCountry,
  type ClubCalendarPreview,
  type SaveView
} from "../../api/saves-api.js";
import type { AuthSession } from "../../api/auth-api.js";
import { getFinance, type Overview } from "../finance/finance-api.js";
import { Brand } from "../auth/login-screen.js";
import { SquadScreen } from "../squad/squad-screen.js";
import { TacticsScreen } from "../tactics/tactics-screen.js";
import { CareerHome } from "../home/career-home.js";
import { FinanceScreen } from "../finance/finance-screen.js";
import { CalendarScreen } from "../calendar/calendar-screen.js";
import { MatchScreen } from "../calendar/match-screen.js";
import { CompetitionsScreen } from "../competitions/competitions-screen.js";
import { CatalogPicker } from "./catalog-picker.js";

interface SavesScreenProps {
  session: AuthSession;
  notice: string | null;
  logoutPending: boolean;
  onLogout(): void;
}

type ListState = "loading" | "loaded" | "error";
type SaveRoute = { kind: "list" } | { kind: "new"; requestedSlot: number | null } | { kind: "preparing" | "career"; saveId: string; finance?:boolean; squad?: boolean; tactics?:boolean; occurrenceId?: string; sports?: "calendar" | "competitions"; match?: { editionId: string; matchId: string } };
const careerRefreshTimeoutMs = 5_000;

function parseRoute(pathname: string, search = window.location.search): SaveRoute {
  const sportsMatch = pathname.match(/^\/career\/([0-9a-f-]+)\/competitions\/([a-f0-9]{64})\/matches\/([a-f0-9]{64})$/i);
  if (sportsMatch) return { kind: "career", saveId: sportsMatch[1]!, sports: "competitions", match: { editionId: sportsMatch[2]!, matchId: sportsMatch[3]! } };
  const sports = pathname.match(/^\/career\/([0-9a-f-]+)\/(calendar|competitions)$/);
  if (sports) return { kind: "career", saveId: sports[1]!, sports: sports[2] === "calendar" ? "calendar" : "competitions" };
  const finance=pathname.match(/^\/career\/([0-9a-f-]+)\/finance$/i);
  if(finance)return {kind:"career",saveId:finance[1]!,finance:true};
  if (pathname === "/saves/new") {
    const requestedSlot = Number(new URLSearchParams(search).get("slot"));
    return { kind: "new", requestedSlot: Number.isInteger(requestedSlot) && requestedSlot >= 1 && requestedSlot <= 5 ? requestedSlot : null };
  }
  const preparing = pathname.match(/^\/saves\/([0-9a-f-]+)\/preparing$/i);
  if (preparing) return { kind: "preparing", saveId: preparing[1]! };
  const tactics=pathname.match(/^\/career\/([0-9a-f-]+)\/squad\/lineup$/i);
  if(tactics)return {kind:"career",saveId:tactics[1]!,tactics:true};
  const squad = pathname.match(/^\/career\/([0-9a-f-]+)\/squad(?:\/players\/([^/]+))?$/i);
  if (squad) return { kind: "career", saveId: squad[1]!, squad: true, occurrenceId: squad[2] ? decodeURIComponent(squad[2]) : undefined };
  const career = pathname.match(/^\/career\/([0-9a-f-]+)$/i);
  if (career) return { kind: "career", saveId: career[1]! };
  return { kind: "list" };
}

function goTo(path: string, replace = false): void {
  if (replace) window.history.replaceState({}, "", path);
  else window.history.pushState({}, "", path);
  window.dispatchEvent(new CustomEvent("futebas:navigate"));
}

function formatDate(value: string | null): string {
  if (!value) return "Data ainda não definida";
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" }).format(parsed);
}

function worldYear(value: string | null): string | null {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.slice(0, 4) : null;
}

function stageLabel(value: string | null): string {
  const labels: Record<string, string> = {
    world: "Preparando o mundo",
    clubs: "Organizando os clubes",
    players: "Carregando os jogadores",
    chosen_contracts: "Montando os contratos do seu clube",
    other_contracts: "Montando os contratos dos demais clubes",
    prepare_schedule: "Preparando os calendários",
    simulate_past: "Processando o período anterior à carreira",
    verify: "Conferindo os dados da carreira",
    publish: "Finalizando a carreira",
    done: "Carreira pronta"
  };
  return value ? labels[value] ?? "Preparação em andamento" : "Preparando o jogo";
}

function failureMessage(code: string | null): string {
  if (!code) return "Não foi possível concluir a preparação. Você pode tentar novamente.";
  const messages: Record<string, string> = {
    IDENTITY_ASSIGNMENT_MISSING: "Não foi possível concluir a preparação do elenco.",
    CALENDAR_START_MONTH_MISSING: "O calendário desta competição não informa o mês de início.",
    CALENDAR_START_MONTH_INVALID: "O calendário desta competição tem um mês de início inválido.",
    CALENDAR_SEASON_INVALID: "O calendário desta competição tem uma temporada inválida.",
    CALENDAR_METADATA_INVALID: "Os dados do calendário desta competição estão incompletos.",
    CALENDAR_TYPE_UNSUPPORTED: "O calendário desta competição ainda não pode iniciar um jogo.",
    INITIALIZATION_INTEGRITY_FAILED: "A conferência dos dados da carreira encontrou uma inconsistência."
  };
  return messages[code] ?? "Não foi possível concluir a preparação. Seus dados foram preservados.";
}

function compatibilityMessage(save: SaveView): string {
  if ([1, 2].includes(save.saveSchemaVersion)) {
    return save.compatibilityDiagnostic ?? "Esta carreira não pode ser carregada agora.";
  }
  return `Esta carreira usa o formato ${save.saveSchemaVersion}, que esta versão do jogo não consegue abrir. Os dados foram preservados para análise e recuperação.`;
}

function apiMessage(error: unknown): string {
  if (!(error instanceof SavesApiError)) return "Não foi possível concluir a solicitação. Tente novamente.";
  if (error.code === "network_unavailable") return "Não foi possível conectar ao serviço. Confira a conexão e tente novamente.";
  if (error.code === "save_limit_reached") return "As cinco vagas já estão ocupadas. Libere uma vaga antes de criar ou tentar novamente uma carreira.";
  if (error.code === "save_slot_taken") return "Essa vaga foi ocupada em outra aba. Atualizamos seus jogos; escolha outra vaga para continuar.";
  if (error.code === "revision_conflict") return "Esta carreira foi alterada em outra aba. O estado atualizado foi carregado; confira e envie novamente.";
  if (error.code === "catalog_reference_invalid") return "Essa opção não está mais disponível. Atualize a seleção e tente novamente.";
  if (error.code === "catalog_world_base_not_ready") return error.serverMessage ?? "A base do mundo está indisponível no momento. Nenhuma vaga foi ocupada; tente novamente depois da preparação.";
  if (error.code === "calendar_type_unavailable") return "Não há dados suficientes para calcular a data inicial desta divisão.";
  if (error.code === "calendar_data_invalid") return "Os dados de calendário desta competição precisam ser corrigidos antes de iniciar o jogo.";
  if (error.code === "catalog_club_not_found") return "O clube não está mais disponível. Atualize a lista.";
  if (error.code === "save_state_conflict") return error.serverMessage ?? "O estado atual da carreira não permite esta ação.";
  if (error.status === 404) return "Esta carreira não existe ou não pertence à sua conta.";
  if (error.status === 409) return "O estado deste jogo mudou em outra aba. Atualizamos as informações; confira antes de tentar novamente.";
  return "O serviço não conseguiu concluir esta solicitação. Tente novamente.";
}

export function SavesScreen({ session, notice, logoutPending, onLogout }: SavesScreenProps) {
  const [location, setLocation] = useState(() => ({ pathname: window.location.pathname, search: window.location.search }));
  const pathname = location.pathname;
  const [saves, setSaves] = useState<SaveView[]>([]);
  const [listState, setListState] = useState<ListState>("loading");
  const [listError, setListError] = useState<string | null>(null);
  const [detail, setDetail] = useState<SaveView | null>(null);
  const [detailState, setDetailState] = useState<"loading" | "loaded" | "error">("loading");
  const [detailError, setDetailError] = useState<string | null>(null);
  const [careerRefreshError, setCareerRefreshError] = useState<string | null>(null);
  const [detailAttempt, setDetailAttempt] = useState(0);
  const refreshSequence = useRef(0);
  const currentDetailRefreshSequence = useRef(0);
  const detailRefreshInFlight = useRef<number | null>(null);
  const currentDetail = useRef(detail);
  currentDetail.current = detail;
  const route = parseRoute(pathname, location.search);
  const routeIdentity = `${pathname}?${location.search}`;
  const routeIdentityRef = useRef(routeIdentity);
  if (routeIdentityRef.current !== routeIdentity) {
    routeIdentityRef.current = routeIdentity;
    currentDetailRefreshSequence.current += 1;
  }
  const currentRoute = useRef(route);
  currentRoute.current = route;
  const [confirmedFinance, setConfirmedFinance] = useState<{ saveId: string; overview: Overview } | null>(null);
  const deletedSlotFocus = useRef<number | null | undefined>(undefined);
  const routeDetail = detail?.id === (route.kind === "preparing" || route.kind === "career" ? route.saveId : null)
    ? detail
    : null;

  useEffect(() => {
    const onPopState = () => setLocation({ pathname: window.location.pathname, search: window.location.search });
    const onNavigate = () => setLocation({ pathname: window.location.pathname, search: window.location.search });
    window.addEventListener("popstate", onPopState);
    window.addEventListener("futebas:navigate", onNavigate);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("futebas:navigate", onNavigate);
    };
  }, []);

  useEffect(() => {
    setCareerRefreshError(null);
  }, [routeIdentity]);

  useEffect(() => {
    const slot = deletedSlotFocus.current;
    if (slot === undefined) return;
    deletedSlotFocus.current = undefined;
    const next = slot === null ? document.getElementById("saves-heading") : document.getElementById(`new-save-slot-${slot}`);
    next?.focus();
  }, [saves]);

  const refreshList = async () => {
    const sequence = ++refreshSequence.current;
    try {
      const rows = await listSaves();
      if (sequence !== refreshSequence.current) return;
      setSaves(rows);
      setListState("loaded");
      setListError(null);
    } catch (error) {
      if (sequence !== refreshSequence.current) return;
      setListState((current) => current === "loaded" ? current : "error");
      setListError(apiMessage(error));
    }
  };

  useEffect(() => {
    if (route.kind === "career") return;
    void refreshList();
    return () => { refreshSequence.current += 1; };
    // Route transitions need a new server read; refreshList reads current module state only.
  }, [route.kind]);

  const hasInitializing = saves.some((save) => save.status === "initializing");
  useEffect(() => {
    if (route.kind !== "list" || !hasInitializing) return;
    const timer = window.setInterval(() => void refreshList(), 1400);
    return () => window.clearInterval(timer);
  }, [route.kind, hasInitializing]);

  useEffect(() => {
    if (route.kind !== "preparing" && route.kind !== "career") {
      setDetail(null);
      return;
    }
    const controller = new AbortController();
    let current = true;
    setDetail(null);
    setDetailState("loading");
    setDetailError(null);

    const load = async () => {
      try {
        while (current) {
          const save = await getSave(route.saveId, controller.signal);
          if (!current) return;
          setDetail(save);
          setDetailState("loaded");
          setSaves((items) => items.some((item) => item.id === save.id)
            ? items.map((item) => item.id === save.id ? save : item)
            : [...items, save]);
          if (route.kind === "preparing" && save.status === "ready") {
            goTo(`/career/${save.id}`, true);
            return;
          }
          if (route.kind === "career" || save.status !== "initializing") return;
          await new Promise((resolve) => window.setTimeout(resolve, 1200));
        }
      } catch (error) {
        if (!current || (error instanceof DOMException && error.name === "AbortError")) return;
        setDetailState("error");
        setDetailError(apiMessage(error));
      }
    };
    void load();
    return () => {
      current = false;
      controller.abort();
    };
  }, [route.kind === "preparing" || route.kind === "career" ? route.saveId : null, route.kind, detailAttempt]);

  const occupiedSlots = new Set(saves.flatMap((save) => save.slotNumber === null ? [] : [save.slotNumber]));
  const freeSlots = 5 - occupiedSlots.size;

  const refreshOne = async (saveId: string): Promise<SaveView | null> => {
    try {
      const updated = await getSave(saveId);
      setSaves((items) => items.map((item) => item.id === saveId ? updated : item));
      if (detail?.id === saveId) setDetail(updated);
      return updated;
    } catch {
      return null;
    }
  };

  const acceptCareerDetail = useCallback((updated: SaveView, overview: Overview) => {
    setDetail(updated);
    setDetailState("loaded");
    setDetailError(null);
    setSaves((items) => items.map((item) => item.id === updated.id ? updated : item));
    setConfirmedFinance({ saveId: updated.id, overview });
    setCareerRefreshError(null);
  }, []);

  const reconcilePreviewRevision = useCallback(async (previousRevision: string, overview: Overview, signal: AbortSignal) => {
    const shown = currentDetail.current;
    if (!shown || shown.id !== overview.saveId || shown.club.id !== overview.clubId || shown.revision !== previousRevision ||
        shown.worldDate !== overview.gameDate || shown.clubCashCents !== overview.summary.cashCents) return false;
    const sequence = currentDetailRefreshSequence.current;
    const identity = routeIdentityRef.current;
    const eligible = () => {
      const active = currentRoute.current;
      return !signal.aborted && currentDetailRefreshSequence.current === sequence && detailRefreshInFlight.current !== sequence &&
        `${window.location.pathname}?${window.location.search}` === identity && currentDetail.current === shown &&
        active.kind === "career" && active.saveId === shown.id && !active.finance && !active.squad && !active.tactics && !active.sports;
    };
    if (!eligible()) return false;
    const readSignal = AbortSignal.any([signal, AbortSignal.timeout(careerRefreshTimeoutMs)]);
    const updated = await getSave(shown.id, readSignal);
    if (readSignal.aborted || !eligible() || !updated.canLoadAsReady || updated.id !== shown.id || updated.club.id !== shown.club.id ||
        updated.revision !== overview.revision || updated.worldDate !== overview.gameDate ||
        updated.clubCashCents !== overview.summary.cashCents) return false;
    acceptCareerDetail(updated, overview);
    return true;
  }, [acceptCareerDetail]);

  const refreshCurrentDetail = async (strict = false): Promise<void> => {
    if (route.kind !== "career") {
      if (strict) throw new Error("career-refresh-route-changed");
      return;
    }
    const requestedSaveId = route.saveId;
    const sequence = ++currentDetailRefreshSequence.current;
    detailRefreshInFlight.current = sequence;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), careerRefreshTimeoutMs);
    try {
      const knownClubId = detail?.id === requestedSaveId ? detail.club.id : null;
      const overlappingFinance = knownClubId
        ? getFinance(requestedSaveId, knownClubId, "month", "summary", 1, controller.signal).catch(() => null)
        : Promise.resolve(null);
      const updated = await getSave(requestedSaveId, controller.signal);
      if (sequence !== currentDetailRefreshSequence.current) {
        if (strict) throw new Error("career-refresh-superseded");
        return;
      }
      let overview: Overview;
      try {
        const candidate = await overlappingFinance;
        overview = candidate && candidate.saveId === updated.id && candidate.clubId === updated.club.id &&
          candidate.revision === updated.revision && candidate.gameDate === updated.worldDate
          ? candidate : await getFinance(updated.id, updated.club.id, "month", "summary", 1, controller.signal);
      } catch {
        throw new Error("finance-refresh-failed");
      }
      if (overview.saveId !== updated.id || overview.clubId !== updated.club.id || overview.revision !== updated.revision ||
          overview.gameDate !== updated.worldDate) {
        throw new Error("finance-refresh-failed");
      }
      const latestRoute = currentRoute.current;
      if (sequence !== currentDetailRefreshSequence.current || latestRoute.kind !== "career" || latestRoute.saveId !== requestedSaveId || updated.id !== requestedSaveId) {
        if (strict) throw new Error("career-refresh-superseded");
        return;
      }
      acceptCareerDetail(updated, overview);
    } catch (error) {
      if (sequence === currentDetailRefreshSequence.current) setCareerRefreshError(apiMessage(error));
      if (strict) throw error;
    } finally {
      if (detailRefreshInFlight.current === sequence) detailRefreshInFlight.current = null;
      window.clearTimeout(timeout);
    }
  };

  const acceptDeletedSave = (save: SaveView) => {
    deletedSlotFocus.current = save.slotNumber;
    setSaves(items => items.filter(item => item.id !== save.id));
    void refreshList();
  };

  const acceptCreatedSave = (save: SaveView) => {
    setSaves((items) => items.some((item) => item.id === save.id)
      ? items.map((item) => item.id === save.id ? save : item)
      : [save, ...items]);
    goTo(`/saves/${save.id}/preparing`);
  };

  return (
    <main className="game-shell">
      <section
        className={route.kind === "career" ? "career-route" : "game-panel"}
        aria-labelledby={route.kind === "career" ? undefined : "saves-heading"}
        aria-label={route.kind === "career" ? "Carreira" : undefined}
      >
        {route.kind !== "career" && (
          <>
            <div className="game-topline">
              <Brand />
              <div className="account-actions">
                <span className="account-login">{session.login}</span>
                <button className="secondary-button" type="button" onClick={onLogout} disabled={logoutPending}>
                  {logoutPending ? "Saindo…" : "Sair"}
                </button>
              </div>
            </div>
            {notice && <p className="form-message" role="alert">{notice}</p>}
          </>
        )}

        {route.kind === "list" && (
          <>
            <div className="page-heading">
              <div>
                <h1 id="saves-heading" tabIndex={-1}>Meus jogos</h1>
                <p className="muted-copy">{listState === "loaded" ? `${occupiedSlots.size} de 5 vagas em uso` : "Seus jogos aparecem aqui."}</p>
              </div>
            </div>

            {listState === "loading" && <p className="panel-state" role="status" aria-live="polite">Carregando seus jogos…</p>}
            {listState === "error" && (
              <div className="panel-state state-error" role="alert">
                <p>{listError ?? "Não foi possível consultar suas carreiras."}</p>
                <button className="secondary-button" type="button" onClick={() => void refreshList()}>Tentar novamente</button>
              </div>
            )}
            {listError && listState === "loaded" && <p className="form-message" role="alert">{listError}</p>}
            {listState === "loaded" && freeSlots === 0 && (
              <p className="limit-notice" role="status">Você já está usando as cinco vagas. Exclua uma carreira depois da confirmação para abrir outra vaga.</p>
            )}

            {listState === "loaded" && (
              <>
                <section className="slots-grid" aria-label="Cinco vagas de carreira">
                  {[1, 2, 3, 4, 5].map((slotNumber) => {
                    const save = saves.find((item) => item.slotNumber === slotNumber);
                    return save
                      ? <SaveCard key={save.id} save={save} onChange={refreshOne} onReplace={(next) => setSaves((items) => items.map((item) => item.id === next.id ? next : item))} onRefreshList={() => void refreshList()} onDeleted={acceptDeletedSave} onLoad={(id) => goTo(`/career/${id}`)} onPreparing={(id) => goTo(`/saves/${id}/preparing`)} />
                      : <article key={slotNumber} className="slot-card slot-empty">
                          <span className="slot-number">Vaga {slotNumber}</span>
                          <h2>Vaga livre</h2>
                          <button id={`new-save-slot-${slotNumber}`} className="primary-button" type="button" onClick={() => goTo(`/saves/new?slot=${slotNumber}`)}>Novo jogo</button>
                        </article>;
                  })}
                </section>

                {saves.some((save) => save.status === "failed" && save.slotNumber === null) && (
                  <section className="attention-section" aria-labelledby="attention-heading">
                    <h2 id="attention-heading">Carreiras que precisam de atenção</h2>
                    <div className="attention-list">
                      {saves.filter((save) => save.status === "failed" && save.slotNumber === null).map((save) => (
                        <SaveCard key={save.id} save={save} onChange={refreshOne} onReplace={(next) => setSaves((items) => items.map((item) => item.id === next.id ? next : item))} onRefreshList={() => void refreshList()} onDeleted={acceptDeletedSave} onLoad={(id) => goTo(`/career/${id}`)} onPreparing={(id) => goTo(`/saves/${id}/preparing`)} />
                      ))}
                    </div>
                  </section>
                )}

              </>
            )}
          </>
        )}

        {route.kind === "new" && (
          <NewSaveForm
            canCreate={listState === "loaded" && freeSlots > 0}
            requestedSlot={route.requestedSlot}
            occupiedSlots={[...occupiedSlots]}
            saves={saves}
            savesListState={listState}
            slotMessage={listState === "loaded" && freeSlots === 0 ? "As cinco vagas foram ocupadas. Volte ao painel para liberar uma vaga." : null}
            availabilityMessage={listState === "loading" ? "Confirmando as vagas da sua conta…" : listState === "error" ? "Não foi possível confirmar suas vagas. Volte ao painel e tente consultar novamente." : null}
            onBack={() => goTo("/saves")}
            onCreated={acceptCreatedSave}
            onRefreshSaves={() => void refreshList()}
          />
        )}

        {route.kind === "career" && routeDetail && detailState === "loaded" && routeDetail.canLoadAsReady && (
          route.sports === "calendar" ? <CalendarScreen key={routeDetail.id} save={routeDetail} search={location.search}/> :
            route.match ? <MatchScreen key={routeDetail.id} save={routeDetail} search={location.search} {...route.match}/> :
            route.sports === "competitions" ? <CompetitionsScreen key={routeDetail.id} save={routeDetail} search={location.search}/> :
            route.finance ? <FinanceScreen key={routeDetail.id} save={routeDetail}/> : route.tactics ? <TacticsScreen key={routeDetail.id} save={routeDetail} search={location.search}/> : route.squad ? <SquadScreen key={routeDetail.id} save={routeDetail} occurrenceId={route.occurrenceId} search={location.search} /> : <CareerHome
            save={routeDetail}
            login={session.login}
            notice={notice}
            refreshError={careerRefreshError}
            logoutPending={logoutPending}
            onLogout={onLogout}
            onMySaves={() => goTo("/saves")}
            onRetry={refreshCurrentDetail}
            onNewerFinanceOverview={reconcilePreviewRevision}
            confirmedFinance={confirmedFinance?.saveId === routeDetail.id ? confirmedFinance.overview : null}
          />
        )}

        {(route.kind === "preparing" || (route.kind === "career" && !(routeDetail && detailState === "loaded" && routeDetail.canLoadAsReady))) && (
          <section className="detail-view" aria-labelledby="detail-heading">
            <button className="text-button back-link" type="button" onClick={() => goTo("/saves")}>← Meus jogos</button>
            {detailState === "loading" && <p className="panel-state" role="status">Carregando o jogo…</p>}
            {detailState === "error" && (
              <div className="panel-state state-error" role="alert">
                <p>{detailError}</p>
                <button className="secondary-button" type="button" onClick={() => setDetailAttempt((attempt) => attempt + 1)}>Tentar novamente</button>
              </div>
            )}
            {routeDetail && detailState === "loaded" && route.kind === "preparing" && routeDetail.status === "initializing" && (
              <div className="preparing-card" aria-live="polite">
                <p className="auth-eyebrow">Vaga {routeDetail.slotNumber ?? "—"} · preparação em andamento</p>
                <h1 id="detail-heading">{routeDetail.club.name}</h1>
                <p className="detail-club">Gestor: {routeDetail.managerName}</p>
                <p className="stage-confirmation" role="status">{stageLabel(routeDetail.initializationStage)}</p>
                <p className="muted-copy">Você pode voltar ao painel enquanto o jogo fica pronto.</p>
                <button className="secondary-button" type="button" onClick={() => goTo("/saves")}>Voltar a Meus jogos</button>
              </div>
            )}
            {routeDetail && detailState === "loaded" && route.kind === "preparing" && routeDetail.status === "failed" && (
              <div className="preparing-card state-error">
                <p className="auth-eyebrow">Preparação interrompida</p>
                <h1 id="detail-heading">{routeDetail.club.name}</h1>
                <p className="detail-club">Gestor: {routeDetail.managerName}</p>
                <p>{failureMessage(routeDetail.failureCode)}</p>
                <button className="secondary-button" type="button" onClick={() => goTo("/saves")}>Ver opções no painel</button>
              </div>
            )}
            {routeDetail && detailState === "loaded" && route.kind === "career" && !routeDetail.canLoadAsReady && routeDetail.status === "initializing" && (
              <div className="preparing-card" aria-live="polite">
                <p className="auth-eyebrow">Vaga {routeDetail.slotNumber ?? "—"} · preparação em andamento</p>
                <h1 id="detail-heading">Carreira em preparação</h1>
                <p className="detail-club">{routeDetail.club.name}</p>
                <p className="stage-confirmation" role="status">{stageLabel(routeDetail.initializationStage)}</p>
                <button className="secondary-button" type="button" onClick={() => goTo("/saves")}>Meus jogos</button>
              </div>
            )}
            {routeDetail && detailState === "loaded" && route.kind === "career" && !routeDetail.canLoadAsReady && routeDetail.status === "failed" && (
              <div className="preparing-card state-error" role="alert">
                <p className="auth-eyebrow">Carreira preservada</p>
                <h1 id="detail-heading">Preparação interrompida</h1>
                <p>{failureMessage(routeDetail.failureCode)}</p>
                <button className="secondary-button" type="button" onClick={() => goTo("/saves")}>Ver opções em Meus jogos</button>
              </div>
            )}
            {routeDetail && detailState === "loaded" && route.kind === "career" && !routeDetail.canLoadAsReady && routeDetail.status === "ready" && (
              <div className="preparing-card state-error" role="alert">
                <p className="auth-eyebrow">Carreira preservada</p>
                <h1 id="detail-heading">Formato incompatível</h1>
                <p>{compatibilityMessage(routeDetail)}</p>
                <button className="secondary-button" type="button" onClick={() => goTo("/saves")}>Voltar a Meus jogos</button>
              </div>
            )}
          </section>
        )}
      </section>
    </main>
  );
}

interface NewSaveFormProps {
  canCreate: boolean;
  requestedSlot: number | null;
  occupiedSlots: number[];
  saves: SaveView[];
  savesListState: ListState;
  slotMessage: string | null;
  availabilityMessage: string | null;
  onBack(): void;
  onCreated(save: SaveView): void;
  onRefreshSaves(): void;
}

interface CreateIntent {
  key: string;
  body: { managerName: string; catalogVersion: string; clubId: string; slotNumber: number };
}

function NewSaveForm({ canCreate, requestedSlot, occupiedSlots, saves, savesListState, slotMessage, availabilityMessage, onBack, onCreated, onRefreshSaves }: NewSaveFormProps) {
  const [managerName, setManagerName] = useState("");
  const managerInput = useRef<HTMLInputElement>(null);
  const [managerNameError, setManagerNameError] = useState(false);
  const [slotNumber, setSlotNumber] = useState(() => requestedSlot ?? ([1, 2, 3, 4, 5].find((slot) => !occupiedSlots.includes(slot)) ?? 1));
  const [countries, setCountries] = useState<CatalogCountry[]>([]);
  const [catalogVersion, setCatalogVersion] = useState<string | null>(null);
  const [countryId, setCountryId] = useState("");
  const [divisionId, setDivisionId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [clubs, setClubs] = useState<Array<{ id: string; name: string }>>([]);
  const [clubsTotal, setClubsTotal] = useState(0);
  const [clubsState, setClubsState] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [clubsError, setClubsError] = useState<string | null>(null);
  const [selectedClub, setSelectedClub] = useState<{ id: string; name: string } | null>(null);
  const [preview, setPreview] = useState<ClubCalendarPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [countriesState, setCountriesState] = useState<"loading" | "loaded" | "error">("loading");
  const [countriesAttempt, setCountriesAttempt] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [intent, setIntent] = useState<CreateIntent | null>(null);
  const [slotConflict, setSlotConflict] = useState(false);
  const clubQuerySequence = useRef(0);

  useEffect(() => {
    if (requestedSlot !== null || !occupiedSlots.includes(slotNumber)) return;
    const nextFreeSlot = [1, 2, 3, 4, 5].find((slot) => !occupiedSlots.includes(slot));
    if (nextFreeSlot !== undefined) setSlotNumber(nextFreeSlot);
  }, [requestedSlot, occupiedSlots, slotNumber]);

  useEffect(() => {
    const controller = new AbortController();
    void getCatalogCountries(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setCountries(result.countries);
      setCatalogVersion(result.catalogVersion);
      setCountriesState("loaded");
      if (!result.catalogVersion) setFormError("As opções de jogo ainda não estão disponíveis.");
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setCountriesState("error");
      setFormError(apiMessage(error));
    });
    return () => controller.abort();
  }, [countriesAttempt]);

  useEffect(() => {
    if (!countryId || !divisionId) {
      setClubs([]);
      setClubsTotal(0);
      setClubsState("idle");
      return;
    }
    const controller = new AbortController();
    const sequence = ++clubQuerySequence.current;
    setClubsState("loading");
    setClubsError(null);
    const timer = window.setTimeout(() => {
      void searchCatalogClubs({ countryId, divisionId, search, page, signal: controller.signal })
        .then((result) => {
          if (controller.signal.aborted || sequence !== clubQuerySequence.current) return;
          if (catalogVersion && result.catalogVersion !== catalogVersion) {
            setClubsState("error");
            setClubsError("As opções mudaram enquanto você escolhia. Volte e abra “Novo jogo” novamente.");
            setClubs([]);
            return;
          }
          setClubs(result.items);
          setClubsTotal(result.total);
          setClubsState("loaded");
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted || sequence !== clubQuerySequence.current) return;
          setClubsState("error");
          setClubsError(apiMessage(error));
          setClubs([]);
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [countryId, divisionId, search, page, catalogVersion]);

  useEffect(() => {
    if (!selectedClub) {
      setPreview(null);
      setPreviewError(null);
      return;
    }
    const controller = new AbortController();
    setPreview(null);
    setPreviewError(null);
    void previewClubCalendar(selectedClub.id, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (catalogVersion && result.catalogVersion !== catalogVersion) {
        setPreviewError("As opções mudaram. Atualize a seleção antes de iniciar o jogo.");
        return;
      }
      setPreview(result);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setPreviewError(apiMessage(error));
    });
    return () => controller.abort();
  }, [selectedClub, catalogVersion, previewAttempt]);

  const selectedCountry = countries.find((country) => country.id === countryId);
  const selectedDivision = selectedCountry?.divisions.find((division) => division.id === divisionId);
  const maxPage = Math.max(1, Math.ceil(clubsTotal / 20));
  const slotOccupied = occupiedSlots.includes(slotNumber);
  const canSubmit = canCreate && !slotOccupied && countriesState === "loaded" && Boolean(selectedClub) &&
    Boolean(preview) && !previewError && !sending && catalogVersion === preview?.catalogVersion;

  const updateIntentFields = () => {
    setIntent(null);
    setFormError(null);
    setSlotConflict(false);
  };

  const submit = async () => {
    if (sendingRef.current) return;
    const trimmedName = managerName.trim();
    if (!trimmedName) {
      setManagerNameError(true);
      managerInput.current?.focus();
      return;
    }
    if (!canSubmit || !preview || !selectedClub) return;
    const body = {
      managerName: trimmedName,
      catalogVersion: preview.catalogVersion,
      clubId: selectedClub.id,
      slotNumber
    };
    const currentIntent = intent &&
      intent.body.managerName === body.managerName &&
      intent.body.catalogVersion === body.catalogVersion &&
      intent.body.clubId === body.clubId &&
      intent.body.slotNumber === body.slotNumber
      ? intent
      : { key: crypto.randomUUID(), body };
    sendingRef.current = true;
    setSending(true);
    setIntent(currentIntent);
    setFormError(null);
    try {
      const save = await createSave(currentIntent.body, currentIntent.key);
      setIntent(null);
      onCreated(save);
    } catch (error) {
      setFormError(apiMessage(error));
      if (error instanceof SavesApiError && error.code === "save_limit_reached") onRefreshSaves();
      if (error instanceof SavesApiError && error.code === "save_slot_taken") {
        setSlotConflict(true);
        onRefreshSaves();
      }
      if (error instanceof SavesApiError && error.status !== null && error.status < 500 && error.code !== "network_unavailable") {
        setIntent(null);
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  return (
    <section className="new-save-view" aria-labelledby="new-save-heading">
      <button className="text-button back-link" type="button" onClick={onBack}>← Meus jogos</button>
      <div className="new-save-heading">
        <div>
          <p className="auth-eyebrow">Vaga {slotNumber}</p>
          <h1 id="new-save-heading">Novo jogo</h1>
        </div>
      </div>

      {slotMessage && <p className="limit-notice" role="alert">{slotMessage}</p>}
      {availabilityMessage && <p className="inline-help" role="status">{availabilityMessage}</p>}
      {countriesState === "loading" && <p className="panel-state" role="status">Consultando países e divisões…</p>}
      {countriesState === "error" && (
        <div className="panel-state state-error" role="alert">
          <p>{formError}</p>
          <button className="secondary-button" type="button" onClick={() => { setCountriesState("loading"); setCountriesAttempt((value) => value + 1); }}>Tentar novamente</button>
        </div>
      )}

      {countriesState === "loaded" && (
        <form className="new-save-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <div className="form-field">
            <label htmlFor="manager-name">Nome do gestor</label>
            <input id="manager-name" ref={managerInput} maxLength={80} value={managerName} autoComplete="off"
              aria-invalid={managerNameError || undefined} aria-describedby={managerNameError ? "manager-name-error" : undefined}
              onChange={(event) => { setManagerName(event.target.value); setManagerNameError(false); updateIntentFields(); }} />
            {managerNameError && <p id="manager-name-error" className="form-message" role="alert">Informe o nome do gestor.</p>}
          </div>

          <div className="selection-grid">
            <CatalogPicker
              id="country-choice"
              label="País"
              placeholder="Escolha um país"
              options={countries.map((country) => ({ id: country.id, name: country.name }))}
              selectedId={countryId}
              disabled={false}
              showFlags
              onChange={(value) => {
                if (value === countryId) return;
                setCountryId(value);
                setDivisionId("");
                setPage(1);
                setSearch("");
                setSelectedClub(null);
                updateIntentFields();
              }}
            />
            <CatalogPicker
              id="division-choice"
              label="Divisão"
              placeholder="Escolha uma divisão"
              options={selectedCountry?.divisions.map((division) => ({ id: division.id, name: division.name })) ?? []}
              selectedId={divisionId}
              disabled={!selectedCountry}
              onChange={(value) => {
                if (value === divisionId) return;
                setDivisionId(value);
                setPage(1);
                setSearch("");
                setSelectedClub(null);
                updateIntentFields();
              }}
            />
          </div>

          <div className="form-field slot-choice-field">
            <label htmlFor="slot-choice">Vaga do jogo</label>
            <select id="slot-choice" value={slotNumber} onChange={(event) => {
              setSlotNumber(Number(event.target.value));
              updateIntentFields();
            }}>
              {[1, 2, 3, 4, 5].map((slot) => {
                const save = saves.find((item) => item.slotNumber === slot);
                const year = save ? worldYear(save.worldDate) : null;
                const saveStatus = savesListState === "loaded"
                  ? save
                    ? year
                      ? `${save.club.name} - ANO ${year}`
                      : save.status === "initializing"
                        ? `${save.club.name} - Preparando`
                        : `${save.club.name} - Data indisponível`
                    : "Livre"
                  : savesListState === "loading" ? "Consultando" : "Indisponível";
                return (
                  <option key={slot} value={slot} disabled={savesListState !== "loaded" || Boolean(save)}>
                    Vaga {slot} · {saveStatus}
                  </option>
                );
              })}
            </select>
            {slotOccupied && <p className="form-message" role="alert">Essa vaga está ocupada. Escolha uma vaga livre para iniciar o jogo.</p>}
            {slotConflict && <p className="inline-help" role="status">Atualizamos os jogos da sua conta. Confira as vagas livres acima.</p>}
          </div>

          <div className="form-field club-search-field">
            <label htmlFor="club-search">Buscar clube</label>
            <input id="club-search" type="search" value={search} disabled={!divisionId} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Digite parte do nome" />
          </div>

          {!divisionId && <p className="inline-help">Escolha o país e a divisão para consultar os clubes.</p>}
          {clubsState === "loading" && <p className="inline-help" role="status">Consultando clubes…</p>}
          {clubsState === "error" && <p className="form-message" role="alert">{clubsError}</p>}
          {clubsState === "loaded" && clubsTotal === 0 && <p className="inline-help">Nenhum clube encontrado nesta divisão com esse filtro.</p>}
          {clubsState === "loaded" && clubs.length > 0 && (
            <div className="club-picker" role="group" aria-label="Resultados de clubes">
              {clubs.map((club) => (
                <button
                  className={`club-option${selectedClub?.id === club.id ? " selected" : ""}`}
                  key={club.id}
                  type="button"
                  aria-pressed={selectedClub?.id === club.id}
                  onClick={() => { setSelectedClub(club); updateIntentFields(); }}
                >
                  <span className="club-identity"><ClubCrest catalogVersion={catalogVersion} clubId={club.id} name={club.name} /><span>{club.name}</span></span><span aria-hidden="true">{selectedClub?.id === club.id ? "✓" : "＋"}</span>
                </button>
              ))}
            </div>
          )}
          {clubsState === "loaded" && clubsTotal > 20 && (
            <nav className="pagination-controls" aria-label="Paginação dos clubes">
              <button className="secondary-button" type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Anterior</button>
              <span>Página {page} de {maxPage} · {clubsTotal} clubes</span>
              <button className="secondary-button" type="button" disabled={page >= maxPage} onClick={() => setPage((value) => Math.min(maxPage, value + 1))}>Próxima</button>
            </nav>
          )}

          {selectedClub && (
            <section className="creation-preview" aria-labelledby="preview-heading">
              <p className="auth-eyebrow">Confirme sua escolha</p>
              <div className="club-identity"><ClubCrest catalogVersion={catalogVersion} clubId={selectedClub.id} name={selectedClub.name} size={56} /><h2 id="preview-heading">{selectedClub.name}</h2></div>
              <p>Gestor: {managerName.trim() || "—"}</p>
              <p>{selectedCountry?.name ?? "País"} · {selectedDivision?.name ?? "Divisão"}</p>
              {!preview && !previewError && <p className="inline-help" role="status">Calculando a data de início…</p>}
              {previewError && <p className="form-message" role="alert">{previewError}</p>}
              {previewError && <button className="secondary-button" type="button" onClick={() => setPreviewAttempt((attempt) => attempt + 1)}>Tentar prévia novamente</button>}
              {preview && (
                <>
                  <p className="preview-date">Início: <strong>{formatDate(preview.worldDate)}</strong></p>
                  <p className="coverage-note">A cobertura esportiva pode variar entre as competições.</p>
                </>
              )}
            </section>
          )}

          {formError && <p className="form-message" role="alert">{formError}</p>}
          <div className="form-actions">
            <button className="secondary-button" type="button" onClick={onBack}>Cancelar</button>
            <button className="primary-button" type="submit" disabled={!canSubmit}>
              {sending ? "Iniciando jogo…" : intent ? "Tentar iniciar novamente" : "Iniciar jogo"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

interface SaveCardProps {
  save: SaveView;
  onChange(saveId: string): Promise<SaveView | null>;
  onReplace(save: SaveView): void;
  onRefreshList(): void;
  onDeleted(save: SaveView): void;
  onLoad(saveId: string): void;
  onPreparing(saveId: string): void;
}

function SaveCard({ save, onChange, onReplace, onRefreshList, onDeleted, onLoad, onPreparing }: SaveCardProps) {
  const [editing, setEditing] = useState(false);
  const [renameValue, setRenameValue] = useState(save.managerName);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameIntent, setRenameIntent] = useState<{ name: string; revision: string; key: string } | null>(null);
  const [retryBusy, setRetryBusy] = useState(false);
  const [retryIntent, setRetryIntent] = useState<{ revision: string; key: string } | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [deletePrompt, setDeletePrompt] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const deleteInFlight = useRef(false);
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const cancelDeleteButton = useRef<HTMLButtonElement>(null);
  const confirmDeleteButton = useRef<HTMLButtonElement>(null);
  const [deleteIntent, setDeleteIntent] = useState<{ revision: string; key: string } | null>(null);

  useEffect(() => {
    if (!editing) setRenameValue(save.managerName);
  }, [save.managerName, editing]);

  const statusLabel = save.status === "initializing" ? "Preparando jogo"
    : save.status === "ready" && save.canLoadAsReady ? "Pronto"
      : save.status === "ready" ? "Formato incompatível"
        : "Preparação falhou";

  const submitRename = async () => {
    if (renameBusy || !renameValue.trim()) return;
    const intent = renameIntent && renameIntent.name === renameValue.trim() && renameIntent.revision === save.revision
      ? renameIntent
      : { name: renameValue.trim(), revision: save.revision, key: crypto.randomUUID() };
    setRenameBusy(true);
    setRenameError(null);
    setRenameIntent(intent);
    try {
      const updated = await renameSave(save.id, { managerName: intent.name, expectedRevision: intent.revision }, intent.key);
      onReplace(updated);
      setRenameIntent(null);
      setEditing(false);
    } catch (error) {
      setRenameError(apiMessage(error));
      if (error instanceof SavesApiError && error.code === "revision_conflict") {
        await onChange(save.id);
        setRenameIntent(null);
      } else if (error instanceof SavesApiError && error.status !== null && error.status < 500) {
        setRenameIntent(null);
      }
    } finally {
      setRenameBusy(false);
    }
  };

  const retry = async () => {
    if (retryBusy) return;
    const intent = retryIntent?.revision === save.revision
      ? retryIntent
      : { revision: save.revision, key: crypto.randomUUID() };
    setRetryBusy(true);
    setCardError(null);
    setRetryIntent(intent);
    try {
      const updated = await retrySave(save.id, intent.revision, intent.key);
      onReplace(updated);
      setRetryIntent(null);
      onPreparing(save.id);
    } catch (error) {
      setCardError(apiMessage(error));
      if (error instanceof SavesApiError && error.code === "save_limit_reached") {
        setRetryIntent(null);
        onRefreshList();
        await onChange(save.id);
      } else if (error instanceof SavesApiError && error.code === "revision_conflict") {
        setRetryIntent(null);
        onRefreshList();
        await onChange(save.id);
      } else if (error instanceof SavesApiError && error.status !== null && error.status < 500) {
        setRetryIntent(null);
      }
    } finally {
      setRetryBusy(false);
    }
  };

  useEffect(() => {
    const dialog = deleteDialog.current;
    if (deletePrompt && dialog && !dialog.open) {
      dialog.showModal();
      cancelDeleteButton.current?.focus();
    }
  }, [deletePrompt]);

  const cancelDelete = () => {
    if (deleteInFlight.current) return;
    deleteDialog.current?.close();
    setDeletePrompt(false);
    setCardError(null);
    deleteTrigger.current?.focus();
  };

  const confirmDelete = async () => {
    if (deleteInFlight.current) return;
    const intent = deleteIntent?.revision === save.revision
      ? deleteIntent
      : { revision: save.revision, key: crypto.randomUUID() };
    deleteInFlight.current = true;
    setDeleteBusy(true);
    setCardError(null);
    setDeleteIntent(intent);
    try {
      await deleteSave(save.id, intent.revision, intent.key);
      deleteDialog.current?.close();
      setDeletePrompt(false);
      setDeleteIntent(null);
      onDeleted(save);
    } catch (error) {
      setCardError(apiMessage(error));
      if (error instanceof SavesApiError && error.code === "revision_conflict") {
        setDeleteIntent(null);
        await onChange(save.id);
      } else if (error instanceof SavesApiError && error.status !== null && error.status < 500) {
        setDeleteIntent(null);
      }
    } finally {
      deleteInFlight.current = false;
      setDeleteBusy(false);
    }
  };

  return (
    <article className={`slot-card save-card status-${save.status}`} aria-label={`Jogo ${save.club.name}, gestor ${save.managerName}, ${statusLabel}`}>
      {save.slotNumber !== null && <span className="slot-number">Vaga {save.slotNumber}</span>}
      <div className="save-card-title-row">
        <span className={`status-pill status-pill-${save.status}`}>{statusLabel}</span>
      </div>
      <div className="club-identity"><ClubCrest catalogVersion={save.catalogVersion} clubId={save.club.id} name={save.club.name} size={48} /><h2>{save.club.name}{worldYear(save.worldDate) ? ` · ${worldYear(save.worldDate)}` : ""}</h2></div>
      <p className="save-manager">Gestor: {save.managerName}</p>

      {save.status === "initializing" && (
        <div className="save-card-state">
          <span className="small-spinner" aria-hidden="true" />
          <p role="status">{stageLabel(save.initializationStage)}</p>
        </div>
      )}
      {save.status === "ready" && save.canLoadAsReady && <p className="save-world-date">{formatDate(save.worldDate)}</p>}
      {save.status === "failed" && <p className="failure-copy">{failureMessage(save.failureCode)}</p>}
      {save.status === "ready" && !save.canLoadAsReady && (
        <p className="failure-copy">{compatibilityMessage(save)}</p>
      )}

      <div className="save-card-actions">
        {save.canLoadAsReady && <button className="primary-button card-primary-action" type="button" onClick={() => onLoad(save.id)}>Continuar jogo</button>}
        {save.status === "initializing" && <button className="primary-button card-primary-action" type="button" onClick={() => onPreparing(save.id)}>Acompanhar preparação</button>}
        {save.status === "failed" && [1, 2].includes(save.saveSchemaVersion) && <button className="primary-button card-primary-action" type="button" onClick={() => void retry()} disabled={retryBusy}>{retryBusy ? "Solicitando…" : "Tentar novamente"}</button>}
        {save.status === "failed" && save.slotNumber === null && <p className="inline-help">Uma vaga está livre no painel. Você também pode tentar novamente este jogo.</p>}
        {[1, 2].includes(save.saveSchemaVersion) && <button className="text-button" type="button" onClick={() => { setEditing((value) => !value); setRenameError(null); }} aria-expanded={editing}>Editar gestor</button>}
        {[1, 2].includes(save.saveSchemaVersion) && <button className="text-button danger-text" type="button" ref={deleteTrigger} onClick={() => { setCardError(null); setDeletePrompt(true); }}>Excluir</button>}
      </div>

      {editing && (
        <form className="inline-edit-form" onSubmit={(event) => { event.preventDefault(); void submitRename(); }}>
          <label htmlFor={`rename-${save.id}`}>Nome do gestor</label>
          <input id={`rename-${save.id}`} maxLength={80} value={renameValue} onChange={(event) => {
            setRenameValue(event.target.value);
            setRenameIntent(null);
            setRenameError(null);
          }} />
          {renameError && <p className="form-message" role="alert">{renameError}</p>}
          <div className="inline-actions">
            <button className="secondary-button" type="button" onClick={() => setEditing(false)}>Cancelar</button>
            <button className="secondary-button" type="submit" disabled={renameBusy}>{renameBusy ? "Salvando…" : "Salvar nome"}</button>
          </div>
        </form>
      )}

      {cardError && <p className="form-message" role="alert">{cardError}</p>}
      {deletePrompt && (
        <dialog ref={deleteDialog} role="alertdialog" className="confirm-dialog" aria-labelledby={`delete-title-${save.id}`} aria-describedby={`delete-copy-${save.id}`}
          onCancel={event => { event.preventDefault(); cancelDelete(); }}
          onKeyDown={event => {
            if (event.key !== "Tab") return;
            const cancel = cancelDeleteButton.current;
            const confirm = confirmDeleteButton.current;
            if (event.shiftKey && event.target === cancel && !deleteBusy) {
              event.preventDefault(); confirm?.focus();
            } else if ((!event.shiftKey && event.target === confirm) || deleteBusy) {
              event.preventDefault(); cancel?.focus();
            }
          }}>
          <h3 id={`delete-title-${save.id}`}>Excluir jogo?</h3>
          <p id={`delete-copy-${save.id}`}>O jogo de {save.club.name} será removido do painel e sua vaga ficará disponível.</p>
          {cardError && <p className="form-message" role="alert">{cardError}</p>}
          <div className="inline-actions">
            <button className="secondary-button" type="button" ref={cancelDeleteButton} aria-disabled={deleteBusy} onClick={cancelDelete}>Cancelar</button>
            <button className="danger-button" type="button" ref={confirmDeleteButton} disabled={deleteBusy} onClick={() => void confirmDelete()}>{deleteBusy ? "Excluindo…" : "Confirmar exclusão"}</button>
          </div>
        </dialog>
      )}
    </article>
  );
}

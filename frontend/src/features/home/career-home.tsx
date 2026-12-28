import { ClubCrest } from "../club-crest/club-crest.js";
import { SquadPreview, navigateCareer } from "../squad/squad-screen.js";
import { Brand } from "../auth/login-screen.js";
import { FinancePreview } from "../finance/finance-screen.js";
import type { Overview } from "../finance/finance-api.js";
import { WorldTimeControls } from "./world-time-controls.js";
import type { SaveView } from "../../api/saves-api.js";
import { type PointerEvent as ReactPointerEvent } from "react";
import { SportsHomePreview } from "../calendar/sports-home-preview.js";
import { rememberSportsLink, sportsHref, useSportsFocus } from "../calendar/sports-navigation.js";
import { useSports, type SportsSummary } from "../calendar/sports-query.js";
import "./career-home.css";

type CareerPanelGroup = "Jornada" | "Elenco" | "Gestão" | "Clube" | "Competições";
type CareerPanelId = "next-match" | "calendar" | "squad-tactics" | "transfers" | "staff" | "training" | "news" | "stadium" | "academy" | "finances" | "sponsorships" | "competitions" | "club-statistics";

interface CareerPanel {
  id: CareerPanelId;
  title: string;
  group: CareerPanelGroup;
  description: string;
  destination: { href: string; label: string } | null;
  featured?: "match" | "calendar" | "finance";
  summary?: "club-cash";
}

const careerPanels: readonly CareerPanel[] = [
  { id: "next-match", title: "Próxima partida", group: "Jornada", description: "O próximo confronto aparecerá aqui quando houver calendário confirmado.", destination: null, featured: "match" },
  { id: "calendar", title: "Calendário", group: "Jornada", description: "Temporada anual da carreira.", destination: null, featured: "calendar" },
  { id: "squad-tactics", title: "Elenco e táticas", group: "Elenco", description: "Jogadores, formação e posicionamento.", destination: null },
  { id: "transfers", title: "Transferências", group: "Elenco", description: "Mercado, negociações e contratos.", destination: null },
  { id: "staff", title: "Funcionários", group: "Gestão", description: "Comissão técnica e direção de futebol.", destination: null },
  { id: "training", title: "Treinamento e evolução", group: "Elenco", description: "Profissionais e categorias de base.", destination: null },
  { id: "news", title: "Redes sociais e notícias", group: "Clube", description: "Imprensa, repercussão e torcida no save.", destination: null },
  { id: "stadium", title: "Estádio", group: "Clube", description: "Ingressos, capacidade e instalações.", destination: null },
  { id: "academy", title: "Categorias de base", group: "Elenco", description: "Desenvolvimento dos atletas juniores.", destination: null },
  { id: "finances", title: "Financeiro", group: "Gestão", description: "Saldo atual desta carreira.", destination: null, featured: "finance", summary: "club-cash" },
  { id: "sponsorships", title: "Patrocínios", group: "Gestão", description: "Contratos e condições comerciais.", destination: null },
  { id: "competitions", title: "Competições", group: "Competições", description: "Ligas, copas e torneios.", destination: null },
  { id: "club-statistics", title: "Estatísticas do clube", group: "Competições", description: "Histórico e estatísticas da carreira.", destination: null }
];

interface CareerHomeProps {
  save: SaveView;
  login: string;
  notice: string | null;
  refreshError: string | null;
  logoutPending: boolean;
  onLogout(): void;
  onMySaves(): void;
  onRetry(strict?: boolean): Promise<void>;
  onNewerFinanceOverview(previousRevision: string, overview: Overview, signal: AbortSignal): Promise<boolean>;
  confirmedFinance: Overview | null;
}

function formatWorldDate(value: string | null): string {
  if (!value) return "Data indisponível";
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return "Data indisponível";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" }).format(parsed);
}

function formatClubCash(cents: string | null): string | null {
  if (cents === null || !/^-?\d+$/.test(cents)) return null;
  const amount = BigInt(cents);
  const absolute = amount < 0n ? -amount : amount;
  const whole = absolute / 100n;
  const fractional = (absolute % 100n).toString().padStart(2, "0");
  const groupedWhole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(whole);
  return `${amount < 0n ? "−" : ""}R$\u00a0${groupedWhole},${fractional}`;
}

function updatePanelPointer(event: ReactPointerEvent<HTMLElement>): void {
  if (event.nativeEvent.pointerType !== "mouse") return;
  const bounds = event.currentTarget.getBoundingClientRect();
  const x = Math.round(((event.clientX - bounds.left) / bounds.width) * 10_000) / 100;
  const y = Math.round(((event.clientY - bounds.top) / bounds.height) * 10_000) / 100;
  event.currentTarget.style.setProperty("--pointer-x", `${x}%`);
  event.currentTarget.style.setProperty("--pointer-y", `${y}%`);
}

function PanelIllustration({ id }: { id: CareerPanelId }) {
  const shared = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (id) {
    case "next-match":
      return <svg viewBox="0 0 520 270" {...shared}>
        <path className="art-beam" d="M26 0h116l72 241H0zM394 0h96l30 236H324z" />
        <path className="art-pitch-fill" d="M145 37h302l55 203H72z" />
        <path className="art-line" d="M145 37h302l55 203H72zM277 37l-5 203m-78-102h160m-100-35a42 42 0 0 0-2 69m0 0a42 42 0 0 0 2-69m-87-66v132h50V91h-50m241-54v203h-50V91h50" />
        <path className="art-stands" d="M54 247h440M40 258h461" />
        <circle className="art-ball" cx="277" cy="139" r="9" />
      </svg>;
    case "calendar":
      return <svg viewBox="0 0 220 170" {...shared}>
        <rect className="art-card-fill" x="38" y="24" width="145" height="125" rx="12" />
        <path className="art-line" d="M38 61h145M72 16v22m77-22v22M62 81h13m15 0h13m15 0h13m15 0h13M62 101h13m15 0h13m15 0h13m15 0h13M62 121h13m15 0h13m15 0h13" />
      </svg>;
    case "squad-tactics":
      return <svg viewBox="0 0 220 170" {...shared}>
        <rect className="art-pitch-fill" x="25" y="22" width="170" height="126" rx="7" />
        <path className="art-line" d="M110 22v126m-85-63h170m-143-28v56h20V57H52m116 0v56h-20V57h20" />
        <g className="art-player"><circle cx="74" cy="50" r="8"/><circle cx="146" cy="50" r="8"/><circle cx="110" cy="67" r="8"/><circle cx="72" cy="97" r="8"/><circle cx="148" cy="97" r="8"/><circle cx="110" cy="118" r="8"/><circle cx="49" cy="72" r="8"/><circle cx="171" cy="72" r="8"/></g>
      </svg>;
    case "transfers":
      return <svg viewBox="0 0 220 170" {...shared}>
        <path className="art-line art-arrow" d="M26 48h77m0 0L87 34m16 14L87 62M194 122h-77m0 0 16-14m-16 14 16 14" />
        <path className="art-shirt-fill" d="m78 74 21-13 11 9 11-9 21 13 19 12-12 20-14-8v53H85V98l-14 8-12-20z" />
        <path className="art-line" d="M99 61c2 11 20 11 22 0" />
      </svg>;
    case "staff":
      return <svg viewBox="0 0 220 170" {...shared}>
        <path className="art-bench" d="M44 107h125m-114 0v28m100-28v28M54 94h100v13H54zM64 94V70h26v24m16 0V70h27v24" />
        <circle className="art-fill" cx="81" cy="53" r="12"/><circle className="art-fill" cx="128" cy="53" r="12"/>
        <path className="art-line" d="M171 40c12 8 12 26 0 34m7-40c17 13 17 35 0 48m-5-21v12l-11 8V52l11-8z" />
      </svg>;
    case "training":
      return <svg viewBox="0 0 220 170" {...shared}>
        <path className="art-route" d="M34 135c47 0 29-75 75-75s30 49 80 49" />
        <path className="art-cone" d="m44 107 16 28H28zm63-62 15 27H92zm74 47 15 27h-31z" />
        <circle className="art-dot" cx="39" cy="81" r="5"/><circle className="art-dot" cx="148" cy="61" r="4"/><circle className="art-dot" cx="174" cy="82" r="4"/>
      </svg>;
    case "news":
      return <svg viewBox="0 0 220 170" {...shared}>
        <rect className="art-mic-fill" x="86" y="30" width="48" height="68" rx="24" />
        <path className="art-line" d="M72 73v7a38 38 0 0 0 76 0v-7m-38 45v27m-23 0h46m-23-27v27m49-78c20 21 20 47 0 68M57 53c-20 21-20 47 0 68" />
        <path className="art-mic-detail" d="M100 42v33m12-33v33m12-33v33" />
      </svg>;
    case "stadium":
      return <svg viewBox="0 0 220 170" {...shared}>
        <path className="art-line" d="M28 126c10-51 45-79 82-79s72 28 82 79M39 127h142M51 106h118M64 87h92M83 68h54M29 131h162v14H29z" />
        <path className="art-beam" d="m36 23 39 15-3 11-40-13zm109 15 39-15 4 13-40 13z" />
        <path className="art-light" d="m42 45 27 19m109-19-27 19" />
        <path className="art-seats" d="M58 118v8m19-8v8m19-8v8m28-8v8m19-8v8m19-8v8" />
      </svg>;
    case "academy":
      return <svg viewBox="0 0 220 170" {...shared}>
        <path className="art-youth-shirt" d="m74 64 20-13 16 10 16-10 20 13 16 11-12 19-14-7v51H84V87l-14 7-12-19z" />
        <path className="art-line" d="M94 51c2 13 30 13 32 0M164 44l20-20m-19 1 19-1 1 19" />
        <path className="art-star" d="m185 81 4 9 10 1-8 6 3 10-9-5-8 5 2-10-7-6 10-1z" />
      </svg>;
    case "finances":
      return <svg viewBox="0 0 220 170" {...shared}>
        <path className="art-ledger" d="M46 24h128v125H46zM61 24v125" />
        <path className="art-line" d="M76 51h78M76 74h78M76 97h78M76 120h34" />
        <ellipse className="art-money" cx="145" cy="106" rx="13" ry="6" />
        <path className="art-money" d="M132 106v21c0 3 6 6 13 6s13-3 13-6v-21m-26 10c0 3 6 6 13 6s13-3 13-6" />
      </svg>;
    case "sponsorships":
      return <svg viewBox="0 0 220 170" {...shared}>
        <path className="art-shirt-fill art-shirt-blank" d="m74 52 20-13 16 10 16-10 20 13 20 12-13 22-14-8v69H81V78l-14 8-13-22z" />
        <path className="art-line" d="M94 39c2 12 30 12 32 0M92 93h37m-37 10h37" />
      </svg>;
    case "competitions":
      return <svg viewBox="0 0 220 170" {...shared}>
        <path className="art-cup" d="M78 31h64v21c0 27-12 43-32 49-20-6-32-22-32-49zm0 12H51v11c0 21 12 32 36 34m55-45h27v11c0 21-12 32-36 34m-25 17v18m-23 0h46m-44 15h42" />
        <path className="art-line" d="M51 46H39v67h12m119-67h12v67h-12" />
      </svg>;
    case "club-statistics":
      return <svg viewBox="0 0 220 170" {...shared}>
        <path className="art-line" d="M35 141h151M48 141V96h24v45m21 0V72h24v69m21 0V48h24v93" />
      </svg>;
  }
}

export function CareerHome({ save, login, notice, refreshError, logoutPending, onLogout, onMySaves, onRetry, onNewerFinanceOverview, confirmedFinance }: CareerHomeProps) {
  const clubCash = formatClubCash(save.clubCashCents);
  const sports = useSports<SportsSummary>(save, "sports-summary");
  useSportsFocus(Boolean(sports.data), save.id);
  const preview = sports.data?.preview;
  const competitions = new URLSearchParams();
  if (preview?.kind === "table" || preview?.kind === "tie") {
    const { competition } = preview;
    if (competition.editionId) competitions.set("edition", competition.editionId);
    if (competition.scope) competitions.set("scope", competition.scope);
    if (competition.countryId) competitions.set("countryId", competition.countryId);
    if (competition.region) competitions.set("region", competition.region);
    competitions.set("tab", preview.kind === "table" ? "table" : "results");
    const phaseId = preview.kind === "table" ? preview.phaseId : preview.match.phaseId;
    const groupId = preview.kind === "table" ? preview.groupId : preview.match.groupId;
    if (phaseId) competitions.set("phaseId", phaseId);
    if (groupId) competitions.set("groupId", groupId);
  }

  return (
    <section className="career-home" aria-labelledby="career-club-heading">
      <header className="career-topbar">
        <Brand />
        <div className="career-actions">
          <span className="career-login">{login}</span>
          <button className="secondary-button career-saves-button" type="button" onClick={onMySaves}>Meus jogos</button>
          <button className="secondary-button career-logout-button" type="button" onClick={onLogout} disabled={logoutPending}>{logoutPending ? "Saindo…" : "Sair"}</button>
        </div>
      </header>

      {notice && <p className="form-message career-notice" role="alert">{notice}</p>}

      <section className="career-hero" aria-label="Identidade da carreira">
        <div className="career-identity">
          <p className="career-eyebrow"><span aria-hidden="true" className="career-live-dot" />Jogo pronto · vaga {save.slotNumber ?? "—"}</p>
          <p className="career-save-name">Gestor: {save.managerName}</p>
          <div className="career-club-lockup">
            <ClubCrest catalogVersion={save.catalogVersion} clubId={save.club.id} name={save.club.name} size={64} />
            <h1 id="career-club-heading">{save.club.name}</h1>
          </div>
        </div>

        <dl className="career-essentials">
          <div className="career-essential career-essential-date">
            <dt>Data mundial</dt>
            <dd>{formatWorldDate(save.worldDate)}</dd>
          </div>
          <div className={`career-essential career-essential-cash${clubCash?.startsWith("−") ? " career-essential-cash--negative" : ""}`}>
            <dt>Caixa do clube</dt>
            {clubCash === null ? (
              <dd className="career-cash-unavailable">
                <span>Saldo indisponível</span>
                {refreshError && <p role="alert">{refreshError}</p>}
                <button className="career-inline-retry" type="button" onClick={() => void onRetry()}>
                  {refreshError ? "Tentar novamente" : "Atualizar dados da carreira"}
                </button>
              </dd>
            ) : <dd className="money-value career-money-value" title={clubCash}>{clubCash}</dd>}
          </div>
        </dl>
      </section>

      <WorldTimeControls key={save.id} saveId={save.id} initialWorldDate={save.worldDate} onUpdated={() => onRetry(true)}/>
      <section className="career-catalog" aria-labelledby="career-catalog-heading">
        <div className="career-catalog-heading">
          <h2 id="career-catalog-heading">Áreas do clube</h2>
          <div className="career-sports-actions">
            <button type="button" className="career-inline-retry" onClick={sports.retry}>Atualizar agenda</button>
            <p className="career-catalog-note">Os demais módulos serão liberados nas próximas etapas.</p>
          </div>
        </div>

        {sports.error && <div className="sports-home-error" role="alert">
          <p>{sports.error}</p><button type="button" onClick={sports.retry}>Atualizar dados esportivos</button>
        </div>}
        <div className="career-panel-grid" aria-label="Painéis e calendário da carreira">
          {careerPanels.map((definition) => {
            const panel = definition.id === "squad-tactics" ? { ...definition, destination: { href: `/career/${save.id}/squad`, label: "Consultar elenco" } } : definition.id === "finances" ? {...definition,destination:{href:`/career/${save.id}/finance`,label:"Abrir financeiro"}} : definition.id === "calendar" || definition.id === "competitions"
              ? { ...definition, destination: { href: sportsHref(save.id, definition.id, definition.id === "competitions" ? competitions : undefined), label: definition.id === "calendar" ? "Abrir calendário" : "Abrir competições" } }
              : definition;
            const content = (
              <>
                <div className="career-panel-copy">
                  <div className="career-panel-meta"><span className="career-panel-group">{panel.group}</span></div>
                  <h3>{panel.title}</h3>
                  {panel.id === "squad-tactics" ? <SquadPreview save={save} /> : panel.id === "calendar" || panel.id === "competitions" || panel.id === "next-match"
                    ? <SportsHomePreview section={panel.id} save={save} summary={sports.data} error={sports.error}/>
                    : <p className="career-panel-description">{panel.description}</p>}
                  {panel.summary === "club-cash" && (
                    <FinancePreview save={save} confirmedOverview={confirmedFinance} onNewerOverview={onNewerFinanceOverview}/>
                  )}
                  {panel.destination ? (
                    <span className="career-panel-destination">{panel.destination.label}</span>
                  ) : (
                    <span className="visually-hidden">Indisponível nesta versão.</span>
                  )}
                </div>
                <div className={`career-illustration career-illustration--${panel.id}`} aria-hidden="true"><PanelIllustration id={panel.id} /></div>
              </>
            );

            const element = panel.destination
              ? <a key={panel.id} className={`career-panel career-panel--${panel.featured ?? "standard"}`} id={"career-panel-" + panel.id} data-panel-id={panel.id} data-calendar-revision={panel.id === "calendar" || panel.id === "competitions" ? sports.data?.context.calendarRevision : undefined} href={panel.destination.href} onClick={panel.id === "calendar" || panel.id === "competitions" ? rememberSportsLink : navigateCareer} aria-label={`${panel.title}: ${panel.destination.label}`} onPointerMove={updatePanelPointer}>{content}</a>
              : <article key={panel.id} className={`career-panel career-panel--${panel.featured ?? "standard"}`} data-panel-id={panel.id} onPointerMove={updatePanelPointer}>{content}</article>;
            return element;
          })}
        </div>
      </section>
    </section>
  );
}

import { Brand } from "../auth/login-screen.js";
import type { SaveView } from "../../api/saves-api.js";
import "./career-home.css";

type CareerPanelGroup = "Jornada" | "Elenco" | "Gestão" | "Clube" | "Competições";

interface CareerPanel {
  id: string;
  title: string;
  group: CareerPanelGroup;
  description: string;
  destination: { href: string; label: string } | null;
  featured?: "match" | "calendar";
  summary?: "club-cash";
}

const careerPanels: readonly CareerPanel[] = [
  {
    id: "next-match",
    title: "Próxima partida",
    group: "Jornada",
    description: "Confronto, preparação e início da simulação.",
    destination: null,
    featured: "match"
  },
  {
    id: "calendar",
    title: "Calendário",
    group: "Jornada",
    description: "Temporada anual e partidas do clube.",
    destination: null,
    featured: "calendar"
  },
  {
    id: "squad-tactics",
    title: "Elenco e táticas",
    group: "Elenco",
    description: "Jogadores, formação, posicionamento e estilo de jogo.",
    destination: null
  },
  {
    id: "transfers",
    title: "Transferências",
    group: "Elenco",
    description: "Mercado, negociações e contratos.",
    destination: null
  },
  {
    id: "staff",
    title: "Funcionários",
    group: "Gestão",
    description: "Comissão técnica e direção de futebol.",
    destination: null
  },
  {
    id: "training",
    title: "Treinamento e evolução",
    group: "Elenco",
    description: "Evolução de profissionais e juniores.",
    destination: null
  },
  {
    id: "news",
    title: "Redes sociais e notícias",
    group: "Clube",
    description: "Imprensa, repercussão e torcida no save.",
    destination: null
  },
  {
    id: "stadium",
    title: "Estádio",
    group: "Clube",
    description: "Ingressos, capacidade, conforto e obras.",
    destination: null
  },
  {
    id: "academy",
    title: "Categorias de base",
    group: "Elenco",
    description: "Comissão de base e base de juniores.",
    destination: null
  },
  {
    id: "finances",
    title: "Financeiro",
    group: "Gestão",
    description: "Caixa atual da carreira.",
    destination: null,
    summary: "club-cash"
  },
  {
    id: "sponsorships",
    title: "Patrocínios",
    group: "Gestão",
    description: "Contratos, propostas e condições comerciais.",
    destination: null
  },
  {
    id: "competitions",
    title: "Competições",
    group: "Competições",
    description: "Ligas, copas e demais torneios.",
    destination: null
  },
  {
    id: "club-statistics",
    title: "Estatísticas do clube",
    group: "Competições",
    description: "Títulos, histórico, recordes e estatísticas de jogadores.",
    destination: null
  }
];

interface CareerHomeProps {
  save: SaveView;
  login: string;
  notice: string | null;
  logoutPending: boolean;
  onLogout(): void;
  onMySaves(): void;
  onRetry(): void;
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

export function CareerHome({ save, login, notice, logoutPending, onLogout, onMySaves, onRetry }: CareerHomeProps) {
  const clubCash = formatClubCash(save.clubCashCents);

  return (
    <section className="career-home" aria-labelledby="career-club-heading">
        <header className="career-topbar">
          <Brand />
          <div className="career-actions">
            <span className="career-login">{login}</span>
            <button className="secondary-button career-saves-button" type="button" onClick={onMySaves}>
              Meus saves
            </button>
            <button className="secondary-button career-logout-button" type="button" onClick={onLogout} disabled={logoutPending}>
              {logoutPending ? "Saindo…" : "Sair"}
            </button>
          </div>
        </header>

        {notice && <p className="form-message career-notice" role="alert">{notice}</p>}

        <section className="career-hero">
          <div className="career-identity">
            <p className="career-eyebrow"><span aria-hidden="true" className="career-live-dot" /> Carreira pronta · vaga {save.slotNumber ?? "—"}</p>
            <p className="career-save-name">{save.name}</p>
            <h1 id="career-club-heading">{save.club.name}</h1>
            <p className="career-identity-note">Central da temporada</p>
          </div>

          <dl className="career-essentials">
            <div className="career-essential career-essential-date">
              <dt>Data mundial</dt>
              <dd>{formatWorldDate(save.worldDate)}</dd>
            </div>
            <div className="career-essential career-essential-cash">
              <dt>Caixa do clube</dt>
              {clubCash === null ? (
                <dd className="career-cash-unavailable">
                  <span>Saldo indisponível</span>
                  <button className="career-inline-retry" type="button" onClick={onRetry}>Atualizar dados da carreira</button>
                </dd>
              ) : (
                <dd className="money-value career-money-value" title={clubCash}>{clubCash}</dd>
              )}
            </div>
          </dl>
        </section>

        <section className="career-catalog" aria-labelledby="career-catalog-heading">
          <div className="career-catalog-heading">
            <div>
              <p className="career-eyebrow">Visão geral da carreira</p>
              <h2 id="career-catalog-heading">Central do clube</h2>
            </div>
            <p className="career-catalog-note">13 áreas de gestão</p>
          </div>

          <div className="career-panel-grid" aria-label="Painéis da carreira">
            {careerPanels.map((panel, index) => {
              const content = (
                <>
                  <div className="career-panel-meta">
                    <span className="career-panel-index">{String(index + 1).padStart(2, "0")}</span>
                    <span className="career-panel-group">{panel.group}</span>
                  </div>
                  <h3>{panel.title}</h3>
                  <p className="career-panel-description">{panel.description}</p>
                  {panel.summary === "club-cash" && (
                    <p className="career-panel-cash">
                      <span>Caixa atual</span>
                      <strong className="money-value">{clubCash ?? "Saldo indisponível"}</strong>
                    </p>
                  )}
                  {panel.destination ? (
                    <span className="career-panel-destination">{panel.destination.label}</span>
                  ) : (
                    <span className="career-panel-status">
                      {panel.summary ? "Resumo somente leitura" : "Indisponível nesta versão"}
                    </span>
                  )}
                </>
              );

              if (panel.destination) {
                return (
                  <a
                    key={panel.id}
                    className={`career-panel${panel.featured ? ` career-panel--${panel.featured}` : ""}`}
                    data-panel-id={panel.id}
                    href={panel.destination.href}
                    aria-label={`${panel.title}: ${panel.destination.label}`}
                  >
                    {content}
                  </a>
                );
              }

              return (
                <article
                  key={panel.id}
                  className={`career-panel${panel.featured ? ` career-panel--${panel.featured}` : ""}`}
                  data-panel-id={panel.id}
                >
                  {content}
                </article>
              );
            })}
          </div>
        </section>
    </section>
  );
}

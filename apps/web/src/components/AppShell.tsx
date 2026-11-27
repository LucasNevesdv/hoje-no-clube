import { useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight, BadgeCheck, BriefcaseBusiness, CalendarDays, ChartNoAxesColumnIncreasing,
  ChevronDown, FileText, Globe2, Landmark, Menu, MessageCircle, Play, Shirt, Ticket,
  Trophy, UsersRound, Wallet, X,
} from 'lucide-react';
import { controlledClub, scenario } from '../data/scenario';
import { destinations } from '../domain/queries';
import { ClubCrest } from './ClubCrest';
import styles from './AppShell.module.css';

const iconByName = {
  calendar: CalendarDays,
  users: UsersRound,
  'arrow-left-right': ArrowLeftRight,
  wallet: Wallet,
  landmark: Landmark,
  ticket: Ticket,
  trophy: Trophy,
  chart: ChartNoAxesColumnIncreasing,
  message: MessageCircle,
  shirt: Shirt,
  play: Play,
  briefcase: BriefcaseBusiness,
  file: FileText,
  badge: BadgeCheck,
  globe: Globe2,
} as const;

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  return (
    <div className={styles.app}>
      <header className={styles.topbar}>
        <Link className={styles.brand} to="/" aria-label="Futebas, voltar para Hoje no clube">
          <span className={styles.brandMark}>F</span>
          <span className={styles.brandName}>FUTEBAS<span>MANAGER</span></span>
        </Link>
        <div className={styles.topClub}>
          <ClubCrest club={controlledClub} size="small" />
          <span>{controlledClub.shortName}</span>
          <span className={styles.division}>SÉRIE A</span>
        </div>
        <div className={styles.topDate}><span className={styles.liveDot} />{scenario.shortDate}</div>
        <button
          className={styles.menuButton}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-destinations"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={19} /> : <Menu size={19} />}
          <span>{menuOpen ? 'Fechar' : 'Menu'}</span>
          <ChevronDown size={14} className={menuOpen ? styles.chevronOpen : ''} />
        </button>
      </header>

      {menuOpen && (
        <nav id="mobile-destinations" className={styles.mobileMenu} aria-label="Destinos do clube">
          {destinations.map((item) => {
            const Icon = iconByName[item.icon as keyof typeof iconByName];
            const label = item.slug === 'partida' ? `Próxima partida · ${scenario.opponent.shortName}` : item.title;
            return (
              <NavLink key={item.slug} to={`/${item.slug}`} onClick={() => setMenuOpen(false)} className={({ isActive }) => `${styles.mobileLink} ${isActive ? styles.mobileActive : ''}`}>
                <Icon size={17} strokeWidth={1.8} /> <span>{label}</span>
              </NavLink>
            );
          })}
        </nav>
      )}

      <div className={styles.frame}>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarLabel}>CENTRAL DO CLUBE</div>
          <nav aria-label="Navegação principal">
            {destinations.map((item) => {
              const Icon = iconByName[item.icon as keyof typeof iconByName];
              const isMatch = item.slug === 'partida';
              return (
                <NavLink
                  key={item.slug}
                  to={`/${item.slug}`}
                  title={isMatch ? `Próxima partida · ${scenario.opponent.shortName}` : item.title}
                  className={({ isActive }) => `${styles.navLink} ${isActive ? styles.navActive : ''} ${isMatch ? styles.matchNav : ''}`}
                >
                  <Icon size={17} strokeWidth={1.8} />
                  <span>{isMatch ? <>Próxima partida <small>× {scenario.opponent.shortName}</small></> : item.title}</span>
                  {isMatch && <span className={styles.navDot} />}
                </NavLink>
              );
            })}
          </nav>
          <div className={styles.seasonBox}>
            <span className={styles.seasonKicker}>TEMPORADA</span>
            <strong>2026</strong>
            <span>BR · calendário anual</span>
            <div className={styles.seasonTrack}><i /></div>
            <small>8 de 38 rodadas</small>
          </div>
          <div className={styles.sidebarFoot}>CENÁRIO LOCAL · T01</div>
        </aside>

        <main className={styles.main} key={location.pathname}>
          <Outlet />
          <footer className={styles.footer}>
            <span>FUTEBAS MANAGER <b>·</b> TEMPORADA 2026</span>
            <span>Dados demonstrativos locais</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

import { Brand } from "../auth/login-screen.js";

interface SavesScreenProps {
  notice: string | null;
  logoutPending: boolean;
  onLogout(): void;
}

export function SavesScreen({ notice, logoutPending, onLogout }: SavesScreenProps) {
  return (
    <main className="auth-shell">
      <section className="auth-card saves-card" aria-labelledby="saves-heading">
        <Brand />
        <div className="saves-heading-row">
          <div>
            <p className="auth-eyebrow">Sua área</p>
            <h1 id="saves-heading">Meus saves</h1>
          </div>
          <button className="secondary-button" type="button" onClick={onLogout} disabled={logoutPending}>
            {logoutPending ? "Saindo…" : "Sair"}
          </button>
        </div>
        {notice && <p className="form-message" role="alert">{notice}</p>}
      </section>
    </main>
  );
}

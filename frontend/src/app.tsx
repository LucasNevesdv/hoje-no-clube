import { LoginScreen } from "./features/auth/login-screen.js";
import { useAuthSession } from "./features/auth/use-auth-session.js";
import { SavesScreen } from "./features/saves/saves-screen.js";
import { OrientationGate } from "./features/orientation/orientation-gate.js";

export function App() {
  return (
    <OrientationGate>
      <AppContent />
    </OrientationGate>
  );
}

function AppContent() {
  const auth = useAuthSession();

  if (auth.view.kind === "checking") {
    return (
      <main className="auth-shell">
        <section className="auth-card status-card" aria-live="polite" aria-busy="true">
          <span className="brand-mark" aria-hidden="true">GF</span>
          <h1>Gestor de Futebol</h1>
          <p>Verificando sua sessão…</p>
        </section>
      </main>
    );
  }

  if (auth.view.kind === "unavailable") {
    return (
      <main className="auth-shell">
        <section className="auth-card status-card" aria-labelledby="unavailable-heading">
          <span className="brand-mark" aria-hidden="true">GF</span>
          <h1 id="unavailable-heading">Gestor de Futebol</h1>
          <p className="form-message" role="alert">{auth.view.message}</p>
          <button className="primary-button" type="button" onClick={auth.retrySessionCheck}>
            Tentar novamente
          </button>
        </section>
      </main>
    );
  }

  if (auth.view.kind === "authenticated") {
    return (
      <SavesScreen
        key={auth.view.session.accountId}
        session={auth.view.session}
        notice={auth.view.message}
        logoutPending={auth.logoutPending}
        onLogout={() => void auth.logout()}
      />
    );
  }

  return <LoginScreen notice={auth.view.message} onSubmit={auth.login} />;
}

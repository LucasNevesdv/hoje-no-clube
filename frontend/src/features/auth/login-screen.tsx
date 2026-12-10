import { useEffect, useRef, useState, type FormEvent } from "react";

interface LoginScreenProps {
  notice: string | null;
  onSubmit(login: string, password: string): Promise<string | null>;
}

export function LoginScreen({ notice, onSubmit }: LoginScreenProps) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(notice);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => setMessage(notice), [notice]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setMessage(null);
    try {
      setMessage(await onSubmit(login, password));
    } finally {
      setPassword("");
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="login-heading">
        <Brand />
        <p className="auth-eyebrow">Área do treinador</p>
        <h1 id="login-heading">Entrar no Gestor de Futebol</h1>
        <p className="auth-intro">Acesse sua conta para continuar.</p>

        <form className="auth-form" onSubmit={(event) => void handleSubmit(event)}>
          <div className="form-field">
            <label htmlFor="login">Login</label>
            <input
              id="login"
              name="login"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={64}
              value={login}
              onChange={(event) => setLogin(event.currentTarget.value)}
              disabled={submitting}
            />
          </div>
          <div className="form-field">
            <label htmlFor="password">Senha</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={1024}
              value={password}
              onChange={(event) => setPassword(event.currentTarget.value)}
              disabled={submitting}
            />
          </div>
          {message && <p className="form-message" role="alert">{message}</p>}
          <button className="primary-button" type="submit" disabled={submitting}>
            {submitting ? "Entrando…" : "Entrar"}
          </button>
        </form>
        <p className="auth-footnote">Sua sessão é protegida pelo servidor.</p>
      </section>
    </main>
  );
}

export function Brand() {
  return (
    <div className="brand-lockup">
      <span className="brand-mark" aria-hidden="true">GF</span>
      <span className="brand-name">Gestor de Futebol</span>
    </div>
  );
}

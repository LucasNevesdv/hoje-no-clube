import { useCallback, useEffect, useRef, useState } from "react";
import {
  authErrorMessage,
  getCurrentSession,
  login as loginRequest,
  logout as logoutRequest,
  type AuthSession
} from "../../api/auth-api.js";

export type AuthView =
  | { kind: "checking" }
  | { kind: "unavailable"; message: string }
  | { kind: "anonymous"; message: string | null }
  | { kind: "authenticated"; session: AuthSession; message: string | null };

export interface AuthSessionController {
  view: AuthView;
  logoutPending: boolean;
  login(loginName: string, password: string): Promise<string | null>;
  logout(): Promise<void>;
  retrySessionCheck(): void;
}

export function useAuthSession(): AuthSessionController {
  const [view, setView] = useState<AuthView>({ kind: "checking" });
  const [logoutPending, setLogoutPending] = useState(false);
  const viewRef = useRef(view);
  const previouslyAuthenticated = useRef(false);
  const verificationSequence = useRef(0);
  const actionInProgress = useRef(false);
  viewRef.current = view;

  const verifySession = useCallback(async (hidePrivateContent: boolean) => {
    if (actionInProgress.current) {
      return;
    }
    const sequence = ++verificationSequence.current;
    const wasAuthenticated = viewRef.current.kind === "authenticated" || previouslyAuthenticated.current;
    if (hidePrivateContent && !wasAuthenticated && viewRef.current.kind !== "anonymous") {
      setView({ kind: "checking" });
    }

    try {
      const session = await getCurrentSession();
      if (sequence !== verificationSequence.current) {
        return;
      }
      if (session) {
        previouslyAuthenticated.current = true;
        const path = window.location.pathname;
        const privatePath = path === "/saves" || path === "/saves/new" ||
          /^\/saves\/[0-9a-f-]+\/preparing$/i.test(path) ||
          /^\/career\/[0-9a-f-]+(?:\/finance|\/squad(?:\/players\/[^/]+|\/lineup)?|\/calendar|\/competitions(?:\/[0-9a-f]{64}\/matches\/[0-9a-f]{64})?)?$/i.test(path);
        if (!privatePath) window.history.replaceState({}, "", "/saves");
        setView({ kind: "authenticated", session, message: null });
        return;
      }

      const message = wasAuthenticated ? "Sua sessão expirou. Entre novamente."
        : viewRef.current.kind === "anonymous" ? viewRef.current.message : null;
      previouslyAuthenticated.current = false;
      window.history.replaceState({}, "", "/login");
      setView({ kind: "anonymous", message });
    } catch (error) {
      if (sequence !== verificationSequence.current) {
        return;
      }
      const message = "Não foi possível confirmar a sessão. Tente novamente.";
      if (wasAuthenticated && viewRef.current.kind === "authenticated") {
        setView({ ...viewRef.current, message });
      } else {
        setView({ kind: "unavailable", message: authErrorMessage(error) });
      }
    }
  }, []);

  useEffect(() => {
    void verifySession(true);
    const onPopState = () => void verifySession(true);
    const onFocus = () => void verifySession(true);
    const onExpiredSession = () => void verifySession(true);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("focus", onFocus);
    window.addEventListener("futebas:session-expired", onExpiredSession);
    return () => {
      verificationSequence.current += 1;
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("futebas:session-expired", onExpiredSession);
    };
  }, [verifySession]);

  useEffect(() => {
    if (view.kind !== "authenticated") {
      return;
    }
    const timer = window.setInterval(() => void verifySession(false), 30_000);
    return () => window.clearInterval(timer);
  }, [view.kind, verifySession]);

  const login = useCallback(async (loginName: string, password: string) => {
    if (actionInProgress.current) {
      return "Aguarde a solicitação atual terminar.";
    }
    actionInProgress.current = true;
    verificationSequence.current += 1;
    try {
      const session = await loginRequest(loginName, password);
      verificationSequence.current += 1;
      previouslyAuthenticated.current = true;
      window.history.pushState({}, "", "/saves");
      setView({ kind: "authenticated", session, message: null });
      return null;
    } catch (error) {
      return authErrorMessage(error);
    } finally {
      actionInProgress.current = false;
    }
  }, []);

  const logout = useCallback(async () => {
    if (viewRef.current.kind !== "authenticated" || actionInProgress.current) {
      return;
    }
    actionInProgress.current = true;
    const session = viewRef.current.session;
    verificationSequence.current += 1;
    setLogoutPending(true);
    try {
      await logoutRequest();
      verificationSequence.current += 1;
      previouslyAuthenticated.current = false;
      window.history.pushState({}, "", "/login");
      setView({ kind: "anonymous", message: "Você saiu com segurança." });
    } catch (error) {
      setView({ kind: "authenticated", session, message: authErrorMessage(error) });
    } finally {
      actionInProgress.current = false;
      setLogoutPending(false);
    }
  }, []);

  return {
    view,
    logoutPending,
    login,
    logout,
    retrySessionCheck: () => void verifySession(true)
  };
}

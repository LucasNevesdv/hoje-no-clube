export interface AuthSession {
  accountId: string;
  login: string;
}

export type AuthApiErrorKind = "invalid_credentials" | "too_many_attempts" | "service_unavailable";

export class AuthApiError extends Error {
  constructor(readonly kind: AuthApiErrorKind) {
    super(kind);
    this.name = "AuthApiError";
  }
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:3000";

export async function login(loginName: string, password: string): Promise<AuthSession> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/auth/login`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login: loginName, password })
    });
  } catch {
    throw new AuthApiError("service_unavailable");
  }

  if (response.status === 401) {
    throw new AuthApiError("invalid_credentials");
  }
  if (response.status === 429) {
    throw new AuthApiError("too_many_attempts");
  }
  if (!response.ok) {
    throw new AuthApiError("service_unavailable");
  }
  return readSessionResponse(response);
}

export async function getCurrentSession(): Promise<AuthSession | null> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/auth/session`, {
      method: "GET",
      credentials: "include",
      cache: "no-store"
    });
  } catch {
    throw new AuthApiError("service_unavailable");
  }

  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw new AuthApiError("service_unavailable");
  }
  return readSessionResponse(response);
}

export async function logout(): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/auth/logout`, {
      method: "POST",
      credentials: "include",
      cache: "no-store"
    });
  } catch {
    throw new AuthApiError("service_unavailable");
  }
  if (response.status !== 204) {
    throw new AuthApiError("service_unavailable");
  }
}

async function readSessionResponse(response: Response): Promise<AuthSession> {
  try {
    const value: unknown = await response.json();
    if (
      typeof value === "object" && value !== null &&
      "accountId" in value && typeof value.accountId === "string" &&
      "login" in value && typeof value.login === "string"
    ) {
      return { accountId: value.accountId, login: value.login };
    }
  } catch {
    // Resposta incompleta é tratada como indisponibilidade, sem expor detalhes internos.
  }
  throw new AuthApiError("service_unavailable");
}

export function authErrorMessage(error: unknown): string {
  if (!(error instanceof AuthApiError)) {
    return "Não foi possível concluir a solicitação. Tente novamente.";
  }
  switch (error.kind) {
    case "invalid_credentials":
      return "Login ou senha inválidos.";
    case "too_many_attempts":
      return "Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.";
    case "service_unavailable":
      return "Não foi possível conectar ao serviço. Confira a conexão e tente novamente.";
  }
}

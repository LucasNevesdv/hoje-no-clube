import { readHidden, readLine } from "./terminal-prompts.js";
import { parseApiConfig } from "../src/presentation/http/api-config.js";

async function main(): Promise<void> {
  if (process.argv.length > 2) {
    throw new Error("Este comando não aceita argumentos; login e senha são solicitados interativamente.");
  }
  const config = parseApiConfig(process.env);
  const login = await readLine("Login: ");
  const password = await readHidden("Senha: ");
  const baseUrl = `http://${config.host}:${config.port}`;
  const response = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { Origin: config.authAllowedOrigin, "Content-Type": "application/json" },
    body: JSON.stringify({ login, password })
  });
  if (response.status !== 200) {
    if (response.status === 401) {
      throw new Error("Login ou senha inválidos.");
    }
    if (response.status === 429) {
      throw new Error("Tentativas limitadas; aguarde o período informado pela API.");
    }
    throw new Error(`A API recusou o login (HTTP ${response.status}).`);
  }

  const setCookie = response.headers.getSetCookie()[0];
  const cookie = setCookie?.split(";", 1)[0];
  if (!cookie) {
    throw new Error("A API não retornou uma sessão.");
  }
  const session = await fetch(`${baseUrl}/auth/session`, { headers: { Cookie: cookie } });
  if (session.status !== 200) {
    throw new Error("A sessão não pôde ser consultada.");
  }
  const logout = await fetch(`${baseUrl}/auth/logout`, {
    method: "POST",
    headers: { Origin: config.authAllowedOrigin, Cookie: cookie }
  });
  if (logout.status !== 204) {
    throw new Error("O logout não foi concluído.");
  }
  const reused = await fetch(`${baseUrl}/auth/session`, { headers: { Cookie: cookie } });
  if (reused.status !== 401) {
    throw new Error("A API ainda aceita uma sessão após o logout.");
  }
  console.info("Login válido, sessão consultada e logout invalidado; cookie não foi salvo em disco.");
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Falha ao conferir a autenticação local.";
  console.error(message);
  process.exitCode = 1;
});

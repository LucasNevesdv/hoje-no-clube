import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  formatSessionCookie,
  readSessionCookie
} from "../../src/presentation/http/auth-routes.js";
import { parseApiConfig } from "../../src/presentation/http/api-config.js";
import {
  isValidLogin,
  isValidPassword,
  normalizeLogin
} from "../../src/modules/auth/domain/model.js";
import { nodePasswordHasher } from "../../src/modules/auth/infrastructure/node-auth-crypto.js";

describe("autenticação", () => {
  it("normaliza login e aplica validação de tamanho sem restringir nomes iguais", () => {
    expect(normalizeLogin("  Árbitro_1 ")).toBe("árbitro_1");
    expect(isValidLogin("árbitro_1")).toBe(true);
    expect(isValidLogin("ab")).toBe(false);
    expect(isValidPassword(randomBytes(18).toString("base64url"))).toBe(true);
    expect(isValidPassword("curta")).toBe(false);
  });

  it("usa um hash scrypt aleatório e confere a senha sem salvar texto puro", async () => {
    const password = randomBytes(24).toString("base64url");
    const wrongPassword = randomBytes(24).toString("base64url");
    const first = await nodePasswordHasher.hash(password);
    const second = await nodePasswordHasher.hash(password);
    expect(first).not.toBe(second);
    expect(first).toMatch(/^\$scrypt\$32768\$8\$1\$/);
    expect(first).not.toContain(password);
    await expect(nodePasswordHasher.verify(password, first)).resolves.toBe(true);
    await expect(nodePasswordHasher.verify(wrongPassword, first)).resolves.toBe(false);
    await expect(nodePasswordHasher.verify(password, "hash inválido")).resolves.toBe(false);
  }, 30_000);

  it("define cookie HttpOnly, SameSite e Secure somente para HTTPS", () => {
    const expiry = new Date(Date.now() + 60_000);
    const local = formatSessionCookie("opaque_session_token_012345678901234567890123", expiry, false);
    const https = formatSessionCookie("opaque_session_token_012345678901234567890123", expiry, true);
    expect(local).toContain("HttpOnly");
    expect(local).toContain("SameSite=Strict");
    expect(local).not.toContain("Secure");
    expect(https).toContain("Secure");
    expect(readSessionCookie(`other=x; futebas_session=opaque_session_token_012345678901234567890123`))
      .toBe("opaque_session_token_012345678901234567890123");
    expect(readSessionCookie("futebas_session=bad token")).toBeNull();
  });

  it("valida a origem HTTP permitida", () => {
    expect(parseApiConfig({ AUTH_ALLOWED_ORIGIN: "https://jogo.example" }).authAllowedOrigin)
      .toBe("https://jogo.example");
    expect(() => parseApiConfig({ AUTH_ALLOWED_ORIGIN: "http://localhost:5173/path" }))
      .toThrow("AUTH_ALLOWED_ORIGIN precisa ser uma origem HTTP(S) sem caminho.");
  });
});

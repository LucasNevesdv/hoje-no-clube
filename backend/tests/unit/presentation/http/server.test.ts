import { describe, expect, it } from "vitest";
import { parseApiConfig } from "../../../../src/presentation/http/api-config.js";
import { buildServer } from "../../../../src/presentation/http/server.js";

describe("API inicial", () => {
  it("responde ao healthcheck sem abrir um listener", async () => {
    const config = parseApiConfig({});
    const server = buildServer(config);

    const response = await server.inject({
      method: "GET",
      url: "/healthz"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    await server.close();
  });

  it("recusa uma porta fora da faixa válida", () => {
    expect(() => parseApiConfig({ API_PORT: "70000" })).toThrow(
      "API_PORT precisa ser um inteiro entre 1 e 65535."
    );
  });

  it("recusa um nível de log desconhecido", () => {
    expect(() => parseApiConfig({ API_LOG_LEVEL: "verbose" })).toThrow(
      "API_LOG_LEVEL inválido: verbose."
    );
  });
});

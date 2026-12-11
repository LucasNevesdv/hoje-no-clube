import { describe, expect, it } from "vitest";
import { formatDivisionDisplayName } from "../../src/modules/catalog/domain/display-names.js";

describe("nomes de apresentação das divisões", () => {
  it("traduz códigos comuns mantendo acentos e a divisão brasileira", () => {
    expect(formatDivisionDisplayName("serie_a")).toBe("Série A");
    expect(formatDivisionDisplayName("serie_b")).toBe("Série B");
    expect(formatDivisionDisplayName("primera_division")).toBe("Primera División");
    expect(formatDivisionDisplayName("Primera Division")).toBe("Primera División");
    expect(formatDivisionDisplayName("Division Profesional (Serie A)")).toBe("División Profesional · Serie A");
    expect(formatDivisionDisplayName("bundesliga")).toBe("Bundesliga");
  });

  it("preserva grupos, siglas, números ordinais e nomes legíveis da fonte", () => {
    expect(formatDivisionDisplayName("terceira_divisao/grupos/grupo_1")).toBe("Terceira Divisão · Grupo 1");
    expect(formatDivisionDisplayName("serie_c/girone_a")).toBe("Série C · Girone A");
    expect(formatDivisionDisplayName("3F_Superliga_1a_Divisao")).toBe("3F Superliga · 1ª Divisão");
    expect(formatDivisionDisplayName("USL Championship")).toBe("USL Championship");
    expect(formatDivisionDisplayName("WWin Liga BiH (1a Divisao)")).toBe("WWin Liga BiH (1ª Divisão)");
    expect(formatDivisionDisplayName("Eerste Divisie / Keuken Kampioen Divisie (2ª Divisão)")).toBe("Eerste Divisie · Keuken Kampioen Divisie (2ª Divisão)");
  });
});

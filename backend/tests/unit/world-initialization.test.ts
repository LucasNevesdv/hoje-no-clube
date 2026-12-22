import { describe, expect, it } from "vitest";
import { assignChosenClubContracts, drawOtherClubContractYears } from "../../src/modules/world-initialization/domain/initial-contracts.js";
import { calculatePlayerAgeAtWorldDate } from "../../src/modules/world-initialization/domain/player-age.js";
import { resolvePlayerMarketStatus } from "../../src/modules/world-initialization/domain/world-state-resolution.js";
import { describeDivisionCalendar, divisionTemporalState, resolveSelectedWorldDate } from "../../src/modules/world-initialization/domain/world-calendar.js";

describe("calendário inicial do mundo", () => {
  it("inicia temporada anual em janeiro de 2027", () => {
    const annual = { competitionSeason: "2027", extraFields: { tipo_calendario_teste: "annual" } };
    const referenceAnnual = { competitionSeason: "2026", extraFields: { tipo_calendario_teste: "annual" } };
    expect(resolveSelectedWorldDate(annual)).toBe("2027-01-01");
    expect(resolveSelectedWorldDate(referenceAnnual)).toBe("2027-01-01");
    expect(divisionTemporalState(annual, "2027-01-01").temporalState).toBe("in_progress");
  });

  it("normaliza ano numérico e textual sem alterar a data anual de 2027", () => {
    const numeric = { competitionSeason: 2027, extraFields: {} };
    const textual = { competitionSeason: "2027", extraFields: {} };
    expect(describeDivisionCalendar(numeric).type).toBe("annual");
    expect(resolveSelectedWorldDate(numeric)).toBe("2027-01-01");
    expect(resolveSelectedWorldDate(textual)).toBe("2027-01-01");
  });

  it("usa o mês cruzado fornecido e preserva estados temporais da mesma data", () => {
    const crossed = { competitionSeason: "2026/2027", extraFields: { tipo_calendario_teste: "crossed", mes_inicio_temporada: 7 } };
    expect(resolveSelectedWorldDate(crossed)).toBe("2027-07-01");
    expect(divisionTemporalState(crossed, "2026-07-01").temporalState).toBe("in_progress");
    expect(describeDivisionCalendar({ competitionSeason: "2026/2027", extraFields: {} }).monthOrigin).toBe("game_convention");
    expect(resolveSelectedWorldDate({ competitionSeason: "2026/2027", extraFields: {} })).toBe("2027-07-01");
    expect(resolveSelectedWorldDate({ competitionSeason: 2026, extraFields: { calendar_type: "crossed" } })).toBe("2027-07-01");
  });

  it("rejeita temporada, mês e metadados de calendário malformados", () => {
    expect(() => resolveSelectedWorldDate({ competitionSeason: null, extraFields: {} })).toThrow("CALENDAR_SEASON_INVALID");
    expect(() => resolveSelectedWorldDate({ competitionSeason: "2026/2027", extraFields: { calendar_type: "crossed", calendar_start_month: 13 } })).toThrow("CALENDAR_START_MONTH_INVALID");
    expect(() => resolveSelectedWorldDate({ competitionSeason: 2027, extraFields: { calendar_start_month: 13 } })).toThrow("CALENDAR_START_MONTH_INVALID");
    expect(() => resolveSelectedWorldDate({ competitionSeason: 2027, extraFields: [] })).toThrow("CALENDAR_METADATA_INVALID");
  });
});

describe("idade na data mundial", () => {
  it("calcula idade exata pela data e mantém base estimada quando não há nascimento", () => {
    expect(calculatePlayerAgeAtWorldDate("2000-12-30", 26, "2027-01-01")).toEqual({ ageYears: 26, basis: "birth_date" });
    expect(calculatePlayerAgeAtWorldDate(null, 26, "2026-07-01")).toEqual({ ageYears: 26, basis: "base_age_2026_estimate" });
    expect(calculatePlayerAgeAtWorldDate(null, null, "2027-01-01")).toEqual({ ageYears: null, basis: "unknown" });
  });

  it("muda a idade apenas no aniversário e interpreta 29 de fevereiro em 1º de março nos anos comuns", () => {
    expect(calculatePlayerAgeAtWorldDate("2000-12-30", 26, "2027-12-29").ageYears).toBe(26);
    expect(calculatePlayerAgeAtWorldDate("2000-12-30", 26, "2027-12-30").ageYears).toBe(27);
    expect(calculatePlayerAgeAtWorldDate("2000-02-29", 26, "2027-02-28").ageYears).toBe(26);
    expect(calculatePlayerAgeAtWorldDate("2000-02-29", 26, "2027-03-01").ageYears).toBe(27);
  });
});

describe("situação efetiva de mercado", () => {
  it("deriva livre/vinculado do clube e aceita listagem somente explícita", () => {
    expect(resolvePlayerMarketStatus(null, null)).toBe("free");
    expect(resolvePlayerMarketStatus("club-a", null)).toBe("contracted");
    expect(resolvePlayerMarketStatus("club-a", "listed_for_transfer")).toBe("listed_for_transfer");
    expect(resolvePlayerMarketStatus("club-a", "listed_for_loan")).toBe("listed_for_loan");
    expect(() => resolvePlayerMarketStatus("club-a", "free")).toThrow("PLAYER_MARKET_STATUS_INVALID");
    expect(() => resolvePlayerMarketStatus(null, "listed_for_loan")).toThrow("PLAYER_MARKET_STATUS_INVALID");
  });
});

describe("sorteio determinístico de contratos", () => {
  it("divide elenco par igualmente e distribui o jogador extra em ambos os grupos", () => {
    const even = assignChosenClubContracts("seed", "club", ["a", "b", "c", "d"]);
    expect(assignChosenClubContracts("seed", "club", ["a", "b", "c", "d"])).toEqual(even);
    expect(even.filter((row) => row.yearsRemaining === 1)).toHaveLength(2);
    expect(even.filter((row) => row.yearsRemaining === 2)).toHaveLength(2);

    const oddAssignments = new Set<number>();
    for (let seed = 0; seed < 100; seed += 1) {
      const odd = assignChosenClubContracts(`seed-${seed}`, "club", ["a", "b", "c"]);
      const oneYear = odd.filter((row) => row.yearsRemaining === 1).length;
      const twoYears = odd.filter((row) => row.yearsRemaining === 2).length;
      expect(Math.abs(oneYear - twoYears)).toBe(1);
      oddAssignments.add(oneYear);
    }
    expect(oddAssignments).toEqual(new Set([1, 2]));
  });

  it("mantém os contratos dos demais clubes entre dois e quatro anos", () => {
    const distribution = new Set<number>();
    for (let seed = 0; seed < 100; seed += 1) {
      distribution.add(drawOtherClubContractYears(`seed-${seed}`, "club", `player-${seed}`));
    }
    expect(distribution).toEqual(new Set([2, 3, 4]));
  });

  it("preserva o FNV histórico para prefixos repetidos, Unicode e separadores", () => {
    const historical = (seed: string, club: string, player: string): number => {
      let hash = 0xcbf29ce484222325n;
      for (const character of `${seed}:other-player:${club}:${player}`) {
        hash = ((hash ^ BigInt(character.codePointAt(0) ?? 0)) * 0x100000001b3n) & 0xffffffffffffffffn;
      }
      return 2 + Number(hash % 3n);
    };
    const inputs = [
      ["", "", ""], ["seed", "club", "player"], ["seed:part", "club:id", "player:id"],
      ["⚽🌍", "São Paulo", "atleta-😀"], ["\ud800", "\udc00", "\ud800\udc00"],
      ["a", "b", "c"], ["another", "b", "c"], ["a", "b", "c"]
    ] as const;
    for (const [seed, club, player] of inputs) {
      expect(drawOtherClubContractYears(seed, club, player)).toBe(historical(seed, club, player));
    }
    const distribution = new Map<number, number>();
    for (let index = 0; index < 10_000; index += 1) {
      const seed = index % 13 === 0 ? `seed-${index}` : "shared-seed";
      const club = `c-${Math.floor(index / 24)}`;
      const player = `p-${index}😀`;
      const years = drawOtherClubContractYears(seed, club, player);
      expect(years).toBe(historical(seed, club, player));
      distribution.set(years, (distribution.get(years) ?? 0) + 1);
    }
    for (const years of [2, 3, 4]) expect(distribution.get(years)).toBeGreaterThan(2_000);
  });
});

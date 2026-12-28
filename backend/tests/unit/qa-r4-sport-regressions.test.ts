import { describe, expect, it } from "vitest";
import { alignmentDefinition } from "../fixtures/catalog/alignment-definition.js";
import { contractRemaining, resolveContractDates } from "../../src/modules/tactics/domain/contract-dates.js";
import { calculateStandings, prepareSchedule } from "../../src/modules/world-initialization/domain/pre-entry-sport.js";
import type { MatchResult } from "../../src/modules/world-initialization/domain/pre-entry-sport.js";
import type { RoundRobinFormat } from "../../src/modules/competition-catalog/domain/model.js";

describe("TASK-027 R4: regressões históricas de contrato e preparação esportiva", () => {
  it.each(["2027-01-01", "2027-12-31"])("QA-35 rejeita vigência efetiva com fim inválido %s", endsOn => {
    const dates = resolveContractDates({ startsOn: "2027-12-31", endsOn }, null, null);
    const remaining = contractRemaining("2027-11-01", dates.startsOn, dates.endsOn);
    expect(remaining.state).toBe("unknown");
    expect(dates.dateSource).not.toBe("effective_contract_dates");
  });

  it("QA-36 exige inversão do mando no returno quando o regulamento a determina", () => {
    const definition = alignmentDefinition("annual", 2027);
    definition.edition.phases[0]!.roundRobin!.returnHomePolicy = "reverse";
    expect(prepareSchedule(definition)).toHaveLength(12);
    const first = definition.datedMatches![0]!;
    const rematch = definition.datedMatches!.find(row => row.home === first.away && row.away === first.home)!;
    [rematch.home, rematch.away] = [first.home, first.away];
    expect(() => prepareSchedule(definition)).toThrow();
  });

  it("QA-37 rejeita 12 jogos no mesmo dia quando os clubes colidem", () => {
    const definition = alignmentDefinition("annual", 2027);
    expect(prepareSchedule(definition).filter(row => row.date === "2027-01-01")).toHaveLength(2);
    for (const match of definition.datedMatches!) match.date = "2027-01-01";
    expect(() => prepareSchedule(definition)).toThrow();
  });

  it("QA-37 rejeita intervalo insuficiente para gerar todas as rodadas do grupo", () => {
    const definition = alignmentDefinition("annual", 2027);
    delete definition.datedMatches;
    definition.edition.calendar.phasePeriods = { status: "approved", decisionRef: "QA-37", rationale: "fixture",
      value: [{ phaseId: "league", period: { startDate: "2027-02-01", endDate: "2027-02-02" } }] };
    expect(() => prepareSchedule(definition)).toThrow();
  });

  it("QA-38 preserva calendário cruzado e rejeita data fora da edição", () => {
    const crossed = prepareSchedule(alignmentDefinition("crossed", 2027));
    expect(new Set(crossed.map(row => row.date.slice(0, 4)))).toEqual(new Set(["2027", "2028"]));
    const definition = alignmentDefinition("annual", 2027);
    definition.datedMatches![0]!.date = "2040-01-01";
    expect(() => prepareSchedule(definition)).toThrow();
  });

  it.each(["groupId", "phaseId"] as const)("QA-39 não omite jogo órfão com %s desconhecido", field => {
    const definition = alignmentDefinition("annual", 2027);
    definition.datedMatches!.push({ ...definition.datedMatches![0]!, id: "orphan-game", [field]: "missing" });
    expect(() => prepareSchedule(definition)).toThrow();
  });

  it.each([2, 3, 4, 5, 18, 20])("QA-40 gera turno com mandos equilibrados para %i clubes", size => {
    const definition = alignmentDefinition("annual", 2027);
    delete definition.datedMatches;
    const phase = definition.edition.phases[0]!;
    const clubs = Array.from({ length: size }, (_, index) => "club-" + index);
    phase.groups[0]!.participantClubIds = clubs;
    phase.roundRobin!.legsPerPairing = 1;
    const first = prepareSchedule(definition);
    expect(first).toHaveLength(size * (size - 1) / 2);
    expect(new Set(first.map(row => JSON.stringify([row.home, row.away].sort()))).size).toBe(first.length);
    const counts = clubs.map(id => {
      const homes = first.filter(row => row.home === id);
      const aways = first.filter(row => row.away === id);
      expect(homes.length + aways.length).toBe(size - 1);
      expect(new Set([...homes, ...aways].map(row => row.round)).size).toBe(size - 1);
      return homes.length - aways.length;
    });
    expect(Math.max(...counts.map(Math.abs)), "diferença casa/fora por clube: " + JSON.stringify(counts)).toBeLessThanOrEqual(1);
    phase.roundRobin!.legsPerPairing = 2;
    phase.roundRobin!.returnHomePolicy = "reverse";
    const both = prepareSchedule(definition);
    expect(both).toHaveLength(first.length * 2);
    expect(first.every(row => both.some(other => other.home === row.away && other.away === row.home))).toBe(true);
  });

  const match = (round: number, home: string, away: string, homeGoals: number, awayGoals: number): MatchResult => ({
    id: home + "-" + away, editionId: "qa", phaseId: "league", groupId: "all", round,
    date: "2027-02-" + String(round).padStart(2, "0"), home, away, homeGoals, awayGoals
  });
  const rule: RoundRobinFormat = {
    legsPerPairing: 2, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0, headToHeadPolicy: "exactly_two_clubs",
    tiebreakers: ["head_to_head_points", "goal_difference"], incompleteHeadToHead: "continue_other_tiebreakers"
  };
  const clubPosition = (table: ReturnType<typeof calculateStandings>, club: string) =>
    table.find(row => row.clubId === club)?.position;

  it("QA-41 aplica o saldo geral enquanto a volta ainda não ocorreu", () => {
    const matches = [match(1, "A", "B", 1, 0), match(2, "B", "C", 3, 0)];
    const table = calculateStandings(["A", "B", "C"], matches, rule);
    expect(table.slice(0, 2).map(row => [row.clubId, row.points, row.goalDifference])).toEqual([["B", 3, 2], ["A", 3, 1]]);
  });

  it("QA-41 diferencia posição compartilhada de confronto direto completo", () => {
    const matches = [match(1, "A", "B", 1, 0), match(2, "B", "C", 3, 0)];
    const tieRule = { ...rule, incompleteHeadToHead: "share_position_after_preceding" } as const;
    const firstLeg = calculateStandings(["A", "B", "C"], matches, tieRule);
    expect([clubPosition(firstLeg, "A"), clubPosition(firstLeg, "B")]).toEqual([1, 1]);
    const all = calculateStandings(["A", "B", "C"], [...matches, match(3, "B", "A", 0, 2), match(4, "C", "B", 0, 8)], tieRule);
    expect([clubPosition(all, "A"), clubPosition(all, "B")]).toEqual([1, 2]);
  });

  it("QA-42 mantém a ordem intercalada entre critérios diretos e gerais", () => {
    const results = [
      match(1, "A", "B", 3, 0), match(2, "B", "A", 1, 0),
      match(3, "A", "C", 1, 0), match(4, "B", "C", 6, 0)
    ];
    const interleaved: RoundRobinFormat = { ...rule,
      tiebreakers: ["head_to_head_points", "goal_difference", "head_to_head_goal_difference"] };
    const table = calculateStandings(["A", "B", "C"], results, interleaved);
    expect(table.slice(0, 2).map(row => [row.clubId, row.points, row.goalDifference])).toEqual([["B", 6, 4], ["A", 6, 3]]);
    expect(calculateStandings(["C", "B", "A"], [...results].reverse(), interleaved)).toEqual(table);
  });
});

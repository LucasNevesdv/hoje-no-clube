import { createHash } from "node:crypto";
import type { MatchInput, MatchPlayer, MatchTeam } from "../../src/modules/match-simulation/domain/index.js";
import type { KnockoutFormat } from "../../src/modules/competition-catalog/domain/model.js";
import { formations } from "../../src/modules/tactics/domain/lineup.js";

export function qaSeed(index: number): string {
  return createHash("sha256").update("futebas/task-029/qa/v1/" + String(index).padStart(4, "0"), "utf8").digest("hex").slice(0, 32);
}

export const qaSample = Array.from({ length: 512 }, (_, index) => qaSeed(index));
export const qaExpansion = Array.from({ length: 512 }, (_, index) => qaSeed(512 + index));

const attributes = [
  "marcacao", "desarme", "interceptacao", "cabeceio", "forca", "passe_curto", "short_pass", "passe_longo",
  "visao", "controle_bola", "finalizacao", "posicionamento_ataque", "drible", "velocidade", "pace", "aceleracao",
  "folego", "gk_reflexos", "gk_elasticidade", "gk_manejo", "gk_posicionamento", "gk_reposicao"
];

const ratingTemplates = new Map<number, Record<string, number>>();
function qaAttributes(level: number) {
  const reusable = Number.isInteger(level) && level >= 0 && level <= 100 && !Object.is(level, -0);
  const template = reusable && ratingTemplates.get(level);
  if (template) return { ...template };
  const ratings = Object.fromEntries(attributes.map(key => [key, level]));
  if (reusable) ratingTemplates.set(level, { ...ratings });
  return ratings;
}

function qaPlayer(clubId: string, occurrenceId: string, position: string, level: number): MatchPlayer {
  return {
    occurrenceId, clubId, name: "Homônimo QA", overall: level, primaryPosition: position, secondaryPositions: [],
    eligible: true, attributes: qaAttributes(level)
  };
}

export function qaTeam(clubId: string, level = 60, formation = "4-3-3", benchSize = 0): MatchTeam {
  const slots = formations.find(item => item.id === formation)!.slots;
  const starters = slots.map((slot, index) => ({
    position: slot.position, x: slot.x, y: slot.y, occurrenceId: clubId + "-s" + index, roleId: slot.id
  }));
  const bench = Array.from({ length: benchSize }, (_, index) =>
    qaPlayer(clubId, clubId + "-b" + index, index === 0 ? "ST" : slots[index % slots.length]!.position, level));
  return {
    clubId, name: "Clube " + clubId, formation, tactic: { style: "balanced", posture: "balanced", tempo: "balanced" },
    starters, reserves: bench.map(player => player.occurrenceId),
    players: [...starters.map(slot => qaPlayer(clubId, slot.occurrenceId, slot.position, level)), ...bench]
  };
}

export function qaMatchFixture(homeClubId: string, awayClubId: string, venue: MatchInput["fixture"]["venue"]): MatchInput["fixture"] {
  return { matchId: "qa-match", competitionId: "qa-league", editionId: "qa-edition", phaseId: "qa-phase",
    date: "2027-09-07", homeClubId, awayClubId, venue, rules: { kind: "league" } };
}

export function qaMatch(
  home = qaTeam("alfa"), away = qaTeam("beta"), venue: MatchInput["fixture"]["venue"] = "neutral"
): MatchInput {
  return { engineVersion: 1, parametersVersion: 1, attemptId: "qa-attempt", fixture: qaMatchFixture(home.clubId, away.clubId, venue), home, away };
}

export function boost(team: MatchTeam, positions: readonly string[], keys: readonly string[], rating = 85): MatchTeam {
  return {
    ...team,
    players: team.players.map(player => positions.includes(player.primaryPosition)
      ? { ...player, attributes: { ...player.attributes, ...Object.fromEntries(keys.map(key => [key, rating])) } }
      : player)
  };
}

export function knockout(legsPerTie: 1 | 2, extraTime: boolean, awayGoals = false): KnockoutFormat {
  const claim = (value: boolean) => ({ status: "approved" as const, value,
    decisionRef: "QA-M17", rationale: "Regulamento sintético do cenário de QA" });
  return { legsPerTie, awayGoals: claim(awayGoals), extraTime: claim(extraTime), penalties: claim(true) };
}

export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

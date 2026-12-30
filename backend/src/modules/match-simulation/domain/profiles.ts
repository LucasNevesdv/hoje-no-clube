import { positionSector, type Sector, type TacticalChoice } from "../../tactics/domain/lineup.js";
import { adaptationScore, compatibility } from "../../tactics/domain/player-assessment.js";
import type { MatchPlayer, MatchSlot, MatchTeam, PossessionDiagnostic, Zone } from "./model.js";

const attributes = {
  pass: [["passe_curto", "short_pass"], ["passe_longo", "long_pass"], ["visao", "vision"]],
  control: [["controle_bola", "ball_control"], ["drible", "dribbling"], ["passe_curto", "short_pass"]],
  screen: [["marcacao", "marking"], ["desarme", "tackling"], ["interceptacao", "interceptions"]],
  movement: [["posicionamento_ataque", "attacking_positioning"], ["velocidade", "pace"], ["aceleracao", "acceleration"]],
  finishing: [["finalizacao", "finishing"]],
  goalkeeping: [["gk_reflexos", "gk_reflexes"], ["gk_elasticidade", "gk_diving"], ["gk_manejo", "gk_handling"],
    ["gk_posicionamento", "gk_positioning"]]
} as const;
type Skill = keyof typeof attributes;
export const MATCH_ATTRIBUTE_KEYS = [...new Set([
  ...Object.values(attributes).flat(2), "gk_reposicao", "forca", "cabeceio", "folego", "stamina"
])];

export interface ActivePlayer {
  readonly slot: MatchSlot;
  readonly id: string;
  readonly sector: Sector;
  readonly skills: Readonly<Record<Skill, number>>;
}

function observedSkill(player: MatchPlayer, aliases: readonly string[]): number | undefined {
  for (const key of aliases) {
    if (Object.hasOwn(player.attributes, key)) {
      const value = player.attributes[key];
      if (value != null) return value;
    }
  }
  return undefined;
}

export function activePlayer(player: MatchPlayer, slot: MatchSlot): ActivePlayer {
  const assessed = adaptationScore({
    ...player,
    secondaryPositions: [...player.secondaryPositions],
    overallByPosition: player.overallByPosition,
    initialState: null,
    contractData: null,
    contract: null
  }, slot.position);
  const fallback = assessed.projectedOverall / 100;
  const improvisedKeeper = slot.position === "GK" || player.primaryPosition === "GK";
  // A positional estimate supplies missing ratings. Observed ratings receive only the role loss.
  const roleFactor = assessed.role === "primary" ? 1 :
    player.overall > 0 ? Math.min(1, assessed.projectedOverall / player.overall) :
    assessed.role === "secondary" ? 0.95 : improvisedKeeper ? 0.2 : 0.7;
  const get = (skill: Skill) => {
    const observed = attributes[skill].map(aliases => observedSkill(player, aliases))
      .filter(value => value !== undefined);
    const value = observed.length ? observed.reduce((total, value) => total + value, 0) / observed.length / 100 * roleFactor : fallback;
    // Fatigue mediates movement and ball control; it does not scale every rating.
    const fatigue = 1 - (player.health?.conditionBps ?? 10000) / 10000;
    return value * (1 - fatigue * (skill === "movement" ? 0.22 : skill === "control" ? 0.10 : 0));
  };
  return { id: player.occurrenceId, slot, sector: positionSector(slot.position), skills: {
    pass: get("pass"), control: get("control"), screen: get("screen"), movement: get("movement"),
    finishing: get("finishing"), goalkeeping: get("goalkeeping")
  } };
}

export function emergencyKeeper(activeIds: Iterable<string>, players: ReadonlyMap<string, MatchPlayer>,
  slot: MatchSlot): ActivePlayer | undefined {
  let best: ActivePlayer | undefined;
  for (const id of activeIds) {
    const candidate = activePlayer(players.get(id)!, { ...slot, occurrenceId: id });
    if (!best || candidate.skills.goalkeeping > best.skills.goalkeeping ||
        (candidate.skills.goalkeeping === best.skills.goalkeeping && compareId(id, best.id) < 0)) best = candidate;
  }
  return best;
}

export function penaltyOrder(players: Iterable<ActivePlayer>): ActivePlayer[] {
  return [...players].sort((a, b) => b.skills.finishing - a.skills.finishing || compareId(a.id, b.id));
}

export interface TeamProfile {
  readonly count: number;
  readonly outfield: readonly ActivePlayer[];
  readonly lanes: Readonly<Record<Zone, LaneWeights>>;
  readonly keeper: ActivePlayer | undefined;
  readonly control: number;
  readonly coverage: number;
  readonly attackWidth: number;
  readonly coachAlignment: PossessionDiagnostic["coachAlignment"];
  readonly coachExecution: number;
}

function weightedSkill(players: readonly ActivePlayer[], skill: Skill, weights: Record<Sector, number>): number {
  let numerator = 0;
  let denominator = 0;
  for (const player of players) {
    const weight = weights[player.sector];
    numerator += player.skills[skill] * weight;
    denominator += weight;
  }
  return denominator ? numerator / denominator : 0;
}

const controlWeights = { goalkeeper: 0, defence: 0.5, midfield: 1.6, attack: 0.6 };
const coverageWeights = { goalkeeper: 0, defence: 1.5, midfield: 0.8, attack: 0.2 };

export function teamProfile(players: Iterable<ActivePlayer>, team: MatchTeam): TeamProfile {
  const active = [...players].sort((a, b) => compareId(a.id, b.id));
  const outfield = active.filter(player => player.sector !== "goalkeeper");
  const keeper = active.find(player => player.sector === "goalkeeper");
  const control = weightedSkill(outfield, "control", controlWeights);
  const coverage = weightedSkill(outfield, "screen", coverageWeights);
  const attackWidth = outfield.reduce((sum, player) => sum + Math.abs(player.slot.x - 0.5) * player.slot.y, 0) / outfield.length;
  const reportedAlignment = compatibility(team.tactic, team.coachStyle ?? null, []).coach.alignment;
  const alignment = reportedAlignment === "aligned" || reportedAlignment === "different_choice" ? reportedAlignment : "unknown";
  const toolByStyle: Record<TacticalChoice["style"], number> = {
    reactive: coverage,
    counter_attack: weightedSkill(outfield, "movement", coverageWeights),
    possession: control,
    vertical: weightedSkill(outfield, "pass", controlWeights),
    offensive_proposition: weightedSkill(outfield, "movement", controlWeights),
    balanced: (control + coverage) / 2
  };
  return {
    count: active.length, outfield, keeper, control, coverage, attackWidth, coachAlignment: alignment,
    lanes: { left: laneWeights(outfield, "left"), center: laneWeights(outfield, "center"), right: laneWeights(outfield, "right") },
    coachExecution: alignment === "aligned" ? 0.045 * toolByStyle[team.tactic.style] : 0
  };
}

export function compareId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const zoneX: Record<Zone, number> = { left: 0.2, center: 0.5, right: 0.8 };

export function laneFit(player: ActivePlayer, zone: Zone, defending = false): number {
  const x = defending ? 1 - player.slot.x : player.slot.x;
  return 1 - 0.75 * Math.abs(x - zoneX[zone]);
}

export interface DrawWeights {
  readonly values: readonly number[];
  readonly total: number;
}
interface LaneWeights {
  readonly pass: DrawWeights;
  readonly receive: DrawWeights;
  readonly mark: DrawWeights;
}

function drawWeights(players: readonly ActivePlayer[], weight: (player: ActivePlayer) => number): DrawWeights {
  const values = players.map(weight);
  return { values, total: values.reduce((sum, value) => sum + value, 0) };
}

// Positions and abilities change only when teamProfile rebuilds the active lineup.
function laneWeights(players: readonly ActivePlayer[], zone: Zone): LaneWeights {
  return {
    pass: drawWeights(players, p => laneFit(p, zone) *
      (p.sector === "midfield" ? 3.6 : p.sector === "defence" ? 1.3 : 0.65) * (0.4 + p.skills.pass)),
    receive: drawWeights(players, p => laneFit(p, zone) * (0.35 + p.skills.movement) *
      (0.3 + p.slot.y * 2.3) * (p.sector === "attack" ? 2.15 : 1)),
    mark: drawWeights(players, p => laneFit(p, zone, true) * (1.1 - p.slot.y * 0.65) * (0.4 + p.skills.screen))
  };
}

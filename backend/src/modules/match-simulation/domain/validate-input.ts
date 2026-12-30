import { readEvidenceValue } from "../../competition-catalog/domain/cup/tie-resolution.js";
import { validateHealth } from "../../player-health/domain/model.js";
import { calendarDate } from "../../tactics/domain/contract-dates.js";
import { positions, validateLineup } from "../../tactics/domain/lineup.js";
import { MatchSimulationError, supportedMatchVersions, type FieldChange,
  type MatchFixture, type MatchInput, type MatchPlayer, type MatchTeam } from "./model.js";

function reject(code: string, message: string, details?: unknown): never {
  throw new MatchSimulationError(code, message, details);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 200 && value.trim() === value;
}

function isRating(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

function isScore(value: unknown): boolean {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isRuleClaim(value: unknown): boolean {
  if (!isRecord(value)) return false;
  switch (value.status) {
    case "confirmed":
    case "approved":
    case "adapted":
      return typeof value.value === "boolean";
    case "pending":
    case "unknown":
      return true;
    default:
      return false;
  }
}

export function validateMatchFixture(fixture: MatchFixture): void {
  if (!isRecord(fixture) ||
      ![fixture.matchId, fixture.competitionId, fixture.editionId, fixture.phaseId,
        fixture.homeClubId, fixture.awayClubId].every(isId) ||
      fixture.homeClubId === fixture.awayClubId || !calendarDate(fixture.date) ||
      (fixture.venue !== "home" && fixture.venue !== "neutral")) {
    reject("match_fixture_invalid", "O confronto exige identidades distintas, data, competição, edição, fase e mando válidos.");
  }
  const rules = fixture.rules;
  if (!isRecord(rules)) reject("match_rules_invalid", "O confronto exige regras de competição explícitas.");
  if (rules.kind === "league") return;
  if (!["cup-single", "cup-first-leg", "cup-second-leg"].includes(rules.kind) || !isRecord(rules.format)) {
    reject("match_rules_invalid", "Formato de copa inválido.");
  }

  const format = rules.format;
  if (format.legsPerTie !== (rules.kind === "cup-single" ? 1 : 2) ||
      ![format.extraTime, format.penalties, format.awayGoals].every(isRuleClaim)) {
    reject("match_rules_invalid", "O formato da copa precisa corresponder à perna e declarar a evidência das regras.");
  }
  if (rules.kind !== "cup-second-leg") return;
  const firstLeg = rules.firstLeg;
  if (!isRecord(firstLeg) || firstLeg.leg !== 1 ||
      !isScore(firstLeg.homeGoals) || !isScore(firstLeg.awayGoals) ||
      firstLeg.homeClubId === firstLeg.awayClubId ||
      ![firstLeg.homeClubId, firstLeg.awayClubId].every(id => id === fixture.homeClubId || id === fixture.awayClubId)) {
    reject("match_first_leg_invalid", "A volta exige o placar da ida com os mesmos participantes.");
  }
  if (rules.awayGoalsAfterExtraTime !== undefined &&
      (typeof rules.awayGoalsAfterExtraTime !== "boolean" || readEvidenceValue(format.awayGoals) !== true)) {
    reject("match_rules_invalid", "A ordem do critério de gols fora exige uma regra de gols fora válida.");
  }
}

function validatePlayer(player: MatchPlayer, team: MatchTeam): void {
  if (!isRecord(player) || !isId(player.occurrenceId) || player.clubId !== team.clubId) {
    reject("match_player_club_invalid", "A ocorrência precisa pertencer ao clube escalado.", player?.occurrenceId);
  }
  const validPosition = (position: string) => (positions as readonly string[]).includes(position);
  if (player.health !== undefined) {
    try { validateHealth(player.health); } catch { reject("match_player_health_invalid", "Estado físico inválido."); }
    if (player.health.personId !== player.personId || player.health.injury) reject("match_player_health_invalid", "Identidade física inválida ou atleta lesionado.");
  }
  if (player.healthSource !== undefined && !["persisted", "legacy_condition", "estimated_neutral"].includes(player.healthSource)) reject("match_player_health_invalid", "Origem da avaliação física inválida.");
  if (!isRating(player.overall) || !validPosition(player.primaryPosition) || !Array.isArray(player.secondaryPositions) ||
      !player.secondaryPositions.every(validPosition) || !isRecord(player.attributes) ||
      !Object.values(player.attributes).every(value => value === null || isRating(value)) ||
      (player.overallByPosition !== undefined && (!isRecord(player.overallByPosition) ||
        !Object.entries(player.overallByPosition).every(([position, value]) =>
          validPosition(position) && (value == null || isRating(value))))) ||
      typeof player.eligible !== "boolean") {
    reject("match_player_profile_invalid", "Posições, atributos, avaliações e elegibilidade do atleta precisam ser válidos.", player.occurrenceId);
  }
}

function validateTeam(team: MatchTeam, expectedClub: string, allPlayers: Set<string>): void {
  if (!isRecord(team) || team.clubId !== expectedClub || !Array.isArray(team.players) ||
      (team.coachStyle != null && typeof team.coachStyle !== "string")) {
    reject("match_team_invalid", "O perfil do time deve corresponder ao clube do confronto.", expectedClub);
  }
  if (!Array.isArray(team.starters) || team.starters.length !== 11 ||
      team.starters.some(slot => !isRecord(slot) || !isId(slot.occurrenceId))) {
    reject("match_lineup_incomplete", "Preencha as onze vagas iniciais com atletas elegíveis.", expectedClub);
  }
  if (!Array.isArray(team.reserves) || team.reserves.length > 15) {
    reject("related_count_invalid", "A partida permite até quinze reservas.", expectedClub);
  }
  if (team.starters.some(slot => slot.roleId !== undefined && !isId(slot.roleId))) {
    reject("match_lineup_slot_invalid", "A função em campo precisa de uma identificação válida.", expectedClub);
  }
  validateLineup({
    formation: team.formation,
    tactic: team.tactic,
    starters: team.starters.map(slot => ({ ...slot, occurrenceId: slot.occurrenceId! })),
    reserves: [...team.reserves]
  });

  const players = new Map<string, MatchPlayer>();
  for (const player of team.players) {
    validatePlayer(player, team);
    if (allPlayers.has(player.occurrenceId)) {
      reject("match_duplicate_player", "Uma ocorrência não pode integrar dois elencos ou perfis repetidos.", player.occurrenceId);
    }
    allPlayers.add(player.occurrenceId);
    players.set(player.occurrenceId, player);
  }
  for (const id of [...team.starters.map(slot => slot.occurrenceId!), ...team.reserves]) {
    if (!players.get(id)?.eligible) {
      reject("match_player_ineligible", "A escalação inclui um atleta sem perfil elegível para o confronto.", id);
    }
  }
}

export function validateMatchChanges(fixture: MatchFixture, changes: readonly FieldChange[]): void {
  if (!Array.isArray(changes)) reject("match_change_invalid", "A lista de ocorrências em campo deve ser um array.");

  const rules = fixture.rules;
  const mayRunExtraTime = (rules.kind === "cup-single" || rules.kind === "cup-second-leg") &&
    readEvidenceValue(rules.format.extraTime) === true;
  const lastMinute = mayRunExtraTime ? 120 : 90;
  for (const change of changes) {
    if (!isRecord(change) || typeof change.minute !== "number" ||
        !Number.isInteger(change.minute) || change.minute < 1 || change.minute > lastMinute ||
        (change.side !== "home" && change.side !== "away") || !isId(change.outOccurrenceId) ||
        (change.reason !== "injected_removal" && change.reason !== "injected_substitution") ||
        (change.reason === "injected_removal" && change.inOccurrenceId !== undefined) ||
        (change.reason === "injected_substitution" && !isId(change.inOccurrenceId))) {
      reject("match_change_invalid", "A ocorrência precisa identificar lado, atletas e minuto aplicável.");
    }
  }
}

function validateChangeParticipation(input: MatchInput, changes: readonly FieldChange[]): void {
  const teams = {
    home: { active: new Set(input.home.starters.map(slot => slot.occurrenceId)), bench: new Set(input.home.reserves) },
    away: { active: new Set(input.away.starters.map(slot => slot.occurrenceId)), bench: new Set(input.away.reserves) }
  };
  for (const change of chronologicalChanges(changes)) {
    const { active, bench } = teams[change.side];
    if (!active.delete(change.outOccurrenceId) ||
        (change.reason === "injected_substitution" && !bench.delete(change.inOccurrenceId))) {
      reject("match_change_invalid", "A ocorrência exige um atleta em campo e, na substituição, um reserva disponível.", change);
    }
    if (change.reason === "injected_substitution") active.add(change.inOccurrenceId);
    if (active.size < 7) {
      reject("match_change_invalid", "A interrupção por falta do mínimo de atletas não faz parte desta simulação.", change);
    }
  }
}

/** Changes in the same minute retain the input order because the second may depend on the first. */
export function chronologicalChanges(changes: readonly FieldChange[]): FieldChange[] {
  return [...changes].sort((a, b) => a.minute - b.minute);
}

export function validateMatchInput(input: MatchInput): void {
  if (!supportedMatchVersions(input?.engineVersion, input?.parametersVersion)) {
    reject("match_version_unsupported", "A tentativa exige versões conhecidas do motor e dos parâmetros.");
  }
  if (!isId(input.attemptId)) reject("match_attempt_id_invalid", "A partida exige uma identidade de tentativa.");
  validateMatchFixture(input.fixture);
  const allPlayers = new Set<string>();
  validateTeam(input.home, input.fixture.homeClubId, allPlayers);
  validateTeam(input.away, input.fixture.awayClubId, allPlayers);
  if (input.changes !== undefined) {
    validateMatchChanges(input.fixture, input.changes);
    validateChangeParticipation(input, input.changes);
  }
}

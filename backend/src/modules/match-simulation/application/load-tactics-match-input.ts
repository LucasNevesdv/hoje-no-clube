import type { SaveContext } from "../../save-context/domain/model.js";
import { resolveLineup } from "../../tactics/application/manage-tactics.js";
import type { TacticsTransaction } from "../../tactics/application/ports.js";
import { recommendLineup } from "../../tactics/domain/coach-selection.js";
import type { CareerOrigin } from "../../tactics/domain/contract-dates.js";
import { normalizeLineupRoles, object, positions, validateLineup } from "../../tactics/domain/lineup.js";
import { eligibility, type MatchContext } from "../../tactics/domain/player-assessment.js";
import type { WorldRosterPlayer } from "../../world-initialization/application/world-state-reader.js";
import { MatchSimulationError, type MatchFixture, type MatchPlayer, type MatchTeam } from "../domain/model.js";
import { MATCH_ATTRIBUTE_KEYS } from "../domain/profiles.js";

function ratings(value: unknown, keys: readonly string[], occurrenceId: string): Record<string, number | null> {
  const raw = object(value);
  return Object.fromEntries(keys.flatMap(key => {
    if (!Object.hasOwn(raw, key)) return [];
    const rating = raw[key];
    if (rating === null || typeof rating === "number") return [[key, rating]];
    throw new MatchSimulationError("match_player_profile_invalid", "O catálogo forneceu uma avaliação sem escala numérica.", { occurrenceId, key });
  }));
}

function playerProfile(player: WorldRosterPlayer, eligible: boolean): MatchPlayer {
  if (player.clubId === null) {
    throw new MatchSimulationError("match_player_club_invalid", "A ocorrência escalada não possui vínculo com o clube.", player.occurrenceId);
  }
  return {
    occurrenceId: player.occurrenceId,
    clubId: player.clubId,
    name: player.name,
    overall: player.overall,
    primaryPosition: player.primaryPosition,
    secondaryPositions: [...player.secondaryPositions],
    attributes: ratings(player.attributes, MATCH_ATTRIBUTE_KEYS, player.occurrenceId),
    overallByPosition: ratings(player.overallByPosition, positions, player.occurrenceId),
    eligible
  };
}

async function side(
  transaction: TacticsTransaction, scope: SaveContext, fixture: MatchFixture,
  origin: CareerOrigin | null, clubId: string, opponentClubId: string
): Promise<MatchTeam> {
  const match: MatchContext = {
    matchId: fixture.matchId, editionId: fixture.editionId, competitionId: fixture.competitionId,
    date: fixture.date, opponentClubId
  };
  const roster = await transaction.world.getRoster(scope, clubId);
  const club = await transaction.world.getClubProfile(scope, clubId);
  const confirmed = await transaction.tactics.read(scope, clubId);
  const checked = roster.players.map(player => ({
    ...player, availability: eligibility(player, clubId, roster.worldDate, origin, match)
  }));
  const available = checked.filter(player => player.availability.status === "eligible");
  // Legacy lineups can omit role IDs. Normalize the attempt copy and validate the stored selections before filtering eligibility.
  const stored = confirmed ? normalizeLineupRoles(confirmed.lineup) : undefined;
  if (stored) validateLineup(stored);
  const raw = stored ?? recommendLineup({
    players: available, rosterOrder: available.map(player => player.occurrenceId),
    preferredFormation: club.coach?.preferredFormation ?? null, preferredStyle: club.coach?.preferredStyle ?? null
  });
  const lineup = resolveLineup(raw, checked, new Map());
  const selected = new Set([...lineup.starters.map(slot => slot.occurrenceId), ...lineup.reserves]);
  return {
    clubId: club.id, name: club.name, coachStyle: club.coach?.preferredStyle ?? null,
    formation: lineup.formation, tactic: lineup.tactic,
    starters: lineup.starters.map(({ occurrenceId, position, x, y, roleId }) =>
      ({ occurrenceId, position, x, y, ...(roleId && { roleId }) })),
    reserves: lineup.reserves,
    players: available.filter(player => selected.has(player.occurrenceId))
      .map(player => playerProfile(player, true))
  };
}

export async function loadTacticsMatchInput(transaction: TacticsTransaction, context: SaveContext, fixture: MatchFixture) {
  const origin = await transaction.tactics.originDate(context);
  const home = await side(transaction, context, fixture, origin, fixture.homeClubId, fixture.awayClubId);
  const away = await side(transaction, context, fixture, origin, fixture.awayClubId, fixture.homeClubId);
  return { home, away };
}

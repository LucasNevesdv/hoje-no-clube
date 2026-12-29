import type { SaveContext } from "../../save-context/domain/model.js";
import { resolveLineup } from "../../tactics/application/manage-tactics.js";
import type { ConfirmedLineup, TacticsTransaction } from "../../tactics/application/ports.js";
import { recommendLineup } from "../../tactics/domain/coach-selection.js";
import type { CareerOrigin } from "../../tactics/domain/contract-dates.js";
import { normalizeLineupRoles, object, positions, validateLineup } from "../../tactics/domain/lineup.js";
import { eligibility, type MatchContext } from "../../tactics/domain/player-assessment.js";
import type { WorldMatchClubData, WorldMatchPreparationData, WorldMatchRosterPlayer } from "../../world-initialization/application/world-state-reader.js";
import { MatchSimulationError, type MatchFixture, type MatchPlayer, type MatchTeam } from "../domain/model.js";
import { MATCH_ATTRIBUTE_KEYS } from "../domain/profiles.js";
import { validateMatchFixture } from "../domain/validate-input.js";

function ratings(value: unknown, keys: readonly string[], occurrenceId: string): Record<string, number | null> {
  const raw = object(value);
  return Object.fromEntries(keys.flatMap(key => {
    if (!Object.hasOwn(raw, key)) return [];
    const rating = raw[key];
    if (rating === null || typeof rating === "number") return [[key, rating]];
    throw new MatchSimulationError("match_player_profile_invalid", "O catálogo forneceu uma avaliação sem escala numérica.", { occurrenceId, key });
  }));
}

function playerProfile(player: WorldMatchRosterPlayer, eligible: boolean): MatchPlayer {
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

export type MatchLineupSelector = (input: Parameters<typeof recommendLineup>[0], clubId: string) => ReturnType<typeof recommendLineup>;

function buildSide(fixture: MatchFixture, origin: CareerOrigin | null, worldDate: string, club: WorldMatchClubData,
  opponentClubId: string, confirmed: ConfirmedLineup | null, select: MatchLineupSelector = input => recommendLineup(input)): MatchTeam {
  const match: MatchContext = {
    matchId: fixture.matchId, editionId: fixture.editionId, competitionId: fixture.competitionId,
    date: fixture.date, opponentClubId
  };
  const checked = club.players.map(player => ({
    ...player, availability: eligibility(player, club.id, worldDate, origin, match)
  }));
  const available = checked.filter(player => player.availability.status === "eligible");
  // Legacy lineups can omit role IDs. Normalize the attempt copy and validate the stored selections before filtering eligibility.
  const stored = confirmed ? normalizeLineupRoles(confirmed.lineup) : undefined;
  if (stored) validateLineup(stored);
  const raw = stored ?? select({
    players: available, rosterOrder: available.map(player => player.occurrenceId),
    preferredFormation: club.coachFormation, preferredStyle: club.coachStyle
  }, club.id);
  const lineup = resolveLineup(raw, checked, new Map());
  const selected = new Set([...lineup.starters.map(slot => slot.occurrenceId), ...lineup.reserves]);
  return {
    clubId: club.id, name: club.name, coachStyle: club.coachStyle,
    formation: lineup.formation, tactic: lineup.tactic,
    starters: lineup.starters.map(({ occurrenceId, position, x, y, roleId }) =>
      ({ occurrenceId, position, x, y, ...(roleId && { roleId }) })),
    reserves: lineup.reserves,
    players: available.filter(player => selected.has(player.occurrenceId))
      .map(player => playerProfile(player, true))
  };
}

async function side(
  transaction: TacticsTransaction, scope: SaveContext, fixture: MatchFixture,
  origin: CareerOrigin | null, clubId: string, opponentClubId: string
): Promise<MatchTeam> {
  const roster = await transaction.world.getRoster(scope, clubId);
  const club = await transaction.world.getClubProfile(scope, clubId);
  const confirmed = await transaction.tactics.read(scope, clubId);
  return buildSide(fixture, origin, roster.worldDate, {
    id: club.id, name: club.name, players: roster.players,
    coachStyle: club.coach?.preferredStyle ?? null, coachFormation: club.coach?.preferredFormation ?? null
  }, opponentClubId, confirmed);
}

export async function loadTacticsMatchInput(transaction: TacticsTransaction, context: SaveContext, fixture: MatchFixture) {
  const origin = await transaction.tactics.originDate(context);
  const home = await side(transaction, context, fixture, origin, fixture.homeClubId, fixture.awayClubId);
  const away = await side(transaction, context, fixture, origin, fixture.awayClubId, fixture.homeClubId);
  return { home, away };
}

export interface MatchPreparationReader {
  getMatchPreparationData(context: SaveContext, clubIds: readonly string[]): Promise<WorldMatchPreparationData>;
  readMany(context: SaveContext, clubIds: readonly string[]): Promise<ReadonlyMap<string, ConfirmedLineup>>;
}

export interface MatchRosterSnapshot extends WorldMatchPreparationData {
  readonly confirmed: ReadonlyMap<string, ConfirmedLineup>;
}

export function matchParticipantIds(fixtures: readonly MatchFixture[]): string[] {
  const ids = new Set<string>();
  for (const fixture of fixtures) {
    validateMatchFixture(fixture);
    ids.add(fixture.homeClubId);
    ids.add(fixture.awayClubId);
  }
  return [...ids];
}

export async function readMatchRosterSnapshot(reader: MatchPreparationReader, context: SaveContext,
  fixtures: readonly MatchFixture[]): Promise<MatchRosterSnapshot | null> {
  const clubIds = matchParticipantIds(fixtures);
  if (clubIds.length === 0) return null;
  const world = await reader.getMatchPreparationData(context, clubIds);
  const confirmed = await reader.readMany(context, clubIds);
  return { ...world, confirmed };
}

export function buildMatchTeams(snapshot: MatchRosterSnapshot, fixture: MatchFixture, select?: MatchLineupSelector) {
  const { worldDate, origin, clubs, confirmed } = snapshot;
  const sideFor = (fixture: MatchFixture, clubId: string, otherClubId: string) => {
    const club = clubs.get(clubId);
    if (!club || club.id !== clubId) throw new MatchSimulationError("match_team_invalid", "Clube ausente na preparação do lote.", clubId);
    return buildSide(fixture, origin, worldDate, club, otherClubId, confirmed.get(clubId) ?? null, select);
  };
  return {
    home: sideFor(fixture, fixture.homeClubId, fixture.awayClubId),
    away: sideFor(fixture, fixture.awayClubId, fixture.homeClubId)
  };
}

/** Fixtures share the caller's save snapshot. The original order is kept in the output. */
export async function loadTacticsMatchInputs(reader: MatchPreparationReader, context: SaveContext, fixtures: readonly MatchFixture[]) {
  const snapshot = await readMatchRosterSnapshot(reader, context, fixtures);
  return snapshot ? fixtures.map(fixture => buildMatchTeams(snapshot, fixture)) : [];
}

import { describe, expect, it, vi } from "vitest";
import { deepFreeze, qaMatch, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";
import {
  loadTacticsMatchInput, loadTacticsMatchInputs, type MatchPreparationReader
} from "../../src/modules/match-simulation/application/index.js";
import type { MatchFixture } from "../../src/modules/match-simulation/domain/index.js";
import type { SaveContext } from "../../src/modules/save-context/domain/model.js";
import type { ConfirmedLineup, TacticsTransaction } from "../../src/modules/tactics/application/ports.js";
import { contractRemaining } from "../../src/modules/tactics/domain/contract-dates.js";
import type { WorldMatchClubData, WorldRosterPlayer } from "../../src/modules/world-initialization/application/world-state-reader.js";

const on = "2027-09-07";
const startsOn = "2027-01-01";
const endsOn = "2028-01-01";
const home = qaTeam("mandante", 59, "4-3-3", 8);
const away = qaTeam("rival", 69, "4-4-2", 8);
const other = qaTeam("visitante", 74, "3-5-2", 8);
const scope: SaveContext = { accountId: "qa-a", saveId: "qa-a-primeiro" };
const secondaryScope: SaveContext = { accountId: "qa-b", saveId: "qa-b-primeiro" };

function asRoster(team: ReturnType<typeof qaTeam>): WorldRosterPlayer[] {
  return team.players.map(player => ({
    ...player, name: player.name ?? player.occurrenceId, secondaryPositions: [...player.secondaryPositions],
    personId: player.occurrenceId, ageYears: 24, ageBasis: "qa", summaryAttributes: null, overallByPosition: {},
    potential: null, profile: null, initialState: {}, financialData: null, contractData: { startsOn, endsOn },
    contract: { yearsRemaining: 1, monthlySalaryCents: "120000", assignmentKind: "qa",
      remaining: contractRemaining(on, startsOn, endsOn), precontractEligible: false }
  }));
}

function asClub(team: ReturnType<typeof qaTeam>): WorldMatchClubData {
  return { id: team.clubId, name: team.name!, coachStyle: "equilibrado", coachFormation: team.formation, players: asRoster(team) };
}

function fixture(index: number, homeClubId: string, awayClubId: string, overrides: Partial<MatchFixture> = {}): MatchFixture {
  return { ...qaMatch().fixture, homeClubId, awayClubId, matchId: "match-" + index, ...overrides };
}

describe("QA-R3-D | preparação em lote", () => {
  it("agrupa por três clubes em dois acessos e respeita ordem, suspensão, data e escopo", async () => {
    const suspended = home.starters[1]!.occurrenceId!;
    const expired = home.starters[2]!.occurrenceId!;
    const injuredInOtherSave = home.starters[3]!.occurrenceId!;
    const contractEnds = "2027-09-08";
    const homeClub = asClub(home);
    const primary = deepFreeze({
      ...homeClub, players: homeClub.players.map(player => {
        if (player.occurrenceId === suspended) {
          return { ...player, initialState: {
            suspensions: [{ competitionId: "qa-league", editionId: "qa-edition", remainingMatches: 1 }]
          }};
        }
        if (player.occurrenceId === expired) {
          return { ...player, contractData: { startsOn, endsOn: contractEnds } };
        }
        return player;
      })
    });
    const secondary = deepFreeze({
      ...homeClub, players: homeClub.players.map(player => player.occurrenceId === injuredInOtherSave
        ? { ...player, initialState: { lesionado: true } } : player)
    });
    const chosen = away.starters.map(slot => ({ ...slot, occurrenceId: slot.occurrenceId! }));
    const confirmed: ConfirmedLineup = {
      revision: "1", confirmedWorldDate: on, matchId: null,
      lineup: { formation: away.formation, tactic: { ...away.tactic, tempo: "fast" }, starters: chosen,
        reserves: [...away.reserves], rosterOrder: [...away.reserves, ...chosen.map(slot => slot.occurrenceId)] }
    };
    const findClub = (requested: SaveContext, id: string) => {
      if (id === home.clubId) return requested.saveId === scope.saveId ? primary : secondary;
      return id === away.clubId ? asClub(away) : asClub(other);
    };
    const reader: MatchPreparationReader = {
      getMatchPreparationData: vi.fn(async (requested: SaveContext, ids: readonly string[]) => ({
        origin: null, worldDate: on, clubs: new Map(ids.map(id => [id, findClub(requested, id)]))
      })),
      readMany: vi.fn(async (requested: SaveContext) => requested.saveId === scope.saveId
        ? new Map([[away.clubId, confirmed]]) : new Map())
    };
    const single = {
      world: {
        getClubProfile: async (requested: SaveContext, id: string) => {
          const club = findClub(requested, id);
          return { id: club.id, name: club.name, coach: { preferredStyle: club.coachStyle, preferredFormation: club.coachFormation } };
        },
        getRoster: async (requested: SaveContext, id: string) => ({ worldDate: on, players: findClub(requested, id).players })
      },
      tactics: {
        originDate: async () => null,
        read: async (requested: SaveContext, id: string) => requested.saveId === scope.saveId && id === away.clubId ? confirmed : null
      }
    } as unknown as TacticsTransaction;
    const fixtures = deepFreeze([
      fixture(1, home.clubId, away.clubId),
      fixture(2, other.clubId, home.clubId, { competitionId: "other-league", editionId: "other-edition" }),
      fixture(3, home.clubId, other.clubId, { date: contractEnds })
    ]);

    const results = await loadTacticsMatchInputs(reader, scope, fixtures);
    expect(reader.getMatchPreparationData).toHaveBeenCalledExactlyOnceWith(scope, [home.clubId, away.clubId, other.clubId]);
    expect(reader.readMany).toHaveBeenCalledExactlyOnceWith(scope, [home.clubId, away.clubId, other.clubId]);
    expect(results).toEqual(await Promise.all(fixtures.map(item => loadTacticsMatchInput(single, scope, item))));
    expect(results.map(item => [item.home.clubId, item.away.clubId])).toEqual([
      [home.clubId, away.clubId], [other.clubId, home.clubId], [home.clubId, other.clubId]
    ]);
    const all = (index: number, side: "home" | "away") => results[index]![side].players.map(player => player.occurrenceId);
    expect(all(0, "home")).not.toContain(suspended);
    expect(all(1, "away")).toContain(suspended);
    expect(all(0, "home")).toContain(expired);
    expect(all(2, "home")).not.toContain(expired);
    expect(results[0]!.away.tactic.tempo).toBe("fast");

    const [fresh] = await loadTacticsMatchInputs(reader, secondaryScope, [fixtures[0]!]);
    const freshPlayers = fresh!.home.players.map(player => player.occurrenceId);
    expect(freshPlayers).not.toContain(injuredInOtherSave);
    expect(freshPlayers).toContain(suspended);
    expect(fresh!.away.tactic.tempo).toBe("balanced");
    expect(all(0, "home")).toContain(injuredInOtherSave);
  });

  it("devolve lote vazio sem I/O e falha cedo para clubes e agenda incoerentes", async () => {
    const reader: MatchPreparationReader = {
      getMatchPreparationData: vi.fn(async () => ({ origin: null, worldDate: on, clubs: new Map() })),
      readMany: vi.fn(async () => new Map())
    };
    await expect(loadTacticsMatchInputs(reader, scope, [])).resolves.toEqual([]);
    await expect(loadTacticsMatchInputs(reader, scope, [fixture(1, home.clubId, home.clubId)])).rejects
      .toMatchObject({ code: "match_fixture_invalid" });
    expect(reader.getMatchPreparationData).not.toHaveBeenCalled();
    expect(reader.readMany).not.toHaveBeenCalled();
    await expect(loadTacticsMatchInputs(reader, scope, [fixture(2, home.clubId, away.clubId)])).rejects
      .toMatchObject({ code: "match_team_invalid" });
  });
});

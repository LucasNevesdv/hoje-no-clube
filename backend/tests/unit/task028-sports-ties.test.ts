import { describe, expect, it } from "vitest";
import { sportsGroupName } from "../../../frontend/src/features/calendar/sports-labels.js";
import type { SportsMatch } from "../../src/modules/competition-catalog/application/sports-reader.js";
import { createSportsTies } from "../../src/modules/competition-catalog/infrastructure/postgres/sports-ties.js";
import type { StoredSportsMatch } from "../../src/modules/competition-catalog/infrastructure/postgres/postgres-sports-matches.js";
import type { EvidenceClaim, KnockoutFormat } from "../../src/modules/competition-catalog/domain/model.js";

const known = (value: boolean): EvidenceClaim<boolean> => ({
  status: "approved", value, decisionRef: "test", rationale: "Regulamento sintético"
});
const rules = (extraTime: boolean, awayGoals = false): KnockoutFormat =>
  ({ legsPerTie: 2, extraTime: known(extraTime), awayGoals: known(awayGoals), penalties: known(true) });

function leg(leg: number, result: StoredSportsMatch["result"]): StoredSportsMatch {
  const homeClubId = leg === 1 ? "a" : "b";
  const awayClubId = leg === 1 ? "b" : "a";
  const editionId = "cup-2027";
  const matchId = "leg-" + leg;
  const date = leg === 1 ? "2027-01-02" : "2027-01-24";
  return { editionId, matchId, competitionId: "cup", phaseId: "final", groupId: null, round: 1,
    date, originalDate: date, homeClubId, awayClubId, result, diagnostic: null,
    fixture: { editionId, matchId, competitionId: "cup", phaseId: "final", round: 1, leg, homeClubId, awayClubId,
      venueId: null, window: null, plannedDate: date, status: result ? "confirmed" : "scheduled" } };
}

function project(row: StoredSportsMatch): SportsMatch {
  return { id: row.matchId, editionId: row.editionId, competitionId: "cup", competitionName: "Copa",
    phaseId: row.phaseId, phaseName: "Final", round: row.round, date: row.date, previousDate: null,
    reason: null, groupId: null, leg: row.fixture?.leg ?? null,
    status: row.result ? "confirmed" : "upcoming", rescheduled: false, venue: null,
    home: row.homeClubId ? { id: row.homeClubId, name: null } : null,
    away: row.awayClubId ? { id: row.awayClubId, name: null } : null, result: row.result };
}

describe("TASK-028 persisted knockout results", () => {
  it("counts extra-time goals in the aggregate and keeps the winning club in the first leg's ordering", () => {
    const first = leg(1,{ homeGoals: 2, awayGoals: 1 });
    const second = leg(2,{ homeGoals: 1, awayGoals: 0, extraTime: { homeGoals: 1, awayGoals: 0 } });
    const ties = createSportsTies([second,first],[second],project,rules(true));
    expect(ties).toHaveLength(1);
    expect(ties[0]).toMatchObject({ aggregate: { firstGoals: 2, secondGoals: 3 }, winner: { id: "b" }, pending: false });
  });

  it("retains separate penalty scores and leaves a tie open until it is decided", () => {
    const first = leg(1,{ homeGoals: 2, awayGoals: 1 });
    const waiting = leg(2,null);
    expect(createSportsTies([first,waiting],[first,waiting],project,rules(false))).toEqual([
      expect.objectContaining({ aggregate: null, winner: null, pending: true })
    ]);
    const settled = leg(2,{ homeGoals: 1, awayGoals: 0, penalties: { homeGoals: 5, awayGoals: 4 } });
    expect(createSportsTies([first,settled],[first,settled],project,rules(false))[0]).toMatchObject({
      aggregate: { firstGoals: 2, secondGoals: 2 }, winner: { id: "b" },
      matches: [{ result: { homeGoals: 2, awayGoals: 1 } },{ result: { penalties: { homeGoals: 5, awayGoals: 4 } } }]
    });
  });

  it("waits for the applicable away-goal stage when it could reverse the winner", () => {
    const first = leg(1,{ homeGoals: 2, awayGoals: 1 });
    const second = leg(2,{ homeGoals: 1, awayGoals: 0, extraTime: { homeGoals: 0, awayGoals: 1 } });
    expect(createSportsTies([first,second],[first],project,rules(true,true))[0]).toMatchObject({
      aggregate: { firstGoals: 3, secondGoals: 2 }, winner: null, pending: true
    });
  });
});

it("presents the legacy group label without rewriting other group names", () => {
  expect(sportsGroupName("Classifica??o geral")).toBe("Classificação geral");
  expect(sportsGroupName("Grupo da Região Norte")).toBe("Grupo da Região Norte");
});

import { describe, expect, it } from "vitest";
import { buildMatchTeams, type MatchRosterSnapshot } from "../../src/modules/match-simulation/application/load-tactics-match-input.js";
import { initialHealth } from "../../src/modules/player-health/domain/model.js";
import { syntheticDay } from "../qa/match-simulation-r3-qa-publication-wire.js";

function prepared(kind: "absent" | "legacy" | "persisted") {
  const day = syntheticDay(1, 0, { account: "00000000-0000-4000-a000-000000003001", save: "00000000-0000-4000-a000-000000003002",
    request: "condition-source", revision: 1, target: "2027-07-29", engine: 4, params: 4, packet: 2 }, false);
  const roster = day.roster!;
  const snapshot: MatchRosterSnapshot = { ...roster, clubs: new Map([...roster.clubs].map(([id, club]) => [id, { ...club, players: club.players.map(player => ({
    ...player, initialState: kind === "absent" ? {} : kind === "legacy" ? { condicao_fisica: 75 } : {
      healthSource: "persisted", health: { ...initialHealth(player.personId, day.date), conditionBps: 5500 }
    }
  })) }])) };
  return { snapshot, fixture: day.fixtures[0]! };
}
describe("frozen condition provenance", () => {
  it("keeps an absent legacy value absent while explicitly freezing an estimated neutral motor baseline", () => {
    const { snapshot, fixture } = prepared("absent");
    const result = buildMatchTeams(snapshot, fixture);
    for (const player of [...result.home.players, ...result.away.players]) expect(player).toMatchObject({ healthSource: "estimated_neutral", health: { conditionBps: 10000 } });
    for (const club of snapshot.clubs.values()) for (const player of club.players) expect(player.initialState).toEqual({});
  });
  it.each([["legacy", "legacy_condition", 7500], ["persisted", "persisted", 5500]] as const)("distinguishes %s condition from an estimate", (kind, source, conditionBps) => {
    const { snapshot, fixture } = prepared(kind);
    const result = buildMatchTeams(snapshot, fixture);
    for (const player of [...result.home.players, ...result.away.players]) expect(player).toMatchObject({ healthSource: source, health: { conditionBps } });
  });
});

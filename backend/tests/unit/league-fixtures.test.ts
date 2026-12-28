import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CompetitionPhase } from "../../src/modules/competition-catalog/domain/model.js";
import { validatePhase } from "../../src/modules/competition-catalog/domain/validate.js";
import { leagueFixtures, type LeagueFixture, type PublishedLeagueFixture } from "../../src/modules/competition-catalog/domain/league/fixtures.js";
import { LEGACY_PRE_ENTRY_SPORT_VERSION, prepareSchedule, type AlignmentDefinition } from "../../src/modules/world-initialization/domain/pre-entry-sport.js";

function league(size: number, legs: number) {
  const teams = Array.from({ length: size }, (_, index) => `club-${index + 1}`);
  const group = { id: "all", name: "Geral", participantClubIds: teams };
  const phase: CompetitionPhase = {
    id: "league", name: "Liga", format: "round_robin", groups: [group],
    roundRobin: { legsPerPairing: legs, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0, tiebreakers: ["wins"] }
  };
  const clubs = new Set(teams);
  return { teams, group, phase, clubs, schedule: (published?: readonly PublishedLeagueFixture[]) =>
    leagueFixtures("edition", phase, group, clubs, published) };
}

describe("confrontos da liga", () => {
  it.each([[5, 1, 10], [5, 2, 20], [18, 2, 306], [20, 2, 380]])(
    "%i clubes em %i turno(s) geram %i jogos, com uma aparição por clube por rodada", (size, legs, expected) => {
      const { teams, schedule } = league(size, legs);
      const matches = schedule();
      expect(matches.length).toBe(expected);
      expect(new Set(matches.map(match => match.id)).size).toBe(expected);
      const appearances = new Map<string, number>();
      const rounds = new Map<number, Set<string>>();
      const pairings = new Map<string, LeagueFixture[]>();
      for (const match of matches) {
        const playing = rounds.get(match.round) ?? new Set<string>();
        expect(match.home).not.toBe(match.away);
        for (const club of [match.home, match.away]) {
          expect(teams).toContain(club);
          expect(playing.has(club)).toBe(false);
          playing.add(club);
          appearances.set(club, (appearances.get(club) ?? 0) + 1);
        }
        rounds.set(match.round, playing);
        const pair = JSON.stringify([match.home, match.away].sort());
        pairings.set(pair, [...(pairings.get(pair) ?? []), match]);
        expect(match.date).toBeUndefined();
      }
      for (const club of teams) expect(appearances.get(club)).toBe(legs * (size - 1));
      expect([...rounds.values()].every(playing => playing.size === size - size % 2)).toBe(true);
      expect(pairings.size).toBe(size * (size - 1) / 2);
      for (const games of pairings.values()) {
        expect(games.map(match => match.leg)).toEqual(legs === 2 ? [1, 2] : [1]);
        if (legs === 2) expect(games[1]).toMatchObject({ home: games[0].away, away: games[0].home });
      }
      teams.reverse();
      expect(schedule()).toEqual(matches);
    }
  );

  it("preserva a ordem publicada, IDs, adiamentos e mandos mesmo quando a rodada é disputada depois", () => {
    const { schedule } = league(4, 2);
    const source = schedule().reverse().map((match, index) => ({
      ...match, id: `federação:${index}`, date: "2028-02-29", status: "unconfirmed" as const
    }));
    const published: LeagueFixture[] = [...source];
    published[0] = { ...source[0], status: "postponed", date: "2028-03-01" };
    const fixtures = schedule(published);
    expect(fixtures).toEqual(published);
    fixtures[0].status = "scheduled";
    expect(published[0].status).toBe("postponed");
  });

  it("infere turnos por confronto com rodadas intercaladas e preserva a ordem da lista", () => {
    const { schedule } = league(4, 2);
    const published: PublishedLeagueFixture[] = schedule().reverse().map(match => ({
      ...match, round: [10, 30, 50, 20, 40, 60][match.round - 1],
      date: match.leg === 1 ? "2027-10-12" : "2027-09-01", status: "postponed"
    }));
    const expected = published.map(match => ({ ...match }));
    for (const match of published) delete match.leg;
    expect(schedule(published)).toEqual(expected);
    expect(published.every(match => !("leg" in match))).toBe(true);
  });

  it("respeita turno explícito mesmo quando apenas parte da lista contém o campo", () => {
    const { schedule } = league(2, 3);
    const matches = schedule();
    const published = [{ ...matches[0], leg: 3 }, { ...matches[1], leg: undefined }, { ...matches[2], leg: 1 }];
    expect(schedule(published).map(match => match.leg)).toEqual([3, 2, 1]);
    expect(() => schedule([published[0], published[1], { ...published[2], leg: 3 }]))
      .toThrow("LEAGUE_DUPLICATE_PAIRING_IN_LEG");
  });

  it("conserva mandos publicados e só exige a inversão quando declarada no regulamento", () => {
    const { phase, schedule } = league(2, 2);
    const matches = schedule();
    const published = matches.map(match => ({ ...match, home: "club-1", away: "club-2", leg: undefined }));
    const normalized = published.map((match, index) => ({ ...match, leg: index + 1 }));
    expect(schedule(published)).toEqual(normalized);
    phase.roundRobin!.returnHomePolicy = "as_published";
    expect(schedule(published)).toEqual(normalized);
    phase.roundRobin!.returnHomePolicy = "reverse";
    expect(() => schedule(published)).toThrow("LEAGUE_RETURN_HOME_NOT_REVERSED");
    expect(schedule(matches)).toEqual(matches);
    expect(validatePhase(phase, phase.id)).toEqual([]);
    Object.assign(phase.roundRobin!, { returnHomePolicy: "invented" });
    expect(validatePhase(phase, phase.id)).toContainEqual(expect.objectContaining({ code: "round-robin.return-home" }));
  });

  const invalidCases: [string, (games: LeagueFixture[]) => void, string][] = [
    ["lista incompleta", games => games.pop(), "LEAGUE_INCOMPLETE_FIXTURES"],
    ["ID repetido", games => { games[1].id = games[0].id; }, "LEAGUE_INVALID_FIXTURE_ID"],
    ["clube desconhecido", games => { games[0].home = "missing"; }, "LEAGUE_INVALID_OPPONENTS"],
    ["jogo contra si", games => { games[0].home = games[0].away; }, "LEAGUE_INVALID_OPPONENTS"],
    ["grupo vizinho", games => { games[0].groupId = "parallel"; }, "LEAGUE_FIXTURE_SCOPE"],
    ["fase errada", games => { games[0].phaseId = "final"; }, "LEAGUE_FIXTURE_SCOPE"],
    ["edição errada", games => { games[0].editionId = "next"; }, "LEAGUE_FIXTURE_SCOPE"],
    ["turno inexistente", games => { games[0].leg = 3; }, "LEAGUE_INVALID_LEG"],
    ["rodada fracionária", games => { games[0].round = 1.5; }, "LEAGUE_INVALID_ROUND"],
    ["data inválida", games => { games[0].date = "2027-02-29"; }, "LEAGUE_INVALID_FIXTURE_DATE"],
    ["estado desconhecido", games => { Object.assign(games[0], { status: "finished" }); }, "LEAGUE_INVALID_FIXTURE_STATUS"],
    ["duas aparições na rodada", games => { games[1].home = games[0].home; }, "LEAGUE_DUPLICATE_ROUND_APPEARANCE"],
    ["par com quantidade incorreta de partidas", games => {
      const firstRound = games.filter(match => match.round === 1);
      const secondRound = games.filter(match => match.round === 2);
      secondRound.forEach((match, index) => Object.assign(match, { home: firstRound[index].home, away: firstRound[index].away }));
    }, "LEAGUE_INVALID_PAIRING_COUNT"]
  ];
  it.each(invalidCases)("recusa %s", (_name, corrupt, error) => {
    const { schedule } = league(4, 2);
    const fixtures = schedule();
    corrupt(fixtures);
    expect(() => schedule(fixtures)).toThrow(error);
  });

  it("confere os inscritos do grupo com a fase e os IDs do catálogo da carreira", () => {
    const { phase, group, clubs } = league(4, 1);
    expect(() => leagueFixtures("x", phase, { ...group, id: "missing" }, clubs)).toThrow("LEAGUE_INVALID_GROUP");
    expect(() => leagueFixtures("x", phase, { ...group, participantClubIds: ["club-1", "club-2"] }, clubs))
      .toThrow("LEAGUE_INVALID_PARTICIPANTS");
    group.participantClubIds.push("club-1");
    expect(() => leagueFixtures("x", phase, group, clubs)).toThrow("LEAGUE_INVALID_PARTICIPANTS");
    group.participantClubIds.pop();
    clubs.delete("club-1");
    expect(() => leagueFixtures("x", phase, group, clubs)).toThrow("LEAGUE_INVALID_PARTICIPANTS");
  });

  it("mantém a identidade gerada da carreira com adversários ímpares e folgas intercaladas", () => {
    const { schedule } = league(3, 2);
    const goldenRounds = [
      ["club-2", "club-3"], ["club-3", "club-1"], ["club-1", "club-2"],
      ["club-3", "club-2"], ["club-1", "club-3"], ["club-2", "club-1"]
    ];
    expect(schedule().map(({ id, round, leg, home, away }) => [id, round, leg, home, away]))
      .toEqual(goldenRounds.map(([home, away], index) => [
        JSON.stringify(["edition", "league", "all", index + 1, home, away]),
        index + 1, index < 3 ? 1 : 2, home, away
      ]));
  });
});

// Captured from prepareSchedule at a16fd12, before extracting the rotation.
const golden = [
  ["de-bundesliga-2026-27-dfl-v1", "eacd998abfa2cd8cfa39eed790d10c133f6f24d87d5519b6fe93a41e835bc472", "eb363428e67088370d37aabed3cc4d88fe25af93c93abd68547bb15c54949e76"],
  ["de-bundesliga-2027-28-dfl-framework-v1", "99f6da9ade853d5f0235e2fe624fa2c92ac68af8f837cb7b4741c9a1d90f66b7", "b4c8e57ee5f225da91f25053e5c5b87960721909d84faefade2f733dd701fec7"],
  ["br-serie-a-2027-cbf-v1", "fa5a1919f93aedccceb7d045e62f0e997cf02f6a729782431df8e5f7412ab134", "71f95945622d8715aa3d3276356fa10d243fc56d3e9cce84cf568b07a21a8bd4"]
];
const catalog: { editions: { definition: AlignmentDefinition }[] } =
  JSON.parse(readFileSync("data/catalog/alignments/official-2027-v1.json", "utf8"));
const digest = (rows: unknown) => createHash("sha256").update(JSON.stringify(rows)).digest("hex");

it.each(golden)("mantém os jogos publicados e a geração da versão legada de %s byte a byte", (id, publishedHash, generatedHash) => {
  const definition = catalog.editions.find(row => row.definition.edition.id === id)!.definition;
  const { edition } = definition;
  expect(digest(prepareSchedule(definition))).toBe(publishedHash);
  expect(digest(prepareSchedule({ edition }, LEGACY_PRE_ENTRY_SPORT_VERSION))).toBe(generatedHash);
  const phase = edition.phases[0];
  const group = phase.groups[0];
  const clubs = new Set(group.participantClubIds);
  const published = definition.datedMatches!;
  expect(leagueFixtures(edition.id, phase, group, clubs, published))
    .toEqual(published.map(match => ({ ...match, leg: Math.ceil(match.round / (clubs.size - 1)) })));
});

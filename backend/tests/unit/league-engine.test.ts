import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import type { CompetitionPhase, RoundRobinFormat } from "../../src/modules/competition-catalog/domain/model.js";
import { LeagueEngine } from "../../src/modules/competition-catalog/domain/league/league-engine.js";
import type { LeagueFixture } from "../../src/modules/competition-catalog/domain/league/fixtures.js";
import { prepareSchedule, type AlignmentDefinition } from "../../src/modules/world-initialization/domain/pre-entry-sport.js";

type Config = ConstructorParameters<typeof LeagueEngine>[0];
type Result = Parameters<LeagueEngine["applyResult"]>[0];
type Match = [round: number, home: string, away: string, homeGoals: number, awayGoals: number];
const scope = { accountId: "account-a", saveId: "save-a", editionId: "league-2027" };
const phaseId = "season";
const groupId = "national";
const baseRules: RoundRobinFormat = {
  legsPerPairing: 1, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0,
  tiebreakers: ["goal_difference", "goals_for"],
  headToHeadPolicy: "all_tied_clubs", incompleteHeadToHead: "continue_other_tiebreakers"
};

const caseA: Match[] = [
  [1, "A", "B", 2, 0], [1, "C", "D", 1, 1],
  [2, "A", "C", 0, 1], [2, "B", "D", 3, 1],
  [3, "D", "A", 0, 0], [3, "B", "C", 1, 2]
];
const caseB: Match[] = [
  [1, "A", "B", 1, 0], [2, "C", "A", 1, 0], [3, "B", "C", 4, 0]
];

function phase(groups: Array<[string, string[]]>, rules = baseRules, id = phaseId): CompetitionPhase {
  return { id, name: id, format: "round_robin", roundRobin: { ...rules, tiebreakers: [...rules.tiebreakers] },
    groups: groups.map(([name, clubs]) => ({ id: name, name, participantClubIds: [...clubs] })) };
}

function season(matches: Match[], rules = baseRules, extra: Partial<Config> = {}) {
  const clubs = [...new Set(matches.flatMap(([, home, away]) => [home, away]))];
  const fixtures: LeagueFixture[] = matches.map(([round, home, away], index) => ({
    editionId: extra.editionId ?? scope.editionId, phaseId, groupId, id: "fixture-" + index,
    leg: 1, round, home, away, date: "2027-06-" + String(10 + round)
  }));
  const config: Config = { ...scope, rulesVersion: "rules-7", phases: [phase([[groupId, clubs]], rules)],
    knownClubs: new Set(clubs), fixtures, ...extra };
  const results: Result[] = matches.map(([, home, away, homeGoals, awayGoals], index) => ({
    id: "result-" + index, accountId: config.accountId, saveId: config.saveId, editionId: config.editionId,
    phaseId, groupId, fixtureId: fixtures[index].id, status: "confirmed",
    date: fixtures[index].date!, home, away, homeGoals, awayGoals
  }));
  return { league: new LeagueEngine(config), config, results };
}

const table = (league: LeagueEngine, group = groupId) => league.standings(phaseId, group).rows;
const places = (league: LeagueEngine) => table(league).map(row => [row.clubId, row.points, row.position]);
const champion = (league: LeagueEngine) => league.events().find(event => event.type === "league.edition-completed")?.championClubId;

describe("league engine, manual scorecards", () => {
  test("six scorecards reconcile each round and close the edition once in June", () => {
    const { league, results } = season(caseA);
    expect(table(league).map(row => [row.played, row.points])).toEqual(Array(4).fill([0, 0]));
    const roundPoints = [[3, 0, 1, 1], [3, 3, 4, 1], [4, 3, 7, 2]];
    const effects = results.flatMap((result, index) => {
      const emitted = league.applyResult(result);
      if (index < 5) expect(emitted).toEqual([]);
      if (index % 2 === 1) {
        const byClub = new Map(table(league).map(row => [row.clubId, row.points]));
        expect(["A", "B", "C", "D"].map(club => byClub.get(club))).toEqual(roundPoints[Math.floor(index / 2)]);
      }
      return emitted;
    });
    expect(table(league).map(s => [s.clubId, s.played, s.wins, s.draws, s.losses,
      s.goalsFor, s.goalsAgainst, s.goalDifference, s.points, s.position])).toEqual([
      ["C", 3, 2, 1, 0, 4, 2, 2, 7, 1], ["A", 3, 1, 1, 1, 2, 1, 1, 4, 2],
      ["B", 3, 1, 0, 2, 4, 5, -1, 3, 3], ["D", 3, 0, 2, 1, 2, 4, -2, 2, 4]
    ]);
    const totals = table(league).reduce((sum, row) =>
      [sum[0] + row.played, sum[1] + row.goalsFor, sum[2] + row.goalsAgainst, sum[3] + row.points], [0, 0, 0, 0]);
    expect(totals).toEqual([12, 12, 12, 16]);
    expect(effects.map(event => event.type)).toEqual(["league.group-completed", "league.phase-completed", "league.edition-completed"]);
    expect(effects.at(-1)).toMatchObject({ ...scope, championClubId: "C", rulesVersion: "rules-7", effectiveDate: "2027-06-13" });
    expect(league.applyResult({ ...results[5] })).toEqual([]);
    expect(league.events()).toHaveLength(effects.length);
    expect(league.events()).toEqual(expect.arrayContaining(effects));
  });

  test("alternate scoring changes the table with the same six results", () => {
    const { league, results } = season(caseA, { ...baseRules, pointsForWin: 2 });
    results.forEach(result => league.applyResult(result));
    expect(places(league)).toEqual([["C", 5, 1], ["A", 3, 2], ["B", 2, 3], ["D", 2, 4]]);
  });

  test("configured order resolves a three-way tie and can reverse the champion for two tied leaders", () => {
    for (const tiebreakers of [
      ["goal_difference"], ["wins", "head_to_head_points", "head_to_head_goal_difference"]
    ] satisfies RoundRobinFormat["tiebreakers"][]) {
      const { league, results } = season(caseB, { ...baseRules, tiebreakers });
      results.forEach(result => league.applyResult(result));
      expect(places(league)).toEqual([["B", 3, 1], ["A", 3, 2], ["C", 3, 3]]);
    }
    const matches: Match[] = [...caseB, [3, "A", "D", 1, 0], [2, "B", "D", 5, 0], [1, "D", "C", 1, 0]];
    for (const [criterion, expected] of [
      ["head_to_head_points", ["A", "B", "D", "C"]], ["goal_difference", ["B", "A", "C", "D"]]
    ] as const) {
      const rules: RoundRobinFormat = { ...baseRules, headToHeadPolicy: "exactly_two_clubs", tiebreakers: [criterion] };
      const renames: Record<string, string> = { A: "Z", B: "Y", C: "X", D: "W" };
      for (const renamed of [false, true]) {
        const id = (key: string) => renamed ? renames[key] : key;
        const { league, results } = season(matches.map(([r, home, away, a, b]) => [r, id(home), id(away), a, b]), rules);
        results.forEach(result => league.applyResult(result));
        expect(table(league).map(row => row.clubId)).toEqual(expected.map(id));
        expect(champion(league)).toBe(id(expected[0]));
      }
    }
  });
});

test("receipts are scoped and reject new keys, stale payloads and invalid scores atomically", () => {
  const { league, results } = season(caseA);
  const before = () => JSON.stringify([league.standings(phaseId, groupId), league.events()]);
  league.applyResult(results[0]);
  expect(league.applyResult({ ...results[0] })).toEqual([]);
  const baseline = before();
  const invalid = [
    { ...results[0], id: "another-key" }, { ...results[0], homeGoals: 99 },
    { ...results[1], id: results[0].id }, { ...results[1], editionId: "another-edition" },
    { ...results[1], accountId: "another-account" }, { ...results[1], saveId: "another-save" },
    { ...results[1], phaseId: "another-phase" }, { ...results[1], groupId: "another-group" },
    { ...results[1], home: "outside" }, { ...results[1], away: results[1].home },
    { ...results[1], homeGoals: -1 }, { ...results[1], awayGoals: 2.5 },
    { ...results[1], homeGoals: null }, { ...results[1], awayGoals: NaN },
    { ...results[1], status: "unconfirmed" }, { ...results[1], fixtureId: "missing" },
    { ...results[1], date: "2027-02-30" }, { ...results[1], date: "2027-06-10" }
  ];
  for (const event of invalid) {
    expect(() => league.applyResult(event as Result), JSON.stringify(event)).toThrow();
    expect(before()).toBe(baseline);
  }
  expect(league.applyResult(results[1])).toEqual([]);
});

test("a postponed final waits for its actual date and replay reconstructs the same immutable closure", () => {
  const { config, results } = season(caseA);
  const all = config.fixtures!.map((fixture, i) => i === 5 ? { ...fixture, status: "postponed" as const } : fixture);
  const delayed = { ...results[5], date: "2027-12-19" };
  const normal = new LeagueEngine({ ...config, fixtures: all });
  results.slice(0, 5).forEach(event => normal.applyResult(event));
  expect(normal.events()).toEqual([]);
  const closures = normal.applyResult(delayed);
  expect(closures.at(-1)).toMatchObject({ effectiveDate: "2027-12-19", championClubId: "C" });
  const restored = new LeagueEngine({ ...config, fixtures: all });
  [delayed, ...results.slice(0, 5).reverse()].forEach(event => restored.applyResult(event));
  expect(restored.events()).toEqual(normal.events());
  expect(places(restored)).toEqual(places(normal));
  expect(restored.applyResult(delayed)).toEqual([]);
});

test("shared sporting rank stays unresolved after a genuine scoreless draw", () => {
  const { league, results } = season([[1, "A", "B", 0, 0]]);
  league.applyResult(results[0]);
  expect(table(league).map(row => [row.position, row.points, row.draws, row.played])).toEqual([[1, 1, 1, 1], [1, 1, 1, 1]]);
  expect(league.standings(phaseId, groupId).pending.length).toBeGreaterThan(0);
  expect(league.events().filter(event => event.type === "league.edition-completed")).toEqual([]);
});

test("parallel groups with identical local match IDs finish independently without electing a champion by group order", () => {
  const makeFixture = (group: string, home: string, away: string): LeagueFixture =>
    ({ id: "1", editionId: scope.editionId, phaseId, groupId: group, home, away, leg: 1, round: 1 });
  const fixtures = [makeFixture("east", "A", "B"), makeFixture("west", "C", "D")];
  const config: Config = { ...scope, rulesVersion: "1", knownClubs: new Set(["A", "B", "C", "D"]),
    phases: [phase([["east", ["A", "B"]], ["west", ["C", "D"]]])], fixtures };
  const engine = new LeagueEngine(config);
  const input = (fixture: LeagueFixture, id: string, date: string): Result => ({
    ...scope, phaseId, groupId: fixture.groupId, fixtureId: fixture.id, home: fixture.home, away: fixture.away,
    id, date, status: "confirmed", homeGoals: 0, awayGoals: 2
  });
  const east = input(fixtures[0], "result-east", "2027-06-30");
  const west = input(fixtures[1], "result-west", "2027-12-31");
  expect(engine.applyResult(east).map(event => event.type)).toEqual(["league.group-completed"]);
  expect(table(engine, "west").map(row => row.played)).toEqual([0, 0]);
  expect(engine.applyResult(west).filter(event => event.type === "league.phase-completed")).toHaveLength(1);
  expect(engine.events().filter(event => event.type === "league.group-completed")).toHaveLength(2);
  expect(engine.events().some(event => event.championClubId != null)).toBe(false);
  expect(engine.applyResult(east)).toEqual([]);
  expect(engine.applyResult(west)).toEqual([]);
});

test("a second save or edition can diverge without sharing receipts, rows or closure identifiers", () => {
  const only: Match[] = [[1, "A", "B", 4, 1]];
  const one = season(only);
  const two = season(only, baseRules, { saveId: "save-b" });
  const next = season(only, baseRules, { editionId: "league-2028" });
  one.league.applyResult(one.results[0]);
  two.league.applyResult({ ...two.results[0], homeGoals: 0 });
  expect(next.league.events()).toEqual([]);
  next.league.applyResult(next.results[0]);
  expect([one, two, next].map(s => champion(s.league))).toEqual(["A", "B", "A"]);
  const ids = [one, two, next].flatMap(s => s.league.events().map(event => event.id));
  expect(new Set(ids).size).toBe(ids.length);
});

test("the same closure ID has the same payload when two distinct group IDs compare equally in a locale", () => {
  const groupIds = ["\u00e9", "e\u0301"];
  const groups: Array<[string, string[]]> = [[groupIds[0], ["A", "B"]], [groupIds[1], ["C", "D"]]];
  const config: Config = { ...scope, rulesVersion: "1", knownClubs: new Set(groups.flatMap(([, clubs]) => clubs)),
    phases: [phase(groups)], titleGroup: { phaseId, groupId:groupIds[0] } };
  function replay(order: number[]) {
    const engine = new LeagueEngine(config);
    for (const index of order) {
      const f = engine.listFixtures(phaseId, groupIds[index])[0];
      engine.applyResult({ ...scope, id: "result-" + index, phaseId, groupId: f.groupId, fixtureId: f.id,
        date: "2027-06-30", status: "confirmed", home: f.home, away: f.away, homeGoals: 2, awayGoals: 1 });
    }
    return engine.events();
  }
  const forward = replay([0, 1]);
  const reverse = replay([1, 0]);
  const edition = forward.find(event => event.type === "league.edition-completed")!;
  expect(edition.tables).toHaveLength(2);
  expect(reverse.find(event => event.id === edition.id)).toEqual(edition);
  expect(reverse).toEqual(forward);
});

test("mutating caller-owned input, returned rows or event payloads cannot rewrite an already recorded game", () => {
  const { config, results } = season([[1, "A", "B", 2, 1]]);
  const engine = new LeagueEngine(config);
  const originalEvent = { ...results[0] };
  const fixture = config.fixtures![0];
  fixture.home = "changed";
  config.phases[0].roundRobin!.pointsForWin = 99;
  config.phases[0].groups[0].participantClubIds!.splice(0);
  const closures = engine.applyResult(originalEvent);
  const expectedClosures = structuredClone(engine.events());
  originalEvent.homeGoals = 9;
  // A read may return a defensive copy or a frozen snapshot.
  const attempt = (change: () => void) => { try { change(); } catch (error) { expect(error).toBeInstanceOf(TypeError); } };
  attempt(() => { table(engine)[0].points = 123; });
  attempt(() => { engine.listFixtures(phaseId, groupId)[0].home = "changed"; });
  attempt(() => { closures[0].tables[0].rows[0].points = 999; });
  attempt(() => { engine.events()[0].tables[0].rows[0].clubId = "changed"; });
  expect(engine.events()).toEqual(expectedClosures);
  expect(places(engine)).toEqual([["A", 3, 1], ["B", 0, 2]]);
  expect(engine.listFixtures(phaseId, groupId)[0].home).toBe("A");
  expect(engine.applyResult(results[0])).toEqual([]);
  expect(() => engine.applyResult(originalEvent)).toThrow();
});

/** Independent oracle. Recounts the prefix from each club's perspective, without using the engine's reducer or sorter. */
function oracle(club: string, played: readonly Result[], rules: RoundRobinFormat) {
  const games = played.filter(g => g.home === club || g.away === club);
  const scores = games.map(g => g.home === club ? [g.homeGoals, g.awayGoals] : [g.awayGoals, g.homeGoals]);
  const wins = scores.filter(([own, other]) => own > other).length;
  const draws = scores.filter(([own, other]) => own === other).length;
  const losses = scores.filter(([own, other]) => own < other).length;
  const goalsFor = scores.reduce((s, [goals]) => s + goals, 0);
  const goalsAgainst = scores.reduce((s, [, goals]) => s + goals, 0);
  const awayGoals = games.filter(g => g.away === club).reduce((s, g) => s + g.awayGoals, 0);
  return { clubId: club, played: games.length, wins, draws, losses, goalsFor, goalsAgainst, awayGoals,
    goalDifference: goalsFor - goalsAgainst, points: wins * rules.pointsForWin + draws * rules.pointsForDraw + losses * rules.pointsForLoss };
}

for (const [seed, size, legs, win, draw, loss] of [[28, 3, 1, 3, 1, 0], [71, 4, 2, 2, 1, 0], [803, 5, 2, 5, 2, 1], [1647, 8, 1, 4, 0, 0]]) {
  test(`seed ${seed}, ${size} clubs and ${legs} legs agree with an independent scorecard after every event`, () => {
    let state = seed;
    const next = (limit: number) => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return Math.floor(state / 4294967296 * limit);
    };
    const clubs = Array.from({ length: size }, (_, i) => "c" + i);
    const rules = { ...baseRules, legsPerPairing: legs, pointsForWin: win, pointsForDraw: draw, pointsForLoss: loss };
    const config: Config = { ...scope, rulesVersion: "seeded", knownClubs: new Set(clubs), phases: [phase([[groupId, clubs]], rules)] };
    const engine = new LeagueEngine(config);
    const results: Result[] = engine.listFixtures(phaseId, groupId).map((f, i) => ({
      ...scope, phaseId, groupId, id: "score-" + i, fixtureId: f.id, date: "2027-01-07",
      status: "confirmed", home: f.home, away: f.away, homeGoals: next(5), awayGoals: next(4)
    }));
    const shuffled = [...results];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = next(i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const confirmed: Result[] = [];
    for (const event of shuffled) {
      engine.applyResult(event);
      confirmed.push(event);
      const rows = table(engine);
      const expected = clubs.map(club => oracle(club, confirmed, rules));
      expect(rows).toHaveLength(clubs.length);
      const compare = (a: typeof expected[number], b: typeof expected[number]) =>
        b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor;
      for (const row of rows) {
        const reference = expected.find(other => other.clubId === row.clubId)!;
        expect(row).toMatchObject(reference);
        expect(row.position).toBe(1 + expected.filter(other => compare(other, reference) < 0).length);
        expect(row.played).toBe(row.wins + row.draws + row.losses);
      }
      const sum = (getter: (row: typeof rows[number]) => number) => rows.reduce((total, row) => total + getter(row), 0);
      expect(sum(row => row.played)).toBe(2 * confirmed.length);
      expect(sum(row => row.wins - row.losses)).toBe(0);
      expect(sum(row => row.draws)).toBe(2 * confirmed.filter(g => g.homeGoals === g.awayGoals).length);
      expect(sum(row => row.goalsFor - row.goalsAgainst)).toBe(0);
      expect(sum(row => row.goalDifference)).toBe(0);
    }
    const replay = new LeagueEngine(config);
    results.forEach(event => replay.applyResult(event));
    expect(places(replay)).toEqual(places(engine));
    expect(replay.events()).toEqual(engine.events());
  });
}

test("the three versioned pre-entry schedules retain their published identities and historical results replay once", () => {
  const path = new URL("../../../data/catalog/alignments/official-2027-v1.json", import.meta.url);
  const bundle = JSON.parse(readFileSync(path, "utf8")) as { editions: { definition: AlignmentDefinition }[] };
  const expectedCounts = new Map([["de-bundesliga-2026-27-dfl-v1", 306], ["de-bundesliga-2027-28-dfl-framework-v1", 306],
    ["br-serie-a-2027-cbf-v1", 380]]);
  expect(bundle.editions).toHaveLength(expectedCounts.size);
  for (const { definition } of bundle.editions) {
    const { edition } = definition;
    const published = definition.datedMatches!;
    const clubs = edition.phases[0].groups[0].participantClubIds!;
    const config: Config = { ...scope, editionId: edition.id, phases: edition.phases,
      rulesVersion: "official-2027-v1", knownClubs: new Set(clubs), fixtures: published };
    const engine = new LeagueEngine(config);
    const fixtures = engine.listFixtures(published[0].phaseId, published[0].groupId);
    expect(fixtures).toHaveLength(expectedCounts.get(edition.id)!);
    expect(fixtures).toEqual(
      published.map(match => ({ ...match, leg: Math.ceil(match.round / (clubs.length - 1)) })));
    const preEntry = prepareSchedule(definition).slice(0, clubs.length / 2);
    // Scores are explicit QA input on actual catalogue fixtures, never historical claims about these matches.
    preEntry.forEach((match, i) => {
      const event: Result = { ...scope, editionId: match.editionId, phaseId: match.phaseId, groupId: match.groupId,
        id: "import/" + match.id, fixtureId: match.id, date: match.date, status: "confirmed",
        home: match.home, away: match.away, homeGoals: i % 3, awayGoals: i % 2 };
      expect(engine.applyResult(event)).toEqual([]);
      expect(engine.applyResult({ ...event })).toEqual([]);
    });
    const rows = engine.standings(fixtures[0].phaseId, fixtures[0].groupId).rows;
    expect(rows.reduce((appearances, row) => appearances + row.played, 0)).toBe(2 * preEntry.length);
    expect(engine.events()).toEqual([]);
  }
});

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import {
  createMatchRandom, simulateMatch, toCalendarResult, type MatchEvent, type MatchInput, type MatchResult,
  type MatchTeam, type Side, type TeamStatistics
} from "../../src/modules/match-simulation/domain/index.js";
import { formations, tacticalDimensions } from "../../src/modules/tactics/domain/lineup.js";
import { boost, deepFreeze, knockout, qaMatch, qaSample, qaSeed, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";

const other: Record<Side, Side> = { home: "away", away: "home" };
const play = (input: MatchInput, seed = qaSeed(0), diagnostics = false) =>
  simulateMatch(input, createMatchRandom(input.engineVersion, seed), { diagnostics });
const base = qaMatch();

function blank(): TeamStatistics {
  return { possessionSeconds: 0, chances: 0, shots: 0, shotsOnTarget: 0, saves: 0, goals: 0,
    playerGoals: {}, playerAssists: {} };
}

function totals(result: MatchResult, input: MatchInput, throughMinute = 120) {
  const statistics = { home: blank(), away: blank() };
  const regulation = { homeGoals: 0, awayGoals: 0 };
  const extraTime = { homeGoals: 0, awayGoals: 0 };
  const penalties = { homeGoals: 0, awayGoals: 0 };
  const active = {
    home: new Set(input.home.starters.map(slot => slot.occurrenceId)),
    away: new Set(input.away.starters.map(slot => slot.occurrenceId))
  };
  const possibleShots = new Map<number, Extract<MatchEvent, { type: "chance" }>>();
  const owns = (side: Side, id: string) => expect(active[side].has(id), side + " " + id).toBe(true);

  for (const event of result.events.filter(item => item.minute <= throughMinute)) {
    if (event.type === "period_start" || event.type === "period_end") continue;
    if (!("side" in event)) throw new Error("Evento sem lado");
    const side = event.side;
    const count = statistics[side];
    const goal = side === "home" ? "homeGoals" : "awayGoals";
    switch (event.type) {
      case "field_change":
        owns(side, event.outOccurrenceId);
        active[side].delete(event.outOccurrenceId);
        if (event.inOccurrenceId) {
          expect(input[side].reserves).toContain(event.inOccurrenceId);
          expect(active[side].has(event.inOccurrenceId)).toBe(false);
          active[side].add(event.inOccurrenceId);
        }
        break;
      case "possession":
        expect(event.seconds).toBeGreaterThan(0);
        count.possessionSeconds += event.seconds;
        break;
      case "progression":
        owns(side, event.passerId);
        owns(side, event.receiverId);
        break;
      case "turnover":
        owns(side, event.playerId);
        owns(other[side], event.recoveredById);
        break;
      case "chance":
        owns(side, event.playerId);
        expect(event.quality).toBeGreaterThanOrEqual(0);
        expect(event.quality).toBeLessThanOrEqual(1);
        count.chances++;
        possibleShots.set(event.sequence, event);
        break;
      case "shot": {
        const opportunity = possibleShots.get(event.chanceSequence);
        expect(opportunity?.side).toBe(side);
        expect(opportunity?.period).toBe(event.period);
        expect(opportunity?.playerId).toBe(event.playerId);
        possibleShots.delete(event.chanceSequence);
        owns(side, event.playerId);
        if (event.keeperId) owns(other[side], event.keeperId);
        if (event.assistId) {
          owns(side, event.assistId);
          expect(event.assistId).not.toBe(event.playerId);
        }
        count.shots++;
        if (event.outcome !== "off_target") count.shotsOnTarget++;
        if (event.outcome === "saved") statistics[other[side]].saves++;
        if (event.outcome === "goal") {
          count.goals++;
          if (event.minute <= 90) regulation[goal]++;
          else extraTime[goal]++;
          count.playerGoals[event.playerId] = (count.playerGoals[event.playerId] ?? 0) + 1;
          if (event.assistId) count.playerAssists[event.assistId] = (count.playerAssists[event.assistId] ?? 0) + 1;
        }
        break;
      }
      case "penalty":
        expect(event.period).toBe("shootout");
        owns(side, event.playerId);
        if (event.keeperId) owns(other[side], event.keeperId);
        if (event.outcome === "goal") penalties[goal]++;
        break;
    }
  }
  return { statistics, regulation, extraTime, penalties };
}

function onHome(input: MatchInput, overrides: Partial<MatchTeam>): MatchInput {
  return { ...input, home: { ...input.home, ...overrides } };
}

function withRules(input: MatchInput, rules: MatchInput["fixture"]["rules"]): MatchInput {
  return { ...input, fixture: { ...input.fixture, rules } };
}

it("M01 banco com zero ou 15 reservas conserva o jogo antes de qualquer entrada", () => {
  const filled = qaMatch(qaTeam("alfa", 60, "4-3-3", 15), qaTeam("beta", 60, "4-3-3", 15));
  const seeded = play(filled, qaSeed(5));
  expect(seeded).toEqual(play(base, qaSeed(5)));
  expect(totals(seeded, filled).statistics).toEqual(seeded.statistics);
});

it("M02 rejeita escalações inválidas antes do primeiro sorteio", () => {
  const filled = qaMatch(qaTeam("alfa", 60, "4-3-3", 15), base.away);
  const firstId = base.home.starters[0]!.occurrenceId;
  const duplicate = onHome(base, {
    starters: base.home.starters.map((slot, index) => index === 1 ? { ...slot, occurrenceId: firstId } : slot)
  });
  const foreignSlot = { ...base.away.starters[0]!, occurrenceId: firstId };
  const foreignPlayer = { ...base.away.players[0]!, occurrenceId: firstId! };
  const both = {
    ...base, away: { ...base.away, starters: [foreignSlot, ...base.away.starters.slice(1)],
      players: [foreignPlayer, ...base.away.players.slice(1)] }
  };
  const missing = onHome(base, {
    starters: base.home.starters.map((slot, index) => index === 5 ? { ...slot, occurrenceId: null } : slot)
  });
  const ineligible = onHome(base, {
    players: base.home.players.map((player, index) => index === 4 ? { ...player, eligible: false } : player)
  });
  const reserveTwice = onHome(filled, { reserves: [filled.home.reserves[0]!, ...filled.home.reserves.slice(0, 14)] });
  const twiceRelated = onHome(base, { reserves: [firstId!] });
  const tooMany = onHome(filled, { reserves: [...filled.home.reserves, "extra-reserve"] });
  const noKeeper = onHome(base, {
    starters: [{ ...base.home.starters[0]!, position: "CB" }, ...base.home.starters.slice(1)]
  });
  for (const [label, invalid, expected] of [
    ["titular repetido", duplicate, "duplicate_or_invalid_occurrence"],
    ["atleta nos dois lados", both, "match_duplicate_player"],
    ["vaga nula", missing, "match_lineup_incomplete"],
    ["impedido", ineligible, "match_player_ineligible"],
    ["reserva repetido", reserveTwice, "duplicate_or_invalid_occurrence"],
    ["titular e reserva", twiceRelated, "duplicate_or_invalid_occurrence"],
    ["excesso de reservas", tooMany, "related_count_invalid"],
    ["goleiro ausente", noKeeper, "position_outside_sector"]
  ] as const) {
    let draws = 0;
    let rejection: unknown;
    try {
      simulateMatch(invalid, { next: () => { draws++; return 0.49; } });
    } catch (error) {
      rejection = error;
    }
    expect.soft(rejection, label).toMatchObject({ code: expected });
    expect.soft(draws, label).toBe(0);
  }
});

it("M03 preserva identidades homônimas quando os nomes são trocados", () => {
  const rename = (team: MatchTeam, name: string): MatchTeam =>
    ({ ...team, name, players: team.players.map(player => ({ ...player, name: "Atleta Renomeado" })) });
  const original = play(base);
  const renamed = play(qaMatch(rename(base.home, base.away.name!), rename(base.away, base.home.name!)));
  expect(renamed).toEqual(original);
  expect(totals(original, base).statistics).toEqual(original.statistics);
  const involved = new Set(original.events.flatMap(event => event.type === "progression" ? [event.passerId, event.receiverId] : []));
  expect([...involved].some(id => id.startsWith("alfa-"))).toBe(true);
  expect([...involved].some(id => id.startsWith("beta-"))).toBe(true);
});

it("M04 respeita funções e permanece determinista com entrada congelada e banco permutado", () => {
  const home = qaTeam("alfa", 60, "4-3-3", 15);
  const input = deepFreeze(qaMatch(home));
  const originalBytes = JSON.stringify(input);
  const original = play(input);
  expect(JSON.stringify(input)).toBe(originalBytes);
  const incidental = onHome(input, { reserves: [...home.reserves].reverse(), players: [...home.players].reverse() });
  expect(play(incidental)).toEqual(original);

  const reinforcement = boost(input.home, ["ST"], ["finalizacao"]);
  const originalRole = qaMatch(reinforcement);
  const shifted = onHome(originalRole, { starters: reinforcement.starters.map((slot, index, slots) => {
    if (index === 1) return { ...slot, occurrenceId: slots[9]!.occurrenceId };
    if (index === 9) return { ...slot, occurrenceId: slots[1]!.occurrenceId };
    return slot;
  }) });
  const observations = play(originalRole, qaSeed(0), true);
  const roleChanged = play(shifted, qaSeed(0), true);
  expect(roleChanged.diagnostics).not.toEqual(observations.diagnostics);
});

it("M05 compara cronologias completas em dois processos Node novos", async () => {
  const child = promisify(execFile);
  const args = ["--import", "tsx", "backend/tests/fixtures/match-simulation-qa-process.ts", "domain", qaSeed(4)];
  const [first, second] = await Promise.all([
    child(process.execPath, args, { windowsHide: true }), child(process.execPath, args, { windowsHide: true })
  ]);
  expect(JSON.parse(first.stdout)).toEqual(JSON.parse(second.stdout));
  expect(JSON.parse(first.stdout)).toEqual(play(base, qaSeed(4)));
}, 15_000);

it("M06 preserva o resultado de A e B ao intercalar e inverter as partidas", () => {
  const away = qaTeam("gamma", 35);
  const b = { ...qaMatch(base.home, away, "home"), attemptId: "qa-B" };
  const [alpha, beta] = [play(base, qaSeed(10)), play(b, qaSeed(11))];
  expect([play(base, qaSeed(10)), play(b, qaSeed(11)), play(base, qaSeed(10)), play(b, qaSeed(11))])
    .toEqual([alpha, beta, alpha, beta]);
  expect([play(b, qaSeed(11)), play(base, qaSeed(10))]).toEqual([beta, alpha]);
});

it("M08 recompõe todos os totais e verifica participações sem o agregador do produto", () => {
  for (const seed of qaSample.slice(0, 8)) {
    const result = play(base, seed);
    const audit = totals(result, base);
    expect(result.regulation).toEqual(audit.regulation);
    expect(result.statistics).toEqual(audit.statistics);
    for (const stats of Object.values(audit.statistics)) {
      expect(stats.goals).toBeLessThanOrEqual(stats.shotsOnTarget);
      expect(stats.shotsOnTarget).toBeLessThanOrEqual(stats.shots);
      expect(stats.shots).toBeLessThanOrEqual(stats.chances);
    }
  }
  const empty = simulateMatch(base, { next: () => 0.99 });
  expect(empty.regulation).toEqual({ homeGoals: 0, awayGoals: 0 });
  expect(totals(empty, base).statistics).toEqual(empty.statistics);
  expect(empty.statistics.home.shots + empty.statistics.away.shots).toBe(0);
  const replay = play(base, qaSeed(0));
  const timeline = replay.events.filter(event => event.type === "shot" || event.type === "period_end");
  console.info("M08 " + JSON.stringify({ regulation: replay.regulation, statistics: replay.statistics, timeline }));
});

it("M09 ordena as janelas de relógio, minutos vazios e eventos simultâneos", () => {
  const result = play(base);
  const order = result.events.map(event => event.minute * 60 + event.second);
  expect(order).toEqual([...order].sort((first, second) => first - second));
  expect(result.events.map(event => event.sequence)).toEqual(order.map((_, index) => index + 1));
  const sport = result.events.filter(event => event.type !== "period_start" && event.type !== "period_end");
  expect(sport.some(event => event.minute > 90)).toBe(false);
  const chances = sport.filter(event => event.type === "chance" || event.type === "shot");
  expect(new Set(chances.map(event => event.minute)).size).toBeLessThan(90);
  expect(result.statistics.home.possessionSeconds + result.statistics.away.possessionSeconds).toBe(90 * 60);
  expect(new Set(order).size).toBeLessThan(order.length);
  const prefixes = [0, 1, 45, 46, 90].map(minute => totals(result, base, minute).regulation);
  expect(prefixes[0]).toEqual({ homeGoals: 0, awayGoals: 0 });
  expect(prefixes.at(-1)).toEqual(result.regulation);
  const goals = prefixes.map(score => score.homeGoals + score.awayGoals);
  expect(goals).toEqual([...goals].sort((first, second) => first - second));
});

it("M10 incorpora gol cedo e modifica participação somente depois da troca no minuto 46", () => {
  const fixture = qaMatch(qaTeam("alfa", 60, "4-3-3", 1), base.away);
  const removed = fixture.home.starters[9]!.occurrenceId!;
  const arrived = fixture.home.reserves[0]!;
  const intervention: MatchInput = { ...fixture, changes: [{
    side: "home", minute: 46, outOccurrenceId: removed, inOccurrenceId: arrived, reason: "injected_substitution"
  }] };
  const seeds = qaSample.slice(0, 32);
  const index = seeds.findIndex(seed => play(fixture, seed).events.some(event =>
    event.type === "shot" && event.outcome === "goal" && event.minute <= 30));
  expect(index).toBeGreaterThanOrEqual(0);
  const seed = seeds[index]!;
  const normal = play(fixture, seed, true);
  const withChange = play(intervention, seed, true);
  expect(withChange.events.filter(event => event.minute < 46)).toEqual(normal.events.filter(event => event.minute < 46));
  expect(withChange.diagnostics?.filter(event => event.minute < 46)).toEqual(normal.diagnostics?.filter(event => event.minute < 46));
  expect(withChange.events.some(event => event.type === "field_change" && event.minute === 46)).toBe(true);
  expect(withChange.events.filter(event => event.minute > 46)).not.toEqual(normal.events.filter(event => event.minute > 46));
  expect(totals(withChange, intervention).statistics).toEqual(withChange.statistics);
  const goal = withChange.events.find(event => event.type === "shot" && event.outcome === "goal")!;
  const afterGoal = withChange.diagnostics?.find(item => item.sequence > goal.sequence);
  expect(afterGoal?.scoreBefore).toEqual({ homeGoals: Number("side" in goal && goal.side === "home"),
    awayGoals: Number("side" in goal && goal.side === "away") });

  const removal: MatchInput = { ...fixture,
    changes: [{ side: "home", minute: 46, outOccurrenceId: removed, reason: "injected_removal" }] };
  const short = play(removal, seed, true);
  expect(short.events.filter(event => event.minute < 46)).toEqual(normal.events.filter(event => event.minute < 46));
  expect(totals(short, removal).statistics).toEqual(short.statistics);
  const firstAffected = short.diagnostics?.find(item => item.minute >= 46);
  expect(firstAffected?.side === "home" ? firstAffected.activePlayers : firstAffected?.oppositionPlayers).toBe(10);
  console.info("M10 " + JSON.stringify({ seedIndex: index, goal, afterGoal, firstAffected }));
});

it("M15 aceita as 24 formações e as escolhas independentes de estilo, postura e ritmo", () => {
  expect(formations).toHaveLength(24);
  for (const [index, formation] of formations.entries()) {
    const home = qaTeam("alfa", 60, formation.id);
    const tactic = {
      style: tacticalDimensions.styles[index % tacticalDimensions.styles.length]!,
      posture: tacticalDimensions.postures[index % tacticalDimensions.postures.length]!,
      tempo: tacticalDimensions.tempos[Math.floor(index / 3) % tacticalDimensions.tempos.length]!
    };
    expect(play(qaMatch({ ...home, tactic })).events.length, formation.id).toBeGreaterThan(0);
  }
});

it("M16 mantém contexto desconhecido neutro e valida extremos, zero e números inválidos", () => {
  expect(play(onHome(base, { coachStyle: null }))).toEqual(play(base));
  const goalieAtZero = boost(base.home, ["GK"], ["gk_reflexos", "gk_elasticidade", "gk_manejo", "gk_posicionamento"], 0);
  const goalieUnknown = { ...base.home, players: base.home.players.map(player =>
    player.primaryPosition === "GK" ? { ...player, attributes: {} } : player) };
  for (const input of [qaMatch(goalieAtZero), qaMatch(goalieUnknown), qaMatch(qaTeam("alfa", 0), qaTeam("beta", 100))]) {
    const result = play(input, qaSeed(6), true);
    expect(totals(result, input).statistics).toEqual(result.statistics);
    for (const phase of result.diagnostics ?? []) {
      for (const [key, value] of Object.entries(phase)) {
        if (!key.endsWith("Probability") || value === null) continue;
        expect(Number.isFinite(value), key).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  }
  expect(play(qaMatch(goalieAtZero), qaSeed(6), true).diagnostics)
    .not.toEqual(play(qaMatch(goalieUnknown), qaSeed(6), true).diagnostics);
  for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, -1, 101]) {
    expect(() => play(qaMatch(boost(base.home, ["ST"], ["finalizacao"], invalid)))).toThrow();
  }
  for (const invalid of [-1, 1, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() => simulateMatch(base, { next: () => invalid })).toThrow();
  }
});

it("M17 preserva liga empatada, prorrogação, pênaltis e agregado de ida e volta", () => {
  const tie = qaSample.slice(0, 64).find(seed => {
    const { homeGoals, awayGoals } = play(base, seed).regulation;
    return homeGoals === awayGoals;
  });
  expect(tie).toBeDefined();
  const league = play(base, tie);
  expect(league.penalties).toBeUndefined();
  expect(league.extraTime).toBeUndefined();
  expect(league.decision).toBeUndefined();

  const cup = withRules(base, { kind: "cup-single", format: knockout(1, false) });
  const final = play(cup, tie);
  expect(final.regulation).toEqual(league.regulation);
  expect(final.decision?.reason).toBe("penalties");
  const audited = totals(final, cup, Number.POSITIVE_INFINITY);
  expect(final.statistics).toEqual(audited.statistics);
  expect(final.penalties).toEqual(audited.penalties);
  expect(audited.penalties.homeGoals).not.toBe(audited.penalties.awayGoals);

  const allowExtra = withRules(base, { kind: "cup-single", format: knockout(1, true) });
  const extended = play(allowExtra, tie);
  const extra = totals(extended, allowExtra, Number.POSITIVE_INFINITY);
  expect(extended.extraTime).toEqual(extra.extraTime);
  expect(extended.statistics).toEqual(extra.statistics);
  expect(extended.events.some(event => event.period === "extra_first_half")).toBe(true);
  expect(extended.events.some(event => event.period === "extra_second_half")).toBe(true);
  expect(extended.events.filter(event => event.type !== "penalty").every(event => event.minute <= 120 || event.period === "shootout")).toBe(true);
  expect(toCalendarResult(extended)).toMatchObject({ ...league.regulation, extraTime: extra.extraTime });

  const lastLeg = withRules(base, {
    kind: "cup-second-leg", format: knockout(2, true),
    firstLeg: { leg: 1, homeClubId: "beta", awayClubId: "alfa", homeGoals: 3, awayGoals: 0 }
  });
  const winningSeed = qaSample.slice(0, 64).find(seed => {
    const { homeGoals, awayGoals } = play(lastLeg, seed).regulation;
    return homeGoals > awayGoals && homeGoals - awayGoals < 3;
  });
  expect(winningSeed).toBeDefined();
  const aggregate = play(lastLeg, winningSeed);
  expect(aggregate.regulation.homeGoals).toBeGreaterThan(aggregate.regulation.awayGoals);
  expect(aggregate.regulation.homeGoals - aggregate.regulation.awayGoals).toBeLessThan(3);
  expect(aggregate.decision).toMatchObject({ winnerClubId: "beta", reason: "aggregate" });
  expect(aggregate.extraTime).toBeUndefined();

  const firstLeg = { leg: 1, homeClubId: "beta", awayClubId: "alfa", homeGoals: 2, awayGoals: 1 };
  const pending = { kind: "cup-second-leg", format: knockout(2, true, true), firstLeg } as const;
  const beforeExtraFixture = withRules(base, { ...pending, awayGoalsAfterExtraTime: false });
  const exact = qaSample.find(seed => {
    const { homeGoals, awayGoals } = play(beforeExtraFixture, seed).regulation;
    return homeGoals === 1 && awayGoals === 0;
  });
  expect(exact).toBeDefined();
  expect(() => play(withRules(base, pending), exact)).toThrow("CUP_AWAY_GOALS_STAGE_PENDING");
  const beforeExtra = play(beforeExtraFixture, exact);
  expect(beforeExtra.decision).toMatchObject({ winnerClubId: "alfa", reason: "away_goals" });
  expect(beforeExtra.extraTime).toBeUndefined();
});

it("M19 alternar o diagnóstico preserva sorteios e eventos esportivos", () => {
  let countWithout = 0;
  let countWith = 0;
  const first = createMatchRandom(1, qaSeed(7));
  const second = createMatchRandom(1, qaSeed(7));
  const plain = simulateMatch(base, { next: () => { countWithout++; return first.next(); } });
  const { diagnostics, ...traced } = simulateMatch(base, {
    next: () => { countWith++; return second.next(); }
  }, { diagnostics: true });
  expect(diagnostics?.length).toBeGreaterThan(0);
  expect(countWith).toBe(countWithout);
  expect(traced).toEqual(plain);
});
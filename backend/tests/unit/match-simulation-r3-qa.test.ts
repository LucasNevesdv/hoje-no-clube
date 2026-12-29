import { describe, expect, it } from "vitest";
import { qaBatchJob } from "../fixtures/match-simulation-qa-batch.js";
import { knockout, qaMatch, qaSeed, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";
import { simulateSeededMatch } from "../../src/modules/match-simulation/application/match-execution.js";
import {
  consolidateMatch, decodeMatchTimeline, encodeMatchTimeline, MATCH_ENGINE_VERSION, MATCH_PARAMETERS_VERSION,
  type FieldChange, type MatchEvent, type MatchInput, type Side
} from "../../src/modules/match-simulation/domain/index.js";

function current(input: MatchInput): MatchInput {
  return { ...input, engineVersion: MATCH_ENGINE_VERSION, parametersVersion: MATCH_PARAMETERS_VERSION };
}

function keeper(input: MatchInput, side: Side) {
  return input[side].starters.find(slot => slot.position === "GK")!.occurrenceId!;
}

function removal(input: MatchInput, side: Side, minute: number): FieldChange {
  return { side, minute, outOccurrenceId: keeper(input, side), reason: "injected_removal" };
}

function lineActors(event: MatchEvent): readonly string[] {
  switch (event.type) {
    case "progression": return [event.passerId, event.receiverId];
    case "turnover": return [event.playerId, event.recoveredById];
    case "chance": return [event.playerId];
    case "shot": return event.assistId ? [event.playerId, event.assistId] : [event.playerId];
    default: return [];
  }
}

function expectKeeperFrom(events: readonly MatchEvent[], side: Side, from: number, goalkeeperId: string, excluded: string[]) {
  for (const event of events) {
    if (event.sequence <= from) continue;
    for (const athlete of excluded) expect(lineActors(event)).not.toContain(athlete);
    if ((event.type === "shot" || event.type === "penalty") && event.side !== side && event.outcome !== "off_target") {
      expect(event.keeperId).toBe(goalkeeperId);
    }
  }
}

describe("QA-R3-A | saída do goleiro", () => {
  it("preserva um goleiro funcional e permite defesas após a remoção em 100 partidas", () => {
    const setup = current(qaMatch());
    const goalkeeper = keeper(setup, "home");
    const input = { ...setup, changes: [removal(setup, "home", 10)] };
    const observed = { onTarget: 0, missingKeeper: 0, goals: 0, saves: 0 };
    for (let i = 0; i < 100; i++) {
      const result = simulateSeededMatch({ input, seedHex: qaSeed(i) });
      const change = result.events.find(item => item.type === "keeper_reassigned");
      for (const event of result.events) {
        if (event.type !== "shot" || event.side !== "away" || event.minute < 10 || event.outcome === "off_target") continue;
        observed.onTarget++;
        observed.missingKeeper += Number(event.keeperId === null);
        observed.goals += Number(event.outcome === "goal");
        observed.saves += Number(event.outcome === "saved");
      }
      expect(change).toMatchObject({ minute: 10, side: "home" });
      if (change?.type === "keeper_reassigned") {
        expectKeeperFrom(result.events, "home", change.sequence, change.playerId, [goalkeeper, change.playerId]);
      }
    }
    console.info("QA_R3_GK", JSON.stringify(observed));
    expect(observed.onTarget).toBeGreaterThan(0);
    expect(observed.missingKeeper).toBe(0);
    expect(observed.saves).toBeGreaterThan(0);
    expect(observed.onTarget).toBe(observed.goals + observed.saves);
  });

  it.each([
    ["home", 1, 0], ["away", 10, 0], ["home", 45, 0], ["away", 46, 4], ["away", 90, 4]
  ] as const)("recompõe o gol de %s no minuto %s com %s reservas", (side, minute, bench) => {
    const setup = current(qaMatch(qaTeam("alfa", 60, "4-3-3", bench), qaTeam("beta", 60, "4-3-3", bench)));
    const result = simulateSeededMatch({ input: { ...setup, changes: [removal(setup, side, minute)] }, seedHex: qaSeed(24000) });
    const reassignments = result.events.filter(event => event.type === "keeper_reassigned");
    expect(reassignments).toHaveLength(1);
    const reassign = reassignments[0]!;
    expect(reassign).toMatchObject({ side, minute, playerId: setup[side].starters[1]!.occurrenceId });
    expect(setup[side].reserves).not.toContain(reassign.playerId);
    expectKeeperFrom(result.events, side, reassign.sequence, reassign.playerId, [keeper(setup, side), reassign.playerId]);
    expect(decodeMatchTimeline(encodeMatchTimeline(setup, result), { ...setup, changes: [removal(setup, side, minute)] }).events)
      .toEqual(result.events);
  });

  it("prioriza um substituto para a vaga de goleiro sem improvisação", () => {
    const setup = current(qaMatch(qaTeam("alfa", 60, "4-3-3", 3), qaTeam("beta")));
    const replacement = setup.home.reserves[0]!;
    const input: MatchInput = {
      ...setup, changes: [{ minute: 10, side: "home", reason: "injected_substitution",
        inOccurrenceId: replacement, outOccurrenceId: keeper(setup, "home") }]
    };
    const result = simulateSeededMatch({ input, seedHex: qaSeed(24000) });
    const change = result.events.find(event => event.type === "field_change")!;
    expect(change).toMatchObject({ inOccurrenceId: replacement });
    expect(result.events.some(event => event.type === "keeper_reassigned")).toBe(false);
    expectKeeperFrom(result.events, "home", change.sequence, replacement, [keeper(setup, "home"), replacement]);
  });

  it("seleciona o melhor perfil efetivo disponível, refazendo o papel quando ele sai", () => {
    const team = qaTeam("alfa", 60, "4-3-3", 2);
    const candidate = team.starters[2]!.occurrenceId!;
    const assignedNext = team.starters[1]!.occurrenceId!;
    const strongReserve = team.reserves[0]!;
    const home = {
      ...team, players: team.players.map(player =>
        [candidate, strongReserve].includes(player.occurrenceId) ? {
          ...player, secondaryPositions: ["GK"], overallByPosition: { GK: 60 },
          attributes: { ...player.attributes, gk_reflexos: 96, gk_elasticidade: 96, gk_manejo: 96, gk_posicionamento: 96 }
        } : player)
    };
    const setup = current(qaMatch(home));
    const input: MatchInput = {
      ...setup, changes: [
        removal(setup, "home", 10),
        { minute: 11, side: "home", reason: "injected_removal", outOccurrenceId: candidate }
      ]
    };
    const result = simulateSeededMatch({ input, seedHex: qaSeed(24037) });
    const changes = result.events.filter(event => event.type === "keeper_reassigned");
    expect(changes.map(change => [change.minute, change.playerId])).toEqual([[10, candidate], [11, assignedNext]]);
    expectKeeperFrom(result.events, "home", changes[1]!.sequence, assignedNext, [keeper(setup, "home"), candidate, assignedNext]);
  });

  it("avalia na mesma janela apenas atletas ainda ativos antes do reinício", () => {
    const setup = current(qaMatch());
    const first = setup.home.starters[1]!.occurrenceId!;
    const input: MatchInput = {
      ...setup, changes: [removal(setup, "home", 10),
        { minute: 10, side: "home", reason: "injected_removal", outOccurrenceId: first }]
    };
    const events = simulateSeededMatch({ input, seedHex: qaSeed(24056) }).events;
    expect(events.filter(event => event.minute === 10).slice(0, 3)).toMatchObject([
      { type: "field_change", outOccurrenceId: keeper(setup, "home") },
      { type: "field_change", outOccurrenceId: first },
      { type: "keeper_reassigned", playerId: setup.home.starters[10]!.occurrenceId }
    ]);
  });

  it.each([91, 120])("mantém goleiro válido na disputa de pênaltis após remoção aos %s", minute => {
    const setup = current(qaMatch());
    const input: MatchInput = {
      ...setup, fixture: { ...setup.fixture, rules: { kind: "cup-single", format: knockout(1, true) } },
      changes: [removal(setup, "away", minute)]
    };
    const result = Array.from({ length: 64 }, (_, index) => qaSeed(24000 + index))
      .map(seedHex => simulateSeededMatch({ input, seedHex }))
      .find(match => match.events.some(event => event.type === "penalty" && event.side === "home" && event.outcome !== "off_target"));
    expect(result).toBeDefined();
    const reassigned = result!.events.find(event => event.type === "keeper_reassigned");
    expect(reassigned).toMatchObject({ minute, side: "away", playerId: setup.away.starters[1]!.occurrenceId });
    if (reassigned?.type === "keeper_reassigned") {
      expectKeeperFrom(result!.events, "away", reassigned.sequence, reassigned.playerId, [keeper(setup, "away"), reassigned.playerId]);
    }
    expect(consolidateMatch(decodeMatchTimeline(encodeMatchTimeline(input, result!), input))).toEqual(result);
  });

  it("relê a ausência histórica de goleiro com o motor legado", () => {
    const setup = qaMatch();
    const input = { ...setup, changes: [removal(setup, "home", 10)] };
    const result = simulateSeededMatch({ input, seedHex: qaSeed(0) });
    expect(result.events).toContainEqual(expect.objectContaining({ type: "shot", outcome: "goal", side: "away", keeperId: null }));
    expect(consolidateMatch(decodeMatchTimeline(encodeMatchTimeline(input, result), input))).toEqual(result);
  });
});

describe("QA-R3-B | cronologia compacta incoerente", () => {
  interface AlteredPacket {
    regulation: { homeGoals: number };
    athletes: string[];
    events: unknown[][];
  }

  function row(packet: AlteredPacket, type: number) {
    return packet.events.find(candidate => candidate[0] === type)!;
  }

  const mutations: Record<string, (packet: AlteredPacket) => void> = {
    score(packet) { packet.regulation.homeGoals = 99; },
    clock(packet) { row(packet, 3)[1] = -6; },
    chance(packet) { row(packet, 7)[9] = 999999; },
    outcome(packet) { row(packet, 7)[7] = "oops"; },
    seconds(packet) { row(packet, 3)[5] = -9000; },
    unknownType(packet) { row(packet, 7)[0] = 87; },
    outOfRangeAthlete(packet) { row(packet, 7)[5] = packet.athletes.length; },
    duplicatedAthlete(packet) { packet.athletes[1] = packet.athletes[0]!; },
    emptyAthlete(packet) { packet.athletes[0] = ""; },
    selfAssist(packet) { const shot = row(packet, 7); shot[7] = "goal"; shot[8] = shot[5]; },
    clockAndPeriod(packet) { row(packet, 3)[3] = 1; },
    staleChance(packet) {
      const firstChance = row(packet, 6);
      const later = packet.events.findIndex((candidate, index) =>
        candidate[0] === 7 && index > packet.events.indexOf(firstChance) + 4 && candidate[4] === firstChance[4]);
      expect(later).toBeGreaterThan(0);
      packet.events[later]![9] = packet.events.indexOf(firstChance) + 1;
    },
    truncated(packet) { packet.events.pop(); },
    extraTupleField(packet) { row(packet, 7).push("surplus"); }
  };

  const modes = ["legacy", "current"] as const;
  const cases = modes.flatMap(mode => Object.entries(mutations).map(([name, mutate]) => [mode, name, mutate] as const));

  it.each(cases)("recusa no motor %s a adulteração %s antes de usar o resultado", (mode, _name, mutate) => {
    const job = qaBatchJob(0);
    const input = mode === "legacy" ? job.input : current(job.input);
    const archived = encodeMatchTimeline(input, simulateSeededMatch({ ...job, input }));
    const altered = JSON.parse(JSON.stringify(archived)) as AlteredPacket;
    mutate(altered);
    expect(() => decodeMatchTimeline(altered)).toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
  });

  it("rejeita goleiro ativo como recuperador de linha quando há contexto", () => {
    const input = current(qaMatch());
    const result = simulateSeededMatch({ input, seedHex: qaSeed(24000) });
    const packet = JSON.parse(JSON.stringify(encodeMatchTimeline(input, result))) as AlteredPacket;
    const turnover = row(packet, 5);
    const defender = turnover[4] === 0 ? "away" : "home";
    const defendingKeeper = packet.athletes.indexOf(keeper(input, defender));
    expect(defendingKeeper).toBeGreaterThanOrEqual(0);
    turnover[6] = defendingKeeper;
    expect(() => decodeMatchTimeline(packet, input)).toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
  });

  it("rejeita a omissão da recomposição do gol mesmo sem chute contra o time", () => {
    const setup = current(qaMatch());
    const input = { ...setup, changes: [removal(setup, "home", 90)] };
    const result = Array.from({ length: 8 }, (_, i) => simulateSeededMatch({ input, seedHex: qaSeed(24000 + i) }))
      .find(match => !match.events.some(event => event.type === "shot" && event.minute === 90))!;
    const packet = JSON.parse(JSON.stringify(encodeMatchTimeline(input, result))) as AlteredPacket;
    const reassignment = packet.events.indexOf(row(packet, 9));
    expect(reassignment).toBeGreaterThan(0);
    packet.events.splice(reassignment, 1);
    expect(() => decodeMatchTimeline(packet, input)).toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
  });

  it("não aceita um goleiro alternativo à escolha determinada pelo elenco congelado", () => {
    const setup = current(qaMatch());
    const input = { ...setup, changes: [removal(setup, "home", 90)] };
    const result = Array.from({ length: 8 }, (_, i) => simulateSeededMatch({ input, seedHex: qaSeed(24000 + i) }))
      .find(match => !match.events.some(event => event.type === "shot" && event.minute === 90))!;
    expect(result).toBeDefined();
    const packet = JSON.parse(JSON.stringify(encodeMatchTimeline(input, result))) as AlteredPacket;
    const chosen = row(packet, 9);
    const actorsAtEnd = new Set(result.events.filter(event => event.minute === 90).flatMap(lineActors));
    const replaceWith = setup.home.starters.map(slot => slot.occurrenceId!)
      .find(id => id !== keeper(input, "home") && !actorsAtEnd.has(id) &&
        packet.athletes.includes(id) && packet.athletes[chosen[5] as number] !== id)!;
    const index = packet.athletes.indexOf(replaceWith);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(chosen[5]).not.toBe(index);
    chosen[5] = index;
    expect(() => decodeMatchTimeline(packet, input)).toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
  });

  it("rejeita goleiro do mesmo lado e tomada de decisão incoerente com o contexto", () => {
    const base = current(qaMatch());
    const input: MatchInput = {
      ...base, fixture: { ...base.fixture, rules: { kind: "cup-single", format: knockout(1, false) } }
    };
    const match = Array.from({ length: 32 }, (_, i) => simulateSeededMatch({ input, seedHex: qaSeed(i) }))
      .find(item => item.penalties !== undefined)!;
    expect(match.penalties).toBeDefined();
    const original = encodeMatchTimeline(input, match);
    expect(decodeMatchTimeline(original, input).decision).toEqual(match.decision);
    const crew = JSON.parse(JSON.stringify(original)) as AlteredPacket;
    row(crew, 8)[6] = row(crew, 8)[5];
    expect(() => decodeMatchTimeline(crew, input)).toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
    const club = { ...original, decision: { ...original.decision, winnerClubId: "other-save-club" } };
    expect(() => decodeMatchTimeline(club, input)).toThrow(expect.objectContaining({ code: "match_timeline_invalid" }));
  });
});

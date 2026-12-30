import { describe, expect, it, vi } from "vitest";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { createDirectMatchBlockExecutor, executeMatchDay, prewarmMatchDay, startMatchDay,
  type MatchBlockExecutor, type MatchDayBlockResult } from "../../src/modules/match-simulation/application/match-day-execution.js";
import type { MatchDayPreparer, PreparedMatchDay } from "../../src/modules/match-simulation/application/match-day-preparation.js";
import { MatchLineupCache } from "../../src/modules/match-simulation/application/match-lineup-cache.js";
import { copyValidatedMatchWorkerBlock, createMatchWorkerPool } from "../../src/modules/match-simulation/infrastructure/match-worker-pool.js";
import { qaSeed } from "../fixtures/match-simulation-qa-fixture.js";
import { syntheticDay } from "../qa/match-simulation-r3-qa-publication-wire.js";

function fixtureDay(hasManager: boolean | "away") {
  return syntheticDay(4, 0, { account: "00000000-0000-4000-a000-000000002901", save: "00000000-0000-4000-a000-000000002902",
    request: "qa-day", revision: 24, target: "2027-07-29", engine: 2, params: 2, packet: 2 }, hasManager);
}

function attemptsFor(day: PreparedMatchDay) {
  return new Map(day.fixtures.map((fixture, index) => [calendarMatchKey(fixture),
    { attemptId: `qa-executor-${index}`, seedHex: qaSeed(index) }]));
}

async function collect(values: AsyncIterable<MatchDayBlockResult>) {
  const blocks: MatchDayBlockResult[] = [];
  for await (const item of values) blocks.push(item);
  return blocks;
}

function wire(blocks: MatchDayBlockResult[]) {
  return blocks.flatMap(block => new TextDecoder().decode(block.compact).split("\n")).sort();
}

describe("executor técnico do dia", () => {
  it("calcula o gestor durante o preparo e libera uma única cronologia após validar o snapshot", async () => {
    const day = fixtureDay(true);
    let finishWorld!: (prepared: PreparedMatchDay) => void;
    const rest = new Promise<PreparedMatchDay>(resolve => { finishWorld = resolve; });
    const preparer: MatchDayPreparer = {
      prepare(_request, options) {
        options?.onManagerPrepared?.({ ...day, fixtures: day.fixtures.slice(-1) }, day.fixtures);
        return rest;
      },
      async revalidate() {}
    };
    const direct = createDirectMatchBlockExecutor();
    const submit = vi.fn(direct.submit);
    const dispatched = startMatchDay(preparer, { scope: day.scope, date: day.date, expectedSaveRevision: day.saveRevision,
      expectedCalendarRevision: day.calendarRevision }, { attempts: attemptsFor(day), blockSize: 2 }, { parallelism: 1, submit });
    let delivered = false;
    const managerResult = dispatched.manager.then(block => { delivered = true; return block; });
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]?.[0].manager).toBe(true);
    expect(delivered).toBe(false);
    finishWorld(day);
    const manager = await managerResult;
    expect(manager?.manager).toBe(true);
    expect(manager?.summaries.map(item => item.matchId)).toEqual([day.fixtures.at(-1)!.matchId]);
    const all = await collect(dispatched.blocks);
    expect(all[0]).toBe(manager);
    expect(submit.mock.calls.filter(([request]) => request.manager)).toHaveLength(1);
    expect(all.flatMap(block => block.summaries)).toHaveLength(4);
  });

  it("pré-carrega só recomendações, invalida o clube alterado e coincide com cache vazio", async () => {
    const day = fixtureDay(false);
    const attempts = attemptsFor(day);
    const raw = createDirectMatchBlockExecutor();
    const direct = createDirectMatchBlockExecutor(new MatchLineupCache(32));
    const warmMetrics = [];
    for await (const metrics of prewarmMatchDay(day, direct)) warmMetrics.push(metrics);
    expect(warmMetrics.map(item => item.recommendations)).toEqual([8]);
    expect(warmMetrics.map(item => item.hits)).toEqual([0]);
    const warm = await collect(executeMatchDay(day, { attempts }, direct));
    expect(warm[0]?.metrics.hits).toBe(8);
    const roster = day.roster!;
    const clubs = new Map(roster.clubs);
    const [id, club] = clubs.entries().next().value!;
    const [first, ...rest] = club.players;
    clubs.set(id, { ...club, players: [{ ...first!, initialState: { condicao_fisica: 52 } }, ...rest] });
    const changed = { ...day, roster: { ...roster, clubs }, saveRevision: day.saveRevision + 1n };
    const updated = await collect(executeMatchDay(changed, { attempts }, direct));
    expect(updated[0]?.metrics).toMatchObject({ recommendations: 1, hits: 7, invalidated: 1 });
    expect(updated[0]!.metrics.adaptationHits).toBeGreaterThan(0);
    expect(wire(updated)).toEqual(wire(await collect(executeMatchDay(changed, { attempts }, raw))));
  });

  it("rejeita conjunto incompleto de tentativas antes de despachar o executor", async () => {
    const day = fixtureDay(false);
    const submit = vi.fn<MatchBlockExecutor["submit"]>();
    const executor = { parallelism: 1, submit };
    await expect(collect(executeMatchDay(day, { attempts: new Map() }, executor))).rejects.toMatchObject({ code: "match_day_attempts_invalid" });
    expect(submit).not.toHaveBeenCalled();
  });

  it.each([true, "away"] as const)("reserva a cronologia ao gestor e conserva os fatos com o mesmo sorteio (%s)", async manager => {
    const day = fixtureDay(manager);
    const attempts = attemptsFor(day);
    const pool = createMatchWorkerPool({ workers: 2 });
    try {
      if (manager === "away") {
        pool.startWorkers();
        pool.startWorkers();
      }
      const mixed = await collect(executeMatchDay(day, { attempts, blockSize: 2 }, pool));
      const original = await collect(executeMatchDay(day, { attempts, worldOutput: "timeline" }, createDirectMatchBlockExecutor()));
      const fullById = new Map(original.flatMap(block => block.summaries.map(summary => [summary.matchId, summary] as const)));
      expect(mixed[0]).toMatchObject({ manager: true, format: "timeline" });
      expect(mixed.slice(1).every(block => !block.manager && block.format === "aggregate")).toBe(true);
      expect(wire(mixed.slice(1)).every(line => JSON.parse(line).timeline === undefined)).toBe(true);
      for (const block of mixed) {
        expect(copyValidatedMatchWorkerBlock(block)?.format).toBe(block.format);
        for (const summary of block.summaries) {
          const full = fullById.get(summary.matchId)!;
          expect(summary.regulation).toEqual(full.regulation);
          expect(summary.extraTime).toEqual(full.extraTime);
          expect(summary.penalties).toEqual(full.penalties);
          expect(summary.decision).toEqual(full.decision);
          if ("scorers" in summary && "statistics" in full) {
            expect(summary.scorers).toEqual({ home: full.statistics.home.playerGoals, away: full.statistics.away.playerGoals });
            expect(summary.cards).toEqual([]);
            expect(summary.injuries).toEqual([]);
          }
        }
      }
      const last = mixed.at(-1)!;
      Object.assign(last, { format: "timeline" });
      expect(() => copyValidatedMatchWorkerBlock(last)).toThrow(expect.objectContaining({ code: "match_day_wire_witness_invalid" }));
    } finally {
      await pool.close();
    }
    expect(() => pool.startWorkers()).toThrow(expect.objectContaining({ code: "match_day_worker_pool_closed" }));
  });
});

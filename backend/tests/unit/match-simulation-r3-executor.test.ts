import { createHash } from "node:crypto";
import { once } from "node:events";
import { deserialize, serialize } from "node:v8";
import { Worker } from "node:worker_threads";
import { describe, expect, it, vi } from "vitest";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { createDirectMatchBlockExecutor, executeMatchDay, prewarmMatchDay, startMatchDay,
  type MatchBlockExecutor, type MatchDayBlockRequest, type MatchDayBlockResult } from "../../src/modules/match-simulation/application/match-day-execution.js";
import type { MatchDayPreparer, PreparedMatchDay } from "../../src/modules/match-simulation/application/match-day-preparation.js";
import { MatchLineupCache } from "../../src/modules/match-simulation/application/match-lineup-cache.js";
import { decodeMatchTimeline } from "../../src/modules/match-simulation/domain/timeline-codec.js";
import { copyValidatedMatchWorkerBlock, createMatchWorkerPool,
  deriveMatchRosterDigest, hasSubmittedMatchRoster } from "../../src/modules/match-simulation/infrastructure/match-worker-pool.js";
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
      const fullTimelineById = new Map(wire(original).map(line => {
        const record = JSON.parse(line) as { matchId: string; timeline: unknown };
        return [record.matchId, decodeMatchTimeline(record.timeline)] as const;
      }));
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
            const timeline = fullTimelineById.get(summary.matchId)!;
            expect(summary.cards).toEqual(timeline.events.flatMap(event => event.type === "card"
              ? [{ side: event.side, playerId: event.playerId, card: event.card, minute: event.minute, sequence: event.sequence }] : []));
            expect(summary.injuries).toEqual(timeline.events.flatMap(event => event.type === "injury"
              ? [{ side: event.side, playerId: event.playerId, injury: event.injury, minute: event.minute }] : []));
            expect(summary.physicalEffects).toEqual(timeline.physicalEffects);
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

  it("binds the snapshot sent before a queued source mutates and preserves the canonical fallback", async () => {
    const day = fixtureDay(false);
    const fixture = day.fixtures[0]!;
    const roster = day.roster!;
    const player = roster.clubs.get(fixture.homeClubId)!.players[0]!;
    const special = { minusZero: -0, nan: NaN, overflow: Infinity, missing: undefined, data: new Array<unknown>(3) };
    special.data[1] = undefined;
    special.data[2] = null;
    player.initialState = { condicao_fisica: 100, special, alias: special };
    const original = structuredClone(roster);
    const expected = deriveMatchRosterDigest(original, [fixture]);
    const jobs = [{ fixture, attempt: attemptsFor(day).get(calendarMatchKey(fixture))! }];
    const request: MatchDayBlockRequest = { day, roster, jobs, manager: false };
    const pool = createMatchWorkerPool({ workers: 1, retainSubmittedRoster: true });
    try {
      const first = pool.submit({ ...request, preload: true, jobs: [{ fixture }] });
      const queued = pool.submit(request);
      special.minusZero = 0;
      special.data[0] = undefined;
      player.occurrenceId += "-later";
      expect(deriveMatchRosterDigest(roster, [fixture])).not.toBe(expected);
      expect(copyValidatedMatchWorkerBlock(await first)).toBeUndefined();
      const result = await queued;
      const proof = copyValidatedMatchWorkerBlock(result)!;
      expect(hasSubmittedMatchRoster(result, original, [fixture])).toBe(false);
      expect(proof.rosterDigest).toBe(expected);
      expect(proof.rosterDigest).toBe(expected);
      const reference = await createDirectMatchBlockExecutor().submit({ ...request, roster: original });
      expect(proof.bytes).toEqual(Buffer.from(reference.compact));
      proof.bytes[0] = 0;
      expect(copyValidatedMatchWorkerBlock(result)?.bytes).toEqual(Buffer.from(reference.compact));
      new Uint8Array(result.compact)[0] = 0;
      expect(() => copyValidatedMatchWorkerBlock(result)).toThrow(expect.objectContaining({ code: "match_day_wire_witness_invalid" }));
    } finally {
      await pool.close();
    }
  });

  it("requires the same supported runtime data for both forms of worker attestation", async () => {
    const day = fixtureDay(false);
    const fixture = day.fixtures[0]!;
    const roster = day.roster!;
    const player = roster.clubs.get(fixture.homeClubId)!.players[0]!;
    const cyclic = { next: {} };
    cyclic.next = cyclic;
    const jobs = [{ fixture, attempt: attemptsFor(day).get(calendarMatchKey(fixture))! }];
    const request: MatchDayBlockRequest = { day, roster, jobs, manager: false };
    const standard = createMatchWorkerPool({ workers: 1 });
    const transport = createMatchWorkerPool({ workers: 1, retainSubmittedRoster: true });
    try {
      for (const material of [cyclic, new Date(0), new Map([["value", 15]]), new Uint8Array([15]), 2n]) {
        player.initialState = { condicao_fisica: 100, material };
        for (const pool of [standard, transport])
          await expect(pool.submit(request)).rejects.toMatchObject({ code: "match_player_profile_invalid" });
      }
      // Both threads remain usable after an unsupported profile.
      player.initialState = { condicao_fisica: 87 };
      const expected = deriveMatchRosterDigest(roster, [fixture]);
      for (const pool of [standard, transport]) {
        const result = await pool.submit(request);
        expect(copyValidatedMatchWorkerBlock(result)?.rosterDigest).toBe(expected);
        expect(hasSubmittedMatchRoster(result, roster, [fixture])).toBe(pool === transport);
      }
    } finally {
      await Promise.all([standard.close(), transport.close()]);
    }
  });

  it("excludes consequence provenance from IPC and preserves the sporting digest and result", async () => {
    const day = fixtureDay(false), fixture = day.fixtures[0]!;
    const roster = day.roster!;
    const enriched = { ...roster, consequenceSourceMap: new Map([["private", { initialState: { private: true }, health: undefined, discipline: [] }]]) };
    expect(deriveMatchRosterDigest(enriched, [fixture])).toBe(deriveMatchRosterDigest(roster, [fixture]));
    const jobs = [{ fixture, attempt: attemptsFor(day).get(calendarMatchKey(fixture))! }];
    const request = { day: { ...day, roster: enriched }, roster: enriched, jobs, manager: false };
    const captures: MatchDayBlockRequest[] = [];
    const pool = createMatchWorkerPool({ workers: 1, workerFactory: (url, options) => {
      const worker = new Worker(url, options), send = worker.postMessage.bind(worker);
      vi.spyOn(worker, "postMessage").mockImplementation((message, transfer) => {
        captures.push(deserialize(message.snapshot) as MatchDayBlockRequest);
        send(message, transfer);
      });
      return worker;
    } });
    try {
      const reference = await createDirectMatchBlockExecutor().submit({ ...request, roster });
      const result = await pool.submit(request);
      expect(Buffer.from(result.compact)).toEqual(Buffer.from(reference.compact));
      expect(captures).toHaveLength(1);
      expect(captures[0]!.roster).not.toHaveProperty("consequenceSourceMap");
      expect(captures[0]!.day).not.toHaveProperty("roster");
      expect(deriveMatchRosterDigest(captures[0]!.roster, [fixture])).toBe(deriveMatchRosterDigest(roster, [fixture]));
    } finally { await pool.close(); }
  });

  it("never issues a witness for an injected worker, even with retention enabled", async () => {
    const day = fixtureDay(false);
    const transport = createMatchWorkerPool({ workers: 1, retainSubmittedRoster: true,
      workerFactory: (url, options) => new Worker(url, options) });
    try {
      const results = await collect(executeMatchDay(day, { attempts: attemptsFor(day) }, transport));
      expect(results).toHaveLength(1);
      expect(copyValidatedMatchWorkerBlock(results[0]!)).toBeUndefined();
      expect(hasSubmittedMatchRoster(results[0]!, day.roster!, day.fixtures)).toBe(false);
    } finally {
      await transport.close();
    }
  });

  it("attests exact native transport bytes and refuses unreadable snapshots", async () => {
    const day = fixtureDay(false);
    const fixture = day.fixtures[0]!;
    const request: MatchDayBlockRequest = { day, manager: false, roster: day.roster!,
      jobs: [{ fixture, attempt: attemptsFor(day).get(calendarMatchKey(fixture))! }] };
    const worker = new Worker(new URL("../../src/modules/match-simulation/infrastructure/match-day-worker.ts", import.meta.url),
      { execArgv: ["--import", "tsx"], workerData: { cacheEntries: 0, cacheBytes: 0, maxBlockBytes: 1024 * 1024 } });
    try {
      const snapshot = serialize(request);
      const verified = once(worker, "message");
      worker.postMessage({ id: 1, snapshot, attestSnapshot: true });
      const [reply] = await verified;
      expect(reply).toMatchObject({ id: 1, snapshotDigest: createHash("sha256").update(snapshot).digest("hex"),
        rosterDigest: undefined, validatedDigest: expect.stringMatching(/^[0-9a-f]{64}$/) });

      const rejected = once(worker, "message");
      worker.postMessage({ id: 2, snapshot: new Uint8Array(1), attestSnapshot: true });
      await expect(rejected).resolves.toMatchObject([{ id: 2, error: { code: "match_day_worker_error" } }]);
    } finally {
      await worker.terminate();
    }
  });
});

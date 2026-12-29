import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { simulateMatchBatch, simulateSeededMatch } from "../../src/modules/match-simulation/application/index.js";
import { createMatchRandom, simulateMatch } from "../../src/modules/match-simulation/domain/index.js";
import { qaBatchJob, qaBatchJobs, qaBatchSizes } from "../fixtures/match-simulation-qa-batch.js";
import { knockout } from "../fixtures/match-simulation-qa-fixture.js";

type BatchItem = ReturnType<typeof simulateMatchBatch> extends IterableIterator<infer Item> ? Item : never;
type Job = ReturnType<typeof qaBatchJob>;

function asIndividual({ input, seedHex }: Job, diagnostics = false): BatchItem {
  const result = simulateMatch(input, createMatchRandom(input.engineVersion, seedHex), { diagnostics });
  return { attemptId: input.attemptId, editionId: input.fixture.editionId, matchId: input.fixture.matchId, ...result };
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, nested]) => [key, canonical(nested)]));
  }
  return value;
}

function digest(item: BatchItem): string {
  return createHash("sha256").update(JSON.stringify(canonical(item))).digest("hex");
}

const key = (item: BatchItem) => [item.editionId, item.matchId, item.attemptId].join("/");

it("lote completo preserva todas as cronologias individuais até 1.663 confrontos", () => {
  const milestones: number[] = [];
  let count = 0;
  for (const actual of simulateMatchBatch(qaBatchJobs(1663))) {
    const expected = asIndividual(qaBatchJob(count));
    expect(key(actual)).toBe(key(expected));
    expect(digest(actual), key(actual)).toBe(digest(expected));
    expect(actual.events?.length).toBeGreaterThan(0);
    expect(actual.diagnostics).toBeUndefined();
    count++;
    if (qaBatchSizes.some(size => size === count)) milestones.push(count);
  }
  expect(milestones).toEqual(qaBatchSizes);
  expect(count).toBe(1663);
}, 30_000);

it("lote direto, invertido, repetido e dividido conserva a mesma tentativa", () => {
  const jobs = [...qaBatchJobs(96)];
  const oracle = new Map(jobs.map(job => {
    const expected = asIndividual(job);
    return [key(expected), digest(expected)] as const;
  }));
  const verify = (produced: Iterable<BatchItem>, expectedOrder: readonly Job[]) => {
    let index = 0;
    for (const item of produced) {
      expect(item.attemptId).toBe(expectedOrder[index++]?.input.attemptId);
      expect(digest(item)).toBe(oracle.get(key(item)));
    }
    expect(index).toBe(expectedOrder.length);
  };
  verify(simulateMatchBatch(jobs), jobs);
  verify(simulateMatchBatch(jobs), jobs);
  const reverse = [...jobs].reverse();
  verify(simulateMatchBatch(reverse), reverse);
  for (const chunkSize of [1, 8, 32, 64]) {
    for (let offset = 0; offset < jobs.length; offset += chunkSize) {
      const chunk = jobs.slice(offset, offset + chunkSize);
      verify(simulateMatchBatch(chunk), chunk);
    }
  }
});

it("lote consome somente os itens solicitados e libera a fonte ao interromper leitura", () => {
  let reads = 0;
  let closed = false;
  function* source() {
    try {
      yield qaBatchJob(reads++);
      yield qaBatchJob(reads++);
      reads++;
      throw new Error("A origem foi lida além do segundo pedido");
    } finally {
      closed = true;
    }
  }
  const iterator = simulateMatchBatch(source());
  expect(reads).toBe(0);
  expect(iterator.next().value).toEqual(asIndividual(qaBatchJob(0)));
  expect(reads).toBe(1);
  expect(iterator.next().value).toEqual(asIndividual(qaBatchJob(1)));
  expect(reads).toBe(2);
  expect(iterator.return?.().done).toBe(true);
  expect(closed).toBe(true);
  expect(reads).toBe(2);
});

it("lote mantém critérios da copa e oferece resumo sem afetar o resultado esportivo", () => {
  const ranked = [...qaBatchJobs(64)].map(job => {
    const cup = {
      ...job.input,
      fixture: { ...job.input.fixture, venue: "neutral" as const, rules: {
        kind: "cup-single" as const, format: knockout(1, true)
      } }
    };
    return { input: cup, seedHex: job.seedHex };
  });
  const ties = ranked.filter(job => asIndividual(job).penalties).slice(0, 3);
  expect(ties).toHaveLength(3);
  for (const job of ties) {
    const expected = asIndividual(job, true);
    expect(expected.events?.some(event => event.type === "penalty")).toBe(true);
    expect(expected.extraTime).toBeDefined();
    expect(simulateSeededMatch(job)).toEqual(
      simulateMatch(job.input, createMatchRandom(job.input.engineVersion, job.seedHex))
    );
    expect([...simulateMatchBatch([job], { diagnostics: true })]).toEqual([expected]);
    const { events, diagnostics, ...summary } = expected;
    expect(events).toBeDefined();
    expect(diagnostics).toBeDefined();
    expect([...simulateMatchBatch([job], { includeTimeline: false })]).toEqual([summary]);
  }
  const same = qaBatchJob(9);
  expect([...simulateMatchBatch([same, same])]).toEqual([asIndividual(same), asIndividual(same)]);
});
import { expect, it } from "vitest";
import { generateSeededMatchEvents, simulateMatchBatch, simulateSeededMatch } from "../../src/modules/match-simulation/application/index.js";
import {
  consolidateMatch, decodeMatchTimeline, encodeMatchTimeline, type CompactMatchTimeline, type MatchInput
} from "../../src/modules/match-simulation/domain/index.js";
import { deepFreeze, knockout, qaMatch, qaSample, qaSeed, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";

it("compacto autoritativo sobrevive a JSON com troca, prorrogação e disputa de pênaltis", () => {
  const original = qaMatch(qaTeam("alfa", 60, "4-3-3", 1));
  const input: MatchInput = {
    ...original,
    fixture: { ...original.fixture, rules: { kind: "cup-single", format: knockout(1, true) } },
    changes: [{
      minute: 46, side: "home", reason: "injected_substitution",
      outOccurrenceId: original.home.starters[9]!.occurrenceId!, inOccurrenceId: original.home.reserves[0]!
    }]
  };
  const seedHex = qaSample.slice(0, 64).find(seed => generateSeededMatchEvents({ input, seedHex: seed }).penalties);
  expect(seedHex).toBeDefined();
  const job = { input, seedHex: seedHex! };
  const generated = deepFreeze(generateSeededMatchEvents(job, { diagnostics: true }));
  const { diagnostics, ...timeline } = generated;
  expect(diagnostics?.length).toBeGreaterThan(0);
  expect(timeline.extraTime).toBeDefined();
  expect(timeline.penalties).toBeDefined();
  expect(timeline.events.some(event => event.type === "field_change" && event.minute === 46)).toBe(true);
  expect(timeline.events.some(event => event.type === "penalty")).toBe(true);

  const encoded = encodeMatchTimeline(input, generated);
  const transferred = JSON.parse(JSON.stringify(encoded)) as CompactMatchTimeline;
  const decoded = decodeMatchTimeline(transferred);
  expect(decoded).toEqual(timeline);
  expect(consolidateMatch(decoded)).toEqual(simulateSeededMatch(job));

  const [packed] = [...simulateMatchBatch([job], { includeTimeline: "compact" })];
  const [full] = [...simulateMatchBatch([job])];
  expect(packed).toMatchObject({
    attemptId: full!.attemptId, editionId: full!.editionId, matchId: full!.matchId,
    statistics: full!.statistics, regulation: full!.regulation, extraTime: full!.extraTime,
    penalties: full!.penalties, decision: full!.decision
  });
  expect(decodeMatchTimeline(packed!.compactTimeline)).toEqual(timeline);
});

it("compacto conserva remoção sem substituto e chutes sem goleiro depois da mudança injetada", () => {
  const original = qaMatch();
  const input: MatchInput = { ...original, changes: [{
    minute: 46, side: "away", reason: "injected_removal", outOccurrenceId: original.away.starters[0]!.occurrenceId!
  }] };
  const job = { input, seedHex: qaSeed(0) };
  const timeline = generateSeededMatchEvents(job);
  expect(timeline.events.some(event => event.type === "field_change" && event.reason === "injected_removal")).toBe(true);
  expect(timeline.events.some(event => event.type === "shot" && event.side === "home" && event.minute > 46 && event.keeperId === null))
    .toBe(true);
  const encoded = JSON.parse(JSON.stringify(encodeMatchTimeline(input, timeline))) as CompactMatchTimeline;
  expect(decodeMatchTimeline(encoded)).toEqual(timeline);
});
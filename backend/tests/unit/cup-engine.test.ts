import { describe, expect, it } from "vitest";
import type { CompetitionPhase, EvidenceClaim } from "../../src/modules/competition-catalog/domain/model.js";
import { CupEngine, type CupEngineConfig, type CupMatchResult } from "../../src/modules/competition-catalog/domain/cup/cup-engine.js";
import { createCupBracket } from "../../src/modules/competition-catalog/domain/cup/bracket.js";
import { resolveTwoLegTie } from "../../src/modules/competition-catalog/domain/cup/tie-resolution.js";

const confirmed = <T>(value: T): EvidenceClaim<T> => ({
  status: "approved", value, decisionRef: "test-policy", rationale: "explicit fixture policy"
});

const phase = (extraTime = false, penalties = false): CompetitionPhase => ({
  id: "cup-knockout",
  name: "Copa de teste",
  format: "knockout",
  groups: [],
  knockout: {
    legsPerTie: 1,
    extraTime: confirmed(extraTime),
    penalties: confirmed(penalties),
    awayGoals: confirmed(false)
  }
});

const base = (entrantClubIds: string[], slots: Array<string | null>, options: {
  accountId?: string;
  saveId?: string;
  extraTime?: boolean;
  penalties?: boolean;
} = {}): CupEngineConfig => ({
  scope: { accountId: options.accountId ?? "account-1", saveId: options.saveId ?? "save-1",
    competitionId: "cup-x", editionId: "edition-2027", rulesVersion: "rules-1" },
  phase: phase(options.extraTime, options.penalties),
  entrantClubIds,
  knownClubIds: new Set(entrantClubIds),
  seed: "seed-2027",
  drawSource: () => slots
});

function submit(engine: CupEngine, match: ReturnType<CupEngine["currentMatches"]>[number],
  patch: Partial<Pick<CupMatchResult, "regulation" | "extraTime" | "penalties" | "date" | "id">> = {}) {
  return engine.applyResult({
    accountId: match.accountId,
    saveId: match.saveId,
    competitionId: match.competitionId,
    editionId: match.editionId,
    rulesVersion: match.rulesVersion,
    id: patch.id ?? `result-${match.round}-${match.position}`,
    phaseId: match.phaseId,
    tieId: match.tieId,
    matchId: match.id,
    leg: match.leg,
    homeClubId: match.homeClubId,
    awayClubId: match.awayClubId,
    date: patch.date ?? `2027-06-${String(match.round + 1).padStart(2, "0")}`,
    regulation: Object.hasOwn(patch, "regulation") ? patch.regulation! : { homeGoals: 1, awayGoals: 0 },
    ...(patch.extraTime ? { extraTime: patch.extraTime } : {}),
    ...(patch.penalties ? { penalties: patch.penalties } : {})
  });
}

function playToCompletion(engine: CupEngine): { matches: number; champions: string[] } {
  let matches = 0;
  while (!engine.champion()) {
    const current = engine.currentMatches();
    if (!current.length) throw new Error("test fixture unexpectedly has no match");
    for (const match of current) {
      submit(engine, match);
      matches++;
    }
  }
  return { matches, champions: engine.events()
    .filter(event => event.type === "cup.edition-completed")
    .map(event => event.championClubId) };
}

function twoLegConfig(options: { extraTime?: boolean; penalties?: boolean; awayGoals?: boolean;
  awayGoalsAfterExtraTime?: boolean } = {}): CupEngineConfig & { returnLegHomePolicy: "reverse" } {
  return { ...base(["A", "B"], ["A", "B"], options),
    phase: { ...phase(options.extraTime, options.penalties), knockout: {
      legsPerTie: 2, extraTime: confirmed(options.extraTime ?? false),
      penalties: confirmed(options.penalties ?? false), awayGoals: confirmed(options.awayGoals ?? false)
    } },
    returnLegHomePolicy: "reverse", awayGoalsAfterExtraTime: options.awayGoalsAfterExtraTime };
}

function submitLeg(engine: CupEngine, match: ReturnType<CupEngine["currentMatches"]>[number],
  patch: Partial<Pick<CupMatchResult, "regulation" | "extraTime" | "penalties" | "date" | "id">> = {}) {
  return engine.applyResult({
    accountId: match.accountId, saveId: match.saveId, competitionId: match.competitionId,
    editionId: match.editionId, rulesVersion: match.rulesVersion,
    id: patch.id ?? `result-${match.round}-${match.position}-${match.leg}`,
    phaseId: match.phaseId, tieId: match.tieId, matchId: match.id, leg: match.leg,
    homeClubId: match.homeClubId, awayClubId: match.awayClubId,
    date: patch.date ?? (match.leg === 1 ? "2027-06-01" : "2027-06-15"),
    regulation: patch.regulation ?? { homeGoals: 1, awayGoals: 0 },
    ...(patch.extraTime ? { extraTime: patch.extraTime } : {}),
    ...(patch.penalties ? { penalties: patch.penalties } : {})
  });
}

describe("CupEngine single elimination", () => {
  it("creates three byes and four real matches for five entrants", () => {
    const engine = new CupEngine(base(["A", "B", "C", "D", "E"], ["A", null, "B", null, "C", null, "D", "E"]));
    expect(engine.currentMatches()).toHaveLength(1);
    expect(engine.events().filter(event => event.type === "cup.bye-advanced")).toHaveLength(3);
    const outcome = playToCompletion(engine);
    expect(outcome.matches).toBe(4);
    expect(outcome.champions).toHaveLength(1);
    expect(engine.events().filter(event => event.type === "cup.match-won")).toHaveLength(4);
  });

  it("creates two byes and five real matches for six entrants", () => {
    const engine = new CupEngine(base(["A", "B", "C", "D", "E", "F"],
      ["A", null, "B", null, "C", "D", "E", "F"]));
    expect(engine.currentMatches()).toHaveLength(2);
    expect(engine.events().filter(event => event.type === "cup.bye-advanced")).toHaveLength(2);
    expect(playToCompletion(engine).matches).toBe(5);
    expect(engine.events().filter(event => event.type === "cup.edition-completed")).toHaveLength(1);
  });

  it("preserves a supplied draw on reconstruction and rejects duplicate or foreign entrants", () => {
    const config = base(["A", "B", "C"], ["A", null, "B", "C"]);
    const first = new CupEngine(config);
    const draw = first.bracketDraws()[0]!;
    let generatorCalled = false;
    const reconstructed = new CupEngine({ ...config, drawSource: () => { generatorCalled = true; return []; },
      publishedDraw: draw });
    expect(generatorCalled).toBe(false);
    expect(reconstructed.bracketDraws()).toEqual(first.bracketDraws());
    expect(() => new CupEngine(base(["A", "A"], ["A", null]))).toThrow("CUP_INVALID_PARTICIPANTS");
    expect(() => new CupEngine({ ...base(["A", "B"], ["A", "B"]), knownClubIds: new Set(["A"]) }))
      .toThrow("CUP_INVALID_PARTICIPANTS");
    const five = base(["A", "B", "C", "D", "E"], ["A", null, "B", null, "C", null, "D", "E"]);
    const fiveDraw = new CupEngine(five).bracketDraws()[0]!;
    expect(() => new CupEngine({ ...five, publishedDraw: { ...fiveDraw,
      slots: ["A", "B", "C", "D", "E", null, null, null] } })).toThrow("CUP_DOUBLE_BYE");
  });

  it("includes draw identity in tie, match, and emitted event IDs", () => {
    const firstConfig = base(["A", "B"], ["A", "B"]);
    const first = new CupEngine(firstConfig);
    const differentSeed = new CupEngine({ ...firstConfig, seed: "seed-2028" });
    const differentSlots = new CupEngine({ ...firstConfig, drawSource: () => ["B", "A"] });
    expect(differentSeed.currentMatches()[0]?.id).not.toBe(first.currentMatches()[0]?.id);
    expect(differentSeed.currentMatches()[0]?.tieId).not.toBe(first.currentMatches()[0]?.tieId);
    expect(differentSlots.currentMatches()[0]?.id).not.toBe(first.currentMatches()[0]?.id);
    expect(differentSeed.events()[0]?.id).not.toBe(first.events()[0]?.id);
    const bracket = createCupBracket({ scope: firstConfig.scope, phase: firstConfig.phase,
      entrantClubIds: firstConfig.entrantClubIds!, knownClubIds: firstConfig.knownClubIds,
      seed: firstConfig.seed, drawSource: firstConfig.drawSource });
    expect(first.currentMatches()[0]?.tieId).toBe(bracket.firstRoundTies[0]?.id);
  });

  it("does not consume an invalid or incomplete tied result and lets a decisive retry through", () => {
    const engine = new CupEngine(base(["A", "B"], ["A", "B"], { extraTime: true, penalties: true }));
    const match = engine.currentMatches()[0]!;
    const before = engine.events();
    expect(() => submit(engine, match, { regulation: { homeGoals: 1, awayGoals: 1 } }))
      .toThrow("CUP_DECISION_REQUIRED");
    expect(engine.currentMatches()).toEqual([match]);
    expect(engine.events()).toEqual(before);
    expect(submit(engine, match, { regulation: { homeGoals: 1, awayGoals: 1 },
      extraTime: { homeGoals: 1, awayGoals: 0 } }).some(event => event.type === "cup.edition-completed")).toBe(true);
    expect(engine.champion()).toBe("A");
  });

  it("keeps penalty goals outside the match score and does not report a match win", () => {
    const engine = new CupEngine(base(["A", "B"], ["A", "B"], { penalties: true }));
    const match = engine.currentMatches()[0]!;
    submit(engine, match, { regulation: { homeGoals: 1, awayGoals: 1 }, penalties: { homeGoals: 4, awayGoals: 5 } });
    expect(engine.matches()[0]?.result).toEqual({ homeGoals: 1, awayGoals: 1 });
    expect(engine.champion()).toBe("B");
    expect(engine.events().some(event => event.type === "cup.match-won")).toBe(false);
    expect(engine.events().find(event => event.type === "cup.tie-resolved")?.reason).toBe("penalties");
  });

  it("adds extra-time goals to the score only for deciding the tie", () => {
    const engine = new CupEngine(base(["A", "B"], ["A", "B"], { extraTime: true, penalties: true }));
    const match = engine.currentMatches()[0]!;
    submit(engine, match, { regulation: { homeGoals: 0, awayGoals: 0 }, extraTime: { homeGoals: 1, awayGoals: 0 } });
    expect(engine.matches()[0]?.result).toEqual({ homeGoals: 0, awayGoals: 0 });
    expect(engine.events().find(event => event.type === "cup.match-won")?.reason).toBe("extra_time");
    expect(engine.champion()).toBe("A");
  });

  it("isolates identical local IDs by save and rejects a second key for one match", () => {
    const config = base(["A", "B"], ["A", "B"]);
    const one = new CupEngine(config);
    const two = new CupEngine({ ...config, scope: { ...config.scope, saveId: "save-2" } });
    const three = new CupEngine({ ...config, scope: { ...config.scope, editionId: "edition-2028" } });
    const oneMatch = one.currentMatches()[0]!;
    const twoMatch = two.currentMatches()[0]!;
    expect(oneMatch.id).not.toBe(twoMatch.id);
    expect(oneMatch.id).not.toBe(three.currentMatches()[0]?.id);
    expect(submit(one, oneMatch)).toHaveLength(4);
    expect(() => submit(one, oneMatch, { id: "different-command" })).toThrow("CUP_MATCH_ALREADY_CONFIRMED");
    expect(two.events().filter(event => event.type === "cup.match-result-confirmed")).toHaveLength(0);
    expect(two.champion()).toBeNull();
  });

  it("replays an identical command without emitting duplicate effects", () => {
    const engine = new CupEngine(base(["A", "B"], ["A", "B"]));
    const match = engine.currentMatches()[0]!;
    const result: CupMatchResult = {
      accountId: match.accountId, saveId: match.saveId, competitionId: match.competitionId,
      editionId: match.editionId, rulesVersion: match.rulesVersion,
      id: "command-1", phaseId: match.phaseId, tieId: match.tieId, matchId: match.id, leg: 1,
      homeClubId: match.homeClubId, awayClubId: match.awayClubId, date: "2027-06-01",
      regulation: { homeGoals: 1, awayGoals: 0 }
    };
    const first = engine.applyResult(result);
    expect(engine.applyResult(result)).toEqual([]);
    const reordered = { ...result, regulation: { awayGoals: 0, homeGoals: 1 } } as CupMatchResult;
    const reorderedTopLevel = Object.fromEntries(Object.entries(reordered).reverse()) as unknown as CupMatchResult;
    expect(engine.applyResult(reorderedTopLevel)).toEqual([]);
    expect(engine.events()).toHaveLength(first.length + 1); // bracket draw is the one earlier effect
  });

  it("keeps match and event state isolated from mutations to input and returned objects", () => {
    const slots: Array<string | null> = ["A", "B"];
    const config = { ...base(["A", "B"], slots), drawSource: () => slots };
    const engine = new CupEngine(config);
    slots[0] = "outside-mutation";
    const firstRead = engine.currentMatches();
    expect(firstRead[0]?.homeClubId).toBe("A");
    firstRead[0]!.homeClubId = "returned-object-mutation";
    expect(engine.currentMatches()[0]?.homeClubId).toBe("A");

    const match = engine.currentMatches()[0]!;
    const result: CupMatchResult = { accountId: match.accountId, saveId: match.saveId,
      competitionId: match.competitionId, editionId: match.editionId, rulesVersion: match.rulesVersion,
      id: "mutation-receipt", phaseId: match.phaseId, tieId: match.tieId, matchId: match.id,
      leg: match.leg, homeClubId: match.homeClubId, awayClubId: match.awayClubId,
      date: "2027-06-01", regulation: { homeGoals: 1, awayGoals: 0 } };
    engine.applyResult(result);
    result.regulation.homeGoals = 99;
    const exposedEvents = engine.events();
    const event = exposedEvents.find(item => item.type === "cup.match-result-confirmed");
    if (event?.type === "cup.match-result-confirmed") event.regulation.homeGoals = 77;
    expect(engine.matches()[0]?.result).toEqual({ homeGoals: 1, awayGoals: 0 });
    const persistedEvent = engine.events().find(item => item.type === "cup.match-result-confirmed");
    expect(persistedEvent?.type === "cup.match-result-confirmed" ? persistedEvent.regulation.homeGoals : null).toBe(1);
  });

  it("rejects conflicting receipt IDs and duplicate match receipts without applying extra effects", () => {
    const engine = new CupEngine(base(["A", "B"], ["A", "B"]));
    const match = engine.currentMatches()[0]!;
    const result: CupMatchResult = { accountId: match.accountId, saveId: match.saveId,
      competitionId: match.competitionId, editionId: match.editionId, rulesVersion: match.rulesVersion,
      id: "receipt-one", phaseId: match.phaseId, tieId: match.tieId, matchId: match.id,
      leg: match.leg, homeClubId: match.homeClubId, awayClubId: match.awayClubId,
      date: "2027-06-01", regulation: { homeGoals: 1, awayGoals: 0 } };
    engine.applyResult(result);
    const beforeEvents = engine.events();
    const beforeMatches = engine.matches();
    expect(() => engine.applyResult({ ...result, regulation: { homeGoals: 2, awayGoals: 0 } }))
      .toThrow("CUP_EVENT_CONFLICT");
    expect(() => engine.applyResult({ ...result, id: "receipt-two" })).toThrow("CUP_MATCH_ALREADY_CONFIRMED");
    expect(engine.events()).toEqual(beforeEvents);
    expect(engine.matches()).toEqual(beforeMatches);
  });

  it("rejects negative, fractional, null scores and invalid dates atomically with same-key retry", () => {
    const invalids: Array<{ patch: Partial<Pick<CupMatchResult, "regulation" | "date">>; code: string }> = [
      { patch: { regulation: { homeGoals: -1, awayGoals: 0 } }, code: "CUP_INVALID_SCORE" },
      { patch: { regulation: { homeGoals: 0.5, awayGoals: 0 } }, code: "CUP_INVALID_SCORE" },
      { patch: { regulation: null as unknown as CupMatchResult["regulation"] }, code: "CUP_INVALID_SCORE" },
      { patch: { date: "2027-02-30" }, code: "CUP_INVALID_RESULT_DATE" }
    ];
    for (let index = 0; index < invalids.length; index++) {
      const engine = new CupEngine(base(["A", "B"], ["A", "B"]));
      const match = engine.currentMatches()[0]!;
      const beforeEvents = engine.events();
      const beforeMatches = engine.matches();
      const id = `invalid-retry-${index}`;
      expect(() => submit(engine, match, { id, ...invalids[index]!.patch }))
        .toThrow(invalids[index]!.code);
      expect(engine.events()).toEqual(beforeEvents);
      expect(engine.matches()).toEqual(beforeMatches);
      submit(engine, match, { id, date: "2027-06-01", regulation: { homeGoals: 1, awayGoals: 0 } });
      expect(engine.champion()).toBe("A");
    }
  });

  it("does not consume the decisive semifinal receipt when scheduling the next round throws", () => {
    let failNextRound = false;
    const config = { ...base(["A", "B", "C", "D"], ["A", "B", "C", "D"]),
      fixtureSchedule: ({ round }: { round: number }) => {
        if (round === 2 && failNextRound) throw new Error("TEST_SCHEDULE_FAILURE");
        return null;
      } };
    const engine = new CupEngine(config);
    const semifinals = engine.currentMatches();
    submit(engine, semifinals[0]!, { id: "schedule-semi-1", date: "2027-06-10" });
    const finalSemi = engine.currentMatches()[0]!;
    const beforeEvents = engine.events();
    const beforeMatches = engine.matches();
    failNextRound = true;
    expect(() => submit(engine, finalSemi, { id: "schedule-semi-2", date: "2027-06-11" }))
      .toThrow("TEST_SCHEDULE_FAILURE");
    expect(engine.events()).toEqual(beforeEvents);
    expect(engine.matches()).toEqual(beforeMatches);
    failNextRound = false;
    submit(engine, finalSemi, { id: "schedule-semi-2", date: "2027-06-11" });
    expect(engine.currentMatches()).toHaveLength(1);
    expect(engine.currentMatches()[0]?.round).toBe(2);
  });

  it("resolves the aggregate by club identity even when the return-leg match winner differs", () => {
    const engine = new CupEngine(twoLegConfig());
    const first = engine.currentMatches()[0]!;
    submitLeg(engine, first, { regulation: { homeGoals: 3, awayGoals: 0 } });
    const second = engine.currentMatches()[0]!;
    expect([second.leg, second.homeClubId, second.awayClubId]).toEqual([2, "B", "A"]);
    submitLeg(engine, second, { regulation: { homeGoals: 2, awayGoals: 0 } });
    const returnMatchWin = engine.events().filter(event => event.type === "cup.match-won" && event.leg === 2)[0];
    const tieResult = engine.events().filter(event => event.type === "cup.tie-resolved")[0];
    expect(returnMatchWin?.type === "cup.match-won" ? returnMatchWin.winnerClubId : undefined).toBe("B");
    expect(tieResult?.type === "cup.tie-resolved" ? tieResult.winnerClubId : undefined).toBe("A");
    expect(engine.champion()).toBe("A");
    expect(engine.matches().map(match => [match.plannedDate, match.effectiveDate])).toEqual([
      [null, "2027-06-01"], [null, "2027-06-15"]
    ]);
  });

  it("keeps the decision pending when away-goal timing after extra time is not specified", () => {
    const engine = new CupEngine(twoLegConfig({ extraTime: true, penalties: true, awayGoals: true }));
    submitLeg(engine, engine.currentMatches()[0]!, { regulation: { homeGoals: 0, awayGoals: 0 } });
    const second = engine.currentMatches()[0]!;
    const before = engine.events();
    expect(() => submitLeg(engine, second, { regulation: { homeGoals: 0, awayGoals: 0 },
      extraTime: { homeGoals: 0, awayGoals: 0 } })).toThrow("CUP_AWAY_GOALS_STAGE_PENDING");
    expect(engine.events()).toEqual(before);
    expect(engine.currentMatches()[0]).toEqual(second);
  });

  it("applies away goals on aggregate level when the policy explicitly skips extra time", () => {
    const decision = resolveTwoLegTie({ format: {
      legsPerTie: 2, extraTime: confirmed(false), penalties: confirmed(true), awayGoals: confirmed(true)
    }, legs: [
      { leg: 1, homeClubId: "A", awayClubId: "B", homeGoals: 2, awayGoals: 1 },
      { leg: 2, homeClubId: "B", awayClubId: "A", homeGoals: 1, awayGoals: 0 }
    ] });
    expect(decision).toMatchObject({ winnerClubId: "B", reason: "away_goals" });
  });

  it("uses penalties only after a tied two-leg aggregate and never adds them to goals", () => {
    const engine = new CupEngine(twoLegConfig({ extraTime: true, penalties: true }));
    submitLeg(engine, engine.currentMatches()[0]!, { regulation: { homeGoals: 1, awayGoals: 0 } });
    const second = engine.currentMatches()[0]!;
    submitLeg(engine, second, { regulation: { homeGoals: 1, awayGoals: 0 },
      extraTime: { homeGoals: 1, awayGoals: 1 },
      penalties: { homeGoals: 3, awayGoals: 4 } });
    expect(engine.matches().map(match => match.result)).toEqual([
      { homeGoals: 1, awayGoals: 0 }, { homeGoals: 1, awayGoals: 0 }
    ]);
    expect(engine.champion()).toBe("A");
    expect(engine.events().filter(event => event.type === "cup.match-won").map(event =>
      event.type === "cup.match-won" ? [event.winnerClubId, event.reason] : null)).toEqual([
      ["A", "regulation"], ["B", "extra_time"]
    ]);
    expect(engine.events().find(event => event.type === "cup.tie-resolved")?.reason).toBe("penalties");
  });

  it("preserves planned and effective dates and leaves a pre-schedule result unapplied", () => {
    const config = { ...twoLegConfig(), fixtureSchedule: ({ leg }: { leg: number }) =>
      leg === 1 ? "2027-06-01" : "2027-06-15" };
    const engine = new CupEngine(config);
    const first = engine.currentMatches()[0]!;
    expect(first.plannedDate).toBe("2027-06-01");
    submitLeg(engine, first, { date: "2027-06-02", regulation: { homeGoals: 1, awayGoals: 0 } });
    const second = engine.currentMatches()[0]!;
    const before = engine.events();
    expect(() => submitLeg(engine, second, { date: "2027-06-14", regulation: { homeGoals: 0, awayGoals: 0 } }))
      .toThrow("CUP_INVALID_RESULT_DATE");
    expect(engine.events()).toEqual(before);
    expect(engine.currentMatches()[0]).toEqual(second);
    submitLeg(engine, second, { date: "2027-06-15", regulation: { homeGoals: 0, awayGoals: 0 } });
    expect(engine.matches().map(match => [match.plannedDate, match.effectiveDate])).toEqual([
      ["2027-06-01", "2027-06-02"], ["2027-06-15", "2027-06-15"]
    ]);
  });

  it("rejects a final dated before the latest completed semifinal and accepts a valid retry", () => {
    const engine = new CupEngine(base(["A", "B", "C", "D"], ["A", "B", "C", "D"]));
    const semifinals = engine.currentMatches();
    submit(engine, semifinals[0]!, { id: "semi-one", date: "2027-06-10" });
    submit(engine, semifinals[1]!, { id: "semi-two", date: "2027-06-11" });
    const final = engine.currentMatches()[0]!;
    const beforeEvents = engine.events();
    const beforeMatches = engine.matches();
    expect(() => submit(engine, final, { id: "final-retry", date: "2027-06-01" }))
      .toThrow("CUP_RESULT_BEFORE_PHASE_MINIMUM_DATE");
    expect(engine.events()).toEqual(beforeEvents);
    expect(engine.matches()).toEqual(beforeMatches);
    expect(engine.champion()).toBeNull();
    submit(engine, final, { id: "final-retry", date: "2027-06-12" });
    expect(engine.champion()).toBeTruthy();
    expect(engine.events().find(event => event.type === "cup.edition-completed")?.effectiveDate).toBe("2027-06-12");
  });

  it("requires an explicit return-leg hosting policy before opening two-leg fixtures", () => {
    const config = twoLegConfig();
    expect(() => new CupEngine({ ...config, returnLegHomePolicy: undefined })).toThrow("CUP_RETURN_LEG_POLICY_PENDING");
  });

  it("sweeps brackets from 2 through 65 and 127–129 entrants with exactly N−1 real matches", () => {
    const sizes = [...Array.from({ length: 64 }, (_, index) => index + 2), 127, 128, 129];
    for (const size of sizes) {
      const entrants = Array.from({ length: size }, (_, index) => `club-${index + 1}`);
      const bracketSize = 2 ** Math.ceil(Math.log2(size));
      const byeCount = bracketSize - size;
      const slots: Array<string | null> = [];
      let nextEntrant = 0;
      for (let position = 0; position < bracketSize / 2; position++) {
        slots.push(entrants[nextEntrant++]!);
        if (position < byeCount) slots.push(null);
        else slots.push(entrants[nextEntrant++]!);
      }
      const engine = new CupEngine(base(entrants, slots));
      let played = 0;
      while (!engine.champion()) {
        const current = engine.currentMatches();
        expect(current.length).toBeGreaterThan(0);
        for (const match of current) {
          submit(engine, match, { id: `sweep-${size}-${played}`, date: "2027-12-31",
            regulation: { homeGoals: 1, awayGoals: 0 } });
          played++;
        }
      }
      expect(engine.champion()).toBeTruthy();
      expect(played).toBe(size - 1);
      expect(engine.events().filter(event => event.type === "cup.match-result-confirmed")).toHaveLength(size - 1);
      expect(engine.events().filter(event => event.type === "cup.match-won")).toHaveLength(size - 1);
      expect(engine.events().filter(event => event.type === "cup.bye-advanced")).toHaveLength(byeCount);
      expect(engine.events().filter(event => event.type === "cup.edition-completed")).toHaveLength(1);
      expect(engine.matches().filter(match => match.round === 1)).toHaveLength(size - bracketSize / 2);
    }
  });
});

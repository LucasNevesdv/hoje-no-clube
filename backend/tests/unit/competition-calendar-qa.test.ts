import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromLeague } from "../../src/modules/competition-catalog/application/calendar-sources.js";
import { planCompetitionCalendar } from "../../src/modules/competition-catalog/domain/calendar/planner.js";
import { nextCompetitionAppointment } from "../../src/modules/competition-catalog/domain/calendar/views.js";
import { LeagueEngine } from "../../src/modules/competition-catalog/domain/league/league-engine.js";
import type { AlignmentDefinition } from "../../src/modules/world-initialization/domain/pre-entry-sport.js";
import type { createCompetitionCalendarScheduler } from "../../src/workers/scheduler/competition-calendar.js";

type Input = Parameters<typeof planCompetitionCalendar>[0];
type Fixture = Input["fixtures"][number];
type Plan = ReturnType<typeof planCompetitionCalendar>;
type Scope = Input["scope"];
type PublicationPort = NonNullable<Parameters<typeof createCompetitionCalendarScheduler>[0]>;

const day = (n: number) => `2027-08-${String(n).padStart(2, "0")}`;
const scope: Scope = { accountId: "qa-account", saveId: "qa-save" };
const policy: Input["policy"] = {
  version: "qa-explicit-v1",
  source: "TASK-027 / política sintética de QA",
  restDays: 0,
  allowPartial: true,
  searchBudget: 20_000
};

function game(id: string, dates: readonly number[], override: Partial<Fixture> = {}): Fixture {
  return {
    editionId: "qa-edition",
    competitionId: "qa-competition",
    matchId: id,
    phaseId: "league",
    round: 1,
    leg: 1,
    homeClubId: `${id}-home`,
    awayClubId: `${id}-away`,
    venueId: "arena",
    plannedDate: day(dates[0]!),
    window: { startDate: day(Math.min(...dates)), endDate: day(Math.max(...dates)) },
    candidateDates: dates.map(day),
    status: "scheduled",
    ...override
  };
}

function request(fixtures: Input["fixtures"], override: Partial<Input> = {}): Input {
  return {
    catalogVersion: "qa-catalog",
    scope,
    worldDate: "2027-01-01",
    policy,
    fixtures,
    venues: [
      { id: "arena", physicalId: "physical-001" },
      { id: "same-arena", physicalId: "physical-001" },
      { id: "separate-arena", physicalId: "physical-002" }
    ],
    ...override
  };
}

const assignments = (plan: Plan) =>
  Object.fromEntries(plan.scheduled.map(({ fixture, date }) => [fixture.matchId, date]));

function identity(fixture: Fixture) {
  return JSON.stringify([fixture.editionId, fixture.matchId]);
}

function expectConservation(fixtures: readonly Fixture[], plan: Plan) {
  const identities = [...plan.scheduled, ...plan.pending].map(row => identity(row.fixture));
  expect(identities.length).toBe(new Set(identities).size);
  expect(identities.sort()).toEqual(fixtures.map(identity).sort());
}

// Enumerate the Cartesian product and validate afterward. No pruning, fixture ordering
// or allocation utilities from the product are used by this oracle.
function exhaustive(fix: readonly Fixture[], restDays: number) {
  const complete: Array<Record<string, string>> = [];
  let combinations: string[][] = [[]];
  for (const match of fix) {
    combinations = combinations.flatMap(prefix =>
      match.candidateDates!.map(date => [...prefix, date]));
  }
  for (const dates of combinations) {
    let valid = true;
    for (let i = 0; i < fix.length; i++) {
      const a = fix[i]!;
      for (let j = i + 1; j < fix.length; j++) {
        const b = fix[j]!;
        const dateA = dates[i]!;
        const dateB = dates[j]!;
        const sameGround = a.venueId === b.venueId;
        const clubInBoth = [a.homeClubId, a.awayClubId].some(c =>
          [b.homeClubId, b.awayClubId].includes(c));
        // This fixture family is restricted to a single month, so inspect civil day
        // numbers directly. The year boundary is tested independently below.
        const daysBetween = Math.abs(Number(dateA.slice(-2)) - Number(dateB.slice(-2)));
        if ((sameGround && dateA === dateB) || (clubInBoth && daysBetween <= restDays)) valid = false;
      }
    }
    if (valid) complete.push(Object.fromEntries(fix.map((match, i) => [match.matchId, dates[i]!])));
  }
  return complete;
}

describe("competition-calendar — oráculos adversariais do QA", () => {
  it("CAL-02 — clube mandante em um jogo não pode disputar outra partida como visitante no mesmo dia", () => {
    const home = game("home", [10], { homeClubId: "club-A", fixed: true });
    const away = game("away", [10, 11], { awayClubId: "club-A", venueId: "separate-arena" });
    const withOption = planCompetitionCalendar(request([home, away]));
    expect(assignments(withOption)).toEqual({ home: day(10), away: day(11) });
    const blocked = { ...away, candidateDates: [day(10)] };
    const exclusive = planCompetitionCalendar(request([home, blocked]));
    expect(assignments(exclusive)).toEqual({ home: day(10) });
    expect(exclusive.pending.find(row => row.fixture.matchId === "away")?.diagnostic).toMatchObject({
      code: "NO_VALID_DATE", matchKeys: [identity(away), identity(home)], resources: ["club:club-A"]
    });
    expectConservation([home, blocked], exclusive);
  });

  it("CAL-05 — abandona a primeira data quando ela bloqueia dois jogos do mesmo recinto", () => {
    const fixtures = [game("A", [10, 11]), game("B", [10, 12]), game("C", [10, 12])];
    const solutions = exhaustive(fixtures, 0);
    expect(solutions).toEqual([
      { A: day(11), B: day(10), C: day(12) },
      { A: day(11), B: day(12), C: day(10) }
    ]);
    const forward = planCompetitionCalendar(request(fixtures));
    const reverse = planCompetitionCalendar(request([...fixtures].reverse()));
    expect(forward.pending).toHaveLength(0);
    expect(solutions).toContainEqual(assignments(forward));
    expect(forward).toEqual(reverse);
    expectConservation(fixtures, forward);
  });

  it("CAL-03/07 — lida com aliases de um recinto sem apagar jogos bloqueados", () => {
    const a = game("A", [10], { fixed: true });
    const b = game("B", [10], { fixed: true, venueId: "same-arena" });
    const c = game("C", [10], { fixed: true, venueId: "separate-arena" });
    const fixtures = [a, b, c];
    const partial = planCompetitionCalendar(request(fixtures));
    expect(assignments(partial)).toEqual({ C: day(10) });
    expectConservation(fixtures, partial);
    expect(partial.diagnostics.some(d => d.code === "FIXED_CONFLICT")).toBe(true);

    const atomic = planCompetitionCalendar(request(fixtures, {
      policy: { ...policy, allowPartial: false }
    }));
    expect(atomic.publishable).toBe(false);
    const separate = planCompetitionCalendar(request([a, { ...b, venueId: "separate-arena" }]));
    expect(separate.pending).toHaveLength(0);
    expect(assignments(separate)).toEqual({ A: day(10), B: day(10) });

    const previous = planCompetitionCalendar(request([
      a, game("B", [11], { fixed: true, venueId: "same-arena" })
    ]));
    const next = planCompetitionCalendar(request(fixtures), previous);
    expect(assignments(next)).toEqual({ A: day(10), B: day(11), C: day(10) });
    expect(next.diagnostics.some(d => d.code === "FIXED_CONFLICT" &&
      d.matchKeys.includes(identity(a)) && d.matchKeys.includes(identity(b)))).toBe(true);
    expectConservation(fixtures, next);
  });

  it("CAL-07 — componente novo respeita o recinto retido de uma publicação anterior", async () => {
    const a = game("A", [10], { fixed: true });
    const b = game("B", [10], { fixed: true, venueId: "same-arena" });
    const incoming = game("incoming", [10], { fixed: true, venueId: "separate-arena" });
    const independent = game("independent", [10], { fixed: true, venueId: "third-arena" });
    const priorInput = request([a, b], {
      venues: [{ id: "arena", physicalId: "physical-001" }, { id: "same-arena", physicalId: "physical-002" }]
    });
    const prior = planCompetitionCalendar(priorInput);
    expect(prior.scheduled).toHaveLength(2);
    const fixtures = [a, b, incoming, independent];
    const updated = request(fixtures, {
      catalogVersion: "qa-catalog-next",
      policy: { ...policy, version: "qa-explicit-v2" },
      venues: [
        { id: "arena", physicalId: "physical-001" },
        { id: "same-arena", physicalId: "physical-001" },
        { id: "separate-arena", physicalId: "physical-002" },
        { id: "third-arena", physicalId: "physical-003" }
      ]
    });
    const proposal = planCompetitionCalendar(updated, prior);
    expect(proposal.publishable).toBe(true);
    expect(assignments(proposal)).toEqual({ A: day(10), B: day(10), independent: day(10) });
    expect(proposal.scheduled.find(row => row.fixture.matchId === "B")?.physicalVenueId).toBe("physical-002");
    expect(proposal.diagnostics.some(d => d.code === "FIXED_CONFLICT" &&
      d.policyVersion === "qa-explicit-v2")).toBe(true);
    expectConservation(fixtures, proposal);
    const { createCompetitionCalendarScheduler } = await import("../../src/workers/scheduler/competition-calendar.js");
    const worker = createCompetitionCalendarScheduler();
    const original = await worker.publish(scope, { key: "before-venue-change", expectedRevision: 0, input: priorInput });
    expect(original.status).toBe("published");
    const published = await worker.publish(scope, { key: "after-venue-change", expectedRevision: 1, input: updated });
    expect(published.status).toBe("published");
    expect(published.plan).toEqual(proposal);
    expect(await worker.query(scope)).toMatchObject({ revision: 2, scheduled: proposal.scheduled });
    expect(published.changes.map(change => change.match.matchId)).not.toContain(a.matchId);
    expect(published.changes.map(change => change.match.matchId)).not.toContain(b.matchId);
  });

  it("CAL-04 — exige os dois dias civis livres nas duas bordas da janela", () => {
    const before = game("before", [10], { fixed: true, homeClubId: "club-A" });
    const target = game("target", [12, 13], { awayClubId: "club-A", venueId: "separate-arena" });
    const after = game("after", [15], { fixed: true, homeClubId: "club-A" });
    const rules = { ...policy, restDays: 2 };
    const left = planCompetitionCalendar(request([before, target], { policy: rules }));
    expect(assignments(left)).toEqual({ before: day(10), target: day(13) });
    const both = planCompetitionCalendar(request([before, target, after], { policy: rules }));
    expect(assignments(both)).toEqual({ before: day(10), after: day(15) });
    expect(both.pending.map(({ fixture }) => fixture.matchId)).toEqual(["target"]);
    expectConservation([before, target, after], both);
  });

  it("CAL-06 — conflito entre competições só é arbitrado por prioridade explícita", () => {
    const a = game("A", [10], { editionId: "edition-A", competitionId: "competition-A" });
    const b = game("B", [10], { editionId: "edition-B", competitionId: "competition-B" });
    const known = planCompetitionCalendar(request([a, b], {
      policy: { ...policy, priorities: { "competition-A": 1, "competition-B": 0 } }
    }));
    expect(assignments(known)).toEqual({ A: day(10) });
    expect(known.pending.map(({ fixture }) => fixture.matchId)).toEqual(["B"]);
    expect(known.pending[0]?.diagnostic).toMatchObject({
      code: "PRIORITY_CONFLICT", policyVersion: policy.version
    });
    const unresolved = planCompetitionCalendar(request([a, b], {
      policy: { ...policy, priorities: { "competition-A": 1 } }
    }));
    expect(unresolved.scheduled).toHaveLength(0);
    expect(unresolved.diagnostics.some(d => d.code === "MISSING_PRIORITY")).toBe(true);
    expectConservation([a, b], known);
    expectConservation([a, b], unresolved);
  });

  it("CAL-08 — espera a ida efetivamente jogada e conserva mando e vaga ainda abstrata", () => {
    const first = game("first-leg", [10, 14], {
      phaseId: "semifinal", status: "postponed", homeClubId: "club-A", awayClubId: "club-B"
    });
    const second = game("second-leg", [12, 13, 14, 15, 16, 17], {
      phaseId: "semifinal", leg: 2, venueId: "separate-arena",
      homeClubId: "club-B", awayClubId: "club-A",
      dependencies: [{ editionId: first.editionId, matchId: first.matchId, required: "confirmed", minDays: 3 }]
    });
    const waiting = [{ editionId: first.editionId, phaseId: "final", predecessorPhaseIds: ["semifinal"] }];
    const blocked = planCompetitionCalendar(request([first, second], { waitingPhases: waiting }));
    expect(blocked.scheduled).toHaveLength(0);
    expect(blocked.pending.find(p => p.fixture.matchId === first.matchId)?.diagnostic.code).toBe("POSTPONED");
    expect(blocked.pending.find(p => p.fixture.matchId === second.matchId)?.diagnostic.code).toBe("DEPENDENCY_PENDING");
    expect(blocked.waitingPhases).toEqual(waiting);
    const played: Fixture = {
      ...first, status: "confirmed", effectiveDate: day(14), result: { homeGoals: 1, awayGoals: 0 }
    };
    const revised = planCompetitionCalendar(request([played, second], {
      worldDate: day(14), waitingPhases: waiting
    }));
    expect(assignments(revised)).toEqual({ "first-leg": day(14), "second-leg": day(17) });
    expect(revised.scheduled.find(p => p.fixture.matchId === "second-leg")?.fixture).toEqual(second);
    expect(revised.waitingPhases).toEqual(waiting);
    expectConservation([played, second], revised);
  });

  it("CAL-11 — atravessa o ano civil e distingue 29 de fevereiro válido", () => {
    const nextYear = game("next-year", [10], {
      awayClubId: "crossing-club",
      venueId: "separate-arena",
      plannedDate: "2028-01-01",
      window: { startDate: "2028-01-01", endDate: "2028-01-02" },
      candidateDates: ["2028-01-01", "2028-01-02"]
    });
    const prior = game("prior", [10], {
      homeClubId: "crossing-club",
      fixed: true,
      plannedDate: "2027-12-31",
      window: { startDate: "2027-12-31", endDate: "2027-12-31" },
      candidateDates: ["2027-12-31"]
    });
    const leap = (year: number): Fixture => {
      const date = `${year}-02-29`;
      return game(`leap-${year}`, [10], {
        plannedDate: date,
        window: { startDate: date, endDate: date },
        candidateDates: [date]
      });
    };
    const next = planCompetitionCalendar(request([prior, nextYear, leap(2028)], {
      policy: { ...policy, restDays: 1 }
    }));
    expect(assignments(next)).toEqual({
      prior: "2027-12-31", "next-year": "2028-01-02", "leap-2028": "2028-02-29"
    });
    const invalid = planCompetitionCalendar(request([leap(2027)]));
    expect(invalid.scheduled).toHaveLength(0);
    expect(invalid.diagnostics.some(d => d.code === "INVALID_INPUT")).toBe(true);
  });

  it("CAL-14 — distingue ciclo, janela inválida, recinto e descanso sem política", () => {
    const cyclic = [
      game("cycle-A", [10, 11], {
        dependencies: [{ editionId: "qa-edition", matchId: "cycle-B", required: "scheduled" }]
      }),
      game("cycle-B", [10, 11], {
        dependencies: [{ editionId: "qa-edition", matchId: "cycle-A", required: "scheduled" }]
      })
    ];
    const cycle = planCompetitionCalendar(request(cyclic));
    expect(cycle.scheduled).toHaveLength(0);
    expect(cycle.diagnostics.some(d => d.code === "DEPENDENCY_CYCLE")).toBe(true);
    const window = planCompetitionCalendar(request([game("inverted", [10], {
      window: { startDate: day(11), endDate: day(10) }
    })]));
    expect(window.scheduled).toHaveLength(0);
    expect(window.diagnostics.some(d => d.code === "INVALID_INPUT")).toBe(true);
    const venue = planCompetitionCalendar(request([game("missing-venue", [10], { venueId: "unknown" })]));
    expect(venue.scheduled).toHaveLength(0);
    expect(venue.diagnostics.some(d => d.code === "MISSING_VENUE")).toBe(true);
    const missingRest = planCompetitionCalendar(request([game("missing-rest", [10])], {
      policy: { ...policy, restDays: null }
    }));
    expect(missingRest.scheduled).toHaveLength(0);
    expect(missingRest.diagnostics.some(d => d.code === "MISSING_REST_POLICY")).toBe(true);
  });

  it("CAL-14 — limite de busca não se confunde com ausência comprovada de datas", () => {
    const fixtures = [game("A", [10, 11]), game("B", [10, 12]), game("C", [10, 12])];
    const cut = planCompetitionCalendar(request(fixtures, {
      policy: { ...policy, searchBudget: 1 }
    }));
    expect(cut.diagnostics.some(d => d.code === "SEARCH_BUDGET")).toBe(true);
    expect(cut.diagnostics.some(d => d.code === "NO_VALID_DATE")).toBe(false);
    expectConservation(fixtures, cut);
    const solved = planCompetitionCalendar(request(fixtures));
    expect(solved.scheduled).toHaveLength(3);
    expect(solved.pending).toHaveLength(0);
  });

  it("CAL-12 — não move partida realizada e ocupa o recurso na data efetiva", () => {
    const played = game("played", [10], {
      fixed: true,
      status: "confirmed",
      homeClubId: "club-A",
      plannedDate: day(10),
      effectiveDate: day(11),
      result: { homeGoals: 2, awayGoals: 1 }
    });
    const future = game("future", [11, 12], {
      awayClubId: "club-A",
      venueId: "separate-arena"
    });
    const result = planCompetitionCalendar(request([played, future], { worldDate: day(11) }));
    expect(assignments(result)).toEqual({ played: day(11), future: day(12) });
    expect(result.scheduled.find(row => row.fixture.matchId === "played")?.fixture).toEqual(played);
    expect(result.scheduled.find(row => row.fixture.matchId === "future")?.fixture.result).toBeUndefined();
    expectConservation([played, future], result);
  });

  it("CAL-15 — cruza casos pequenos com enumeração externa e verifica invariância de entrada", () => {
    let state = 20271228;
    const pick = (count: number) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return (state >>> 16) % count;
    };
    let withComplete = 0;
    let withoutComplete = 0;
    for (let serial = 0; serial < 35; serial++) {
      const restDays = pick(2);
      const fixtures = Array.from({ length: 2 + pick(3) }, (_, i) => {
        const allowed = [10, 11, 12].filter(() => pick(2) === 0);
        const home = pick(4);
        const away = (home + 1 + pick(3)) % 4;
        return game(`fixture-${i}`, allowed.length ? allowed : [10 + pick(3)], {
          homeClubId: `club-${home}`,
          awayClubId: `club-${away}`,
          venueId: pick(2) === 0 ? "arena" : "separate-arena"
        });
      });
      const inputs = request(fixtures, { policy: { ...policy, restDays } });
      const expected = exhaustive(fixtures, restDays);
      const actual = planCompetitionCalendar(inputs);
      const reversed = planCompetitionCalendar({ ...inputs, fixtures: [...fixtures].reverse() });
      expect(actual, `ordem / cenário ${serial}`).toEqual(reversed);
      expectConservation(fixtures, actual);
      if (expected.length) {
        withComplete++;
        expect(actual.pending, `cenário ${serial} tem solução completa`).toHaveLength(0);
        expect(expected, `datas do cenário ${serial}`).toContainEqual(assignments(actual));
      } else {
        withoutComplete++;
        expect(actual.scheduled.length, `cenário ${serial} não admite plano completo`).toBeLessThan(fixtures.length);
        const chosen = actual.scheduled.map(({ fixture, date }) => ({ ...fixture, candidateDates: [date] }));
        expect(exhaustive(chosen, restDays), `subplano do cenário ${serial}`).toHaveLength(1);
      }
    }
    expect(withComplete).toBeGreaterThan(0);
    expect(withoutComplete).toBeGreaterThan(0);
  });
});

interface RawMatch {
  id: string;
  editionId: string;
  phaseId: string;
  groupId: string;
  round: number;
  date: string;
  home: string;
  away: string;
}

function readIndependentReference() {
  const raw = JSON.parse(readFileSync("data/catalog/alignments/official-2027-v1.json", "utf8")) as {
    editions: { definition: { edition: { competitionId: string }; datedMatches: RawMatch[] } }[];
  };
  return raw.editions.flatMap(({ definition }) =>
    definition.datedMatches.map(row => ({ ...row, competitionId: definition.edition.competitionId })));
}

const tuple = (...fields: string[]) => JSON.stringify(fields);
const digest = (rows: string[]) => createHash("sha256").update([...rows].sort().join("\n")).digest("hex");

it("CAL-16 — conserva 992 tuplas na consulta e altera só a data do jogo autorizado", async () => {
  const { createCompetitionCalendarScheduler } = await import("../../src/workers/scheduler/competition-calendar.js");
  const source = readIndependentReference();
  expect(source).toHaveLength(992);
  expect(new Set(source.map(row => row.id)).size).toBe(992);
  const fixtures: Fixture[] = source.map(row => ({
    editionId: row.editionId,
    competitionId: row.competitionId,
    phaseId: row.phaseId,
    groupId: row.groupId,
    matchId: row.id,
    round: row.round,
    leg: row.round <= (row.editionId.startsWith("br-") ? 19 : 17) ? 1 : 2,
    homeClubId: row.home,
    awayClubId: row.away,
    venueId: `qa-venue:${row.home}`,
    status: "scheduled",
    fixed: true,
    window: { startDate: row.date, endDate: row.date },
    plannedDate: row.date
  }));
  const moved = fixtures.find(row => row.editionId === "br-serie-a-2027-cbf-v1" &&
    row.homeClubId === "c_0420954c0bd78a93" && row.awayClubId === "c_fae25104d01a000c" &&
    row.plannedDate === "2027-01-27")!;
  moved.fixed = false;
  moved.window = { startDate: "2027-01-27", endDate: "2027-01-28" };
  moved.candidateDates = ["2027-01-27", "2027-01-28"];
  const venues = [...new Set(fixtures.map(row => row.venueId!))].map(id => ({ id, physicalId: id }));
  const worker = createCompetitionCalendarScheduler();
  const publication = await worker.publish(scope, {
    key: "reference", expectedRevision: 0,
    input: request(fixtures, {
      worldDate: "2026-01-01", venues, policy: { ...policy, restDays: 2, allowPartial: false }
    })
  });
  expect(publication.status).toBe("published");
  const result = publication.plan;
  expect(result.publishable).toBe(true);
  expect(result.pending).toHaveLength(0);
  expectConservation(fixtures, result);
  const referenceCases = [
    ["2026", 126, "ec6e943ccb7b13e92970d96c46e2a3f34ecd6e8394ef68bbf9f97e6f6fa7f842"],
    ["2027", 695, "ed1e0f20e975b37b8be5acdeefbacff8561a31a28c1089ebce0e0fdb8225f03d"],
    ["2028", 171, "e96fec7b2a5fcdb49ed0a5cfa94e23ff12a96d2a602de8b5fa590659b1de7519"]
  ] as const;
  for (const [year, count, hash] of referenceCases) {
    const startDate = `${year}-01-01`;
    const endExclusive = `${Number(year) + 1}-01-01`;
    const expected = source.filter(row => row.date >= startDate && row.date < endExclusive)
      .map(row => tuple(row.editionId, row.phaseId, row.id, row.home, row.away, row.date));
    const view = await worker.query(scope, { year: Number(year) });
    expect(view?.pending).toHaveLength(0);
    const actual = view!.scheduled
      .map(({ fixture: f, date }) => tuple(f.editionId, f.phaseId, f.matchId, f.homeClubId, f.awayClubId, date));
    expect(actual).toHaveLength(count);
    expect(digest(actual)).toBe(hash);
    expect(actual.sort()).toEqual(expected.sort());
  }
  const byEdition: Record<string, number> = {};
  for (const row of result.scheduled) {
    const edition = row.fixture.editionId;
    byEdition[edition] = (byEdition[edition] ?? 0) + 1;
  }
  expect(byEdition).toEqual({
    "br-serie-a-2027-cbf-v1": 380,
    "de-bundesliga-2026-27-dfl-v1": 306,
    "de-bundesliga-2027-28-dfl-framework-v1": 306
  });
  for (const [editionId, count] of Object.entries(byEdition)) {
    expect((await worker.query(scope, { editionId }))?.scheduled).toHaveLength(count);
  }
  const movedResult = await worker.reschedule(scope, {
    key: "reference-move", expectedRevision: publication.revision,
    date: "2027-01-28", reason: "Reagendamento autorizado em fixture de QA",
    match: { editionId: moved.editionId, matchId: moved.matchId }
  });
  expect(movedResult.status).toBe("published");
  expect(movedResult.changes).toHaveLength(1);
  expect(movedResult.changes[0]).toMatchObject({
    previousDate: "2027-01-27", proposedDate: "2027-01-28",
    match: { editionId: moved.editionId, matchId: moved.matchId }
  });
  const beforeByIdentity = new Map(result.scheduled.map(row => [identity(row.fixture), row]));
  expect(movedResult.plan.scheduled.filter(row => row.date !== beforeByIdentity.get(identity(row.fixture))?.date)
    .map(row => identity(row.fixture))).toEqual([identity(moved)]);
  expect(movedResult.plan.scheduled.find(row => identity(row.fixture) === identity(moved))?.fixture.plannedDate)
    .toBe("2027-01-27");
  expectConservation(fixtures, movedResult.plan);
});

describe("competition-calendar — publicação do worker", () => {
  it("CAL-13/18 — recusa fonte de liga sem resultados de outra conta ou save", () => {
    const source = JSON.parse(readFileSync("data/catalog/alignments/official-2027-v1.json", "utf8")) as {
      editions: { definition: AlignmentDefinition }[];
    };
    const definition = source.editions.find(row => row.definition.edition.id === "br-serie-a-2027-cbf-v1")!.definition;
    const [first, ...remaining] = definition.datedMatches!;
    const edition = definition.edition;
    const foreign: Scope = { accountId: "foreign-account", saveId: "foreign-save" };
    const knownClubs = new Set(edition.phases.flatMap(phase =>
      phase.groups.flatMap(group => group.participantClubIds ?? [])));
    const engine = new LeagueEngine({
      ...foreign, editionId: edition.id, phases: edition.phases, rulesVersion: "qa-league-foreign",
      knownClubs, fixtures: [{ ...first!, date: "2027-01-28" }, ...remaining]
    });
    const correct = fromLeague(engine, { scope: foreign, edition });
    expect(correct.fixtures.find(row => row.matchId === first!.id)).toMatchObject({
      plannedDate: "2027-01-28", status: "scheduled", result: null
    });
    for (const unrelated of [
      scope,
      { ...foreign, saveId: "other-save" },
      { ...foreign, accountId: "other-account" }
    ]) {
      expect(() => fromLeague(engine, { scope: unrelated, edition })).toThrow("CALENDAR_SPORTING_SOURCE_SCOPE_MISMATCH");
    }
  });

  it("CAL-12 — atualização do catálogo não reescreve o recinto físico de partida realizada", async () => {
    const { createCompetitionCalendarScheduler } = await import("../../src/workers/scheduler/competition-calendar.js");
    const worker = createCompetitionCalendarScheduler();
    const historic = game("historical-venue", [8], {
      homeClubId: "club-A", status: "confirmed", effectiveDate: day(9),
      result: { homeGoals: 2, awayGoals: 1 }
    });
    const future = game("future-venue", [16], { homeClubId: "club-A" });
    const input = request([historic, future], { worldDate: day(14) });
    const first = await worker.publish(scope, { key: "actual-venue", expectedRevision: 0, input });
    expect(first.status).toBe("published");
    const before = await worker.snapshot(scope);
    const update = await Promise.allSettled([worker.publish(scope, {
      key: "venue-catalog-refresh", expectedRevision: first.revision,
      input: {
        ...input, catalogVersion: "qa-catalog-next",
        venues: input.venues.map(venue => venue.id === "arena"
          ? { ...venue, physicalId: "new-physical-venue" } : venue)
      }
    })]);
    const result = update[0]!;
    const after = await worker.snapshot(scope);
    expect(after?.plan.scheduled.find(row => row.fixture.matchId === historic.matchId)).toMatchObject({
      fixture: historic, date: day(9), physicalVenueId: "physical-001"
    });
    if (result.status === "fulfilled" && result.value.status === "published") {
      expect(after?.plan.scheduled.find(row => row.fixture.matchId === future.matchId)?.physicalVenueId)
        .toBe("new-physical-venue");
    } else {
      if (result.status === "rejected") expect(String(result.reason)).toMatch(/CALENDAR_.*(?:HISTORY|VENUE)/);
      expect(after).toEqual(before);
    }
  });

  it("CAL-12/13 — revisão atual não permite retroceder a data mundial", async () => {
    const { createCompetitionCalendarScheduler } = await import("../../src/workers/scheduler/competition-calendar.js");
    const worker = createCompetitionCalendarScheduler();
    const later = game("future", [16], { homeClubId: "club-A" });
    const input = request([later], { worldDate: day(14) });
    const first = await worker.publish(scope, { key: "current-world", expectedRevision: 0, input });
    expect(first.status).toBe("published");
    const snapshot = await worker.snapshot(scope);
    const earlier = game("earlier", [12], { homeClubId: "club-A" });
    const outcome = await Promise.allSettled([worker.publish(scope, {
      key: "stale-world", expectedRevision: first.revision,
      input: { ...input, worldDate: day(10), fixtures: [later, earlier] }
    })]);
    const result = outcome[0]!;
    if (result.status === "fulfilled") expect(result.value.status).toBe("rejected");
    else expect(String(result.reason)).toMatch(/CALENDAR_.*(?:WORLD_DATE|HISTORY)/);
    expect(await worker.snapshot(scope)).toEqual(snapshot);
    expect((await worker.next(scope, "club-A", day(10)))?.fixture.matchId).toBe("future");
  });

  it("CAL-12 — próximo jogo descarta histórico e adiamento e respeita data inicial pedida", async () => {
    const { createCompetitionCalendarScheduler } = await import("../../src/workers/scheduler/competition-calendar.js");
    const worker = createCompetitionCalendarScheduler();
    const history = game("historical", [8], {
      homeClubId: "club-A", status: "confirmed", effectiveDate: day(9), result: { homeGoals: 2, awayGoals: 1 }
    });
    const postponed = game("postponed", [11], { awayClubId: "club-A", status: "postponed" });
    const soon = game("soon", [12], { awayClubId: "club-A" });
    const later = game("later", [14], { homeClubId: "club-A" });
    const booked = await worker.publish(scope, {
      key: "initial", expectedRevision: 0,
      input: request([history, postponed, soon, later], { worldDate: day(10) })
    });
    expect(booked.status).toBe("published");
    expect((await worker.next(scope, "club-A", day(8)))?.fixture.matchId).toBe("soon");
    expect((await worker.next(scope, "club-A", day(13)))?.fixture.matchId).toBe("later");
    expect(await worker.next(scope, "club-A", day(15))).toBeNull();
    // An old unconfirmed game can remain in a published snapshot. Even an earlier
    // onOrAfter argument cannot make that game the next one after the world date.
    expect(nextCompetitionAppointment({ ...booked.plan, worldDate: day(13) }, "club-A", day(8))?.fixture.matchId)
      .toBe("later");
  });

  it("CAL-13 — separa contas, saves e rejeita uma escrita concorrente obsoleta", async () => {
    const { createCompetitionCalendarScheduler } = await import("../../src/workers/scheduler/competition-calendar.js");
    const worker = createCompetitionCalendarScheduler();
    const a: Scope = { accountId: "owner-A", saveId: "shared-id" };
    const b: Scope = { accountId: "owner-B", saveId: "shared-id" };
    const c: Scope = { accountId: "owner-A", saveId: "other-id" };
    const match = { editionId: "qa-edition", matchId: "movable" };
    for (const [career, dates] of [
      [a, [10, 12, 13]], [b, [20, 21]], [c, [23, 24]]
    ] as const) {
      const result = await worker.publish(career, {
        key: "same-key", expectedRevision: 0, input: request([game("movable", dates)], { scope: career })
      });
      expect(result.status).toBe("published");
      expect(result.revision).toBe(1);
    }
    await expect(worker.publish(a, {
      key: "scope-spoof", expectedRevision: 1, input: request([game("movable", [29])], { scope: b })
    })).rejects.toThrow("CALENDAR_SCOPE_MISMATCH");
    const isolated = await Promise.all([worker.snapshot(b), worker.snapshot(c)]);
    const competing = await Promise.allSettled([
      worker.reschedule(a, { key: "first", expectedRevision: 1, match, date: day(12), reason: "QA" }),
      worker.reschedule(a, { key: "second", expectedRevision: 1, match, date: day(13), reason: "QA" })
    ]);
    const winners = competing.filter(r => r.status === "fulfilled");
    const losers = competing.filter(r => r.status === "rejected");
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    expect(winners[0]!.value.status).toBe("published");
    expect(winners[0]!.value.revision).toBe(2);
    expect(String(losers[0]!.reason)).toContain("CALENDAR_STALE_REVISION");
    expect(await Promise.all([worker.snapshot(b), worker.snapshot(c)])).toEqual(isolated);
  });

  it("CAL-10 — devolve o mesmo efeito em 100 replays e detecta mudança material", async () => {
    const { createCompetitionCalendarScheduler } = await import("../../src/workers/scheduler/competition-calendar.js");
    const worker = createCompetitionCalendarScheduler();
    const a = game("movable", [10, 12, 13]);
    const initial = { key: "plan-key", expectedRevision: 0, input: request([a]) };
    const first = await worker.publish(scope, initial);
    const command = {
      key: "move-key",
      expectedRevision: 1,
      match: { editionId: a.editionId, matchId: a.matchId },
      reason: "QA",
      date: day(12)
    };
    const moved = await worker.reschedule(scope, command);
    expect(moved.status).toBe("published");
    expect(moved.revision).toBe(2);
    expect(moved.changes).toHaveLength(1);
    const after = await worker.snapshot(scope);
    for (let index = 0; index < 100; index++) {
      expect(await worker.publish(scope, {
        input: { ...initial.input, scope: { saveId: scope.saveId, accountId: scope.accountId } },
        expectedRevision: initial.expectedRevision,
        key: initial.key
      })).toEqual(first);
      expect(await worker.reschedule(scope, {
        reason: command.reason,
        date: command.date,
        match: { matchId: a.matchId, editionId: a.editionId },
        expectedRevision: command.expectedRevision,
        key: command.key
      })).toEqual(moved);
    }
    await expect(worker.reschedule(scope, { ...command, date: day(13) }))
      .rejects.toThrow("CALENDAR_RECEIPT_CONFLICT");
    expect(await worker.snapshot(scope)).toEqual(after);
  });

  it("CAL-17 — falha na publicação preserva o plano antigo e deixa chave utilizável", async () => {
    const { createCompetitionCalendarScheduler } = await import("../../src/workers/scheduler/competition-calendar.js");
    let stored: Awaited<ReturnType<PublicationPort["read"]>> = null;
    let failNext = false;
    let publications = 0;
    const port: PublicationPort = {
      async read(currentScope) {
        expect(currentScope).toEqual(scope);
        return stored ? structuredClone(stored) : null;
      },
      async compareAndSwap(currentScope, expectedRevision, proposed) {
        expect(currentScope).toEqual(scope);
        if (failNext) {
          failNext = false;
          throw new Error("QA_PUBLICATION_FAULT");
        }
        if ((stored?.revision ?? 0) !== expectedRevision) return false;
        stored = structuredClone(proposed);
        publications++;
        return true;
      }
    };
    const worker = createCompetitionCalendarScheduler(port);
    const movable = game("movable", [10, 12]);
    // Two editions can reuse an opaque match ID. The scope includes edition ID.
    const independent = game("movable", [10], {
      editionId: "independent-edition",
      competitionId: "independent-competition",
      homeClubId: "independent-home",
      awayClubId: "independent-away",
      fixed: true,
      venueId: "separate-arena"
    });
    const before = await worker.publish(scope, {
      key: "initial", expectedRevision: 0, input: request([movable, independent])
    });
    expect(before.status).toBe("published");
    expect(Object.fromEntries(before.plan.scheduled.map(row => [identity(row.fixture), row.date]))).toEqual({
      [identity(independent)]: day(10), [identity(movable)]: day(10)
    });
    const beforeSnapshot = await worker.snapshot(scope);
    const command = {
      key: "move-after-failure", expectedRevision: before.revision,
      match: { editionId: movable.editionId, matchId: movable.matchId }, date: day(12), reason: "QA"
    };
    failNext = true;
    await expect(worker.reschedule(scope, command)).rejects.toThrow("QA_PUBLICATION_FAULT");
    expect(await worker.snapshot(scope)).toEqual(beforeSnapshot);
    expect(publications).toBe(1);
    const after = await worker.reschedule(scope, command);
    expect(after.status).toBe("published");
    expect(after.revision).toBe(2);
    expect(after.changes).toHaveLength(1);
    expect(Object.fromEntries(after.plan.scheduled.map(row => [identity(row.fixture), row.date]))).toEqual({
      [identity(independent)]: day(10), [identity(movable)]: day(12)
    });
    expect(await worker.reschedule(scope, command)).toEqual(after);
    expect(publications).toBe(2);
  });
});

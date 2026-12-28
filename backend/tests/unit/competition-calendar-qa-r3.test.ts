import { describe, it, expect } from "vitest";
import { createWorkerSchedulingServices } from "../../src/shared/composition.js";
import { LeagueEngine } from "../../src/modules/competition-catalog/domain/league/league-engine.js";
import type {
  CalendarInput,
  CalendarFixture,
} from "../../src/modules/competition-catalog/domain/calendar/model.js";
import type {
  CompetitionEdition,
  CompetitionPhase,
  EvidenceClaim,
} from "../../src/modules/competition-catalog/domain/model.js";

const scope = { accountId: "qa-owner", saveId: "qa-save" };
const worker = () => createWorkerSchedulingServices().competitionCalendarScheduler;
const day = (n: number) => "2027-08-" + String(n).padStart(2, "0");
const base = {
  scope,
  catalogVersion: "v1",
  worldDate: day(8),
  policy: { version: "rp1", source: "QA", restDays: 0, allowPartial: true, searchBudget: 10000 },
  venues: ["X", "Y", "Z"].map((id) => ({ id, physicalId: id })),
};
function game(matchId: string, venueId: string, n = 10): CalendarFixture {
  return {
    matchId,
    editionId: matchId,
    competitionId: matchId,
    phaseId: "p",
    round: 1,
    leg: 1,
    homeClubId: matchId + "1",
    awayClubId: matchId + "2",
    plannedDate: day(n),
    status: "scheduled",
    venueId,
    window: { startDate: day(n), endDate: day(n) },
  };
}
function pub(
  key: string,
  expectedRevision: number,
  fixtures: CalendarFixture[],
  more: Partial<CalendarInput> = {},
) {
  return { key, expectedRevision, input: { ...base, fixtures, ...more } };
}
const approved = <T>(value: T): EvidenceClaim<T> => ({
  status: "approved",
  value,
  decisionRef: "qa",
  rationale: "QA",
});
function league(id: string, venueId: string, fixed: boolean) {
  const clubs = [id + "1", id + "2"];
  const phase: CompetitionPhase = {
    id: "p",
    name: "P",
    format: "round_robin",
    groups: [{ id: "g", name: "G", participantClubIds: clubs }],
    roundRobin: { legsPerPairing: 1, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0, tiebreakers: ["wins"] },
  };
  const period = { startDate: day(10), endDate: day(10) };
  const edition = {
    id,
    competitionId: id,
    phases: [phase],
    calendar: {
      kind: "annual",
      startYear: 2027,
      endYear: 2027,
      officialStart: approved(period.startDate),
      officialEnd: approved(period.endDate),
      phasePeriods: approved([{ phaseId: "p", period }]),
    },
  } as CompetitionEdition;
  const engine = new LeagueEngine({
    ...scope,
    editionId: id,
    rulesVersion: "v1",
    phases: [phase],
    knownClubs: new Set(clubs),
    fixtures: [
      { id, editionId: id, phaseId: "p", groupId: "g", round: 1, date: day(10), home: id + "1", away: id + "2" },
    ],
  });
  return { kind: "league" as const, engine, configuration: { edition, placement: () => ({ venueId, fixed }) } };
}
describe("agenda integrada independente", () => {
  for (const fixed of [true, false])
    it("libera partidas após separação de recintos, fixed=" + fixed, async () => {
      const w = worker();
      const change = (key: string, expectedRevision: number, venue: string) => ({
        key,
        expectedRevision,
        input: base,
        sources: [league("A", "X", fixed), league("B", venue, fixed), league("C", "Z", fixed)],
      });
      const r1 = await w.handleSportingChange(scope, change("um", 0, "X"));
      expect(r1.status).toBe("published");
      expect(r1.plan.pending.length).toBe(2);
      const r2 = await w.handleSportingChange(scope, change("dois", 1, "Y"));
      const clean = await worker().handleSportingChange(scope, change("novo", 0, "Y"));
      expect(clean.plan.scheduled).toHaveLength(3);
      expect(r2.status).toBe("published");

      expect(r2.plan.scheduled.map((a) => a.fixture.matchId)).toEqual(["A", "B", "C"]);
      expect(r2.plan.diagnostics).toHaveLength(0);
      expect((await w.next(scope, "A1"))?.date).toBe(day(10));
      expect(r2.plan.pending).toEqual([]);
      expect(r2.plan.scheduled).toEqual(clean.plan.scheduled);
      expect(await w.handleSportingChange(scope, change("dois", 1, "Y"))).toEqual(r2);
      expect((await w.snapshot(scope))?.revision).toBe(2);
    });
  it("elimina o diagnóstico de prioridade quando a partida pendente muda de palco", async () => {
    const w = worker();
    const policy = { ...base.policy, priorities: { A: 2, B: 1 } };
    const before = await w.publish(scope, pub("um", 0, [game("A", "X"), game("B", "X")], { policy }));
    expect(before.plan.pending[0]?.diagnostic.code).toBe("PRIORITY_CONFLICT");
    const after = await w.publish(scope, pub("dois", 1, [game("A", "X"), game("B", "Y")], { policy }));
    expect(after.plan.scheduled).toHaveLength(2);
    expect(after.plan.pending).toEqual([]);
    expect(after.plan.diagnostics).toEqual([]);
  });
  it("retém a versão anterior com sinalização até o conflito ser resolvido", async () => {
    const w = worker();
    await w.publish(scope, pub("um", 0, [game("A", "X"), game("B", "X", 11), game("C", "Z", 12)]));
    const r = await w.publish(scope, pub("dois", 1, [game("A", "X", 11), game("B", "X", 11), game("C", "Z", 12)]));
    expect(r.status).toBe("published");
    expect(r.revision).toBe(2);
    expect((await w.snapshot(scope))?.revision).toBe(2);
    expect(await w.next(scope, "A1")).toMatchObject({ date: day(10), retained: true });
    expect(r.plan.diagnostics.some((d) => d.code === "MISSING_PRIORITY")).toBe(true);
    const ok = await w.publish(
      scope,
      pub("tres", 2, [game("A", "X", 11), game("B", "Y", 11), game("C", "Z", 12)]),
    );
    expect(ok.status).toBe("published");
    expect(ok.plan.scheduled.some((a) => a.retained)).toBe(false);
    expect((await w.next(scope, "A1"))?.date).toBe(day(11));
  });
  it("ano 2027 e período de 2028 não se cruzam", async () => {
    const w = worker();
    await w.publish(
      scope,
      pub("um", 0, [
        { ...game("A", "X"), status: "postponed", window: { startDate: "2027-01-01", endDate: "2028-05-01" } },
      ]),
    );
    expect(
      (await w.query(scope, { year: 2027, period: { startDate: "2027-11-01", endDate: "2028-02-15" } }))?.pending,
    ).toHaveLength(1);
    const view = await w.query(scope, { year: 2027, period: { startDate: "2028-02-01", endDate: "2028-03-01" } });
    expect(view?.pending).toEqual([]);
  });
  it("preserva a passagem do último dia do ano ao primeiro, com fim exclusivo", async () => {
    const w = worker();
    const row = {
      ...game("A", "X"),
      status: "postponed" as const,
      window: { startDate: "2027-12-31", endDate: "2028-01-01" },
    };
    await w.publish(scope, pub("um", 0, [row]));
    for (const year of [2027, 2028]) {
      const page = await w.query(scope, { year, period: { startDate: "2027-12-31", endDate: "2028-01-02" } });
      expect(page?.pending).toHaveLength(1);
    }
    expect(
      (await w.query(scope, { year: 2028, period: { startDate: "2028-01-02", endDate: "2028-01-03" } }))?.pending,
    ).toEqual([]);
  });
  it("outra instância não herda a agenda sem porta durável", async () => {
    const w = worker();
    await w.publish(scope, pub("um", 0, [game("A", "X")]));
    expect((await w.query(scope))?.scheduled.length).toBe(1);
    expect(await worker().query(scope)).toBeNull();
  });
});

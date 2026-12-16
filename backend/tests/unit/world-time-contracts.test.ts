import { describe, expect, it } from "vitest";
import { contractRemaining, contractSixMonthThreshold, precontractTemporalEligibility } from "../../src/modules/tactics/domain/contract-dates.js";
import { nextSalaryDue } from "../../src/modules/world-time/domain/calendar.js";
import { WorldAdvance } from "../../src/modules/world-time/application/world-advance.js";

describe("prazo contratual no calendário civil", () => {
  const end = "2028-07-01";
  it.each([
    ["2027-07-01", 12, 0], ["2027-08-01", 11, 0], ["2027-09-01", 10, 0],
    ["2027-10-01", 9, 0], ["2028-06-01", 1, 0], ["2028-06-21", 0, 10],
    ["2028-06-30", 0, 1]
  ])("conta de %s até julho de 2028", (today, months, days) => {
    const value = contractRemaining(today, "2026-07-01", end);
    expect(value.totalMonths).toBe(months);
    expect(value.days).toBe(days);
    expect(value.state).toBe("active");
  });
  it("vence no próprio dia final, sem número negativo", () => {
    expect(contractRemaining(end, "2026-07-01", end)).toMatchObject({ state: "expired", totalMonths: 0, days: 0, text: "Contrato vencido" });
  });
  it("flexiona o texto para um unico dia ou mes e mantem composicoes no plural", () => {
    expect(contractRemaining("2027-01-01", "2027-01-01", "2027-01-02").text).toBe("1 dia restante");
    expect(contractRemaining("2027-01-01", "2027-01-01", "2027-02-01").text).toBe("1 mês restante");
    expect(contractRemaining("2027-01-01", "2027-01-01", "2027-02-02").text).toBe("1 mês e 1 dia restantes");
  });
  it("ancora meses civis no fim do vínculo, inclusive fevereiro bissexto", () => {
    expect(contractRemaining("2028-01-29", "2027-01-01", "2028-02-29").totalMonths).toBe(1);
    expect(contractRemaining("2027-01-28", "2026-01-01", "2027-02-28").totalMonths).toBe(1);
    expect(contractRemaining("2028-01-31", "2027-01-01", "2028-02-29")).toMatchObject({ totalMonths: 0, days: 29 });
    expect(contractRemaining("2027-01-31", "2026-01-01", "2027-02-28")).toMatchObject({ totalMonths: 0, days: 28 });
  });
  it.each([
    ["2027-08-31", "2027-02-28", "2027-02-27"],
    ["2028-08-31", "2028-02-29", "2028-02-28"],
    ["2027-03-31", "2026-09-30", "2026-09-29"],
    ["2028-07-30", "2028-01-30", "2028-01-29"]
  ])("alinha alerta, texto e pré-contrato ao limiar de %s", (endsOn, threshold, before) => {
    expect(contractSixMonthThreshold(endsOn)).toBe(threshold);
    const at = contractRemaining(threshold, "2026-01-01", endsOn);
    expect(at).toMatchObject({ totalMonths: 6, days: 0, withinSixMonths: true, text: "6 meses restantes" });
    expect(precontractTemporalEligibility(24, at)).toBe(true);
    expect(precontractTemporalEligibility(23, at)).toBe(false);
    const prior = contractRemaining(before, "2026-01-01", endsOn);
    expect(prior).toMatchObject({ totalMonths: 6, days: 1, withinSixMonths: false });
    expect(precontractTemporalEligibility(24, prior)).toBe(false);
  });
  it("distingue desconhecido e pré-contrato por idade", () => {
    const near = contractRemaining("2028-01-01", "2026-07-01", end);
    expect(near.withinSixMonths).toBe(true);
    expect(precontractTemporalEligibility(23, near)).toBe(false);
    expect(precontractTemporalEligibility(24, near)).toBe(true);
    expect(precontractTemporalEligibility(30, contractRemaining("2027-11-01", "2026-07-01", end))).toBe(false);
    expect(contractRemaining("2027-01-01", null, null).text).toBe("Prazo não informado");
  });
  it("mantém vigência e pré-contrato desconhecidos se o início não tem evidência", () => {
    const remaining = contractRemaining("2027-01-01", null, "2027-06-01");
    expect(remaining).toMatchObject({ state: "unknown", startsOn: null, endsOn: "2027-06-01",
      totalMonths: null, withinSixMonths: false, text: "Prazo não informado" });
    expect(precontractTemporalEligibility(25, remaining)).toBe(false);
    expect(contractRemaining("2027-01-01", "2027-06-01", "2027-06-01").state).toBe("unknown");
  });
  it("não ativa vínculo futuro antes do início, mesmo após o limiar civil", () => {
    const startsOn = "2027-07-01", endsOn = "2027-08-01";
    const before = contractRemaining("2027-03-01", startsOn, endsOn);
    expect(before).toMatchObject({ state: "future", startsOn, endsOn, years: null, totalMonths: null,
      withinSixMonths: false, text: "Vínculo ainda não iniciado" });
    expect(precontractTemporalEligibility(26, before)).toBe(false);
    const first = contractRemaining(startsOn, startsOn, endsOn);
    expect(first).toMatchObject({ state: "active", withinSixMonths: true });
    expect(precontractTemporalEligibility(26, first)).toBe(true);
    expect(contractRemaining(endsOn, startsOn, endsOn)).toMatchObject({ state: "expired", withinSixMonths: false });
  });
});

describe("próximo vencimento salarial", () => {
  const term = { termId: "staff-1", kind: "staff" as const, subjectId: "staff-1", subjectName: "Staff",
    clubId: "club-1", startsOn: "2029-03-15", endsOn: "2030-03-15", monthlySalaryCents: "10000" };
  it("encontra início futuro sem horizonte fixo e usa pró-rata civil", () => {
    expect(nextSalaryDue(term, "2027-01-01")).toBe("2029-03-31");
    expect(nextSalaryDue(term, "2029-03-31")).toBe("2029-04-30");
  });
  it("mantém vencimento no fim do mês após termo terminar no dia 15", () => {
    const ended = { ...term, startsOn: "2027-01-01", endsOn: "2027-01-15" };
    expect(nextSalaryDue(ended, "2027-01-20")).toBe("2027-01-31");
    expect(nextSalaryDue(ended, "2027-01-31")).toBeNull();
    expect(nextSalaryDue(ended, "2027-02-01")).toBeNull();
  });
});

describe("agenda de contrato futuro", () => {
  it("não agenda nem mostra alerta para termo com início desconhecido", async () => {
    const worldTime = {
      readSave: async () => ({ lifecycle_state: "ready", world_date: "2027-01-01", revision: "1", club_id: "club" }),
      readNextMatch: async () => null, readNextDueDate: async () => null, readRevenueProjection: async () => null,
      readSalaryTerms: async () => [],
      readRosterContracts: async () => [{ occurrenceId: "player", monthlySalaryCents: "0",
        startsOn: null, endsOn: "2027-06-01" }],
      readLatestJob: async () => null, readActiveAlerts: async () => [{ occurrenceId: "player", name: "Player",
        termKey: "legacy", thresholdDate: "2026-12-01", endsOn: "2027-06-01" }]
    };
    const unit = { execute: async (operation: (transaction: { worldTime: typeof worldTime }) => Promise<unknown>) =>
      operation({ worldTime }) };
    const advance = new WorldAdvance({} as never, unit as never, {} as never, {} as never, {} as never, {} as never);
    const state = await advance.state({ accountId: "account", saveId: "save" });
    expect(state.nextCommitment).toBeNull();
    expect(state.contractAlerts).toEqual([]);
  });
  it("oferece o primeiro dia vigente quando o limiar civil passou e nao ha outro compromisso", async () => {
    const worldTime = {
      readSave: async () => ({ lifecycle_state: "ready", world_date: "2027-03-01", revision: "1", club_id: "club" }),
      readNextMatch: async () => null,
      readNextDueDate: async () => null,
      readRevenueProjection: async () => null,
      readSalaryTerms: async () => [],
      readRosterContracts: async () => [{ occurrenceId: "player", monthlySalaryCents: "0",
        startsOn: "2027-07-01", endsOn: "2027-08-01" }],
      readLatestJob: async () => null,
      readActiveAlerts: async () => [{ occurrenceId: "player", name: "Player", termKey: "premature",
        thresholdDate: "2027-02-01", endsOn: "2027-08-01" }]
    };
    const unit = { execute: async (operation: (transaction: { worldTime: typeof worldTime }) => Promise<unknown>) =>
      operation({ worldTime }) };
    const advance = new WorldAdvance({} as never, unit as never, {} as never, {} as never, {} as never, {} as never);
    const state = await advance.state({ accountId: "account", saveId: "save" });
    expect(state.nextCommitment).toEqual({ date: "2027-07-01", kind: "contract" });
    expect(state.contractAlerts).toEqual([]);
  });
  it("oferece um checkpoint inicial dentro da janela e para apÃ³s alerta do mesmo termo", async () => {
    let active: Array<{ occurrence_id: string; term_key: string; threshold_date: string; ends_on: string }> = [];
    const worldTime = {
      readSave: async () => ({ lifecycle_state: "ready", world_date: "2027-01-01", revision: "1", club_id: "club" }),
      readNextMatch: async () => null, readNextDueDate: async () => null, readRevenueProjection: async () => null,
      readSalaryTerms: async () => [],
      readRosterContracts: async () => [{ occurrenceId: "player", monthlySalaryCents: "0",
        startsOn: "2027-01-01", endsOn: "2027-04-01" }],
      readStoredAlerts: async () => active,
      readLatestJob: async () => null, readActiveAlerts: async () => []
    };
    const unit = { execute: async (operation: (transaction: { worldTime: typeof worldTime }) => Promise<unknown>) =>
      operation({ worldTime }) };
    const advance = new WorldAdvance({} as never, unit as never, {} as never,
      { hash: () => "term" } as never, {} as never, {} as never);
    const context = { accountId: "account", saveId: "save" };
    expect((await advance.state(context)).nextCommitment).toEqual({ date: "2027-01-01", kind: "contract" });
    active = [{ occurrence_id: "player", term_key: "term", threshold_date: "2027-01-01", ends_on: "2027-04-01" }];
    expect((await advance.state(context)).nextCommitment).toBeNull();
  });
});

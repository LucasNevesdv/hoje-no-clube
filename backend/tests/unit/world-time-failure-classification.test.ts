import { describe, expect, it } from "vitest";
import { isDiagnosticWorldAdvanceFailure } from "../../src/modules/world-time/application/failure-classification.js";
import { WorldAdvance } from "../../src/modules/world-time/application/world-advance.js";
import { FinanceObligationOriginConflictError } from "../../src/modules/finance/domain/obligations.js";

describe("classificacao finita de falhas do relogio", () => {
  it.each([
    "FINANCE_RECURRING_CAREER_ORIGIN_MISSING",
    "FINANCE_RECURRING_WORLD_SEED_MISSING",
    "FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE",
    "FINANCE_RECURRING_INITIAL_CONTRACT_MISSING",
    "FINANCE_RECURRING_CONTRACT_DATES_MISSING",
    "FINANCE_RECURRING_PLAYER_TERM_OCCURRENCE_INVALID",
    "FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID",
    "FINANCE_OBLIGATION_ORIGIN_CONFLICT",
    "FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID:fixture-player"
  ])("para em diagnostic para integridade permanente %s", reason => {
    expect(isDiagnosticWorldAdvanceFailure(`FINANCE_RECURRING_BLOCKED:${reason}`)).toBe(true);
  });

  it.each([
    "FINANCE_RECURRING_BLOCKED:timeout exceeded when trying to connect",
    "FINANCE_RECURRING_BLOCKED:FINANCE_EFFECTIVE_DATE_NOT_AUTHORIZED",
    "FINANCE_RECURRING_BLOCKED:FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE:timeout",
    "FINANCE_RECURRING_BLOCKED:40001 could not serialize access",
    "WORLD_ADVANCE_STEP_FAILED"
  ])("preserva retry para falha transiente ou nao enumerada %s", code => {
    expect(isDiagnosticWorldAdvanceFailure(code)).toBe(false);
  });

  it("mantem divergencia de cursor como diagnostico", () => {
    expect(isDiagnosticWorldAdvanceFailure("WORLD_DATE_DIVERGED")).toBe(true);
    expect(isDiagnosticWorldAdvanceFailure("FINANCE_OBLIGATION_ORIGIN_CONFLICT")).toBe(true);
  });

  it("classifica conflito de origem no dia atomico como diagnostico duravel", async () => {
    const failures: Array<{status:string;code:string}> = [];
    const job = { id:"job", account_id:"account", save_id:"save", origin_date:"2027-01-01",
      target_date:"2027-01-02", cursor_date:"2027-01-01", processing_date:null,
      status:"running", stop_match_id:null, failure_code:null, steps:0 };
    const advance = new WorldAdvance({ claim:async()=>job,
      fail:async (_id:string,_owner:string,status:string,code:string)=>{ failures.push({status,code}); } } as never,
      { execute:async()=>{ throw new FinanceObligationOriginConflictError(); } } as never,
      { next:()=>"owner" } as never, {} as never,
      { runStep:async()=>({claimed:false}) }, { runStep:async()=>({claimed:false}) },
      { process:async()=>{ throw new Error("unreachable"); } });
    await expect(advance.runStep("save")).rejects.toBeInstanceOf(FinanceObligationOriginConflictError);
    expect(failures).toEqual([{status:"diagnostic",code:"FINANCE_OBLIGATION_ORIGIN_CONFLICT"}]);
  });

  it.each([
    ["FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE", "diagnostic"],
    ["FINANCE_OBLIGATION_ORIGIN_CONFLICT", "diagnostic"],
    ["timeout exceeded when trying to connect", "recoverable"]
  ])("aplica %s ao status duravel %s sem confirmar data", async (reason, expectedStatus) => {
    const failures: Array<{ status: string; code: string }> = [];
    const job = { id: "job", account_id: "account", save_id: "save", origin_date: "2027-01-01",
      target_date: "2027-01-31", cursor_date: "2027-01-30", processing_date: "2027-01-31",
      status: "running", stop_match_id: null, failure_code: null, steps: 29 };
    const jobs = { claim: async () => job, fail: async (_id: string, _owner: string, status: string, code: string) => {
      failures.push({ status, code });
    } };
    const recurring = { runStep: async () => ({ claimed: false, blocked: [{ saveId: "save", reason }] }) };
    const due = { runStep: async () => ({ claimed: false }) };
    const advance = new WorldAdvance(jobs as never, {} as never, { next: () => "owner" } as never,
      {} as never, recurring, due);
    await expect(advance.runStep("save")).rejects.toThrow(`FINANCE_RECURRING_BLOCKED:${reason}`);
    expect(failures).toEqual([{ status: expectedStatus, code: `FINANCE_RECURRING_BLOCKED:${reason}` }]);
    expect(job.cursor_date).toBe("2027-01-30");
    expect(job.processing_date).toBe("2027-01-31");
  });
});

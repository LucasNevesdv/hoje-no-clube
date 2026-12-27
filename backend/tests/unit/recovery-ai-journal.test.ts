import { describe, expect, it } from "vitest";
import { diagnoseSnapshot, type RecoverySnapshot, type SnapshotRow } from "../../src/modules/save-context/domain/recovery-snapshot.js";

const posting = {
  account_id:"account",save_id:"save",club_id:"club",competence:"2027-01-01",
  due_date:"2027-01-31",posted_game_date:"2027-02-02",event_id:"event",
  tv_cents:"100",sponsor_cents:"0",player_salary_cents:"0",staff_salary_cents:"0",
  paid_player_salary_cents:"0",paid_staff_salary_cents:"0",cash_delta_cents:"100",
  journal_version:1
};
const leg = (entryNumber:SnapshotRow[string], accountCode:string, amountCents:string) => ({
  account_id:"account",save_id:"save",club_id:"club",competence:"2027-01-01",
  due_date:"2027-01-31",source_kind:"due",payment_date:"2027-02-02",
  category:"direitos_tv",event_id:"event",entry_number:entryNumber,
  account_code:accountCode,amount_cents:amountCents
});
function snapshot(entries:SnapshotRow[], fact:SnapshotRow = posting,
  includeJournal = true):RecoverySnapshot {
  return { database:"test",formatVersion:2,sourceFormatVersion:2,transformations:[],
    save:{account_id:"account",id:"save",lifecycle_state:"ready",manager_name:"QA",
      world_date:"2027-02-02",catalog_version_sha256:"fixture",club_id:"club",revision:"1"},
    tables:{save_finance_ai_daily_postings:[fact],event_outbox:[{event_id:"event"}],
      ...(includeJournal?{save_finance_ai_journal_entries:entries}:{})} };
}
const oldPosting=():SnapshotRow=>{
  const copy:SnapshotRow={...posting};
  delete copy.journal_version;
  return copy;
};

describe("recovery copy of AI aggregate journal",()=>{
  it("accepts exactly two persisted matching legs for a catch-up payment",()=>{
    const issues=diagnoseSnapshot(snapshot([leg(1,"cash","100"),
      leg(2,"operational_revenue","-100")]));
    expect(issues.filter(issue=>issue.startsWith("FINANCE_AI_JOURNAL"))).toEqual([]);
  });
  it("rejects missing, malformed or coerced legs and a missing version in a new copy",()=>{
    expect(diagnoseSnapshot(snapshot([leg(1,"cash","100")]))).toContain("FINANCE_AI_JOURNAL_PAIR_MISSING");
    expect(diagnoseSnapshot(snapshot([leg(1,"cash","100"),leg(2,"operational_revenue","-99")])))
      .toContain("FINANCE_AI_JOURNAL_ENTRY_INVALID");
    expect(diagnoseSnapshot(snapshot([leg("1","cash","100"),leg(2,"operational_revenue","-100")])))
      .toContain("FINANCE_AI_JOURNAL_ENTRY_INVALID");
    expect(diagnoseSnapshot(snapshot([], oldPosting())))
      .toContain("FINANCE_AI_JOURNAL_VERSION_INVALID");
  });
  it("keeps copies taken before the journal migration readable",()=>{
    const issues=diagnoseSnapshot(snapshot([],oldPosting(),false));
    expect(issues.filter(issue=>issue.startsWith("FINANCE_AI_JOURNAL"))).toEqual([]);
  });
});

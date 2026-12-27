import { describe, expect, it } from "vitest";
import { diagnoseSnapshot, loadSaveSnapshot, upgradeRecoveryCopy, type RecoverySnapshot, type SnapshotRow } from "../../src/modules/save-context/domain/recovery-snapshot.js";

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

function manualPaymentCopy(version: 0 | 1) {
  const owner = {account_id:"account",save_id:"save"};
  const amount = "9007199254740993";
  const fact = {...posting, source_sha256:"fixture", tv_count:1, sponsor_count:0,
    player_salary_count:0, staff_salary_count:1, staff_salary_cents:"9007199254740994", journal_version:version};
  const snapshotCopy = snapshot(version === 1 ? [leg(1,"cash","100"),leg(2,"operational_revenue","-100")] : [],fact);
  const {tables,save} = snapshotCopy;
  const date = "2027-02-04";
  const category = "salario_funcionarios";
  save.world_date = date;
  save.revision = "3";
  const payload = {clubId:"club",category,dueDate:fact.due_date,amountCents:amount,transactionId:"payment"};
  const receipt = {clubId:"club",category,revision:"3",paid:[{eventId:"manual",transactionId:"payment",amountCents:amount}]};
  tables.save_worlds = [{...owner, status:"ready",world_date:date,source_sha256:"fixture",selected_club_id:"club"}];
  tables.catalog_import_versions = [{source_sha256:"fixture"}];
  tables.catalog_countries = [{source_sha256:"fixture",id:"country"}];
  tables.catalog_divisions = [{source_sha256:"fixture",id:"division"}];
  tables.catalog_clubs = [{source_sha256:"fixture",id:"club",country_id:"country",division_id:"division"}];
  tables.save_world_clubs = [{...owner,club_id:"club",balance_cents:amount}];
  tables.save_finance_openings = [{...owner,club_id:"club",source_sha256:"fixture",
    opening_source:"snapshot_v1",opening_balance_cents:amount}];
  tables.command_receipts = [
    {...owner,command_id:"batch"}, {...owner,command_id:"d02",command_type:"finance.obligations-pay-category",result:receipt}
  ];
  tables.events = [
    {...owner,command_id:"batch",aggregate_revision:"1",event_type:"finance.ai-monthly-posted",event_id:"event",effective_game_date:fact.posted_game_date},
    {...owner,command_id:"batch",aggregate_revision:"2",event_type:"finance.ai-late-settled",event_id:"late",effective_game_date:"2027-02-03"},
    {...owner,command_id:"d02",aggregate_revision:"3",event_type:"finance.ai-summary-settled",event_id:"manual",effective_game_date:date,payload}
  ];
  tables.event_outbox = tables.events.map(event => ({...owner,event_id:event.event_id!}));
  tables.save_finance_ai_late_settlements = [{...owner,club_id:"club",competence:fact.competence,due_date:fact.due_date,
    payment_date:"2027-02-03",category,amount_cents:"1",event_id:"late",journal_version:version}];
  if (version === 1) for (const [number,code,cents] of [[1,"cash","-1"],[2,"operational_expense","1"]] as const)
    tables.save_finance_ai_journal_entries!.push({...leg(number,code,cents),source_kind:"late",payment_date:"2027-02-03",category,event_id:"late"});
  tables.save_finance_transactions = [{...owner,source_sha256:"fixture",transaction_id:"payment",transaction_type:"obligation_payment",
    source_type:"finance.ai-summary-settlement",source_id:JSON.stringify(["club",fact.competence,fact.due_date,category]),
    source_fingerprint:"a".repeat(64),currency:"BRL",game_date:date,amount_cents:amount,original_transaction_id:null,
    command_id:"d02",event_id:"manual"}];
  tables.save_finance_entries = [
    {entry_number:1,account_code:"cash",amount_cents:`-${amount}`},
    {entry_number:2,account_code:"operational_expense",amount_cents:amount}
  ].map(entry => ({...owner,...entry,source_sha256:"fixture",club_id:"club",transaction_id:"payment",counterparty_club_id:null}));
  return {snapshotCopy,tables,payload,receipt};
}

describe("recovery of a manual D02 settlement on compact payroll", () => {
  it.each([0,1] as const)("accepts the full remaining cents with journal version %i",version => {
    expect(diagnoseSnapshot(manualPaymentCopy(version).snapshotCopy)).toEqual([]);
  });

  it("rejects a wrong origin, category, amount, receipt, event or account", () => {
    const invalidChanges: Array<(copy:ReturnType<typeof manualPaymentCopy>) => void> = [
      ({tables}) => { tables.save_finance_transactions![0]!.source_id = '["other","2027-01-01","2027-01-31","salario_funcionarios"]'; },
      ({payload}) => { payload.category = "salario_jogadores"; },
      ({tables}) => { tables.save_finance_ai_daily_postings![0]!.staff_salary_cents = "9007199254740995"; },
      ({tables}) => { tables.save_finance_transactions![0]!.transaction_type = "obligation_receipt"; },
      ({receipt}) => { receipt.paid[0]!.eventId = "late"; },
      ({tables}) => { tables.command_receipts![1]!.command_type = "finance.obligations-process-due"; },
      ({tables}) => { tables.events![2]!.event_type = "finance.obligation-settled"; },
      ({tables}) => { tables.event_outbox!.pop(); }
    ];
    for (const change of invalidChanges) {
      const copy = manualPaymentCopy(1);
      change(copy);
      expect(diagnoseSnapshot(copy.snapshotCopy)).toContain("FINANCE_TRANSACTION_INVALID");
    }
    const {tables,snapshotCopy} = manualPaymentCopy(1);
    tables.save_finance_transactions![0]!.account_id = "other";
    expect(diagnoseSnapshot(snapshotCopy)).toContain("CROSS_SAVE_REFERENCE:save_finance_transactions");
    tables.save_finance_transactions = [];
    expect(diagnoseSnapshot(snapshotCopy)).toContain("FINANCE_EVENT_ORPHANED");
  });

  it("rejects a missing, misdirected or incorrectly classified leg", () => {
    const {tables,snapshotCopy} = manualPaymentCopy(0);
    const expense = tables.save_finance_entries!.pop()!;
    expect(diagnoseSnapshot(snapshotCopy)).toContain("FINANCE_AI_SUMMARY_POSTINGS_INVALID");
    tables.save_finance_entries!.push({...expense,account_code:"operational_revenue"});
    expect(diagnoseSnapshot(snapshotCopy)).toContain("FINANCE_AI_SUMMARY_POSTINGS_INVALID");
    tables.save_finance_entries![1] = {...expense,club_id:"other"};
    expect(diagnoseSnapshot(snapshotCopy)).toContain("FINANCE_AI_SUMMARY_POSTINGS_INVALID");
  });
});

function sourceJournalCopy() {
  const {snapshotCopy, tables} = manualPaymentCopy(0);
  const daily = tables.save_finance_ai_daily_postings![0]!;
  const late = tables.save_finance_ai_late_settlements![0]!;
  Object.assign(daily, {journal_version:2, tv_cents:"9007199254740995", sponsor_cents:"19", sponsor_count:1,
    player_salary_cents:"3", player_salary_count:1, paid_player_salary_cents:"3", paid_staff_salary_cents:"5",
    staff_salary_cents:"18014398509481995", cash_delta_cents:"9007199254741006"});
  Object.assign(late, {journal_version:2, amount_cents:"9007199254740997"});
  return {snapshotCopy, daily, late};
}

describe("recovery of the source-based v2 AI journal", () => {
  it("reloads current physical amounts and verifies full, partial and missing payments in exact cents", () => {
    const {snapshotCopy, daily} = sourceJournalCopy();
    daily.player_paid_override_cents = null;
    daily.staff_paid_override_cents = daily.paid_staff_salary_cents!;
    for (const field of ["paid_player_salary_cents","paid_staff_salary_cents","cash_delta_cents"])
      delete daily[field];
    const load = () => loadSaveSnapshot(JSON.parse(JSON.stringify(upgradeRecoveryCopy(snapshotCopy))));
    expect(load().tables.save_finance_ai_daily_postings).toEqual([daily]);
    daily.cash_delta_cents = "0";
    expect(load).toThrow("FINANCE_AI_DAILY_POSTING_INVALID");
    delete daily.cash_delta_cents;
    daily.player_paid_override_cents = daily.player_salary_cents!;
    expect(load).toThrow("FINANCE_AI_DAILY_POSTING_INVALID");
    delete daily.player_paid_override_cents;
    expect(load).toThrow("FINANCE_AI_DAILY_POSTING_INVALID");
  });

  it("copies and reloads only exact source cents for all four due categories and late payroll", () => {
    const {snapshotCopy, daily, late} = sourceJournalCopy();
    const saved = JSON.stringify(upgradeRecoveryCopy(snapshotCopy));
    const loaded = loadSaveSnapshot(JSON.parse(saved));
    expect(loaded.tables.save_finance_ai_daily_postings).toEqual([daily]);
    expect(loaded.tables.save_finance_ai_late_settlements).toEqual([late]);
    expect(loaded.tables.save_finance_ai_journal_entries).toEqual([]);
    expect(loaded.tables).not.toHaveProperty("save_finance_ai_effective_journal");
    expect(saved).not.toContain("journal_cents");
  });

  it("checks each source amount, exact cash delta and outstanding salary before loading", () => {
    const corrupt: Array<(copy: ReturnType<typeof sourceJournalCopy>) => void> = [
      ({daily}) => { daily.tv_cents = Number(daily.tv_cents); },
      ({daily}) => { delete daily.sponsor_cents; },
      ({daily}) => { daily.paid_player_salary_cents = "-3"; },
      ({daily}) => { daily.paid_staff_salary_cents = "6"; },
      ({daily}) => { daily.cash_delta_cents = "9007199254741007"; },
      ({late}) => { late.amount_cents = Number(late.amount_cents); },
      ({late}) => { late.amount_cents = "18014398509481995"; },
      ({late}) => { late.category = "patrocinio"; }
    ];
    for (const change of corrupt) {
      const copy = sourceJournalCopy();
      change(copy);
      expect(() => loadSaveSnapshot(copy.snapshotCopy)).toThrow(/FINANCE_AI/);
    }
  });

  it("preserves v1 physical pairs alongside v2 source facts and refuses additional legs for v2", () => {
    const {snapshotCopy, tables} = manualPaymentCopy(1);
    const journal = tables.save_finance_ai_journal_entries!;
    const lateLegs = journal.splice(2);
    tables.save_finance_ai_late_settlements![0]!.journal_version = 2;
    expect(loadSaveSnapshot(JSON.parse(JSON.stringify(upgradeRecoveryCopy(snapshotCopy)))).tables
      .save_finance_ai_journal_entries).toEqual(journal);
    journal.push(...lateLegs);
    expect(() => loadSaveSnapshot(snapshotCopy)).toThrow("FINANCE_AI_JOURNAL_ENTRY_INVALID");
    journal.splice(2);
    tables.save_finance_ai_daily_postings![0]!.journal_version = 2;
    expect(() => loadSaveSnapshot(snapshotCopy)).toThrow("FINANCE_AI_JOURNAL_ENTRY_INVALID");
  });

  it("rejects an additional positional journal or copied view rows for a v2 fact", () => {
    const {snapshotCopy, daily, late} = sourceJournalCopy();
    for (const fact of [daily, late]) {
      fact.journal_cents = ["-9007199254740997","9007199254740997"];
      expect(() => loadSaveSnapshot(snapshotCopy)).toThrow("FINANCE_AI_JOURNAL_ENTRY_INVALID");
      delete fact.journal_cents;
    }
    snapshotCopy.tables.save_finance_ai_effective_journal = [leg(1,"cash","100")];
    expect(() => loadSaveSnapshot(snapshotCopy)).toThrow("FINANCE_AI_JOURNAL_ENTRY_INVALID");
  });
});

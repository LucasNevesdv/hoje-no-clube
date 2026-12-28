import {expect,it} from "vitest";
import {loadRecurringContracts} from "../../src/modules/finance/infrastructure/postgres/postgres-recurring-contracts.js";
import {generateRecurringInputs} from "../../src/modules/finance/application/recurring-inputs.js";
import type {FinanceCareer} from "../../src/modules/finance/application/ports.js";
import {assignChosenClubContracts} from "../../src/modules/world-initialization/domain/initial-contracts.js";
const context={accountId:"account",saveId:"save"},clubA={id:"A",name:"A",financial_data:{}},clubB={id:"B",name:"B",financial_data:{}};
const origin={date:"2027-01-01",source:"initialization_event" as const,referenceId:"event"};
const hasher={hash:(value:unknown)=>JSON.stringify(value)};
it('returns schedule contracts without querying salary state when due is not eligible', async () => {
  const calls: string[] = [];
  const tx = { query: async <Row extends Record<string, unknown>>(sql: string): Promise<{rows:Row[]}> => {
    calls.push(sql);
    throw new Error('Salary state must not be queried before due');
  } };
  const career = { worldDate:'2027-01-01' } as FinanceCareer;
  const result = await loadRecurringContracts(tx, context, career, origin,
    [clubA,clubB], '2027-01', '2027-01', false);
  expect(result).toEqual({ origin:'2027-01-01', clubs:[clubA,clubB], terms:[] });
  expect(calls).toEqual([]);
});
function fixture(model:1|2,scenario:"future"|"transferred"|"zero",options:{salary?:string;years?:number;futureCut?:boolean;termStart?:string}={}){
 const future=scenario==="future",zero=scenario==="zero",current=future||zero?"A":"B",start=options.termStart??(future?"2027-07-01":"2027-01-16");
 const career:FinanceCareer={accountId:context.accountId,saveId:context.saveId,catalogVersion:"pinned",worldBaseVersion:1,worldModel:model,
  worldDate:"2027-01-20",selectedClubId:"A",revision:1n,state:"ready"};
 const term={term_id:"dated-B",kind:"player",subject_id:"athlete",subject_name:"Athlete",club_id:"B",starts_on:start,ends_on:"2028-01-01",monthly_salary_cents:"620000",cut_dates:[]};
 const calls:string[]=[];
 const tx={async query<Row extends Record<string,unknown>>(sql:string,values?:readonly unknown[]):Promise<{rows:Row[]}>{
  calls.push(sql);let rows:Record<string,unknown>[]=[];
  if(sql.includes("encode(random_seed"))rows=[{seed:"1234567890abcdef"}];
  else if(sql.includes("AS catalog_occurrence_id"))rows=zero?[]:[{...term,catalog_occurrence_id:"athlete",base_occurrence_id:"athlete",snapshot_occurrence_id:"athlete",original_club_id:"A",current_club_id:current,
   override_state:model===2&&!future?"active":null,override_club_id:model===2&&!future?"B":null,snapshot_contract_club_id:model===1?current:null}];
  else if(sql.includes("array_agg(DISTINCT club_id)")){
   const date=String(values?.[3]);
   rows=zero?[]:[{subject_id:"athlete",effective_on:start,has_effective_cut:!!options.futureCut&&start<=date,
    current_term_club_ids:!options.futureCut&&start<=date&&date<term.ends_on?["B"]:[]}];
  }
  else if(sql.includes("FROM save_finance_salary_terms t WHERE"))rows=!zero&&!options.futureCut&&(values?.[2] as string[]).includes("B")?[term]:[];
  else if(sql.includes("current_club_id")){
   const clubs=values?.[model===1?3:4] as string[];
   if(clubs.includes("A")||clubs.includes(current))rows=[{occurrence_id:"athlete",club_id:"A",current_club_id:current,name:"Athlete",contract_data:{},
    club_override_present:model===2&&current!=="A",years_remaining:options.years??2,monthly_salary_cents:model===1?(options.salary??(zero?"0":current==="B"?"620000":"310000")):null,
    assignment_kind:"chosen-club-even-split",initial_salary:"3100",override_state:model===2&&current!=="A"?"active":null,contract_override_club_id:model===1?current:current!=="A"?current:null}];
  }else if(sql.includes("ORDER BY occurrence_id")||sql.includes("ORDER BY sp.occurrence_id"))rows=[{occurrence_id:"athlete"}];
  else throw new Error("Unrecognized query "+sql);
  return {rows:rows as Row[]};
 }};
 return {career,tx,calls};
}
it.each([1,2] as const)("projects a structured future term without requiring its club to be current, model %s",async model=>{
 const f=fixture(model,"future");
 const a=await loadRecurringContracts(f.tx,context,f.career,origin,[clubA],"2027-01","2027-12");
 const b=await loadRecurringContracts(f.tx,context,f.career,origin,[clubB],"2027-01","2027-12");
 expect(generateRecurringInputs(a,"2027-01","due",hasher).map(row=>row.amountCents)).toEqual(["310000"]);
 expect(generateRecurringInputs(a,"2027-07","due",hasher)).toEqual([]);
 expect(generateRecurringInputs(b,"2027-01","due",hasher)).toEqual([]);
 expect(generateRecurringInputs(b,"2027-07","due",hasher).map(row=>row.amountCents)).toEqual(["620000"]);
 // If July arrives while the stored current club still says A, integrity must still reject it.
 await expect(loadRecurringContracts(f.tx,context,{...f.career,worldDate:"2027-07-20"},origin,[clubB],"2027-01","2027-12")).rejects.toThrow("FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID");
});
it("keeps immutable snapshot responsibility in original A and dated responsibility in current B",async()=>{
 const f=fixture(1,"transferred");
 const a=await loadRecurringContracts(f.tx,context,f.career,origin,[clubA],"2027-01","2027-12");
 const b=await loadRecurringContracts(f.tx,context,f.career,origin,[clubB],"2027-01","2027-12");
 expect(generateRecurringInputs(a,"2027-01","due",hasher).map(row=>row.amountCents)).toEqual(["150000"]);
 expect(generateRecurringInputs(b,"2027-01","due",hasher).map(row=>row.amountCents)).toEqual(["320000"]);
 expect(f.calls.find(sql=>sql.includes("AS initial_salary"))).toContain("sp.base_state ? 'financialData'");
 expect(f.calls.find(sql=>sql.includes("AS initial_salary"))).toContain("sp.base_state ? 'contractData'");
});
it("preserves a real legacy zero salary while the stored contract is still initial",async()=>{
 const f=fixture(1,"zero");const a=await loadRecurringContracts(f.tx,context,f.career,origin,[clubA],"2027-01","2027-12");
 expect(a.terms[0]?.monthlySalaryCents).toBe("0");expect(generateRecurringInputs(a,"2027-01","due",hasher)).toEqual([]);
});
it.each([false,true])("preserves a stored zero salary before a future term/cut (cut=%s)",async futureCut=>{
 const f=fixture(1,"future",{salary:"0",futureCut});
 const a=await loadRecurringContracts(f.tx,context,f.career,origin,[clubA],"2027-01","2027-12");
 expect(a.terms[0]?.monthlySalaryCents).toBe("0");
 expect(a.terms[0]?.endsOn).toBe("2027-07-01");
 expect(generateRecurringInputs(a,"2027-01","due",hasher)).toEqual([]);
 expect(generateRecurringInputs(a,"2027-06","due",hasher)).toEqual([]);
 expect(generateRecurringInputs(a,"2027-07","due",hasher)).toEqual([]);
});
it("preserves the persisted initial duration even when another future term is already signed",async()=>{
 const redrawn=assignChosenClubContracts("1234567890abcdef","A",["athlete"])[0]!.yearsRemaining;
 const storedYears=redrawn===1?2:1;
 const f=fixture(1,"future",{years:storedYears,termStart:"2029-07-01"});
 const a=await loadRecurringContracts(f.tx,context,f.career,origin,[clubA],"2027-01","2029-12");
 expect(a.terms[0]?.endsOn).toBe(`${2027+storedYears}-01-01`);
 expect(generateRecurringInputs(a,"2027-12","due",hasher).map(row=>row.amountCents)).toEqual(["310000"]);
 expect(generateRecurringInputs(a,`${2027+storedYears}-01`,"due",hasher)).toEqual([]);
});
it.each([false,true])("preserves exact stored cents before a future term/cut (cut=%s)",async futureCut=>{
 const f=fixture(1,"future",{salary:"123457",futureCut});
 const a=await loadRecurringContracts(f.tx,context,f.career,origin,[clubA],"2027-01","2027-12");
 expect(generateRecurringInputs(a,"2027-01","due",hasher).map(row=>row.amountCents)).toEqual(["123457"]);
 expect(generateRecurringInputs(a,"2027-06","due",hasher).map(row=>row.amountCents)).toEqual(["123457"]);
});

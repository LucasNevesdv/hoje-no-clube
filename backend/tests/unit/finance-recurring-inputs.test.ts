import {createHash} from "node:crypto";
import {expect,it} from "vitest";
import {generateRecurringInputs,unmaterializedRecurringInputs,type RecurringContracts} from "../../src/modules/finance/application/recurring-inputs.js";
import {addCalendarMonths} from "../../src/modules/finance/domain/recurring-contracts.js";
const hasher={hash:(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex")};
const contracts:RecurringContracts={origin:"2027-01-01",clubs:[{id:"club",name:"Club",financial_data:{
 televisao:{pagamento:"mensal",valor_anual:30000000,valor_mensal:2500000},
 patrocinios_iniciais:[{categoria:"master",empresa:"Sponsor",duracao_anos:1,pagamento:"mensal",valor_anual:18000000,valor_mensal:1500000}]}}],
 terms:[{termId:"salary",kind:"staff",subjectId:"coach",subjectName:"Coach",clubId:"club",startsOn:"2027-01-01",endsOn:"2028-01-01",monthlySalaryCents:"300000000"}]};
function yearInputs(value:RecurringContracts,year:string){
 const rows=[];
 for(let cursor=year+"-01-01";cursor<=year+"-12-31";cursor=addCalendarMonths(cursor,1))
  for(const stage of ["schedule","due"] as const)rows.push(...generateRecurringInputs(value,cursor.slice(0,7),stage,hasher));
 return rows;
}
it("generates the 32 million oracle without materializing obligations",()=>{
 const before=JSON.stringify(contracts),rows=yearInputs(contracts,"2027");
 const sum=(direction:string)=>rows.filter(row=>row.direction===direction).reduce((a,b)=>a+BigInt(b.amountCents),0n);
 expect(rows).toHaveLength(36);expect(sum("receivable")).toBe(4800000000n);expect(sum("payable")).toBe(3600000000n);
 expect(2000000000n+sum("receivable")-sum("payable")).toBe(3200000000n);expect(JSON.stringify(contracts)).toBe(before);
 expect(yearInputs(contracts,"2028")).toEqual([]);
});
it("keeps July-origin contracts and annual sponsorship dates independent of civil year",()=>{
 const value=structuredClone(contracts);value.origin="2027-07-01";value.terms[0]!.startsOn=value.origin;value.terms[0]!.endsOn="2028-07-01";
 (value.clubs[0]!.financial_data.patrocinios_iniciais as {pagamento:string}[])[0]!.pagamento="anual";
 const rows=yearInputs(value,"2027");expect(rows.filter(row=>row.category==="direitos_tv")).toHaveLength(6);
 expect(rows.filter(row=>row.category==="patrocinio")).toHaveLength(0);expect(rows.filter(row=>row.sourceType==="salary.staff")).toHaveLength(6);
 const later=yearInputs(value,"2028");expect(later.filter(row=>row.category==="patrocinio")).toMatchObject([{dueDate:"2028-06-30",amountCents:"1800000000"}]);
});
it("keeps homonyms as distinct economic identities and cuts salary at the dated end",()=>{
 const value=structuredClone(contracts);value.terms=[{...value.terms[0]!,termId:"person-a",subjectId:"a",subjectName:"Same Name",kind:"player",endsOn:"2027-01-16",monthlySalaryCents:"3100"},
  {...value.terms[0]!,termId:"person-b",subjectId:"b",subjectName:"Same Name",kind:"player",startsOn:"2027-01-16",endsOn:"2027-02-01",monthlySalaryCents:"3100"}];
 const rows=generateRecurringInputs(value,"2027-01","due",hasher);
 expect(rows.map(row=>[row.beneficiaryId,row.amountCents])).toEqual([["a","1500"],["b","1600"]]);
 expect(new Set(rows.map(row=>row.sourceId)).size).toBe(2);expect(generateRecurringInputs(value,"2027-02","due",hasher)).toEqual([]);
 expect(generateRecurringInputs(value,"2027-01","due",hasher)).toEqual(rows);
});
it.each(["scheduled","overdue","settled"])("reuses an existing %s economic installment without rewriting its labels",state=>{
 const generated=generateRecurringInputs(contracts,"2027-01","due",hasher);
 const stored={sourceSha256:"pinned",input:{...generated[0]!,beneficiaryName:"Original label",counterpartyName:"Original counterparty"},state};
 const before=JSON.stringify(stored);
 expect(unmaterializedRecurringInputs(generated,[stored],"pinned")).toEqual([]);
 expect(JSON.stringify(stored)).toBe(before);
 expect(unmaterializedRecurringInputs([...generated,{...generated[0]!,sourceId:"another-installment"}],[stored],"pinned")).toHaveLength(1);
});
it.each([
 {amountCents:"1"},{dueDate:"2027-02-01"},{clubId:"another-club"},{direction:"receivable" as const},
 {counterpartyType:"organization" as const},{counterpartyId:"another-party"},{beneficiaryId:"another-person"},
 {category:"another-category"},{currency:"USD" as "BRL"},
])("rejects a persisted installment with conflicting economic semantics %j",change=>{
 const generated=generateRecurringInputs(contracts,"2027-01","due",hasher);
 expect(()=>unmaterializedRecurringInputs(generated,[{sourceSha256:"pinned",input:{...generated[0]!,...change}}],"pinned")).toThrow("origem econômica");
});
it("rejects a persisted installment from a different pinned catalog",()=>{
 const generated=generateRecurringInputs(contracts,"2027-01","due",hasher);
 expect(()=>unmaterializedRecurringInputs(generated,[{sourceSha256:"another",input:generated[0]!}],"pinned")).toThrow();
});

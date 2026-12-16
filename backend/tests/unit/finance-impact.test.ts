import {expect,it} from "vitest";
import {simulateFinanceImpact,type FinanceImpact} from "../../src/modules/finance/domain/impact.js";
import {salaryForCompetence} from "../../src/modules/finance/domain/recurring-contracts.js";
const common:FinanceImpact={immediateCents:"0",installments:[],monthlySalaryCents:"310000",salaryStartsOn:"2027-01-01",salaryEndsOn:"2028-01-01"};
it.each([
 ["2027-01-01","2028-01-01","2027-01-01","2027-01-31","-310000"],
 ["2027-01-16","2028-01-01","2027-01-16","2027-01-31","-160000"],
 ["2027-01-31","2028-01-01","2027-01-31","2027-01-31","-10000"],
 ["2027-01-01","2027-01-16","2027-01-01","2027-01-31","-150000"],
 ["2027-02-01","2027-03-01","2027-02-01","2027-02-28","-310000"],
 ["2028-02-01","2028-03-01","2028-02-01","2028-02-29","-310000"],
 ["2028-02-29","2028-03-01","2028-02-29","2028-02-29","-10690"],
 ["2027-02-01","2028-01-01","2027-01-01","2027-01-31","0"],
])("uses the worker responsibility interval %s to %s",(salaryStartsOn,salaryEndsOn,date,end,expected)=>{
 const input={...common,salaryStartsOn,salaryEndsOn};
 expect(simulateFinanceImpact(input,date,end)).toBe(expected);
 const real=salaryForCompetence({termId:"test",kind:"staff",subjectId:"test",subjectName:"test",clubId:"test",startsOn:salaryStartsOn,endsOn:salaryEndsOn,monthlySalaryCents:input.monthlySalaryCents},date.slice(0,7));
 expect(simulateFinanceImpact(input,date,end)).toBe((-BigInt(real?.amountCents??"0")).toString());
});
it("preserves dated installments and immediate costs independently of salary",()=>{
 const input={...common,monthlySalaryCents:"0",immediateCents:"-5000",installments:[{date:"2027-02-01",cents:"-10000"},{date:"2027-02-01",cents:"25"},{date:"2028-01-01",cents:"999"}]};
 expect(simulateFinanceImpact(input,"2027-01-01","2027-01-31")).toBe("-5000");
 expect(simulateFinanceImpact(input,"2027-01-01","2027-12-31")).toBe("-14975");
 expect(simulateFinanceImpact({...input,immediateCents:"20000"},"2027-01-01","2027-12-31")).toBe("10025");
});
it("rounds half cents up and partitions a partial month exactly like the worker",()=>{
 expect(simulateFinanceImpact({...common,monthlySalaryCents:"1",salaryStartsOn:"2027-02-15",salaryEndsOn:"2027-03-01"},"2027-02-15","2027-02-28")).toBe("-1");
 expect(simulateFinanceImpact({...common,monthlySalaryCents:"101"},"2027-01-01","2027-12-31")).toBe("-1212");
});
it.each([{immediateCents:"1.1"},{monthlySalaryCents:"-1"},{salaryEndsOn:"2027-01-01"},{salaryStartsOn:"2026-12-31"},{salaryEndsOn:"2027-02-30"},
 {installments:[{date:"2026-12-31",cents:"1"}]},{immediateCents:"9223372036854775808"}])("rejects malformed inputs without side effects %j",change=>{
 expect(()=>simulateFinanceImpact({...common,...change},"2027-01-01","2027-12-31")).toThrow();
});

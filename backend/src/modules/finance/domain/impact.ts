import { assertCalendarDate } from "./obligations.js";
import { FinanceInputError, POSTGRES_BIGINT_MAX } from "./ledger.js";
import { addCalendarMonths, salaryForCompetence } from "./recurring-contracts.js";
export interface FinanceImpact { immediateCents:string; installments:{date:string;cents:string}[];
  monthlySalaryCents:string;salaryStartsOn:string;salaryEndsOn:string }
function cents(value:string, signed:boolean):bigint {
  if(typeof value!=="string" || !(signed?/^-?(0|[1-9][0-9]*)$/:/^(0|[1-9][0-9]*)$/).test(value)) throw new FinanceInputError("Valor da simulação inválido.");
  const amount=BigInt(value);
  if(amount>POSTGRES_BIGINT_MAX || amount < -POSTGRES_BIGINT_MAX) throw new FinanceInputError("Valor da simulação excede o limite.");
  return amount;
}
/** Informational only. Exactly the worker's [start,end) responsibility and rounding. */
export function simulateFinanceImpact(input:FinanceImpact,gameDate:string,end:string):string {
  assertCalendarDate(gameDate);assertCalendarDate(end);assertCalendarDate(input.salaryStartsOn);assertCalendarDate(input.salaryEndsOn);
  if(input.salaryEndsOn<=input.salaryStartsOn || input.salaryStartsOn<gameDate || input.installments.length>100) throw new FinanceInputError("Revise as datas da simulação.");
  let total=cents(input.immediateCents,true);
  const salary=cents(input.monthlySalaryCents,false);
  for(const row of input.installments){assertCalendarDate(row.date);const amount=cents(row.cents,true);
    if(row.date<gameDate)throw new FinanceInputError("A parcela deve vencer a partir da data da carreira.");
    if(row.date<=end)total+=amount;
  }
  for(let cursor=gameDate.slice(0,7)+"-01";cursor<=end;cursor=addCalendarMonths(cursor,1)){
    const installment=salaryForCompetence({termId:"simulation",kind:"player",subjectId:"simulation",subjectName:"Simulação",clubId:"simulation",
      startsOn:input.salaryStartsOn,endsOn:input.salaryEndsOn,monthlySalaryCents:salary.toString()},cursor.slice(0,7));
    if(installment && installment.dueDate>=gameDate && installment.dueDate<=end)total-=BigInt(installment.amountCents);
  }
  return total.toString();
}

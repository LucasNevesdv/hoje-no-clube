export interface Impact { immediateCents:string; installments:{date:string;cents:string}[];
  monthlySalaryCents:string;salaryStartsOn:string;salaryEndsOn:string }
export function impactAt(impact:Impact,gameDate:string,end:string):bigint {
  let total=BigInt(impact.immediateCents);
  for(const row of impact.installments)if(row.date>=gameDate&&row.date<=end)total+=BigInt(row.cents);
  // Monthly payroll is stated explicitly as a full installment at each month end.
  let cursor=gameDate.slice(0,7)+'-01';
  while(cursor<=end){
    const date=new Date(cursor+'T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+1);date.setUTCDate(0);
    const due=date.toISOString().slice(0,10);
    if(due>=gameDate&&due<=end&&due>=impact.salaryStartsOn&&due<=impact.salaryEndsOn)total-=BigInt(impact.monthlySalaryCents);
    date.setUTCDate(date.getUTCDate()+1);cursor=date.toISOString().slice(0,10);
  }
  return total;
}
export function decimalCents(text:string):string {
  if(!/^\d{1,12}(?:[.,]\d{1,2})?$/.test(text))throw new Error('Informe um valor positivo com até duas casas decimais.');
  const [whole,fraction='']=text.replace(',','.').split('.');
  return (BigInt(whole!)*100n+BigInt(fraction.padEnd(2,'0'))).toString();
}

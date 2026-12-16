export interface Impact { immediateCents:string; installments:{date:string;cents:string}[];
  monthlySalaryCents:string;salaryStartsOn:string;salaryEndsOn:string }
export function decimalCents(text:string):string {
  if(!/^\d{1,12}(?:[.,]\d{1,2})?$/.test(text))throw new Error('Informe um valor positivo com até duas casas decimais.');
  const [whole,fraction='']=text.replace(',','.').split('.');
  return (BigInt(whole!)*100n+BigInt(fraction.padEnd(2,'0'))).toString();
}

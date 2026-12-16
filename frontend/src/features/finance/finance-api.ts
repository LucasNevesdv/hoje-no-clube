import { request } from "../../api/saves-api.js";
export interface Commitment { id:string; date:string; cents:string; direction:"payable"|"receivable"; state:string; category:string; beneficiary:string }
export interface Projection { end:string; contractedCents:string; receivablesCents:string; payablesCents:string;
  insufficientHistory:boolean; history:{months:number;start:string;end:string;incomeCents:string;expenseCents:string};
  scenarios:{name:string;incomePercent:number;expensePercent:number;estimatedCents:string;balanceCents:string}[] }
export interface Overview {
  saveId:string;clubId:string;gameDate:string;revision:string;period:{kind:"month"|"year";start:string;end:string};
  summary:{openingCents:string;cashCents:string;netCents:string;revenueCents:string;expenseCents:string;overdueCents:string;pendingProcessingCents:string;next:Commitment|null};
  pagination:{page:number;pageSize:number;total:number};
  entries?:{id:string;date:string;recordedAt:string;cents:string;classification:string;category:string;originalTransactionId:string|null}[];
  agenda?:Commitment[];projections?:Projection[];
}
export async function getFinance(saveId:string,clubId:string,period:"month"|"year",view:"summary"|"full",page:number,signal:AbortSignal,pageSize=25) {
  return (await request<{finance:Overview}>(`/saves/${encodeURIComponent(saveId)}/finance/clubs/${encodeURIComponent(clubId)}/overview?`+
    new URLSearchParams({period,view,page:String(page),pageSize:String(pageSize)}),{signal})).finance;
}
export function money(cents:string) {
  const value=BigInt(cents),absolute=value<0n?-value:value;
  return `${value<0n?'−':''}R$\u00a0${new Intl.NumberFormat('pt-BR').format(absolute/100n)},${String(absolute%100n).padStart(2,'0')}`;
}

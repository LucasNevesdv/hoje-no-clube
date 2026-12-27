import { request, SavesApiError } from "../../api/saves-api.js";
export interface Commitment { id:string; date:string; cents:string; direction:"payable"|"receivable"; state:string; category:string; beneficiary:string }
export interface Projection { end:string; contractedCents:string; receivablesCents:string; payablesCents:string;
  insufficientHistory:boolean; history:{months:number;start:string;end:string;incomeCents:string;expenseCents:string};
  scenarios:{name:string;incomePercent:number;expensePercent:number;estimatedCents:string;balanceCents:string}[] }
export interface Overview {
  saveId:string;clubId:string;gameDate:string;revision:string;period:{kind:"month"|"year";start:string;end:string};
  summary:{openingCents:string;cashCents:string;netCents:string;revenueCents:string;expenseCents:string;overdueCents:string;pendingProcessingCents:string;next:Commitment|null};
  pagination:{page:number;pageSize:number;total:number};
  entries?:{id:string;date:string;recordedAt:string;cents:string;classification:string;category:string;groupObligationId?:string|null;revenueGroupObligationId?:string|null;originalTransactionId:string|null;originalDate:string|null;originalClassification:string|null}[];
  composition?:{categories:{category:string;revenueCents:string;expenseCents:string;resultCents:string}[];
    operationalResultCents:string;nonOperationalCents:string;financingCents:string;netCents:string};
  agenda?:Commitment[];projections?:Projection[];
}
export async function getFinance(saveId:string,clubId:string,period:"month"|"year",view:"summary"|"full",page:number,signal:AbortSignal,pageSize=25) {
  return (await request<{finance:Overview}>(`/saves/${encodeURIComponent(saveId)}/finance/clubs/${encodeURIComponent(clubId)}/overview?`+
    new URLSearchParams({period,view,page:String(page),pageSize:String(pageSize)}),{signal})).finance;
}
export interface FinanceClubSearch {items:Array<{id:string;name:string;countryName:string;divisionName:string}>;total:number}
export async function searchFinanceClubs(saveId:string,name:string,signal:AbortSignal):Promise<FinanceClubSearch> {
  const query=new URLSearchParams({name,page:"1",pageSize:"20"});
  return request<FinanceClubSearch>(`/saves/${encodeURIComponent(saveId)}/world/clubs?${query}`,{signal});
}
export interface AiPayrollDetailsPage {groupObligationId:string;clubId:string;category:string;competence:string;dueDate:string;
 state:string;detailsMode:"individual"|"aggregate";aggregateBeforeManagement:boolean;total:number;amountCents:string;page:number;pageSize:number;
 details:Array<{sourceType:string;sourceId:string;installmentNumber:number;beneficiaryId:string;beneficiaryName:string;amountCents:string;dueDate:string}>}
export async function getAiPayrollDetails(saveId:string,clubId:string,obligationId:string,page:number,signal:AbortSignal):Promise<AiPayrollDetailsPage> {
  return (await request<{payrollDetails:AiPayrollDetailsPage}>(`/saves/${encodeURIComponent(saveId)}/finance/clubs/${encodeURIComponent(clubId)}/obligations/${encodeURIComponent(obligationId)}/payroll-details?`+
    new URLSearchParams({page:String(page),pageSize:"50"}),{signal})).payrollDetails;
}
export interface AiRevenueDetailsPage {groupObligationId:string;clubId:string;competence:string;dueDate:string;
 state:string;detailsMode:"individual"|"aggregate";total:number;amountCents:string;page:number;pageSize:number;
 details:Array<{sourceType:string;sourceId:string;installmentNumber:number;category:string;counterpartyName:string;amountCents:string;dueDate:string}>}
export async function getAiRevenueDetails(saveId:string,clubId:string,obligationId:string,page:number,signal:AbortSignal):Promise<AiRevenueDetailsPage> {
  return (await request<{revenueDetails:AiRevenueDetailsPage}>(`/saves/${encodeURIComponent(saveId)}/finance/clubs/${encodeURIComponent(clubId)}/obligations/${encodeURIComponent(obligationId)}/revenue-details?`+
    new URLSearchParams({page:String(page),pageSize:"50"}),{signal})).revenueDetails;
}
export function money(cents:string) {
  const value=BigInt(cents),absolute=value<0n?-value:value;
  return `${value<0n?'−':''}R$\u00a0${new Intl.NumberFormat('pt-BR').format(absolute/100n)},${String(absolute%100n).padStart(2,'0')}`;
}

export interface PaymentAttempt {saveId:string;clubId:string;key:string;body:{expectedRevision:string;category:string}}
export interface CategoryPayment {commandId:string;revision:string;replayed:boolean;clubId:string;category:string;
 initialCashCents:string;finalCashCents:string;paid:{obligationId:string;beneficiaryName:string;amountCents:string}[];
 pending:{obligationId:string;beneficiaryName:string;amountCents:string}[];
 firstUnpaid:{obligationId:string;beneficiaryName:string;amountCents:string}|null;remainingOverdueCents:string;remainingCategories:string[]}
export async function payCategory(attempt:PaymentAttempt) {
 const response=await request<{payment:unknown}>(`/saves/${encodeURIComponent(attempt.saveId)}/finance/clubs/${encodeURIComponent(attempt.clubId)}/obligations/pay-category`,
  {method:"POST",headers:{"content-type":"application/json","idempotency-key":attempt.key},body:JSON.stringify(attempt.body)});
 if(!isCategoryPayment(response.payment,attempt))throw new SavesApiError("invalid_response",200);
 return response.payment;
}
function isCategoryPayment(value:unknown,attempt:PaymentAttempt):value is CategoryPayment {
 if(!value || typeof value!=="object")return false;
 const row=value as Record<string,unknown>;
 const cents=(amount:unknown):amount is string=>typeof amount==="string"&&/^(0|[1-9][0-9]*)$/.test(amount);
 const item=(candidate:unknown)=>{
  if(!candidate||typeof candidate!=="object")return false;
  const entry=candidate as Record<string,unknown>;
  return typeof entry.obligationId==="string"&&typeof entry.beneficiaryName==="string"&&cents(entry.amountCents);
 };
 if(typeof row.commandId!=="string" || !cents(row.revision) || typeof row.replayed!=="boolean" ||
  row.clubId!==attempt.clubId || row.category!==attempt.body.category ||
  !cents(row.initialCashCents)||!cents(row.finalCashCents)||!cents(row.remainingOverdueCents)||
  !Array.isArray(row.paid)||!row.paid.every(item)||!Array.isArray(row.pending)||!row.pending.every(item)||
  !(row.firstUnpaid===null||item(row.firstUnpaid))||!Array.isArray(row.remainingCategories)||
  !row.remainingCategories.every(category=>typeof category==="string"))return false;
 const paid=row.paid as CategoryPayment["paid"];
 return BigInt(row.initialCashCents)-paid.reduce((sum,entry)=>sum+BigInt(entry.amountCents),0n)===BigInt(row.finalCashCents);
}
export interface ImpactResult {gameDate:string;revision:string;impacts:{end:string;deltaCents:string}[]}
export async function simulateImpact(overview:Overview,impact:import("./impact.js").Impact,signal:AbortSignal) {
 return (await request<{simulation:ImpactResult}>(`/saves/${encodeURIComponent(overview.saveId)}/finance/clubs/${encodeURIComponent(overview.clubId)}/simulate-impact`,
  {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(impact),signal})).simulation;
}

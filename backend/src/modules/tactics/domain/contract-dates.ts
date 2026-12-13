import {object} from "./lineup.js";

export interface CareerOrigin {
  date:string;
  source:"initialization_event"|"creation_receipt"|"initialization_receipt";
  referenceId:string;
}
export function calendarDate(value:unknown):string|null {
  return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value?value:null;
}
type EvidenceRow=Record<string,unknown>;
const revision=(value:unknown)=>/^\d+$/.test(String(value))?BigInt(String(value)):0n;
// The same evidence is preserved in recovery copies. Never use mutable world dates,
// wall-clock timestamps, calendar templates or later tactics/rename receipts as an origin.
export function resolveCareerOrigin(saveId:string,events:readonly EvidenceRow[],receipts:readonly EvidenceRow[]):CareerOrigin|null {
  const orderedEvents=[...events].sort((a,b)=>revision(a.aggregate_revision)<revision(b.aggregate_revision)?-1:1);
  for(const event of orderedEvents) {
    if(!["save.initialization-requested","save.initialization-completed"].includes(String(event.event_type)))continue;
    const date=calendarDate(object(event.payload).worldDate)??calendarDate(event.effective_game_date);
    if(date&&typeof event.event_id==="string")return {date,source:"initialization_event",referenceId:event.event_id};
  }
  const orderedReceipts=[...receipts].sort((a,b)=>revision(a.expected_revision)<revision(b.expected_revision)?-1:1);
  for(const receipt of orderedReceipts) {
    if(!["save.create","save.initialization-completed"].includes(String(receipt.command_type)))continue;
    const result=object(receipt.result);const date=calendarDate(result.worldDate);
    if(date&&result.id===saveId&&typeof receipt.command_id==="string")return {
      date,source:receipt.command_type==="save.create"?"creation_receipt":"initialization_receipt",referenceId:receipt.command_id
    };
  }
  return null;
}
function addYears(origin:string,years:number):string {
  const d=new Date(`${origin}T00:00:00Z`);const month=d.getUTCMonth();d.setUTCFullYear(d.getUTCFullYear()+years);
  if(d.getUTCMonth()!==month)d.setUTCDate(0);return d.toISOString().slice(0,10);
}
export function resolveContractDates(data:unknown,contract:{yearsRemaining:number;assignmentKind:string}|null,careerOrigin:CareerOrigin|null) {
  const fields=object(data);const explicitStart=calendarDate(fields.startsOn),explicitEnd=calendarDate(fields.endsOn);
  const initial=contract&&["chosen-club-even-split","chosen-club-odd-split","other-club-draw"].includes(contract.assignmentKind);
  const origin=!explicitStart&&initial?careerOrigin:null;
  const startsOn=explicitStart??origin?.date??null;
  const endsOn=explicitEnd??(startsOn&&contract?addYears(startsOn,contract.yearsRemaining):null);
  return {startsOn,endsOn,dateSource:!startsOn||!endsOn?"unknown":explicitEnd?"effective_contract_dates":explicitStart?"effective_start_duration":"initial_duration_anchored",
    startsOnSource:explicitStart?"effective_contract_date":origin?.source??"unknown",
    endsOnSource:explicitEnd?"effective_contract_date":endsOn?"initial_duration":"unknown",origin};
}

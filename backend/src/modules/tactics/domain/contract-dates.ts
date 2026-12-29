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
function contractIntervalIsValid(startsOn: string | null, endsOn: string | null): boolean {
  return startsOn !== null && endsOn !== null && startsOn < endsOn;
}

export function hasInvalidExplicitContractDates(data: unknown, readDate = calendarDate): boolean {
  const { startsOn, endsOn } = object(data);
  const start = readDate(startsOn);
  const end = readDate(endsOn);
  return (startsOn != null && start === null) || (endsOn != null && end === null) ||
    (start !== null && end !== null && !contractIntervalIsValid(start, end));
}

export function resolveContractDates(data:unknown,contract:{yearsRemaining:number;assignmentKind:string}|null,careerOrigin:CareerOrigin|null,
  initialYearEndCache?:Map<number,string>, readDate = calendarDate) {
  const fields=object(data);const explicitStart=readDate(fields.startsOn),explicitEnd=readDate(fields.endsOn);
  const invalid = (fields.startsOn != null && explicitStart === null) || (fields.endsOn != null && explicitEnd === null) ||
    (explicitStart !== null && explicitEnd !== null && !contractIntervalIsValid(explicitStart, explicitEnd));
  const initial=contract&&["chosen-club-even-split","chosen-club-odd-split","other-club-draw"].includes(contract.assignmentKind);
  const origin=!invalid&& !explicitStart&&initial?careerOrigin:null;
  const startsOn=explicitStart??origin?.date??null;
  let endsOn=explicitEnd;
  if(!invalid&& !endsOn&&startsOn&&contract) {
    // Initial catalog contracts share the same immutable career origin. Cache
    // only that case; explicit player dates still use their own start date.
    if(!explicitStart&&origin&&initialYearEndCache) {
      endsOn=initialYearEndCache.get(contract.yearsRemaining)??null;
      if(!endsOn) {
        endsOn=addYears(startsOn,contract.yearsRemaining);
        initialYearEndCache.set(contract.yearsRemaining,endsOn);
      }
    } else endsOn=addYears(startsOn,contract.yearsRemaining);
  }
  return {startsOn,endsOn,dateSource:invalid || !contractIntervalIsValid(startsOn, endsOn)?"unknown":explicitEnd?"effective_contract_dates":explicitStart?"effective_start_duration":"initial_duration_anchored",
    startsOnSource:explicitStart?"effective_contract_date":origin?.source??"unknown",
    endsOnSource:explicitEnd?"effective_contract_date":endsOn?"initial_duration":"unknown",origin};
}

function addMonthsClamped(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, last));
  return first.toISOString().slice(0, 10);
}
export const shiftCalendarMonths = addMonthsClamped;
export const contractSixMonthThreshold = (endsOn: string): string => addMonthsClamped(endsOn, -6);

export interface ContractRemaining {
  startsOn: string | null; endsOn: string | null; state: "active" | "future" | "expired" | "unknown";
  years: number | null; months: number | null; totalMonths: number | null; days: number | null; text: string; withinSixMonths: boolean;
}
export function contractRemaining(worldDate: string, startsOn: string | null, endsOn: string | null): ContractRemaining {
  if (!calendarDate(worldDate) || !startsOn || !calendarDate(startsOn) ||
      !endsOn || !calendarDate(endsOn) || !contractIntervalIsValid(startsOn, endsOn)) return {
    startsOn, endsOn, state: "unknown", years: null, months: null, totalMonths: null, days: null,
    text: "Prazo não informado", withinSixMonths: false
  };
  if (worldDate >= endsOn) return { startsOn, endsOn, state: "expired", years: 0, months: 0, totalMonths: 0, days: 0,
    text: "Contrato vencido", withinSixMonths: false };
  if (worldDate < startsOn) return {
    startsOn, endsOn, state: "future", years: null, months: null, totalMonths: null, days: null,
    text: "Vínculo ainda não iniciado", withinSixMonths: false
  };
  let fullMonths = 0;
  while (addMonthsClamped(endsOn, -(fullMonths + 1)) >= worldDate) fullMonths += 1;
  const anchor = addMonthsClamped(endsOn, -fullMonths);
  const days = Math.round((Date.parse(`${anchor}T00:00:00Z`) - Date.parse(`${worldDate}T00:00:00Z`)) / 86_400_000);
  const years = Math.floor(fullMonths / 12), months = fullMonths % 12;
  const pieces = [years ? `${years} ${years === 1 ? "ano" : "anos"}` : "", months ? `${months} ${months === 1 ? "mês" : "meses"}` : "", days ? `${days} ${days === 1 ? "dia" : "dias"}` : ""].filter(Boolean);
  const suffix = pieces.length === 1 && (years === 1 || months === 1 || days === 1) ? "restante" : "restantes";
  return { startsOn, endsOn, state: "active", years, months, totalMonths: fullMonths, days,
    text: `${pieces.join(" e ")} ${suffix}`, withinSixMonths: worldDate >= contractSixMonthThreshold(endsOn) };
}

export function precontractTemporalEligibility(ageYears: number | null, remaining: ContractRemaining): boolean {
  return ageYears !== null && ageYears >= 24 && remaining.state === "active" && remaining.withinSixMonths;
}

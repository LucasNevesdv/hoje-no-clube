import {object,positions,positionSector,type Position,type TacticalChoice} from "./lineup.js";
import {calendarDate as date,hasInvalidExplicitContractDates,resolveContractDates,type CareerOrigin} from "./contract-dates.js";
import { recoverHealth, type HealthState } from "../../player-health/domain/model.js";

export interface AssessmentPlayer {
  occurrenceId:string;clubId:string|null;overall:number;primaryPosition:string;secondaryPositions:string[];
  attributes:unknown;overallByPosition:unknown;initialState:unknown;contractData:unknown;
  contract:{yearsRemaining:number;assignmentKind:string}|null;
}
export interface MatchContext {matchId:string;competitionId:string;competitionName?:string;editionId:string;date:string;opponentClubId:string;opponentClubName?:string}
const relevant:Record<string,string[]>={
  goalkeeper:["gk_reflexos","gk_elasticidade","gk_manejo","gk_posicionamento","gk_reposicao"],
  defence:["marcacao","desarme","interceptacao","cabeceio","forca"],
  midfield:["passe_curto","short_pass","passe_longo","visao","controle_bola"],
  attack:["finalizacao","posicionamento_ataque","drible","velocidade","cabeceio"]
};
const assessmentKeys = [...new Set(Object.values(relevant).flat())];

/** The inputs read by adaptation, in stable order and without unrelated profile fields. */
export function adaptationMaterial(player: AssessmentPlayer) {
  const attributes = object(player.attributes), byPosition = object(player.overallByPosition);
  return [player.overall, player.primaryPosition, player.secondaryPositions,
    positions.map(position => byPosition[position]), assessmentKeys.map(key => attributes[key])];
}
const rating=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100;
function projectPosition(player: AssessmentPlayer, position: Position, used?: string[]) {
  const role=position===player.primaryPosition?"primary":player.secondaryPositions.includes(position)?"secondary":"improvised";
  const supplied=object(player.overallByPosition)[position];
  let projected:number;let source:string;
  if(rating(supplied)){projected=supplied;source="effective_overall_by_position";}
  else if(role==="primary"){projected=player.overall;source="effective_general_overall";}
  else {
    const factor=role==="secondary"?0.95:position==="GK"||player.primaryPosition==="GK"?0.2:0.7;
    const attrs = object(player.attributes);
    let sum = 0, count = 0;
    for (const key of relevant[positionSector(position)]) {
      const value = attrs[key];
      if (rating(value)) {
        sum += value;
        count++;
        used?.push(key);
      }
    }
    const mean = count ? sum / count : null;
    projected=mean===null?player.overall*factor:Math.min(player.overall*factor,(player.overall*factor+mean)/2);
    source=mean===null?"role_fallback_estimate":"effective_attributes_estimate";
  }
  return { role, projectedOverall: Math.max(0, Math.min(100, Math.round(projected))), source } as const;
}

export function adaptationScore(player: AssessmentPlayer, position: Position) {
  const { role, projectedOverall } = projectPosition(player, position);
  return { role, projectedOverall };
}

/** The fallback in projectPosition never exceeds the general rating. A supplied position can. */
export function maximumPositionOverall(player: AssessmentPlayer): number {
  let highest = player.overall;
  for (const supplied of Object.values(object(player.overallByPosition))) {
    if (rating(supplied)) highest = Math.max(highest, supplied);
  }
  return Math.max(0, Math.min(100, Math.round(highest)));
}

export function adaptation(player:AssessmentPlayer,position:Position) {
  const attributesUsed: string[] = [];
  const { role, projectedOverall, source } = projectPosition(player, position, attributesUsed);
  const attrs = object(player.attributes);
  return {position,role,projectedOverall,generalOverall:player.overall,loss:Math.max(0,player.overall-projectedOverall),source,
    attributesUsed,missingAttributes:relevant[positionSector(position)].filter(key=>!rating(attrs[key])),modelVersion:1};
}
export function eligibility(player:AssessmentPlayer,clubId:string,worldDate:string,origin:CareerOrigin|null,match:MatchContext|null,
  readDate = date, initialYearEndCache?: Map<number, string>) {
  const on=match?.date??worldDate;const reasons:string[]=[];const state=object(player.initialState);
  if(player.initialState===null)reasons.push("health_state_unknown");
  else if(player.initialState!==undefined&&(typeof player.initialState!=="object"||Array.isArray(player.initialState)))reasons.push("health_state_invalid");
  const contract=resolveContractDates(player.contractData,player.contract,origin,initialYearEndCache,readDate);
  const {startsOn,endsOn}=contract;
  if(player.clubId!==clubId||!player.contract)reasons.push("not_contracted_to_club");
  else if(hasInvalidExplicitContractDates(player.contractData,readDate))reasons.push("contract_dates_unknown");
  else if(startsOn!==null&&on<startsOn || endsOn!==null&&on>=endsOn)reasons.push("contract_not_active_on_date");
  else if(!startsOn||!endsOn)reasons.push("contract_dates_unknown");
  const returnDate=[state.injuryUntil,state.previsaoRetorno,state.returnDate].find(value=>typeof value==="string"&&readDate(value)!==null);
  // A forecast is informational; only an explicit recovered state makes the athlete available.
  if(Object.hasOwn(state,"health")) {
    try {
      const health=recoverHealth(state.health as HealthState,on);
      if(health.injury!==null || state.legacyLesionado===true)reasons.push("injured");
    } catch { reasons.push("health_state_invalid"); }
  } else if(state.lesionado===true)reasons.push("injured");
  if(Object.hasOwn(state,"condicao_fisica") && state.condicao_fisica===null)reasons.push("health_condition_unknown");
  if(Object.hasOwn(state,"lesionado") && state.lesionado===null)reasons.push("health_injury_unknown");
  else if(state.lesionado!==undefined&&typeof state.lesionado!=="boolean")reasons.push("health_injury_invalid");
  if(state.condicao_fisica!==undefined&&state.condicao_fisica!==null&&(typeof state.condicao_fisica!=="number"||!Number.isFinite(state.condicao_fisica)||state.condicao_fisica<0||state.condicao_fisica>100))reasons.push("health_condition_invalid");
  const rawSuspensions=state.suspensions;
  if(rawSuspensions===null)reasons.push("discipline_state_unknown");
  else if(rawSuspensions!==undefined&&!Array.isArray(rawSuspensions))reasons.push("discipline_state_invalid");
  const suspensions=Array.isArray(rawSuspensions)?rawSuspensions.map(object):[];
  const validSuspension=(s:Record<string,unknown>)=>typeof s.competitionId==="string"&&Boolean(s.competitionId.trim())&&typeof s.editionId==="string"&&Boolean(s.editionId.trim())&&
    typeof s.remainingMatches==="number"&&Number.isInteger(s.remainingMatches)&&s.remainingMatches>=0&&s.remainingMatches<=1&&
    (s.effectiveFrom===undefined||s.effectiveFrom!==null&&readDate(s.effectiveFrom)!==null);
  if(suspensions.some(s=>!validSuspension(s)))reasons.push("discipline_state_invalid");
  const active=suspensions.filter(s=>{
    if(!validSuspension(s))return false;
    if(typeof s.competitionId!=="string" || typeof s.editionId!=="string" || typeof s.remainingMatches!=="number" || !(s.remainingMatches>0))return false;
    const effective=readDate(s.effectiveFrom);
    return !effective||on>=effective;
  });
  const contexts=Array.isArray(state.disciplineEditionContexts)?state.disciplineEditionContexts.map(object):[];
  const relevant=match?active.filter(s=>s.competitionId===match.competitionId&&s.editionId===match.editionId):active.filter(s=>{
    const context=contexts.find(item=>item.competitionId===s.competitionId&&item.editionId===s.editionId);
    if(context?.status==="closed")return false;
    if(context?.status!=="active"){if(!reasons.includes("discipline_edition_unknown"))reasons.push("discipline_edition_unknown");return false;}
    return true;
  });
  if(relevant.length)reasons.push(match?"suspended_in_competition":"suspended_pending_competition");
  const suspendedCompetitions=relevant.map(s=>({competitionId:String(s.competitionId),editionId:String(s.editionId),remainingMatches:Number(s.remainingMatches)}));
  const status=reasons.length?reasons.every(r=>r==="contract_dates_unknown"||r.startsWith("health_")||r.startsWith("discipline_"))?"eligibility_unknown":"ineligible":match?"eligible":"competition_pending";
  return {status,reasons,date:on,competitionId:match?.competitionId??null,competitionName:match?.competitionName??null,editionId:match?.editionId??null,
    returnDate:typeof returnDate==="string"?returnDate:null,suspendedCompetitions,contract};
}
// Exhaustive mapping: adding a style requires choosing its own attribute model.
export const styleAttributes:Record<TacticalChoice["style"],readonly string[]>={
  reactive:["marcacao","desarme","interceptacao"],
  counter_attack:["velocidade","pace","aceleracao","folego"],
  possession:["passe_curto","short_pass","visao","controle_bola"],
  offensive_proposition:["visao","drible","posicionamento_ataque","finalizacao"],
  vertical:["passe_longo","visao","aceleracao","posicionamento_ataque"],
  balanced:["marcacao","desarme","passe_curto","controle_bola","posicionamento_ataque","finalizacao"]
};
export function compatibility(tactic:TacticalChoice|null,coachStyle:string|null,players:AssessmentPlayer[]) {
  const mapping:Record<string,TacticalChoice["style"]>={contra_ataque:"counter_attack",posse_controle:"possession",reativo_defensivo:"reactive",vertical:"vertical",proposicao_ofensiva:"offensive_proposition",equilibrado:"balanced"};
  const preferredStyle=coachStyle?mapping[coachStyle]??null:null;
  const keys=tactic?styleAttributes[tactic.style]:[];
  const available=players.flatMap(p=>keys.map(k=>object(p.attributes)[k]).filter(rating));
  return {advisoryOnly:true,coach:{sourceStyle:coachStyle,preferredStyle,alignment:!tactic||!preferredStyle?"unknown":preferredStyle===tactic.style?"aligned":"different_choice"},
    squad:{score:tactic&&available.length?Math.round(available.reduce((a,b)=>a+b,0)/available.length):null,source:"effective_relevant_attributes",attributes:keys,observations:available.length},
    suggestion:preferredStyle?{style:preferredStyle,requiresConfirmation:true}:null};
}

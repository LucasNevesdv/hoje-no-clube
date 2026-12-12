import {object,positionSector,type Position,type TacticalChoice} from "./lineup.js";

export interface AssessmentPlayer {
  occurrenceId:string;clubId:string|null;overall:number;primaryPosition:string;secondaryPositions:string[];
  attributes:unknown;overallByPosition:unknown;initialState:unknown;contractData:unknown;
  contract:{yearsRemaining:number}|null;
}
export interface MatchContext {matchId:string;competitionId:string;editionId:string;date:string;opponentClubId:string}
const relevant:Record<string,string[]>={
  goalkeeper:["gk_reflexos","gk_elasticidade","gk_manejo","gk_posicionamento","gk_reposicao"],
  defence:["marcacao","desarme","interceptacao","cabeceio","forca"],
  midfield:["passe_curto","short_pass","passe_longo","visao","controle_bola"],
  attack:["finalizacao","posicionamento_ataque","drible","velocidade","cabeceio"]
};
const rating=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100;
export function adaptation(player:AssessmentPlayer,position:Position) {
  const role=position===player.primaryPosition?"primary":player.secondaryPositions.includes(position)?"secondary":"improvised";
  const supplied=object(player.overallByPosition)[position];
  const attrs=object(player.attributes);
  const used=relevant[positionSector(position)].filter(key=>rating(attrs[key]));
  let projected:number;let source:string;
  if(rating(supplied)){projected=supplied;source="effective_overall_by_position";}
  else if(role==="primary"){projected=player.overall;source="effective_general_overall";}
  else {
    const factor=role==="secondary"?0.95:position==="GK"||player.primaryPosition==="GK"?0.2:0.7;
    const mean=used.length?used.reduce((sum,key)=>sum+Number(attrs[key]),0)/used.length:null;
    projected=mean===null?player.overall*factor:Math.min(player.overall*factor,(player.overall*factor+mean)/2);
    source=mean===null?"role_fallback_estimate":"effective_attributes_estimate";
  }
  projected=Math.max(0,Math.min(100,Math.round(projected)));
  return {position,role,projectedOverall:projected,generalOverall:player.overall,loss:Math.max(0,player.overall-projected),source,
    attributesUsed:source==="effective_attributes_estimate"?used:[],missingAttributes:relevant[positionSector(position)].filter(key=>!rating(attrs[key])),modelVersion:1};
}
function date(value:unknown):string|null {
  return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value?value:null;
}
function addYears(origin:string,years:number):string {
  const d=new Date(`${origin}T00:00:00Z`);const month=d.getUTCMonth();d.setUTCFullYear(d.getUTCFullYear()+years);
  if(d.getUTCMonth()!==month)d.setUTCDate(0);return d.toISOString().slice(0,10);
}
export function eligibility(player:AssessmentPlayer,clubId:string,worldDate:string,originDate:string,match:MatchContext|null) {
  const on=match?.date??worldDate;const reasons:string[]=[];const state=object(player.initialState);const contract=object(player.contractData);
  const startsOn=date(contract.startsOn)??originDate;
  const endsOn=date(contract.endsOn)??(player.contract?addYears(startsOn,player.contract.yearsRemaining):null);
  if(player.clubId!==clubId||!player.contract)reasons.push("not_contracted_to_club");
  else if(on<startsOn || endsOn!==null&&on>=endsOn)reasons.push("contract_not_active_on_date");
  // injuryUntil is the first available date; absent recovery date keeps an active injury blocking.
  if(state.lesionado===true&&(!date(state.injuryUntil)||on<date(state.injuryUntil)!))reasons.push("injured");
  const suspensions=Array.isArray(state.suspensions)?state.suspensions.map(object):[];
  if(match&&suspensions.some(s=>s.competitionId===match.competitionId&&s.editionId===match.editionId&&typeof s.remainingMatches==="number"&&s.remainingMatches>0&&(!date(s.effectiveFrom)||on>=date(s.effectiveFrom)!)))reasons.push("suspended_in_competition");
  return {status:reasons.length?"ineligible":match?"eligible":"competition_pending",reasons,date:on,competitionId:match?.competitionId??null,editionId:match?.editionId??null,
    contract:{startsOn,endsOn,dateSource:date(contract.endsOn)?"effective_contract_dates":"initial_duration_anchored"}};
}
export function compatibility(tactic:TacticalChoice|null,coachStyle:string|null,players:AssessmentPlayer[]) {
  const mapping:Record<string,string>={contra_ataque:"counter_attack",posse_controle:"possession",reativo_defensivo:"reactive",vertical:"vertical",proposicao_ofensiva:"possession"};
  const preferredStyle=coachStyle?mapping[coachStyle]??null:null;
  const keys=tactic?.style==="possession"?["passe_curto","short_pass","visao","controle_bola"]:tactic?.style==="reactive"?["marcacao","desarme","interceptacao"]:["velocidade","pace","aceleracao","folego"];
  const available=players.flatMap(p=>keys.map(k=>object(p.attributes)[k]).filter(rating));
  return {advisoryOnly:true,coach:{sourceStyle:coachStyle,preferredStyle,alignment:!tactic||!preferredStyle?"unknown":preferredStyle===tactic.style?"aligned":"different_choice"},
    squad:{score:tactic&&available.length?Math.round(available.reduce((a,b)=>a+b,0)/available.length):null,source:"effective_relevant_attributes",attributes:keys,observations:available.length},
    suggestion:preferredStyle?{style:preferredStyle,requiresConfirmation:true}:null};
}

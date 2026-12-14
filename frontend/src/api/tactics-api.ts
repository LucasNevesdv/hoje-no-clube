import {request} from "./saves-api.js";
export interface FieldPlayer {occurrenceId:string;position:string;x:number;y:number;roleId?:string}
export interface EffectiveFieldPlayer extends Omit<FieldPlayer,"occurrenceId"> {
  occurrenceId:string|null;blockedPlayerId?:string|null;blockedPlayerName?:string|null;blockingReasons?:string[];
}
export interface Tactic {style:string;posture:string;tempo:string}
export interface Lineup {formation:string;starters:FieldPlayer[];reserves:string[];rosterOrder?:string[];tactic:Tactic}
export interface EffectiveLineup {formation:string;starters:EffectiveFieldPlayer[];reserves:string[];rosterOrder:string[];tactic:Tactic}
export interface ConfirmedLineup {lineup:Lineup;revision:string;confirmedWorldDate:string;matchId:string|null}
export interface Availability {
  status:string;reasons:string[];date?:string;competitionId?:string|null;competitionName?:string|null;editionId?:string|null;returnDate?:string|null;
  suspendedCompetitions?:Array<{competitionId:string;editionId:string;remainingMatches:number;competitionName:string}>;
}
export interface Adaptation {position:string;role:string;projectedOverall:number;generalOverall:number;loss:number;source:string}
export interface TacticsPlayer {occurrenceId:string;name:string;clubId:string|null;overall:number;primaryPosition:string;secondaryPositions:string[];availability:Availability;adaptation:Adaptation[]}
export interface FormationSlot {id:string;bandId:string;label:string;sector:string;position:string;side:string;x:number;y:number;minimumX:number;maximumX:number;minimumY:number;maximumY:number}
export interface FormationBand {id:string;sector:string;minimumY:number;maximumY:number;count:number}
export interface Formation {id:string;counts:Record<string,number>;bands:FormationBand[];slots:FormationSlot[]}
export interface MatchContext {matchId:string;date:string;competitionId:string;competitionName:string;editionId:string;opponentClubId:string;opponentClubName?:string}
export interface SavedChoice {slotNumber:number;name:string;sourceSha256:string;clubId:string;revision:string;formation:string;posture:string;starters:FieldPlayer[];effective:EffectiveLineup}
export interface TacticsView {
  saveId:string;clubId:string;clubName:string;worldDate:string;revision:string;confirmed:ConfirmedLineup|null;effectiveLineup:EffectiveLineup;recommendation:EffectiveLineup;
  context:{status:string;match:MatchContext|null};matches:MatchContext[];
  supported:{formations:Formation[];sectors:{id:string;minimumY:number;maximumY:number;positions:string[]}[];positions:string[];tacticalDimensions:{styles:string[];postures:string[];tempos:string[]};coordinates:{minimum:number;maximum:number;attackDirection:string;sectorBoundary:string}};
  players:TacticsPlayer[];confirmedAvailability:(Availability & {occurrenceId:string;name:string})[];choices:SavedChoice[];
  compatibility:{coach:{preferredStyle:string|null;alignment:string};squad:{score:number|null;observations:number};suggestion:{style:string;requiresConfirmation:boolean}|null};
}
export interface TacticsSummary {saveId:string;clubId:string;worldDate:string;revision:string;total:number;formation:string;confirmation:"confirmed"|"coach_default";starters:(FieldPlayer & {name:string})[];pending:Array<{position:string;playerName:string|null;reasons:string[]}>}
export interface TacticsCommand {expectedRevision:string;lineup:Lineup;matchId:string|null}
export interface ChoiceCommand {expectedRevision:string;lineup:Lineup;name?:string|null;replaceExisting?:boolean}
export const getTacticsSummary=(saveId:string,signal:AbortSignal)=>request<TacticsSummary>(`/saves/${encodeURIComponent(saveId)}/tactics/summary`,{signal});
export function getTactics(saveId:string,signal?:AbortSignal,matchId?:string|null){
  const query=matchId===null?"?base=true":matchId?`?matchId=${encodeURIComponent(matchId)}`:"";
  return request<TacticsView>(`/saves/${encodeURIComponent(saveId)}/tactics${query}`,{signal});
}
export const putTactics=(saveId:string,key:string,body:TacticsCommand)=>request<{revision:string;confirmed:ConfirmedLineup}>(`/saves/${encodeURIComponent(saveId)}/tactics`,{method:"PUT",headers:{"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify(body)});
export const putTacticsChoice=(saveId:string,slotNumber:number,key:string,body:ChoiceCommand)=>request<{revision:string;choice:SavedChoice}>(`/saves/${encodeURIComponent(saveId)}/tactics/choices/${slotNumber}`,{method:"PUT",headers:{"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify(body)});
export const deleteTacticsChoice=(saveId:string,slotNumber:number,key:string,expectedRevision:string)=>request<{revision:string;deletedSlot:number}>(`/saves/${encodeURIComponent(saveId)}/tactics/choices/${slotNumber}`,{method:"DELETE",headers:{"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify({expectedRevision})});

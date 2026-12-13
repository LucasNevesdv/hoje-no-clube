import {request} from "./saves-api.js";
export interface FieldPlayer {occurrenceId:string;position:string;x:number;y:number}
export interface Tactic {style:string;posture:string;tempo:string}
export interface Lineup {formation:string;starters:FieldPlayer[];reserves:string[];tactic:Tactic}
export interface ConfirmedLineup {lineup:Lineup;revision:string;confirmedWorldDate:string;matchId:string|null}
export interface Availability {status:string;reasons:string[];date?:string;competitionId?:string|null}
export interface Adaptation {position:string;role:string;projectedOverall:number;generalOverall:number;loss:number;source:string}
export interface TacticsPlayer {occurrenceId:string;name:string;availability:Availability;adaptation:Adaptation[]}
export interface Sector {id:string;minimumY:number;maximumY:number;positions:string[]}
export interface Formation {id:string;counts:Record<string,number>;midfieldBands?:{minimumY:number;maximumY:number;count:number}[]}
export interface TacticsView {
  saveId:string;clubId:string;worldDate:string;revision:string;confirmed:ConfirmedLineup|null;
  context:{status:string;match:{matchId:string;date:string;competitionId:string;editionId:string;opponentClubId:string}|null};
  supported:{formations:Formation[];sectors:Sector[];positions:string[];tacticalDimensions:{styles:string[];postures:string[];tempos:string[]};coordinates:{minimum:number;maximum:number;attackDirection:string}};
  players:TacticsPlayer[];confirmedAvailability:(Availability & {occurrenceId:string})[];
  compatibility:{coach:{preferredStyle:string|null;alignment:string};squad:{score:number|null;observations:number};suggestion:{style:string;requiresConfirmation:boolean}|null};
}
export interface TacticsSummary {saveId:string;clubId:string;worldDate:string;revision:string;total:number;formation:string|null;confirmation:"confirmed"|"not_confirmed";starters:(FieldPlayer & {name:string})[]}
export interface TacticsCommand {expectedRevision:string;lineup:Lineup;matchId:string|null}
export const getTacticsSummary=(saveId:string,signal:AbortSignal)=>request<TacticsSummary>(`/saves/${encodeURIComponent(saveId)}/tactics/summary`,{signal});
export const getTactics=(saveId:string,signal?:AbortSignal)=>request<TacticsView>(`/saves/${encodeURIComponent(saveId)}/tactics?base=true`,{signal});
export const putTactics=(saveId:string,key:string,body:TacticsCommand)=>request<{revision:string;confirmed:ConfirmedLineup}>(`/saves/${encodeURIComponent(saveId)}/tactics`,{method:"PUT",headers:{"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify(body)});

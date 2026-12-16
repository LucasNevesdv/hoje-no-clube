import type {SaveContext} from "../../save-context/domain/model.js";
import type {SaveTransaction} from "../../save-context/application/ports.js";
import type {WorldStateReader} from "../../world-initialization/application/world-state-reader.js";
import type {Lineup} from "../domain/lineup.js";
import type {MatchContext} from "../domain/player-assessment.js";
import type {CareerOrigin} from "../domain/contract-dates.js";

export interface ConfirmedLineup {lineup:Lineup;revision:string;confirmedWorldDate:string;matchId:string|null}
export interface SavedTacticsChoice {
  slotNumber:number; name:string; sourceSha256:string; clubId:string; revision:string;
  formation:string; posture:Lineup["tactic"]["posture"]; starters:Lineup["starters"];
}
export interface TacticsStore {
  isWorldAdvanceProcessing(context:SaveContext):Promise<boolean>;
  read(context:SaveContext,clubId:string):Promise<ConfirmedLineup|null>;
  write(context:SaveContext,clubId:string,value:ConfirmedLineup):Promise<void>;
  readChoices(context:SaveContext,clubId:string):Promise<SavedTacticsChoice[]>;
  readChoice(context:SaveContext,clubId:string,slotNumber:number):Promise<SavedTacticsChoice|null>;
  writeChoice(context:SaveContext,choice:SavedTacticsChoice):Promise<void>;
  deleteChoice(context:SaveContext,clubId:string,slotNumber:number):Promise<void>;
  match(context:SaveContext,clubId:string,worldDate:string,id?:string|null):Promise<MatchContext|null>;
  upcomingMatches(context:SaveContext,clubId:string,worldDate:string):Promise<MatchContext[]>;
  originDate(context:SaveContext):Promise<CareerOrigin|null>;
}
export interface TacticsTransaction extends SaveTransaction {tactics:TacticsStore;world:WorldStateReader}

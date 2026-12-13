import type {SaveContext} from "../../save-context/domain/model.js";
import type {SaveTransaction} from "../../save-context/application/ports.js";
import type {WorldStateReader} from "../../world-initialization/application/world-state-reader.js";
import type {Lineup} from "../domain/lineup.js";
import type {MatchContext} from "../domain/player-assessment.js";
import type {CareerOrigin} from "../domain/contract-dates.js";

export interface ConfirmedLineup {lineup:Lineup;revision:string;confirmedWorldDate:string;matchId:string|null}
export interface TacticsStore {
  read(context:SaveContext,clubId:string):Promise<ConfirmedLineup|null>;
  write(context:SaveContext,clubId:string,value:ConfirmedLineup):Promise<void>;
  match(context:SaveContext,clubId:string,worldDate:string,id?:string|null):Promise<MatchContext|null>;
  originDate(context:SaveContext):Promise<CareerOrigin|null>;
}
export interface TacticsTransaction extends SaveTransaction {tactics:TacticsStore;world:WorldStateReader}

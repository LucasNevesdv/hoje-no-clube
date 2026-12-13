import type {SaveContext,JsonValue} from "../../save-context/domain/model.js";
import type {IdGenerator,PayloadHasher,UnitOfWork} from "../../save-context/application/ports.js";
import {executeIdempotentCommand} from "../../save-context/application/use-cases/execute-idempotent-command.js";
import {SaveLifecycleConflictError,SaveNotFoundError,SaveRevisionConflictError} from "../../save-context/application/errors.js";
import {formations,sectors,tacticalDimensions,positions,validateLineup,TacticsError,type Lineup} from "../domain/lineup.js";
import {adaptation,eligibility,compatibility} from "../domain/player-assessment.js";
import type {TacticsTransaction} from "./ports.js";

async function ready(tx:TacticsTransaction,context:SaveContext) {
  const record=await tx.lifecycle.findForCareer(context);
  if(!record)throw new SaveNotFoundError();
  if(record.state!=="ready"||!record.worldDate||![1,2].includes(record.saveSchemaVersion)) throw new SaveLifecycleConflictError("A carreira precisa estar pronta e em formato compatível.");
  return {...record,worldDate:record.worldDate};
}
export function createTacticsApplication(unit:UnitOfWork<TacticsTransaction>,ids:IdGenerator,hasher:PayloadHasher) {
  return {
    async summary(context:SaveContext) {
      return unit.execute(async tx=>{
        await tx.saves.lockAndFind(context);
        const save=await ready(tx,context);
        const confirmed=await tx.tactics.read(context,save.clubId);
        const roster=await tx.world.searchPlayers(context,{clubId:save.clubId,pageSize:1});
        const named=confirmed?await tx.world.searchPlayers(context,{occurrenceIds:confirmed.lineup.starters.map(p=>p.occurrenceId),pageSize:11}):null;
        return {saveId:context.saveId,clubId:save.clubId,worldDate:save.worldDate,revision:save.revision.toString(),total:roster.total,
          formation:confirmed?.lineup.formation??null,confirmation:confirmed?"confirmed":"not_confirmed",
          starters:confirmed?.lineup.starters.map(p=>({...p,name:named?.items.find(n=>n.occurrenceId===p.occurrenceId)?.name??"Atleta indisponível"}))??[]};
      });
    },
    async read(context:SaveContext,matchId?:string|null) {
      return unit.execute(async tx=>{
        await tx.saves.lockAndFind(context);
        const save=await ready(tx,context);
        const confirmed=await tx.tactics.read(context,save.clubId);
        const match=await tx.tactics.match(context,save.clubId,save.worldDate,matchId);
        const origin=await tx.tactics.originDate(context);
        const roster=await tx.world.getRoster(context,save.clubId);
        const club=await tx.world.getClubProfile(context,save.clubId);
        return {saveId:context.saveId,clubId:save.clubId,worldDate:save.worldDate,revision:save.revision.toString(),confirmed,
          context:match?{status:"match_defined",match}:{status:"competition_pending",match:null},
          supported:{formations,sectors,positions,tacticalDimensions,coordinates:{minimum:0,maximum:1,attackDirection:"increasing_y",sectorBoundary:"lower_inclusive_upper_exclusive_except_one"}},
          players:roster.players.map(p=>({occurrenceId:p.occurrenceId,name:p.name,availability:eligibility(p,save.clubId,save.worldDate,origin,match),adaptation:positions.map(position=>adaptation(p,position))})),
          confirmedAvailability:confirmed?[...confirmed.lineup.starters.map(p=>p.occurrenceId),...confirmed.lineup.reserves].map(id=>{
            const player=roster.players.find(p=>p.occurrenceId===id);
            return {occurrenceId:id,...(player?eligibility(player,save.clubId,save.worldDate,origin,match):{status:"ineligible",reasons:["not_contracted_to_club"]})};
          }):[],
          compatibility:compatibility(confirmed?.lineup.tactic??null,club.coach?.preferredStyle??null,roster.players)};
      });
    },
    async confirm(context:SaveContext,key:string,expectedRevision:bigint,lineup:Lineup,matchId:string|null) {
      return unit.execute(tx=>executeIdempotentCommand(tx,context,{idempotencyKey:key,commandType:"tactics.confirm",schemaVersion:1,expectedRevision,payload:{lineup:lineup as unknown as JsonValue,matchId}},async({commandId})=>{
        const save=await ready(tx,context);
        if(save.revision!==expectedRevision)throw new SaveRevisionConflictError(expectedRevision.toString(),save.revision.toString());
        validateLineup(lineup);
        const match=await tx.tactics.match(context,save.clubId,save.worldDate,matchId);
        const origin=await tx.tactics.originDate(context);
        const roster=await tx.world.getRoster(context,save.clubId);
        const issues=[];
        for(const id of [...lineup.starters.map(p=>p.occurrenceId),...lineup.reserves]) {
          const player=roster.players.find(p=>p.occurrenceId===id);
          const assessment=player?eligibility(player,save.clubId,save.worldDate,origin,match):{status:"ineligible",reasons:["not_contracted_to_club"]};
          if(!["eligible","competition_pending"].includes(assessment.status))issues.push({occurrenceId:id,reasons:assessment.reasons});
        }
        if(issues.length)throw new TacticsError("players_ineligible","Há atletas indisponíveis ou com elegibilidade não confirmada para esta escalação.",issues);
        const revision=await tx.saves.advanceRevision(context,expectedRevision);
        const confirmed={lineup,revision:revision.toString(),confirmedWorldDate:save.worldDate,matchId};
        await tx.tactics.write(context,save.clubId,confirmed);
        await tx.events.append(context,{eventType:"tactics.confirmed",schemaVersion:1,correlationId:commandId,causationId:commandId,aggregateRevision:revision,eventIndex:0,effectiveGameDate:save.worldDate,
          payload:{clubId:save.clubId,confirmed:confirmed as unknown as JsonValue}});
        return {saveId:context.saveId,clubId:save.clubId,revision:revision.toString(),confirmed} as unknown as JsonValue;
      },ids,hasher));
    }
  };
}
export type TacticsApplication=ReturnType<typeof createTacticsApplication>;

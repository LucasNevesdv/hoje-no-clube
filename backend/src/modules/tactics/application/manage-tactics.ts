import type {SaveContext,JsonValue} from "../../save-context/domain/model.js";
import type {IdGenerator,PayloadHasher,UnitOfWork} from "../../save-context/application/ports.js";
import {executeIdempotentCommand} from "../../save-context/application/use-cases/execute-idempotent-command.js";
import {SaveLifecycleConflictError,SaveNotFoundError,SaveRevisionConflictError} from "../../save-context/application/errors.js";
import {formations,sectors,tacticalDimensions,positions,normalizeLineupRoles,validateLineup,TacticsError,type FieldPlayer,type Lineup,type TacticalChoice} from "../domain/lineup.js";
import {adaptation,eligibility,compatibility,type AssessmentPlayer,type MatchContext} from "../domain/player-assessment.js";
import {recommendLineup} from "../domain/coach-selection.js";
import type {TacticsTransaction,SavedTacticsChoice} from "./ports.js";

type PlayerAvailability=ReturnType<typeof eligibility>;
type AssessedPlayer=AssessmentPlayer&{name:string;availability:PlayerAvailability};
export interface EffectiveFieldPlayer extends Omit<FieldPlayer,"occurrenceId"> {
  occurrenceId:string|null; blockedPlayerId?:string|null;blockedPlayerName?:string|null;blockingReasons?:string[];
}
export interface EffectiveLineup {formation:string;starters:EffectiveFieldPlayer[];reserves:string[];rosterOrder:string[];tactic:TacticalChoice;}
export interface SavedChoiceView extends SavedTacticsChoice {effective:EffectiveLineup;}

async function ready(tx:TacticsTransaction,context:SaveContext) {
  if(await tx.tactics.isWorldAdvanceProcessing(context))throw new SaveLifecycleConflictError("Aguarde o calendário concluir os efeitos deste dia.");
  const record=await tx.lifecycle.findForCareer(context);
  if(!record)throw new SaveNotFoundError();
  if(record.state!=="ready"||!record.worldDate||![1,2].includes(record.saveSchemaVersion))throw new SaveLifecycleConflictError("A carreira precisa estar pronta e em formato compatível.");
  return {...record,worldDate:record.worldDate};
}
const stablePlayers=(players:AssessmentPlayer[])=>[...players].sort((a,b)=>a.occurrenceId.localeCompare(b.occurrenceId));
function isEligible(player:AssessedPlayer|undefined):boolean{return !!player&&["eligible","competition_pending"].includes(player.availability.status)&&player.availability.reasons.length===0;}
function fullOrder(raw:Lineup,players:AssessedPlayer[]):string[] {
  const availableIds=stablePlayers(players).map(player=>player.occurrenceId);
  const source=raw.rosterOrder??[...raw.reserves,...raw.starters.map(player=>player.occurrenceId)];
  return [...new Set([...source,...availableIds])];
}
export function resolveLineup(raw:Lineup,players:AssessedPlayer[],blockedNames:Map<string,string>):EffectiveLineup {
  const byId=new Map(players.map(player=>[player.occurrenceId,player]));
  const rosterOrder=fullOrder(raw,players);
  const starters:EffectiveFieldPlayer[]=raw.starters.map(player=>{
    const current=byId.get(player.occurrenceId);
    if(isEligible(current))return {...player};
    const reasons=current?.availability.reasons??["not_contracted_to_club"];
    return {...player,occurrenceId:null,blockedPlayerId:player.occurrenceId,blockedPlayerName:current?.name??blockedNames.get(player.occurrenceId)??null,blockingReasons:[...reasons]};
  });
  if(raw.starters.length<11){
    const formation=formations.find(item=>item.id===raw.formation),occupiedRoles=new Set(raw.starters.map(player=>player.roleId).filter((id):id is string=>!!id));
    for(const slot of (formation?.slots??[]).filter(item=>!occupiedRoles.has(item.id)).slice(0,11-raw.starters.length))
      starters.push({...slot,occurrenceId:null,blockingReasons:["insufficient_eligible_players"]});
  }
  const activeStarters=new Set(starters.flatMap(player=>player.occurrenceId?[player.occurrenceId]:[]));
  const selected=new Set(activeStarters);
  const reserves:string[]=[];
  const append=(id:string)=>{if(reserves.length<15&&!selected.has(id)&&isEligible(byId.get(id))){reserves.push(id);selected.add(id);}};
  for(const id of raw.reserves)append(id);
  for(const id of rosterOrder)append(id);
  return {formation:raw.formation,starters,reserves,rosterOrder,tactic:{...raw.tactic}};
}
function blockedNames(players:AssessedPlayer[]):Map<string,string> {return new Map(players.map(player=>[player.occurrenceId,player.name]));}

async function readView(tx:TacticsTransaction,context:SaveContext,save:Awaited<ReturnType<typeof ready>>,match:MatchContext|null) {
  const confirmed=await tx.tactics.read(context,save.clubId);
  const origin=await tx.tactics.originDate(context);
  const roster=await tx.world.getRoster(context,save.clubId);
  const club=await tx.world.getClubProfile(context,save.clubId);
  const names=await tx.tactics.upcomingMatches(context,save.clubId,save.worldDate);
  const assessments:AssessedPlayer[]=roster.players.map(player=>{
    const status=eligibility(player,save.clubId,save.worldDate,origin,match);
    const enrich=(item:{competitionId:string;editionId:string;remainingMatches:number})=>{
      const edition=names.find(candidate=>candidate.competitionId===item.competitionId&&candidate.editionId===item.editionId);
      return {...item,competitionName:edition?.competitionName??item.competitionId};
    };
    return {...player,availability:{...status,suspendedCompetitions:status.suspendedCompetitions.map(enrich)}};
  });
  const preferredFormation=club.coach?.preferredFormation??null;
  const recommendation=recommendLineup({players:assessments.filter(isEligible),rosterOrder:assessments.map(player=>player.occurrenceId),preferredFormation,preferredStyle:club.coach?.preferredStyle??null});
  const selectedRaw=confirmed?.lineup??recommendation;
  const effectiveLineup=resolveLineup(selectedRaw,assessments,blockedNames(assessments));
  const choicesRaw=await tx.tactics.readChoices(context,save.clubId);
  const effectiveIds=effectiveLineup.starters.flatMap(player=>player.occurrenceId?[player.occurrenceId]:[]);
  const persistedIds=confirmed?[...confirmed.lineup.starters.map(player=>player.occurrenceId),...confirmed.lineup.reserves]:[];
  const checkedIds=[...new Set([...persistedIds,...effectiveIds,...effectiveLineup.reserves])];
  const displayPosition=match;
  const projected=assessments.map(player=>({
    occurrenceId:player.occurrenceId,name:player.name,clubId:player.clubId,overall:player.overall,primaryPosition:player.primaryPosition,
    secondaryPositions:player.secondaryPositions,availability:player.availability,
    adaptation:positions.map(position=>adaptation(player,position))
  }));
  const unavailable=await Promise.all([...new Set([
    ...(confirmed?.lineup.starters.map(player=>player.occurrenceId)??[]),...(confirmed?.lineup.reserves??[]),
    ...choicesRaw.flatMap(choice=>choice.starters.map(player=>player.occurrenceId))
  ].filter(id=>!assessments.some(player=>player.occurrenceId===id)))].map(async occurrenceId=>{
    try {const page=await tx.world.searchPlayers(context,{occurrenceIds:[occurrenceId],pageSize:1});return [occurrenceId,page.items[0]?.name??"Atleta não pertence mais ao elenco"] as const;}
    catch{return [occurrenceId,"Atleta não pertence mais ao elenco"] as const;}
  }));
  const absent=new Map(unavailable);
  // Re-resolve after looking up transferred players so open positions can name the missing athlete.
  const effective=resolveLineup(selectedRaw,assessments,absent);
  const resolvedChoices:SavedChoiceView[]=choicesRaw.map(choice=>({
    ...choice,effective:resolveLineup({formation:choice.formation,starters:choice.starters,reserves:[],rosterOrder:effective.rosterOrder,
      tactic:{style:effective.tactic.style,posture:choice.posture,tempo:effective.tactic.tempo}},assessments,absent)
  }));
  const coachStyle=club.coach?.preferredStyle??null;
  return {
    saveId:context.saveId,clubId:save.clubId,clubName:club.name,worldDate:save.worldDate,revision:save.revision.toString(),confirmed,
    effectiveLineup:effective,recommendation:resolveLineup(recommendation,assessments,absent),
    context:displayPosition?{status:"match_defined",match:displayPosition}:{status:"competition_pending",match:null},
    matches:names,
     supported:{formations,sectors,positions,tacticalDimensions,coordinates:{minimum:0.035,maximum:0.965,attackDirection:"increasing_y",sectorBoundary:"lower_inclusive_upper_exclusive_except_one"}},
    players:projected,confirmedAvailability:checkedIds.map(id=>{
      const player=assessments.find(item=>item.occurrenceId===id);
      return {occurrenceId:id,name:player?.name??absent.get(id)??"Atleta não pertence mais ao elenco",...player?.availability??{status:"ineligible",reasons:["not_contracted_to_club"]}};
    }),
    compatibility:compatibility(confirmed?.lineup.tactic??recommendation.tactic,coachStyle,assessments),choices:resolvedChoices
  };
}

async function validateParticipants(tx:TacticsTransaction,context:SaveContext,save:Awaited<ReturnType<typeof ready>>,lineup:Lineup,match:MatchContext|null,requireEligibility=true) {
  lineup=normalizeLineupRoles(lineup);validateLineup(lineup);
  const origin=await tx.tactics.originDate(context);const roster=await tx.world.getRoster(context,save.clubId);
  const players=roster.players.map(player=>({player,availability:eligibility(player,save.clubId,save.worldDate,origin,match)}));
  const byId=new Map(players.map(item=>[item.player.occurrenceId,item]));
  const issues=[];
  for(const id of [...lineup.starters.map(player=>player.occurrenceId),...lineup.reserves]){
    const current=byId.get(id);const assessment=current?.availability;
    if(!current||!assessment||requireEligibility&&!isEligible({...current.player,availability:assessment}))issues.push({occurrenceId:id,name:current?.player.name??"Atleta não pertence ao elenco",reasons:assessment?.reasons??["not_contracted_to_club"]});
  }
  if(issues.length)throw new TacticsError("players_ineligible","A escalação inclui atleta impedido ou sem vínculo ativo. Confira os nomes e motivos antes de salvar.",issues);
  const rosterOrder=[...new Set([...(lineup.rosterOrder??[]),...roster.players.map(player=>player.occurrenceId)])];
  const normalized:Lineup={...lineup,rosterOrder};
  validateLineup(normalized);
  return normalized;
}

export function createTacticsApplication(unit:UnitOfWork<TacticsTransaction>,ids:IdGenerator,hasher:PayloadHasher) {
  return {
    async summary(context:SaveContext) {
      return unit.execute(async tx=>{
        await tx.saves.lockAndFind(context);const save=await ready(tx,context);const match=await tx.tactics.match(context,save.clubId,save.worldDate);
        const view=await readView(tx,context,save,match);const lineup=view.effectiveLineup;
        const formation=formations.find(item=>item.id===lineup.formation);
        return {saveId:context.saveId,clubId:save.clubId,worldDate:save.worldDate,revision:save.revision.toString(),total:view.players.length,
          formation:lineup.formation,confirmation:view.confirmed?"confirmed":"coach_default",
          starters:lineup.starters.flatMap(player=>player.occurrenceId?[{...player,name:view.players.find(item=>item.occurrenceId===player.occurrenceId)?.name??"Atleta fora do elenco"}]:[]),
          pending:lineup.starters.filter(player=>!player.occurrenceId).map(player=>({position:formation?.slots.find(slot=>slot.id===player.roleId)?.label??"Vaga em aberto",playerName:player.blockedPlayerName??null,reasons:player.blockingReasons??[]}))};
      });
    },
    async read(context:SaveContext,matchId?:string|null) {
      return unit.execute(async tx=>{await tx.saves.lockAndFind(context);const save=await ready(tx,context);const match=await tx.tactics.match(context,save.clubId,save.worldDate,matchId);return readView(tx,context,save,match);});
    },
    async confirm(context:SaveContext,key:string,expectedRevision:bigint,lineup:Lineup,matchId:string|null) {
      return unit.execute(tx=>executeIdempotentCommand(tx,context,{idempotencyKey:key,commandType:"tactics.confirm",schemaVersion:1,expectedRevision,payload:{lineup:lineup as unknown as JsonValue,matchId}},async({commandId})=>{
        const save=await ready(tx,context);if(save.revision!==expectedRevision)throw new SaveRevisionConflictError(expectedRevision.toString(),save.revision.toString());
        const match=await tx.tactics.match(context,save.clubId,save.worldDate,matchId);const normalized=await validateParticipants(tx,context,save,lineup,match);
        const revision=await tx.saves.advanceRevision(context,expectedRevision);const confirmed={lineup:normalized,revision:revision.toString(),confirmedWorldDate:save.worldDate,matchId};
        await tx.tactics.write(context,save.clubId,confirmed);
        await tx.events.append(context,{eventType:"tactics.confirmed",schemaVersion:1,correlationId:commandId,causationId:commandId,aggregateRevision:revision,eventIndex:0,effectiveGameDate:save.worldDate,payload:{clubId:save.clubId,confirmed:confirmed as unknown as JsonValue}});
        return {saveId:context.saveId,clubId:save.clubId,revision:revision.toString(),confirmed} as unknown as JsonValue;
      },ids,hasher));
    },
    async saveChoice(context:SaveContext,key:string,expectedRevision:bigint,slotNumber:number,name:string|null,lineup:Lineup,replaceExisting:boolean) {
      return unit.execute(tx=>executeIdempotentCommand(tx,context,{idempotencyKey:key,commandType:"tactics.choice-save",schemaVersion:1,expectedRevision,payload:{slotNumber,name,lineup:lineup as unknown as JsonValue,replaceExisting}},async({commandId})=>{
        const save=await ready(tx,context);if(save.revision!==expectedRevision)throw new SaveRevisionConflictError(expectedRevision.toString(),save.revision.toString());
        if(!Number.isInteger(slotNumber)||slotNumber<1||slotNumber>3)throw new TacticsError("choice_slot_invalid","Escolha uma das três vagas técnicas.");
        const existing=await tx.tactics.readChoice(context,save.clubId,slotNumber);
        if(existing&&!replaceExisting)throw new TacticsError("choice_exists","Esta vaga já contém uma escolha. Confirme a substituição pelo nome antes de atualizar.",{slotNumber,name:existing.name});
        if(!existing&&replaceExisting)throw new TacticsError("choice_changed","A vaga escolhida foi liberada por outra aba. Atualize a tela e tente novamente.",{slotNumber});
        if(!lineup.starters||lineup.starters.length!==11)throw new TacticsError("choice_requires_eleven","Salve uma escolha com onze titulares preenchidos.");
        const valid=await validateParticipants(tx,context,save,{...lineup,reserves:[]},null,false);
        const roster=await tx.world.getRoster(context,save.clubId),byId=new Map(roster.players.map(player=>[player.occurrenceId,player])),origin=await tx.tactics.originDate(context);
        const invalidChoicePlayers=valid.starters.filter(player=>{
          const current=byId.get(player.occurrenceId);
          if(!current||current.clubId!==save.clubId||!current.contract)return true;
          return eligibility(current,save.clubId,save.worldDate,origin,null).reasons.some(reason=>reason==="not_contracted_to_club"||reason==="contract_not_active_on_date"||reason==="contract_dates_unknown");
        });
        if(invalidChoicePlayers.length)throw new TacticsError("choice_players_outside_club","Uma escolha técnica precisa ter onze atletas com vínculo ativo neste clube.",invalidChoicePlayers.map(player=>({occurrenceId:player.occurrenceId,name:byId.get(player.occurrenceId)?.name??"Atleta",reasons:["not_contracted_to_club"]})));
        const choiceName=name?.trim()||`Escolha ${slotNumber}`;if(choiceName.length>80)throw new TacticsError("choice_name_invalid","O nome da escolha pode ter até 80 caracteres.");
        const revision=await tx.saves.advanceRevision(context,expectedRevision);
        const choice:SavedTacticsChoice={slotNumber,name:choiceName,sourceSha256:save.catalogVersion,clubId:save.clubId,revision:revision.toString(),
          formation:valid.formation,posture:valid.tactic.posture,starters:valid.starters};
        await tx.tactics.writeChoice(context,choice);
        await tx.events.append(context,{eventType:"tactics.choice-saved",schemaVersion:1,correlationId:commandId,causationId:commandId,aggregateRevision:revision,eventIndex:0,effectiveGameDate:save.worldDate,payload:{clubId:save.clubId,slotNumber,name:choiceName,formation:choice.formation}});
        return {revision:revision.toString(),choice} as unknown as JsonValue;
      },ids,hasher));
    },
    async deleteChoice(context:SaveContext,key:string,expectedRevision:bigint,slotNumber:number) {
      return unit.execute(tx=>executeIdempotentCommand(tx,context,{idempotencyKey:key,commandType:"tactics.choice-delete",schemaVersion:1,expectedRevision,payload:{slotNumber}},async({commandId})=>{
        const save=await ready(tx,context);if(save.revision!==expectedRevision)throw new SaveRevisionConflictError(expectedRevision.toString(),save.revision.toString());
        if(!Number.isInteger(slotNumber)||slotNumber<1||slotNumber>3)throw new TacticsError("choice_slot_invalid","Escolha uma das três vagas técnicas.");
        const existing=await tx.tactics.readChoice(context,save.clubId,slotNumber);if(!existing)throw new TacticsError("choice_not_found","A escolha já não está guardada nesta vaga.");
        const revision=await tx.saves.advanceRevision(context,expectedRevision);await tx.tactics.deleteChoice(context,save.clubId,slotNumber);
        await tx.events.append(context,{eventType:"tactics.choice-deleted",schemaVersion:1,correlationId:commandId,causationId:commandId,aggregateRevision:revision,eventIndex:0,effectiveGameDate:save.worldDate,payload:{clubId:save.clubId,slotNumber,name:existing.name}});
        return {revision:revision.toString(),deletedSlot:slotNumber} as unknown as JsonValue;
      },ids,hasher));
    }
  };
}
export type TacticsApplication=ReturnType<typeof createTacticsApplication>;

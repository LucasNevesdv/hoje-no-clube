import type { AlignmentDefinition } from "../../../src/modules/world-initialization/domain/pre-entry-sport.js";
import { prepareSchedule } from "../../../src/modules/world-initialization/domain/pre-entry-sport.js";
export function alignmentDefinition(kind: "annual" | "crossed", year: number): AlignmentDefinition {
  const crossed = kind === "crossed";
  const start = `${year}-${crossed ? "07" : "01"}-01`;
  const end = `${year + (crossed ? 1 : 0)}-${crossed ? "06-30" : "12-31"}`;
  const ids = Array.from({length:4},(_,i)=>`alignment-${crossed ? 1 : 0}-${i}`);
  const unknown = {status:"unknown" as const,reason:"Synthetic fixture"};
  const definition: AlignmentDefinition = {edition:{
    id:`${kind}-${year}`,competitionId:kind,seasonLabel:crossed ? `${year}/${String(year+1).slice(-2)}` : String(year),
    calendar:{kind:crossed ? "cross_year" : "annual",startYear:year,endYear:year+(crossed?1:0),
      officialStart:{status:"approved",value:start,decisionRef:"test-fixture",rationale:"Synthetic"},
      officialEnd:{status:"approved",value:end,decisionRef:"test-fixture",rationale:"Synthetic"},
      transferWindows:unknown,phasePeriods:{status:"approved",value:[{phaseId:"league",period:{startDate:start,endDate:end}}],decisionRef:"test-fixture",rationale:"Synthetic"}},
    participantRoutes:[{id:"clubs",slots:4,source:{kind:"club_ids",clubIds:ids}}],format:"round_robin",
    phases:[{id:"league",name:"League",format:"round_robin",groups:[{id:"all",name:"All",participantClubIds:ids}],roundRobin:{legsPerPairing:2,pointsForWin:3,pointsForDraw:1,pointsForLoss:0,tiebreakers:["wins","goal_difference","goals_for"]}}],
    transitions:[],qualifications:[],promotionRelegation:[],substitutions:unknown,sources:[],
    discipline:{yellowCardsForSuspension:3,redCardSuspensionMatches:1,secondYellowDismissalSuspensionMatches:1,suspensionCompetitionScope:"same_competition",secondYellowDismissalCountsTowardAggregate:false,secondYellowDismissalPreservesPriorBalance:true,directRedPreservesPriorYellowBalance:true,resetYellowCountWhenThresholdReached:true,resetAtEditionStart:true,resetAtPhaseChange:false,approvedBy:"D01"}
  }};
  const dates=crossed ? [`${year}-07-01`,`${year}-10-01`,`${year+1}-01-01`,`${year+1}-02-01`,`${year+1}-04-01`,`${year+1}-06-01`] : [`${year}-01-01`,`${year}-03-01`,`${year}-07-01`,`${year}-08-01`,`${year}-10-01`,`${year}-12-01`];
  definition.datedMatches=prepareSchedule(definition).map(match=>({...match,date:dates[match.round-1]!}));
  return definition;
}

import { adaptation, type AssessmentPlayer } from "./player-assessment.js";
import { formations, object, type FormationDefinition, type Lineup, type Position, type TacticalChoice } from "./lineup.js";

const styleMap:Record<string,TacticalChoice["style"]>={contra_ataque:"counter_attack",posse_controle:"possession",reativo_defensivo:"reactive",vertical:"vertical",proposicao_ofensiva:"offensive_proposition",equilibrado:"balanced"};

function assignment(scores:number[][]):number[] {
  const n=scores.length,m=scores[0]?.length??0;
  if(!n||m<n)throw new Error("A seleção precisa de pelo menos uma opção por vaga.");
  const u=Array(n+1).fill(0) as number[],v=Array(m+1).fill(0) as number[],p=Array(m+1).fill(0) as number[],way=Array(m+1).fill(0) as number[];
  for(let i=1;i<=n;i++){
    p[0]=i;let j0=0;const minv=Array(m+1).fill(Number.POSITIVE_INFINITY) as number[],used=Array(m+1).fill(false) as boolean[];
    do{
      used[j0]=true;const i0=p[j0];let delta=Number.POSITIVE_INFINITY,j1=0;
      for(let j=1;j<=m;j++)if(!used[j]){const cost=-scores[i0-1][j-1],cur=cost-u[i0]-v[j];if(cur<minv[j]){minv[j]=cur;way[j]=j0;}if(minv[j]<delta){delta=minv[j];j1=j;}}
      for(let j=0;j<=m;j++)if(used[j]){u[p[j]]+=delta;v[j]-=delta;}else minv[j]-=delta;
      j0=j1;
    }while(p[j0]!==0);
    do{const j1=way[j0];p[j0]=p[j1];j0=j1;}while(j0!==0);
  }
  const result=Array(n).fill(-1) as number[];for(let j=1;j<=m;j++)if(p[j])result[p[j]-1]=j-1;return result;
}

export type AssessPosition = (player: AssessmentPlayer, position: Position) => Pick<ReturnType<typeof adaptation>, "projectedOverall" | "role">;

function cachedAssessment(assess: AssessPosition): AssessPosition {
  const byPlayer = new Map<AssessmentPlayer, Partial<Record<Position, ReturnType<AssessPosition>>>>();
  return (player, position) => {
    let row = byPlayer.get(player);
    if (!row) {
      row = {};
      byPlayer.set(player, row);
    }
    return row[position] ??= assess(player, position);
  };
}

function score(player:AssessmentPlayer,assessed:ReturnType<AssessPosition>,index:number):number {
  const role=assessed.role==="primary"?9000:assessed.role==="secondary"?3500:0;
  const condition=object(player.initialState).condicao_fisica;
  const fitness=typeof condition==="number"&&Number.isFinite(condition)?Math.max(0,Math.min(100,condition)):60;
  return assessed.projectedOverall*100+role+fitness+(100-index)/1000;
}

function solve(formation:FormationDefinition, players:readonly AssessmentPlayer[], hasKeeper:boolean,
  scoresFor:(position:Position,slots:number)=>number[]):{starters:Lineup["starters"];score:number;chosen:string[]} {
  const slots=hasKeeper?formation.slots:formation.slots.filter(slot=>slot.position!=="GK");
  const scores=slots.map(slot=>scoresFor(slot.position,slots.length));
  const chosen=assignment(scores);let total=0;
  const starters=slots.flatMap((slot,index)=>{
    const player=players[chosen[index]];if(!player||player.occurrenceId.startsWith("\u0000empty-"))return [];
    total+=scores[index][chosen[index]];
    return [{occurrenceId:player.occurrenceId,position:slot.position,x:slot.x,y:slot.y,roleId:slot.id}];
  });
  return {starters,score:total,chosen:starters.map(player=>player.occurrenceId)};
}

function bench(players:AssessmentPlayer[],chosen:Set<string>,assess:AssessPosition):string[] {
  const candidates=players.filter(player=>!chosen.has(player.occurrenceId));
  const remaining=new Map(candidates.map(player=>[player.occurrenceId,player]));const result:string[]=[];
  const coverage:Position[][]=[["GK"],["CB","RB","LB","RWB","LWB"],["CDM","CM","CAM","RM","LM"],["RW","LW","CF","ST"]];
  for(const positions of coverage){
    const best=[...remaining.values()].map(player=>({player,value:Math.max(...positions.map(position=>{
      const rated = assess(player, position);
      return rated.projectedOverall * 100 + (rated.role === "primary" ? 600 : rated.role === "secondary" ? 250 : 0);
    }))}))
      .sort((a,b)=>b.value-a.value||a.player.occurrenceId.localeCompare(b.player.occurrenceId))[0];
    if(best){result.push(best.player.occurrenceId);remaining.delete(best.player.occurrenceId);}
  }
  return [...result,...[...remaining.keys()].sort((a,b)=>{
    const left=remaining.get(a)!,right=remaining.get(b)!;return right.overall-left.overall||a.localeCompare(b);
  })].slice(0,15);
}

export function recommendLineup(input:{players:AssessmentPlayer[];rosterOrder:string[];preferredFormation:string|null;preferredStyle:string|null},
  assessPosition: AssessPosition = adaptation):Lineup {
  const available=input.players.filter(player=>player.clubId!==null&&player.contract!==null)
    .sort((a,b)=>a.occurrenceId.localeCompare(b.occurrenceId));
  const hasKeeper=available.some(player=>player.primaryPosition==="GK"||player.secondaryPositions.includes("GK"));
  const assess = cachedAssessment(assessPosition);
  const scores: Partial<Record<Position, number[]>> = {};
  const scoresFor = (position: Position, slots: number) => {
    const row = scores[position] ??= available.map((player, index) => player.occurrenceId.startsWith("\u0000empty-") ?
      -1_000_000 : score(player, assess(player, position), index));
    return row.length < slots ? [...row, ...Array<number>(slots - row.length).fill(-1_000_000)] : row;
  };
  const candidates=formations.map(formation=>({formation,result:solve(formation,available,hasKeeper,scoresFor)}));
  const best=candidates.reduce((winner,candidate)=>candidate.result.score>winner.result.score?candidate:winner,candidates[0]!);
  const preferred=candidates.find(candidate=>candidate.formation.id===input.preferredFormation);
  const selected=preferred&&available.length>=11&&hasKeeper&&preferred.result.score>=best.result.score*0.99?preferred:best;
  const result=selected.result,style=styleMap[input.preferredStyle??""]??"balanced",reserves=bench(available,new Set(result.chosen),assess);
  const availableIds=new Set(available.map(player=>player.occurrenceId)),reserveIds=new Set(reserves),starterIds=new Set(result.chosen);
  const rosterOrder=[...reserves,...input.rosterOrder.filter(id=>availableIds.has(id)&&!reserveIds.has(id)&&!starterIds.has(id)),...result.chosen,...input.rosterOrder.filter(id=>!availableIds.has(id))];
  return {formation:selected.formation.id,starters:result.starters,reserves,rosterOrder,
    tactic:{style,posture:"balanced",tempo:"balanced"}};
}

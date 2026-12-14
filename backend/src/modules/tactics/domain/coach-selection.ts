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

function score(player:AssessmentPlayer,position:Position,index:number):number {
  const assessed=adaptation(player,position);const role=assessed.role==="primary"?9000:assessed.role==="secondary"?3500:0;
  const condition=object(player.initialState).condicao_fisica;
  const fitness=typeof condition==="number"&&Number.isFinite(condition)?Math.max(0,Math.min(100,condition)):60;
  return assessed.projectedOverall*100+role+fitness+(100-index)/1000;
}

function solve(formation:FormationDefinition,available:AssessmentPlayer[]):{starters:Lineup["starters"];score:number;chosen:string[]} {
  const hasKeeper=available.some(player=>player.primaryPosition==="GK"||player.secondaryPositions.includes("GK"));
  const slots=hasKeeper?formation.slots:formation.slots.filter(slot=>slot.position!=="GK");
  const players=[...available].sort((a,b)=>a.occurrenceId.localeCompare(b.occurrenceId));
  const candidates=players.length<slots.length
    ? [...players,...Array.from({length:slots.length-players.length},(_,i)=>({occurrenceId:`\u0000empty-${i}`} as AssessmentPlayer))]
    : players;
  const scores=slots.map(slot=>candidates.map((player,index)=>player.occurrenceId.startsWith("\u0000empty-")?-1_000_000:score(player,slot.position,index)));
  const chosen=assignment(scores);let total=0;
  const starters=slots.flatMap((slot,index)=>{
    const player=candidates[chosen[index]];if(!player||player.occurrenceId.startsWith("\u0000empty-"))return [];
    total+=scores[index][chosen[index]];
    return [{occurrenceId:player.occurrenceId,position:slot.position,x:slot.x,y:slot.y,roleId:slot.id}];
  });
  return {starters,score:total,chosen:starters.map(player=>player.occurrenceId)};
}

function bench(players:AssessmentPlayer[],chosen:Set<string>):string[] {
  const candidates=players.filter(player=>!chosen.has(player.occurrenceId)).sort((a,b)=>a.occurrenceId.localeCompare(b.occurrenceId));
  const remaining=new Map(candidates.map(player=>[player.occurrenceId,player]));const result:string[]=[];
  const coverage:Position[][]=[["GK"],["CB","RB","LB","RWB","LWB"],["CDM","CM","CAM","RM","LM"],["RW","LW","CF","ST"]];
  for(const positions of coverage){
    const best=[...remaining.values()].map(player=>({player,value:Math.max(...positions.map(position=>adaptation(player,position).projectedOverall*100+(adaptation(player,position).role==="primary"?600:adaptation(player,position).role==="secondary"?250:0)))}))
      .sort((a,b)=>b.value-a.value||a.player.occurrenceId.localeCompare(b.player.occurrenceId))[0];
    if(best){result.push(best.player.occurrenceId);remaining.delete(best.player.occurrenceId);}
  }
  return [...result,...[...remaining.keys()].sort((a,b)=>{
    const left=remaining.get(a)!,right=remaining.get(b)!;return right.overall-left.overall||a.localeCompare(b);
  })].slice(0,15);
}

export function recommendLineup(input:{players:AssessmentPlayer[];rosterOrder:string[];preferredFormation:string|null;preferredStyle:string|null}):Lineup {
  const available=input.players.filter(player=>player.clubId!==null&&player.contract!==null);
  const candidates=formations.map(formation=>({formation,result:solve(formation,available)}));
  const best=candidates.reduce((winner,candidate)=>candidate.result.score>winner.result.score?candidate:winner,candidates[0]!);
  const preferred=candidates.find(candidate=>candidate.formation.id===input.preferredFormation);
  const hasKeeper=available.some(player=>player.primaryPosition==="GK"||player.secondaryPositions.includes("GK"));
  const selected=preferred&&available.length>=11&&hasKeeper&&preferred.result.score>=best.result.score*0.99?preferred:best;
  const result=selected.result,style=styleMap[input.preferredStyle??""]??"balanced",reserves=bench(available,new Set(result.chosen));
  const availableIds=new Set(available.map(player=>player.occurrenceId)),reserveIds=new Set(reserves),starterIds=new Set(result.chosen);
  const rosterOrder=[...reserves,...input.rosterOrder.filter(id=>availableIds.has(id)&&!reserveIds.has(id)&&!starterIds.has(id)),...result.chosen,...input.rosterOrder.filter(id=>!availableIds.has(id))];
  return {formation:selected.formation.id,starters:result.starters,reserves,rosterOrder,
    tactic:{style,posture:"balanced",tempo:"balanced"}};
}

import { adaptationScore, maximumPositionOverall, type AssessmentPlayer } from "./player-assessment.js";
import { formations, object, type FormationDefinition, type Lineup, type Position, type TacticalChoice } from "./lineup.js";

const styleMap:Record<string,TacticalChoice["style"]>={contra_ataque:"counter_attack",posse_controle:"possession",reativo_defensivo:"reactive",vertical:"vertical",proposicao_ofensiva:"offensive_proposition",equilibrado:"balanced"};

function assignmentWorkspace(slots: number, players: number) {
  return {
    u: new Float64Array(slots + 1), v: new Float64Array(players + 1), p: new Int32Array(players + 1),
    way: new Int32Array(players + 1), minv: new Float64Array(players + 1), used: new Uint8Array(players + 1)
  };
}

function assignment(scores: number[][], {u,v,p,way,minv,used}: ReturnType<typeof assignmentWorkspace>):number[] {
  const n=scores.length,m=scores[0]?.length??0;
  if(!n||m<n)throw new Error("A seleção precisa de pelo menos uma opção por vaga.");
  u.fill(0);v.fill(0);p.fill(0);way.fill(0);
  for(let i=1;i<=n;i++){
    p[0]=i;let j0=0;minv.fill(Number.POSITIVE_INFINITY);used.fill(0);
    do{
      used[j0]=1;const i0=p[j0];let delta=Number.POSITIVE_INFINITY,j1=0;
      for(let j=1;j<=m;j++)if(!used[j]){const cost=-scores[i0-1][j-1],cur=cost-u[i0]-v[j];if(cur<minv[j]){minv[j]=cur;way[j]=j0;}if(minv[j]<delta){delta=minv[j];j1=j;}}
      for(let j=0;j<=m;j++)if(used[j]){u[p[j]]+=delta;v[j]-=delta;}else minv[j]-=delta;
      j0=j1;
    }while(p[j0]!==0);
    do{const j1=way[j0];p[j0]=p[j1];j0=j1;}while(j0!==0);
  }
  const result=Array(n).fill(-1) as number[];for(let j=1;j<=m;j++)if(p[j])result[p[j]-1]=j-1;return result;
}

export type AssessPosition = (player: AssessmentPlayer, position: Position) => ReturnType<typeof adaptationScore>;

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

function fitness(player: AssessmentPlayer): number {
  const condition=object(player.initialState).condicao_fisica;
  return typeof condition==="number"&&Number.isFinite(condition)?Math.max(0,Math.min(100,condition)):60;
}

function score(assessed: ReturnType<AssessPosition>, condition: number, index: number): number {
  const role=assessed.role==="primary"?9000:assessed.role==="secondary"?3500:0;
  return assessed.projectedOverall*100+role+condition+(100-index)/1000;
}

type FormationSlot = FormationDefinition["slots"][number];
type ScoredFormation = { formation: FormationDefinition; slots: readonly FormationSlot[]; indexes: number[]; score: number };

function bench(players:AssessmentPlayer[],chosen:Set<string>,assess:AssessPosition):string[] {
  const remaining = new Map(players.filter(player => !chosen.has(player.occurrenceId))
    .map(player => [player.occurrenceId, player]));
  const result: string[] = [];
  const coverage: Position[][] = [["GK"], ["CB","RB","LB","RWB","LWB"], ["CDM","CM","CAM","RM","LM"], ["RW","LW","CF","ST"]];
  for (const positions of coverage) {
    let best: AssessmentPlayer | undefined;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const player of remaining.values()) {
      let value = Number.NEGATIVE_INFINITY;
      for (const position of positions) {
        const rated = assess(player, position);
        value = Math.max(value, rated.projectedOverall * 100 + (rated.role === "primary" ? 600 : rated.role === "secondary" ? 250 : 0));
      }
      if (!best || value > bestScore || (value === bestScore && player.occurrenceId.localeCompare(best.occurrenceId) < 0)) {
        best = player;
        bestScore = value;
      }
    }
    if (best) {
      result.push(best.occurrenceId);
      remaining.delete(best.occurrenceId);
    }
  }
  const others = [...remaining.values()].sort((a,b) => b.overall - a.overall || a.occurrenceId.localeCompare(b.occurrenceId));
  return result.concat(others.map(player => player.occurrenceId)).slice(0, 15);
}

export function recommendLineup(input:{players:AssessmentPlayer[];rosterOrder:string[];preferredFormation:string|null;preferredStyle:string|null},
  assessPosition: AssessPosition = adaptationScore,
  upperOverall: ((player: AssessmentPlayer) => number) | undefined = assessPosition === adaptationScore ? maximumPositionOverall : undefined):Lineup {
  const available=input.players.filter(player=>player.clubId!==null&&player.contract!==null)
    .sort((a,b)=>a.occurrenceId.localeCompare(b.occurrenceId));
  const hasKeeper=available.some(player=>player.primaryPosition==="GK"||player.secondaryPositions.includes("GK"));
  const assess = cachedAssessment(assessPosition);
  const scores: Partial<Record<Position, { row: number[]; highest: number }>> = {};
  const slotCount = hasKeeper ? 11 : 10;
  const scoreWidth = Math.max(slotCount, available.length);
  const chosenWorkspace = assignmentWorkspace(slotCount, scoreWidth);
  const realPlayer = available.map(player => !player.occurrenceId.startsWith("\u0000empty-"));
  const conditions = available.map((player, index) => realPlayer[index] ? fitness(player) : 0);
  const scoresFor = (position: Position) => {
    const cached = scores[position];
    if (cached) return cached;
    const row = Array<number>(scoreWidth).fill(-1_000_000);
    let highest = 0;
    for (let index = 0; index < available.length; index++) {
      if (realPlayer[index]) {
        row[index] = score(assess(available[index]!, position), conditions[index]!, index);
        highest = Math.max(highest, row[index]);
      }
    }
    return scores[position] = { row, highest };
  };
  const solve = (formation: FormationDefinition, slots: readonly FormationSlot[], matrix: number[][]): ScoredFormation => {
    const indexes = assignment(matrix, chosenWorkspace);
    const total = indexes.reduce((sum, chosen, slot) => realPlayer[chosen] ? sum + matrix[slot]![chosen]! : sum, 0);
    return { formation, slots, indexes, score: total };
  };
  const preferredFormation = hasKeeper && available.length >= 11
    ? formations.find(formation => formation.id === input.preferredFormation) : undefined;
  const preferred = preferredFormation ? solve(preferredFormation, preferredFormation.slots,
    preferredFormation.slots.map(slot => scoresFor(slot.position).row)) : undefined;
  // Each player can occupy only one slot. Rounding fitness upward and allowing a whole point
  // for the <=0.1 tie break gives an integer ceiling, regardless of slot summation order.
  let preferredWins = false;
  if (preferred && upperOverall) {
    const maxima = available.map((player,index) => realPlayer[index]
      ? 9001 + 100 * upperOverall(player) + Math.ceil(conditions[index]!) : 0);
    maxima.sort((left,right) => right - left);
    const ceiling = maxima.slice(0,slotCount).reduce((sum, value) => sum + value, 0);
    preferredWins = preferred.score >= ceiling * 0.99;
  }
  let best: ScoredFormation | undefined;
  for (const formation of preferredWins ? [] : formations) {
    if (preferred && formation === preferred.formation) {
      if (!best || preferred.score > best.score) best = preferred;
      continue;
    }
    const slots = hasKeeper ? formation.slots : formation.slots.filter(slot => slot.position !== "GK");
    const rows = slots.map(slot => scoresFor(slot.position));
    // An assignment can earn at most the highest score per slot. An unfilled slot contributes zero.
    // Add in slot order, as below, to preserve the floating-point bound and the first-formation tie break.
    if (best && rows.reduce((upper, row) => upper + row.highest, 0) <= best.score) continue;
    const matrix = rows.map(row => row.row);
    const candidate = solve(formation, slots, matrix);
    if (!best || candidate.score > best.score) best = candidate;
  }
  const selected = preferred && (preferredWins || preferred.score >= best!.score * 0.99) ? preferred : best!;
  const starters = selected.slots.flatMap((slot, index) => {
    const chosen = selected.indexes[index]!;
    return realPlayer[chosen] ? [{ occurrenceId: available[chosen]!.occurrenceId, position: slot.position,
      x: slot.x, y: slot.y, roleId: slot.id }] : [];
  });
  const chosen = starters.map(player => player.occurrenceId);
  const style=styleMap[input.preferredStyle??""]??"balanced",reserves=bench(available,new Set(chosen),assess);
  const availableIds=new Set(available.map(player=>player.occurrenceId)),reserveIds=new Set(reserves),starterIds=new Set(chosen);
  const rosterOrder=[...reserves,...input.rosterOrder.filter(id=>availableIds.has(id)&&!reserveIds.has(id)&&!starterIds.has(id)),...chosen,...input.rosterOrder.filter(id=>!availableIds.has(id))];
  return {formation:selected.formation.id,starters,reserves,rosterOrder,
    tactic:{style,posture:"balanced",tempo:"balanced"}};
}

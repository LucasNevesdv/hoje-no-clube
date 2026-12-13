export const positions = ["GK","CB","RB","LB","RWB","LWB","CDM","CM","CAM","RM","LM","RW","LW","CF","ST"] as const;
export type Position = typeof positions[number];
export type Sector = "goalkeeper" | "defence" | "midfield" | "attack";
// Attack points towards y=1. Lower bounds are inclusive, upper bounds exclusive except y=1.
export const sectors = [
  {id:"goalkeeper",minimumY:0,maximumY:0.15,positions:["GK"]},
  {id:"defence",minimumY:0.15,maximumY:0.4,positions:["CB","RB","LB","RWB","LWB"]},
  {id:"midfield",minimumY:0.4,maximumY:0.7,positions:["CDM","CM","CAM","RM","LM"]},
  {id:"attack",minimumY:0.7,maximumY:1,positions:["RW","LW","CF","ST"]}
] as const;
export const formations = [
  {id:"4-3-3",counts:{goalkeeper:1,defence:4,midfield:3,attack:3}},
  {id:"4-4-2",counts:{goalkeeper:1,defence:4,midfield:4,attack:2}},
  {id:"3-5-2",counts:{goalkeeper:1,defence:3,midfield:5,attack:2}},
  {id:"5-3-2",counts:{goalkeeper:1,defence:5,midfield:3,attack:2}},
  {id:"4-2-3-1",counts:{goalkeeper:1,defence:4,midfield:5,attack:1},midfieldBands:[{minimumY:0.4,maximumY:0.55,count:2},{minimumY:0.55,maximumY:0.7,count:3}]}
] as const;
export const tacticalDimensions = {
  styles:["reactive","counter_attack","possession","vertical","offensive_proposition","balanced"],
  postures:["defensive","balanced","attacking"],
  tempos:["controlled","balanced","fast"]
} as const;
export interface TacticalChoice { style:typeof tacticalDimensions.styles[number];posture:typeof tacticalDimensions.postures[number];tempo:typeof tacticalDimensions.tempos[number] }
export interface FieldPlayer { occurrenceId:string;position:Position;x:number;y:number }
export interface Lineup { formation:string;starters:FieldPlayer[];reserves:string[];tactic:TacticalChoice }
export class TacticsError extends Error {
  constructor(readonly code:string,message:string,readonly details:unknown = null) {super(message);}
}
export function object(value:unknown):Record<string,unknown> {
  return typeof value==="object" && value!==null && !Array.isArray(value) ? value as Record<string,unknown> : {};
}
export function positionSector(position:Position):Sector {
  return sectors.find(s=>(s.positions as readonly string[]).includes(position))!.id;
}
export function validateLineup(input:Lineup):void {
  const formation=formations.find(f=>f.id===input.formation);
  if(!formation) throw new TacticsError("formation_invalid","Formação não suportada.");
  if(!Array.isArray(input.starters)||input.starters.length!==11) throw new TacticsError("starters_count_invalid","Confirme exatamente onze titulares.");
  if(!Array.isArray(input.reserves)||input.reserves.length>15) throw new TacticsError("related_count_invalid","São permitidos até 26 relacionados, incluindo os onze titulares.");
  const ids=[...input.starters.map(p=>p.occurrenceId),...input.reserves];
  if(ids.some(id=>typeof id!=="string"||!id.trim()||id.length>200)||new Set(ids).size!==ids.length) throw new TacticsError("duplicate_or_invalid_occurrence","Cada ocorrência deve aparecer uma única vez entre titulares e reservas.");
  const counts:Record<Sector,number>={goalkeeper:0,defence:0,midfield:0,attack:0};
  for(const player of input.starters) {
    if(!positions.includes(player.position)) throw new TacticsError("position_invalid","Posição não suportada.");
    const sector=sectors.find(s=>s.id===positionSector(player.position))!;
    if(!Number.isFinite(player.x)||!Number.isFinite(player.y)||player.x<0||player.x>1||player.y<sector.minimumY||player.y>1||
      (sector.maximumY<1 && player.y>=sector.maximumY)) throw new TacticsError("position_outside_sector","Posicione o atleta dentro do setor da função escolhida.",{occurrenceId:player.occurrenceId,sector:sector.id});
    counts[sector.id]++;
  }
  if(Object.entries(formation.counts).some(([sector,count])=>counts[sector as Sector]!==count)) throw new TacticsError("formation_sector_count_invalid","A quantidade de atletas por setor não corresponde à formação.",{expected:formation.counts,actual:counts});
  if("midfieldBands" in formation && formation.midfieldBands.some(b=>input.starters.filter(p=>p.y>=b.minimumY&&p.y<b.maximumY).length!==b.count))throw new TacticsError("formation_band_count_invalid","No 4-2-3-1, mantenha dois meias na faixa recuada e três na faixa avançada.");
  if(!input.tactic||!tacticalDimensions.styles.includes(input.tactic.style)||!tacticalDimensions.postures.includes(input.tactic.posture)||!tacticalDimensions.tempos.includes(input.tactic.tempo)) throw new TacticsError("tactic_invalid","Escolha estilo, postura e ritmo válidos.");
}

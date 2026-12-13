export const positions = ["GK","CB","RB","LB","RWB","LWB","CDM","CM","CAM","RM","LM","RW","LW","CF","ST"] as const;
export type Position = typeof positions[number];
export type Sector = "goalkeeper" | "defence" | "midfield" | "attack";
export interface FormationSlot {
  id:string; label:string; sector:Sector; position:Position; side:"left"|"center"|"right";
  x:number; y:number; minimumX:number; maximumX:number; minimumY:number; maximumY:number;
}
export interface FormationBand { id:string; sector:Sector; minimumY:number; maximumY:number; count:number }
export interface FormationDefinition {
  id:string; counts:Record<Sector,number>; bands:FormationBand[]; slots:FormationSlot[];
}
const bounds:Record<Sector,[number,number]>={goalkeeper:[0,0.15],defence:[0.15,0.4],midfield:[0.4,0.7],attack:[0.7,1]};
function band(id:string,sector:Sector,count:number,minimumY:number,maximumY:number,roles:Position[]):FormationBand&{roles:Position[]} {
  if (roles.length!==count) throw new Error(`Faixa ${id} sem posições completas.`);
  return {id,sector,count,minimumY,maximumY,roles};
}
function layout(id:string, midfield:FormationBand&{roles:Position[]}, attack:FormationBand&{roles:Position[]}, defence:Position[], extraMidfield?:Array<FormationBand&{roles:Position[]}>, extraAttack?:Array<FormationBand&{roles:Position[]}>):FormationDefinition {
  const midfieldLines=extraMidfield?[midfield,...extraMidfield]:[midfield];
  const attackLines=extraAttack?[attack,...extraAttack]:[attack];
  const lines=[band("goalkeeper","goalkeeper",1,0,0.15,["GK"]),band("defence","defence",defence.length,0.15,0.4,defence),...midfieldLines,...attackLines];
  const slots:FormationSlot[]=[];
  for(const current of lines){
    const y=current.sector==="goalkeeper"?0.07:(current.minimumY+current.maximumY)/2;
    current.roles.forEach((position,index)=>{
      const x=(index+1)/(current.count+1);
      slots.push({id:`${current.id}-${index+1}`,label:roleLabel(position,index,current.count),sector:current.sector,position,
        side:x<0.34?"left":x>0.66?"right":"center",x,y,minimumX:0.035,maximumX:0.965,
        minimumY:current.sector==="goalkeeper"?0:current.minimumY,maximumY:current.sector==="goalkeeper"?0.15:current.maximumY});
    });
  }
  const counts:Record<Sector,number>={goalkeeper:1,defence:defence.length,midfield:0,attack:0};
  for(const item of [...(extraMidfield?[midfield,...extraMidfield]:[midfield]),...(extraAttack?[attack,...extraAttack]:[attack])]) counts[item.sector]+=item.count;
  return {id,counts,bands:lines.map(({id:bandId,sector,minimumY,maximumY,count})=>({id:bandId,sector,minimumY,maximumY,count})),slots};
}
function roleLabel(position:Position,index:number,count:number):string {
  if(position==="CB"&&count>1)return index===0?"Zagueiro pela esquerda":index===count-1?"Zagueiro pela direita":"Zagueiro central";
  if(position==="CM"&&count>1)return index===0?"Meio-campista pela esquerda":index===count-1?"Meio-campista pela direita":"Meio-campista central";
  if(position==="CAM"&&count>1)return index===0?"Meia ofensivo pela esquerda":"Meia ofensivo pela direita";
  return ({GK:"Goleiro",CB:"Zagueiro",RB:"Lateral direito",LB:"Lateral esquerdo",RWB:"Ala direito",LWB:"Ala esquerdo",CDM:"Volante",CM:"Meio-campista",CAM:"Meia ofensivo",RM:"Meia direito",LM:"Meia esquerdo",RW:"Ponta direita",LW:"Ponta esquerda",CF:"Segundo atacante",ST:"Centroavante"} satisfies Record<Position,string>)[position];
}
const dm=(count:number,roles:Position[]=Array(count).fill("CM")):FormationBand&{roles:Position[]}=>band("midfield-deep","midfield",count,.42,.51,roles);
const mid=(count:number,roles:Position[]=Array(count).fill("CM")):FormationBand&{roles:Position[]}=>band("midfield","midfield",count,.51,.60,roles);
const am=(count:number,roles:Position[]=Array(count).fill("CAM")):FormationBand&{roles:Position[]}=>band("midfield-advanced","midfield",count,.60,.70,roles);
const atk=(count:number,roles:Position[]=Array(count).fill("ST"),id="attack"):FormationBand&{roles:Position[]}=>band(id,"attack",count,id==="attack-support"?.72:.84,id==="attack-support"?.82:.98,roles);
const D=(n:number,roles:Position[]):Position[]=>{if(n!==roles.length)throw new Error("Defesa sem posições completas");return roles;};

export const formations:FormationDefinition[]=[
  layout("6-3-1",dm(3,["CDM","CM","CDM"]),atk(1,["ST"]),D(6,["LB","CB","CB","CB","CB","RB"])),
  layout("5-4-1",mid(4,["LM","CM","CM","RM"]),atk(1,["ST"]),D(5,["LWB","CB","CB","CB","RWB"])),
  layout("5-3-2",mid(3,["CM","CM","CM"]),atk(2,["CF","ST"]),D(5,["LWB","CB","CB","CB","RWB"])),
  layout("5-2-2-1",dm(2,["CDM","CDM"]),atk(1,["ST"]),D(5,["LWB","CB","CB","CB","RWB"]),[am(2,["LM","RM"])]),
  layout("4-5-1",mid(5,["LM","CM","CM","CM","RM"]),atk(1,["ST"]),D(4,["LB","CB","CB","RB"])),
  layout("4-4-2",mid(4,["LM","CM","CM","RM"]),atk(2,["CF","ST"]),D(4,["LB","CB","CB","RB"])),
  layout("4-3-3",mid(3,["CDM","CM","CM"]),atk(3,["LW","ST","RW"]),D(4,["LB","CB","CB","RB"])),
  layout("4-2-1-3",dm(2,["CDM","CDM"]),atk(3,["LW","ST","RW"]),D(4,["LB","CB","CB","RB"]),[am(1,["CAM"])]),
  layout("4-1-2-3",dm(1,["CDM"]),atk(3,["LW","ST","RW"]),D(4,["LB","CB","CB","RB"]),[mid(2,["CM","CM"])]),
  layout("4-2-2-2",dm(2,["CDM","CDM"]),atk(2,["CF","ST"]),D(4,["LB","CB","CB","RB"]),[am(2,["LM","RM"])]),
  layout("4-2-3-1",dm(2,["CDM","CDM"]),atk(1,["ST"]),D(4,["LB","CB","CB","RB"]),[am(3,["LM","CAM","RM"])]),
  layout("4-3-2-1",dm(1,["CDM"]),atk(1,["ST"]),D(4,["LB","CB","CB","RB"]),[mid(2,["CM","CM"]),am(2,["LM","RM"]) ]),
  layout("4-3-1-2",dm(1,["CDM"]),atk(2,["CF","ST"]),D(4,["LB","CB","CB","RB"]),[mid(2,["CM","CM"]),am(1,["CAM"]) ]),
  layout("4-1-3-2",dm(1,["CDM"]),atk(2,["CF","ST"]),D(4,["LB","CB","CB","RB"]),[mid(3,["LM","CM","RM"]) ]),
  layout("4-1-4-1",dm(1,["CDM"]),atk(1,["ST"]),D(4,["LB","CB","CB","RB"]),[mid(4,["LM","CM","CM","RM"]) ]),
  layout("4-4-1-1",mid(4,["LM","CM","CM","RM"]),atk(1,["ST"]),D(4,["LB","CB","CB","RB"]),undefined,[atk(1,["CF"],"attack-support")]),
  layout("4-2-4",dm(2,["CDM","CDM"]),atk(4,["LW","CF","ST","RW"]),D(4,["LB","CB","CB","RB"])),
  layout("3-5-2",mid(5,["LM","CDM","CM","CDM","RM"]),atk(2,["CF","ST"]),D(3,["CB","CB","CB"])),
  layout("3-4-3",mid(4,["LM","CM","CM","RM"]),atk(3,["LW","ST","RW"]),D(3,["CB","CB","CB"])),
  layout("3-4-1-2",mid(4,["LM","CM","CM","RM"]),atk(2,["CF","ST"]),D(3,["CB","CB","CB"]),[am(1,["CAM"])]),
  layout("3-4-2-1",mid(4,["LM","CDM","CDM","RM"]),atk(1,["ST"]),D(3,["CB","CB","CB"]),[am(2,["LM","RM"])]),
  layout("3-3-1-3",mid(3,["CDM","CM","CM"]),atk(3,["LW","ST","RW"]),D(3,["CB","CB","CB"]),[am(1,["CAM"])]),
  layout("3-6-1",mid(6,["LM","CDM","CM","CM","CAM","RM"]),atk(1,["ST"]),D(3,["CB","CB","CB"])),
  layout("3-2-2-3",dm(2,["CDM","CDM"]),atk(3,["LW","ST","RW"]),D(3,["CB","CB","CB"]),[am(2,["LM","RM"])])
];
export const positionsBySector:Record<Sector,readonly Position[]>={goalkeeper:["GK"],defence:["CB","RB","LB","RWB","LWB"],midfield:["CDM","CM","CAM","RM","LM"],attack:["RW","LW","CF","ST"]};
export const sectors=[
  {id:"goalkeeper",minimumY:0,maximumY:.15,positions:positionsBySector.goalkeeper},
  {id:"defence",minimumY:.15,maximumY:.4,positions:positionsBySector.defence},
  {id:"midfield",minimumY:.4,maximumY:.7,positions:positionsBySector.midfield},
  {id:"attack",minimumY:.7,maximumY:1,positions:positionsBySector.attack}
] as const;
export const tacticalDimensions={styles:["reactive","counter_attack","possession","vertical","offensive_proposition","balanced"],postures:["defensive","balanced","attacking"],tempos:["controlled","balanced","fast"]} as const;
export interface TacticalChoice {style:typeof tacticalDimensions.styles[number];posture:typeof tacticalDimensions.postures[number];tempo:typeof tacticalDimensions.tempos[number]}
export interface FieldPlayer {occurrenceId:string;position:Position;x:number;y:number;roleId?:string}
export interface Lineup {formation:string;starters:FieldPlayer[];reserves:string[];rosterOrder?:string[];tactic:TacticalChoice}
export class TacticsError extends Error {constructor(readonly code:string,message:string,readonly details:unknown=null){super(message);}}
export function object(value:unknown):Record<string,unknown>{return typeof value==="object"&&value!==null&&!Array.isArray(value)?value as Record<string,unknown>:{};}
export function positionSector(position:Position):Sector{return sectors.find(s=>(s.positions as readonly string[]).includes(position))!.id;}
export function validateLineup(input:Lineup):void {
  const formation=formations.find(f=>f.id===input.formation);if(!formation)throw new TacticsError("formation_invalid","Formação não suportada.");
  if(!Array.isArray(input.starters)||input.starters.length!==11)throw new TacticsError("starters_count_invalid","Preencha as onze posições do campo.");
  if(!Array.isArray(input.reserves)||input.reserves.length>15)throw new TacticsError("related_count_invalid","São permitidos até 26 relacionados, incluindo os onze titulares.");
  const ids=[...input.starters.map(p=>p.occurrenceId),...input.reserves];
  if(ids.some(id=>typeof id!=="string"||!id.trim()||id.length>200)||new Set(ids).size!==ids.length)throw new TacticsError("duplicate_or_invalid_occurrence","Cada ocorrência deve aparecer uma única vez entre titulares e reservas.");
  if(input.rosterOrder&&(!Array.isArray(input.rosterOrder)||input.rosterOrder.length>200||input.rosterOrder.some(id=>typeof id!=="string"||!id.trim()||id.length>200)||new Set(input.rosterOrder).size!==input.rosterOrder.length||ids.some(id=>!input.rosterOrder!.includes(id))))throw new TacticsError("roster_order_invalid","A ordem do elenco contém atletas repetidos ou não relacionados.");
  for(const player of input.starters){
    if(!positions.includes(player.position))throw new TacticsError("position_invalid","Posição não suportada.");
    const sector=positionSector(player.position);if(!Number.isFinite(player.x)||!Number.isFinite(player.y)||player.x<0||player.x>1||player.y<bounds[sector][0]||player.y>1||(bounds[sector][1]<1&&player.y>=bounds[sector][1]))throw new TacticsError("position_outside_sector","Mantenha o atleta dentro do setor e da linha correspondente da formação.",{occurrenceId:player.occurrenceId,sector});
    if(player.roleId){
      const role=formation.slots.find(slot=>slot.id===player.roleId);
      if(!role||role.sector!==sector||player.y<role.minimumY||player.y>=role.maximumY)throw new TacticsError("formation_role_invalid","Mantenha cada atleta dentro dos limites da posição do esquema.",{occurrenceId:player.occurrenceId,roleId:player.roleId});
    }
  }
  const counts:Record<Sector,number>={goalkeeper:0,defence:0,midfield:0,attack:0};for(const player of input.starters)counts[positionSector(player.position)]++;
  if(Object.entries(formation.counts).some(([sector,count])=>counts[sector as Sector]!==count))throw new TacticsError("formation_sector_count_invalid","A quantidade de atletas por linha não corresponde à formação.",{expected:formation.counts,actual:counts});
  if(input.starters.every(player=>player.roleId))for(const target of formation.bands){
    const players=input.starters.filter(player=>positionSector(player.position)===target.sector&&player.y>=target.minimumY&&player.y<target.maximumY);
    if(players.length!==target.count)throw new TacticsError("formation_band_count_invalid",`Mantenha ${target.count} atleta(s) na linha ${target.id}.`,{expected:target.count,actual:players.length,band:target.id});
  }
  if(!input.tactic||!tacticalDimensions.styles.includes(input.tactic.style)||!tacticalDimensions.postures.includes(input.tactic.posture)||!tacticalDimensions.tempos.includes(input.tactic.tempo))throw new TacticsError("tactic_invalid","Escolha estilo, postura e ritmo válidos.");
}

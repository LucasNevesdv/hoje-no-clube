export const positionNames:Record<string,string>={
  GK:"Goleiro",CB:"Zagueiro",RB:"Lateral direito",LB:"Lateral esquerdo",RWB:"Ala direito",LWB:"Ala esquerdo",
  CDM:"Volante",CM:"Meio-campista",CAM:"Meia ofensivo",RM:"Meia direito",LM:"Meia esquerdo",
  RW:"Ponta direita",LW:"Ponta esquerda",CF:"Segundo atacante",ST:"Centroavante"
};
export type PositionGroup="goalkeeper"|"defence"|"midfield"|"attack"|"unknown";
export function positionName(code:string|null|undefined):string{return code?positionNames[code]??"Posição de origem desconhecida":"Posição de origem desconhecida";}
export function positionGroup(code:string|null|undefined):PositionGroup {
  if(code==="GK")return "goalkeeper";
  if(["CB","RB","LB","RWB","LWB"].includes(code??""))return "defence";
  if(["CDM","CM","CAM","RM","LM"].includes(code??""))return "midfield";
  if(["RW","LW","CF","ST"].includes(code??""))return "attack";
  return "unknown";
}

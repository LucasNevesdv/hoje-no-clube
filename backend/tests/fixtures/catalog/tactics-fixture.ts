import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {gunzipSync} from "node:zlib";
import type {Pool} from "pg";
import {ImportCatalog} from "../../../src/modules/catalog/application/use-cases/import-catalog.js";
import {validateCatalog} from "../../../src/modules/catalog/domain/validate-catalog.js";
import {PostgresCatalogStore} from "../../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import {PostgresIdentityReconciliationStore} from "../../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import {PostgresWorldBasePreparation} from "../../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import {formations,type Lineup} from "../../../src/modules/tactics/domain/lineup.js";

export const tacticsClub="fixture-club-northvale";
export const tacticPlayer=(n:number)=>`tactics-player-${String(n).padStart(2,"0")}`;
const fixtureRoles=["GK","LB","CB","CB","RB","CDM","CM","CM","LW","ST","RW"];
export function validLineup(reserves=0):Lineup {
  const formation=formations.find(item=>item.id==="4-3-3")!;
  return {formation:"4-3-3",starters:formation.slots.map((slot,n)=>({occurrenceId:tacticPlayer(n===10?49:n),position:slot.position,x:slot.x,y:slot.y})),
    reserves:Array.from({length:reserves},(_,n)=>tacticPlayer(n+10)),tactic:{style:"possession",posture:"attacking",tempo:"controlled"}};
}
export async function prepareTacticsFixture(pool:Pool,coachStyle="contra_ataque") {
  if((await pool.query("SELECT current_database() AS name")).rows[0].name!=="gestor_futebol_test")throw new Error("Writable tactics fixtures require gestor_futebol_test");
  const document=JSON.parse(await readFile("backend/tests/fixtures/catalog/catalog-small-v1.json","utf8"));
  document._fixture.variant=coachStyle==="contra_ataque"?"task018-v1":`task018-style-${coachStyle}`;
  const club=document.paises[0].divisoes[0].clubes[0];const template=club.jogadores[0];
  club.jogadores=Array.from({length:50},(_,n)=>({...structuredClone(template),id:tacticPlayer(n),indice_origem:n,
    nome:n===0||n===49?"Alex Homonym":`Tactics Athlete ${String(n).padStart(2,"0")}`,
    posicao:n===5?"CM":fixtureRoles[n]??"ST",posicoes_secundarias:n===5?["CDM"]:[],overall:70,
    overall_por_posicao:n===5?{CM:70,CDM:66}:n===0?{GK:70}:n===49?{ST:70,GK:8}:{[fixtureRoles[n]??"ST"]:70},
    atributos:{passe_curto:74,visao:71,controle_bola:73,desarme:64,marcacao:60,gk_reflexos:n===0?75:8},
    estado_inicial:{lesionado:false,moral:70,condicao_fisica:100}}));
  club.perfil_treinador.estilo_preferido=coachStyle;
  const bytes=Buffer.from(JSON.stringify(document));const hash=createHash("sha256").update(bytes).digest("hex");
  const validated=validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(pool,pool,false)).execute({sourceSha256:hash,sourceFile:"synthetic-fixture/task018-v1",sourceBytes:bytes.length,format:validated.document.formato},validated.document,false);
  await new PostgresIdentityReconciliationStore(pool).initializeAssignments(hash);
  await new PostgresWorldBasePreparation(pool).prepare(hash);
  return hash;
}

export async function prepareOfficialTwentyTwoTacticsFixture(pool:Pool) {
  if((await pool.query("SELECT current_database() AS name")).rows[0].name!=="gestor_futebol_test")throw new Error("Writable tactics fixtures require gestor_futebol_test");
  const sourcePath="data/source/futebas_base_completa.json";
  let sourceBytes:Buffer;
  try{sourceBytes=await readFile(sourcePath);}catch{sourceBytes=gunzipSync(await readFile(`${sourcePath}.gz`));}
  type OfficialPlayer=Record<string,unknown>&{id:string;posicao:string};type OfficialClub={clube:string;jogadores:OfficialPlayer[]};
  const official=JSON.parse(sourceBytes.toString("utf8")),officialClubs:OfficialClub[]=official.paises.flatMap((country:{divisoes:Array<{clubes:OfficialClub[]}>})=>country.divisoes.flatMap(division=>division.clubes));
  const officialClub=officialClubs.find(club=>club.jogadores.length===22&&club.jogadores.some(player=>player.posicao==="GK"));
  if(!officialClub)throw new Error("The official catalog does not contain a 22-player club with a goalkeeper.");
  const document=JSON.parse(await readFile("backend/tests/fixtures/catalog/catalog-small-v1.json","utf8"));
  document._fixture.variant="task0191-official-22";
  document.paises[0].divisoes[0].clubes[0].jogadores=structuredClone(officialClub.jogadores).map(player=>({...player,clube_id:tacticsClub}));
  const bytes=Buffer.from(JSON.stringify(document)),hash=createHash("sha256").update(bytes).digest("hex"),validated=validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(pool,pool,false)).execute({sourceSha256:hash,sourceFile:`official-catalog-sample/${officialClub.clube}`,sourceBytes:bytes.length,format:validated.document.formato},validated.document,false);
  await new PostgresIdentityReconciliationStore(pool).initializeAssignments(hash);
  await new PostgresWorldBasePreparation(pool).prepare(hash);
  return {hash,clubName:officialClub.clube,playerCount:officialClub.jogadores.length,playerIds:officialClub.jogadores.map(player=>player.id)};
}

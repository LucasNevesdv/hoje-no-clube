import {beforeAll,afterAll,it,expect} from "vitest";
import {createHash,randomUUID,randomBytes} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {spawn} from "node:child_process";
import {createPostgresPool} from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import {readTestDatabaseSettings} from "../../src/shared/config/database-config.js";
import {runMigrations,verifyDatabaseIdentity} from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import {createBackendComposition} from "../../src/shared/composition.js";
import {buildServer} from "../../src/presentation/http/server.js";
import {parseApiConfig} from "../../src/presentation/http/api-config.js";
import {PostgresSaveRecovery} from "../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import {prepareTacticsFixture,tacticsClub,tacticPlayer,validLineup} from "../fixtures/catalog/tactics-fixture.js";
import {alignmentDefinition} from "../fixtures/catalog/alignment-definition.js";
import {diagnoseSnapshot} from "../../src/modules/save-context/domain/recovery-snapshot.js";
import {normalizeLineupRoles,type Lineup} from "../../src/modules/tactics/domain/lineup.js";
type TacticsProofView={supported:{formations:Array<{id:string;slots:Array<{id:string;position:Lineup["starters"][number]["position"];x:number;y:number}>}>};players:Array<{occurrenceId:string;name:string;clubId:string|null;availability:{status:string;reasons:string[]}}>;revision:string;effectiveLineup:{formation:string;starters:Array<{occurrenceId:string|null;position:string;x:number;y:number;roleId?:string;blockedPlayerId?:string|null;blockingReasons?:string[]}>;reserves:string[];rosterOrder:string[];tactic:Lineup["tactic"]};recommendation:{formation:string;starters:Array<{occurrenceId:string|null;position:string;x:number;y:number;roleId?:string}>;reserves:string[];rosterOrder:string[];tactic:Lineup["tactic"]};choices:Array<{slotNumber:number;name:string;formation:string;posture:string;starters:Array<{occurrenceId:string;position:string;x:number;y:number;roleId?:string}>;effective:{starters:Array<{occurrenceId:string|null;blockedPlayerId?:string|null}>}}>;confirmedAvailability:Array<{occurrenceId:string;reasons:string[]}>;confirmed:{lineup:Lineup;revision:string}|null};

const admin=createPostgresPool(readTestDatabaseSettings().migratorUrl,3);
const composition=createBackendComposition("test");
const server=buildServer(parseApiConfig({API_LOG_LEVEL:"silent"}),composition.application,composition.authApplication,composition.savesApplication,composition.catalogApplication,composition.worldStateReader,composition.tacticsApplication);
const accounts:string[]=[];
let hash:string,base:string,cookie:string,otherCookie:string,account:string;
const saves:Array<{id:string;model:number}>=[];
async function makeAccount() {
  const id=randomUUID(),token=randomBytes(32).toString("hex");
  await admin.query("INSERT INTO accounts(id) VALUES($1)",[id]);
  await admin.query("INSERT INTO account_credentials(account_id,login,login_normalized,password_hash) VALUES($1,$2,$2,$3)",[id,`tactics_${id.replaceAll("-","")}`,"unused_password_hash_for_http_session_fixture"]);
  await admin.query("INSERT INTO auth_sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash("sha256").update(token).digest("hex"),id]);
  accounts.push(id);return {accountId:id,cookie:`futebas_session=${token}`};
}
async function api(path:string,body?:unknown,key=randomUUID(),credential=cookie) {
  return fetch(`${base}${path}`,{method:body===undefined?"GET":"PUT",headers:{cookie:credential,origin:"http://127.0.0.1:5173","content-type":"application/json","idempotency-key":key},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
const read=(id:string,suffix="?base=true")=>api(`/saves/${id}/tactics${suffix}`).then(r=>r.json());
const confirm=(id:string,expectedRevision:string,lineup:Lineup,matchId:string|null=null,key=randomUUID())=>api(`/saves/${id}/tactics`,{expectedRevision,lineup,matchId},key);
async function initialize(model:number,slotNumber=saves.length+1) {
  const result=await composition.savesApplication.create(account,randomUUID(),{managerName:"TASK018 fixture",catalogVersion:hash,clubId:tacticsClub,slotNumber});
  const id=result.save.id;
  if(model===1)await admin.query("UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2",[account,id]);
  const child=spawn(process.execPath,["--import","tsx","backend/src/workers/main.ts","--target=test",`--save-id=${id}`,"--once"],{windowsHide:true,stdio:"pipe"});
  let log="";child.stdout?.on("data",b=>log+=b);child.stderr?.on("data",b=>log+=b);
  await new Promise<void>((resolve,reject)=>{child.once("error",reject);child.once("exit",code=>code===0?resolve():reject(new Error(log)));});
  expect((await admin.query("SELECT lifecycle_state FROM saves WHERE id=$1",[id])).rows[0].lifecycle_state).toBe("ready");
  saves.push({id,model});return id;
}
async function setState(id:string,model:number,state:unknown,occurrenceId=tacticPlayer(5)) {
  if(model===1)await admin.query("UPDATE save_world_players SET base_state=jsonb_set(base_state,'{initialState}',$3::jsonb) WHERE save_id=$1 AND occurrence_id=$2",[id,occurrenceId,JSON.stringify(state)]);
  else await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4)
    ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=EXCLUDED.state_overrides`,[account,id,occurrenceId,JSON.stringify({initialState:state})]);
}
async function restrictRoster(id:string,model:number,count:number) {
  const keep=Array.from({length:count},(_,n)=>tacticPlayer(n));
  if(model===1)await admin.query("UPDATE save_world_players SET club_id=NULL WHERE account_id=$1 AND save_id=$2 AND NOT(occurrence_id=ANY($3::text[]))",[account,id,keep]);
  else await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id)
    SELECT $1,$2,id,true,NULL FROM catalog_players WHERE source_sha256=$3 AND NOT(id=ANY($4::text[]))
    ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET club_override_present=true,club_id=NULL`,[account,id,hash,keep]);
}
function lineupFor(view:TacticsProofView,formationId:string,starterIds:string[],reserves:string[]=[],posture:"defensive"|"balanced"|"attacking"="balanced"):Lineup {
  const formation=view.supported.formations.find(item=>item.id===formationId);
  if(!formation||starterIds.length!==11)throw new Error(`Invalid tactics test lineup ${formationId}`);
  return {formation:formationId,starters:formation.slots.map((slot,index)=>({occurrenceId:starterIds[index]!,position:slot.position,x:slot.x,y:slot.y,roleId:slot.id})),
     reserves,rosterOrder:view.players.map(player=>player.occurrenceId),tactic:{style:"possession",posture,tempo:"controlled"}};
}
async function addMatches(id:string) {
  for(const kind of ["league","cup"]) {
    const definition=alignmentDefinition("annual",2027);definition.edition.id=`${kind}-2027`;definition.edition.competitionId=kind;
    await admin.query("INSERT INTO save_world_editions(account_id,save_id,edition_id,division_id,definition) VALUES($1,$2,$3,'fixture-division-annual',$4)",[account,id,`${kind}-2027`,JSON.stringify(definition)]);
    await admin.query(`INSERT INTO save_world_matches(account_id,save_id,match_id,edition_id,phase_id,group_id,round_number,match_date,home_club_id,away_club_id)
      VALUES($1,$2,$3,$4,'league','all',1,'2027-01-15',$5,'fixture-club-eastfield')`,[account,id,`${kind}-match`,`${kind}-2027`,tacticsClub]);
  }
}
beforeAll(async()=>{
  await verifyDatabaseIdentity(admin,"test","futebas_migrator");await runMigrations(admin,"test","backend/migrations");
  hash=await prepareTacticsFixture(admin);
  const owner=await makeAccount();account=owner.accountId;cookie=owner.cookie;otherCookie=(await makeAccount()).cookie;
  await server.listen({host:"127.0.0.1",port:0});const address=server.addresses()[0] as {address:string;port:number};base=`http://${address.address}:${address.port}`;
  await initialize(1);await initialize(2);await initialize(2);
},60000);
afterAll(async()=>{
  await server.close();await composition.close();
  await admin.query("DELETE FROM save_recovery_copies WHERE source_account_id=ANY($1::uuid[])",[accounts]);
  await admin.query("DELETE FROM accounts WHERE id=ANY($1::uuid[])",[accounts]);await admin.end();
});
it("confirms and rejects atomically through HTTP for snapshot and prepared worlds, with independent saves",async()=>{
  const evidence=[];
  for(const {id,model} of saves.slice(0,2)) {
    const initial=await read(id);expect(initial.confirmed).toBeNull();expect(initial.players).toHaveLength(50);expect(initial.context.status).toBe("competition_pending");
    expect(initial.players.find((p:{occurrenceId:string})=>p.occurrenceId===tacticPlayer(49))).toBeTruthy();
    const before=await api(`/saves/${id}/world/roster?clubId=${tacticsClub}`).then(r=>r.json());
    const key=randomUUID();const valid=validLineup();const saved=await confirm(id,initial.revision,valid,null,key);
    expect(saved.status).toBe(200);const result=await saved.json();
    const replay=await confirm(id,initial.revision,valid,null,key);expect(replay.headers.get("idempotency-replayed")).toBe("true");expect(await replay.json()).toEqual(result);
    expect((await confirm(id,initial.revision,{...valid,tactic:{...valid.tactic,tempo:"fast"}},null,key)).status).toBe(409);
    expect((await read(id)).confirmed.lineup).toMatchObject(valid);
    expect((await read(id)).confirmed.lineup.rosterOrder).toHaveLength(50);
    const full=await confirm(id,result.revision,validLineup(15));expect(full.status).toBe(200);const fullResult=await full.json();
    expect((await read(id,"/summary"))).toMatchObject({total:50,formation:"4-3-3",confirmation:"confirmed"});
    const summary=await read(id,"/summary");
    expect(summary.starters).toEqual(normalizeLineupRoles(validLineup(15)).starters.map(p=>({...p,name:p.occurrenceId===tacticPlayer(0)||p.occurrenceId===tacticPlayer(49)?"Alex Homonym":`Tactics Athlete ${p.occurrenceId.slice(-2)}`})));
    expect(JSON.stringify(summary).length).toBeLessThan(4000);
    expect(summary).not.toHaveProperty("players");
    expect(summary).not.toHaveProperty("compatibility");
    const invalid:Lineup[]=[validLineup(16)];
    const repeated=validLineup(1);repeated.reserves[0]=repeated.starters[0].occurrenceId;invalid.push(repeated);
    const repeatedStarter=validLineup();repeatedStarter.starters[1].occurrenceId=repeatedStarter.starters[0].occurrenceId;invalid.push(repeatedStarter);
    const foreign=validLineup();foreign.starters[1].occurrenceId="fixture-player-homonym-b";invalid.push(foreign);
    const outside=validLineup();outside.starters[5].y=0.7;invalid.push(outside);
    const five=validLineup();for(const n of [8,9]){five.starters[n].position="CM";five.starters[n].y=0.5;}invalid.push(five);
    for(const lineup of invalid){expect((await confirm(id,fullResult.revision,lineup)).status).toBe(422);expect((await read(id)).confirmed).toEqual(fullResult.confirmed);}
    const parallel=await Promise.all([confirm(id,fullResult.revision,valid),confirm(id,fullResult.revision,{...valid,tactic:{...valid.tactic,tempo:"fast"}})]);
    expect(parallel.map(r=>r.status).sort()).toEqual([200,409]);
    const latest=await read(id);expect(latest.compatibility.coach.alignment).toBe("different_choice");
    expect(latest.players.find((p:{occurrenceId:string})=>p.occurrenceId===tacticPlayer(49)).adaptation.find((p:{position:string})=>p.position==="GK").projectedOverall).toBe(8);
    expect(latest.players.find((p:{occurrenceId:string})=>p.occurrenceId===tacticPlayer(5)).adaptation.find((p:{position:string})=>p.position==="CDM").projectedOverall).toBe(66);
    expect(await api(`/saves/${id}/world/roster?clubId=${tacticsClub}`).then(r=>r.json())).toEqual(before);
    expect((await api(`/saves/${id}/tactics`,undefined,randomUUID(),otherCookie)).status).toBe(404);
    expect((await api(`/saves/${id}/tactics`,{expectedRevision:latest.revision,lineup:valid,matchId:null},randomUUID(),otherCookie)).status).toBe(404);
    const storage=(await admin.query("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2",[account,id])).rows[0];expect(storage.confirmed).toEqual(latest.confirmed);
    const count=(await admin.query("SELECT count(*)::int AS count FROM events WHERE save_id=$1 AND event_type='tactics.confirmed'",[id])).rows[0].count;expect(count).toBe(3);
    const recovery=new PostgresSaveRecovery(admin);const report=await recovery.copy(id,`task018-${id}`);expect(report.diagnostics).toEqual([]);const copy=await recovery.loadCopy(`task018-${id}`);expect(copy.tables.save_tactics[0].confirmed).toEqual(latest.confirmed);
    const corrupted=structuredClone(copy);corrupted.tables.save_tactics[0].account_id=accounts[1];expect(diagnoseSnapshot(corrupted)).toContain("CROSS_SAVE_REFERENCE:save_tactics");
    evidence.push({saveId:id,worldModel:model,validRelated:[11,26],rejected:invalid.length,revision:latest.revision,confirmed:latest.confirmed,events:count});
  }
  expect((await read(saves[2].id)).confirmed).toBeNull();
  await mkdir("docs/entregas/evidencias/TASK-018",{recursive:true});await writeFile("docs/entregas/evidencias/TASK-018/http-postgres.json",JSON.stringify({source:"synthetic 50-player fixture",evidence,independentSave:saves[2].id},null,2)+"\n");
},60000);
it("resolves injuries, suspension edition and effective club independently without consuming availability",async()=>{
  for(const {id,model} of saves.slice(0,2)) {
    await addMatches(id);const initial=await read(id);const revision=initial.revision;
    const state={lesionado:false,suspensions:[{competitionId:"league",editionId:"league-2027",remainingMatches:1,effectiveFrom:"2027-01-01"}]};
    await setState(id,model,state);
    expect((await confirm(id,revision,validLineup(),"league-match")).status).toBe(422);
    const cup=await confirm(id,revision,validLineup(),"cup-match");expect(cup.status).toBe(200);const saved=await cup.json();
    const league=await read(id,"?matchId=league-match");expect(league.players.find((p:{occurrenceId:string})=>p.occurrenceId===tacticPlayer(5)).availability.reasons).toContain("suspended_in_competition");
    const rawStateSql=model===1?"SELECT base_state->'initialState' AS state FROM save_world_players WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3":
      "SELECT state_overrides->'initialState' AS state FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3";
    const rawBefore=await admin.query(rawStateSql,[account,id,tacticPlayer(5)]);
    const roster=await api(`/saves/${id}/world/roster?clubId=${tacticsClub}`).then(r=>r.json());
    const projected=roster.players.find((p:{occurrenceId:string})=>p.occurrenceId===tacticPlayer(5));
    expect(projected.initialState).toEqual({...model===2?{moral:70,condicao_fisica:100,legacyLesionado:false,healthSource:"legacy_condition",
      health:{schemaVersion:1,personId:projected.personId,assessedOn:roster.worldDate,conditionBps:10000,injury:null,loadBuckets:[],revision:0}}:{},...state,
      disciplineEditionContexts:[{competitionId:"league",editionId:"league-2027",status:"active"}]});
    if(model===1){expect(projected.initialState).not.toHaveProperty("condicao_fisica");expect(projected.initialState).not.toHaveProperty("health");}
    expect((await admin.query(rawStateSql,[account,id,tacticPlayer(5)])).rows).toEqual(rawBefore.rows);
    expect(rawBefore.rows[0].state).toEqual(state);
    expect((await admin.query("SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2",[account,id])).rows[0].revision).toBe(saved.revision);
    expect((await admin.query("SELECT count(*)::integer AS count FROM save_player_health WHERE account_id=$1 AND save_id=$2",[account,id])).rows[0].count).toBe(0);
    await setState(id,model,{lesionado:true});expect((await confirm(id,saved.revision,validLineup(),"cup-match")).status).toBe(422);
    expect((await read(id)).confirmed).toEqual(saved.confirmed);
    await setState(id,model,{lesionado:false});
    if(model===1) await admin.query("UPDATE save_world_players SET club_id=NULL WHERE save_id=$1 AND occurrence_id=$2",[id,tacticPlayer(5)]);
    else await admin.query("UPDATE save_world_player_overrides SET club_override_present=true,club_id=NULL WHERE save_id=$1 AND occurrence_id=$2",[id,tacticPlayer(5)]);
    expect((await confirm(id,saved.revision,validLineup(),"cup-match")).status).toBe(422);
    const unavailable=await read(id);expect(unavailable.confirmedAvailability.find((p:{occurrenceId:string})=>p.occurrenceId===tacticPlayer(5)).reasons).toContain("not_contracted_to_club");
  }
  const independent=await read(saves[2].id);expect(independent.players).toHaveLength(50);expect(independent.confirmed).toBeNull();
},30000);
it("allows an eleven-player roster and resolves contract expiry on the world's date",async()=>{
  const id=saves[2].id;const lineup=validLineup();const keep=lineup.starters.map(p=>p.occurrenceId);
  await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id)
    SELECT $1,$2,id,true,NULL FROM catalog_players WHERE source_sha256=$3 AND club_id=$4 AND NOT(id=ANY($5::text[]))`,[account,id,hash,tacticsClub,keep]);
  const current=await read(id);expect(current.players).toHaveLength(11);
  const valid=await confirm(id,current.revision,lineup);expect(valid.status).toBe(200);const saved=await valid.json();
  await admin.query("UPDATE saves SET world_date='2027-02-01' WHERE account_id=$1 AND id=$2",[account,id]);
  await admin.query("UPDATE save_worlds SET world_date='2027-02-01' WHERE account_id=$1 AND save_id=$2",[account,id]);
  await admin.query("INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4)",[account,id,tacticPlayer(5),JSON.stringify({contractData:{startsOn:"2027-01-01",endsOn:"2027-02-01"}})]);
  const expired=await read(id);expect(expired.players.find((p:{occurrenceId:string})=>p.occurrenceId===tacticPlayer(5)).availability.reasons).toContain("contract_not_active_on_date");
  expect((await confirm(id,saved.revision,lineup)).status).toBe(422);expect((await read(id)).confirmed).toEqual(saved.confirmed);
});
it("persists a custom field function and free movement within its sector through both world models",async()=>{
  for(const [slot,model] of [[4,1],[5,2]] as const){
    const id=await initialize(model,slot),current=await read(id) as TacticsProofView,roster=current.players.map(player=>player.occurrenceId);
    const lineup=lineupFor(current,"4-3-3",roster.slice(0,11)),target=lineup.starters.find(player=>player.position==="CDM")!;
    const original={x:target.x,y:target.y};target.position="CM";target.x=.82;target.y=.67;
    expect(target.x).not.toBe(original.x);expect(target.y).not.toBe(original.y);
    const saved=await confirm(id,current.revision,lineup);expect(saved.status,`world model ${model}`).toBe(200);
    const persisted=await read(id) as TacticsProofView,player=persisted.confirmed!.lineup.starters.find(item=>item.occurrenceId===target.occurrenceId)!;
    expect(player).toMatchObject({position:"CM",x:.82,y:.67,roleId:target.roleId});
    expect(persisted.effectiveLineup.starters.find(item=>item.occurrenceId===target.occurrenceId)).toMatchObject({position:"CM",x:.82,y:.67});
    const reopened=await read(id) as TacticsProofView;expect(reopened.confirmed!.lineup.starters.find(item=>item.occurrenceId===target.occurrenceId)).toMatchObject({position:"CM",x:.82,y:.67});
  }
},60000);
it("proves all formations, three durable choices, 9 reserves, and availability in both world models",async()=>{
  const previousAccount=account,previousCookie=cookie,owner=await makeAccount();account=owner.accountId;cookie=owner.cookie;
  const reports:unknown[]=[];
  try {
    const fullSaves=[{id:await initialize(1,1),model:1},{id:await initialize(2,2),model:2}];
    for(const {id,model} of fullSaves){
      let current=await read(id,"?base=true") as TacticsProofView;
      expect(current.supported.formations).toHaveLength(24);expect(current.players).toHaveLength(50);
      const roster=current.players.map(player=>player.occurrenceId),eleven=roster.slice(0,11),bench=roster.filter(id=>!eleven.includes(id)).slice(0,15),persistedFormations:string[]=[];
      for(const formation of current.supported.formations){
        const lineup=lineupFor(current,formation.id,eleven,bench);
        const saved=await confirm(id,current.revision,lineup);expect(saved.status,`${model}/${formation.id}`).toBe(200);
        current=await read(id,"?base=true") as TacticsProofView;
        expect(current.confirmed?.lineup.formation).toBe(formation.id);expect(current.effectiveLineup.starters).toHaveLength(11);
        expect(current.confirmed?.lineup.starters).toHaveLength(11);expect(new Set(current.confirmed!.lineup.starters.map(player=>player.occurrenceId)).size).toBe(11);
        expect(new Set(current.confirmed!.lineup.starters.map(player=>`${player.x}:${player.y}`)).size).toBe(11);
        expect(current.confirmed!.lineup.starters.filter(player=>player.position!=="GK")).toHaveLength(10);persistedFormations.push(formation.id);
      }
      const choices=[
        {slot:1,name:"Pressão em casa",formation:"4-3-3",ids:roster.slice(0,11),posture:"attacking" as const},
        {slot:2,name:"Jogo fora",formation:"5-4-1",ids:[...roster.slice(0,10),tacticPlayer(20)],posture:"defensive" as const},
        {slot:3,name:"Plano alternativo",formation:"6-3-1",ids:[...roster.slice(0,10),tacticPlayer(21)],posture:"balanced" as const}
      ];
      for(const item of choices){
        const lineup=lineupFor(current,item.formation,item.ids,[],item.posture);
        const result=await api(`/saves/${id}/tactics/choices/${item.slot}`,{expectedRevision:current.revision,name:item.name,replaceExisting:false,lineup});
        expect(result.status,`${model}/choice-${item.slot}`).toBe(200);current=await read(id,"?base=true") as TacticsProofView;
      }
      expect(current.choices.map(choice=>choice.name)).toEqual(choices.map(choice=>choice.name));
      expect(current.choices.map(choice=>choice.formation)).toEqual(["4-3-3","5-4-1","6-3-1"]);
      expect((await admin.query("SELECT count(*)::int AS count FROM save_tactics_choices WHERE account_id=$1 AND save_id=$2",[account,id])).rows[0].count).toBe(3);
      const fourth=await api(`/saves/${id}/tactics/choices/4`,{expectedRevision:current.revision,lineup:lineupFor(current,"4-3-3",roster.slice(0,11))});expect(fourth.status).toBe(400);
      const wrongOwner=await api(`/saves/${id}/tactics`,undefined,randomUUID(),otherCookie);expect(wrongOwner.status).toBe(404);
      const recovery=new PostgresSaveRecovery(admin),copyName=`task0191-choices-${id}`,copied=await recovery.copy(id,copyName);
      expect(copied.diagnostics).toEqual([]);expect((await recovery.loadCopy(copyName)).tables.save_tactics_choices).toHaveLength(3);
      // The old confirmed lineup has an injured and suspended starter plus blocked bench players.
      const blockingLineup=lineupFor(current,"4-3-3",[...roster.slice(0,10),tacticPlayer(49)],roster.slice(10,25));
      const confirmed=await confirm(id,current.revision,blockingLineup);expect(confirmed.status).toBe(200);
      const sqlChoices=(await admin.query("SELECT slot_number,choice_name,choice FROM save_tactics_choices WHERE account_id=$1 AND save_id=$2 ORDER BY slot_number",[account,id])).rows;
      reports.push({saveId:id,worldModel:model,formationRoundTrips:persistedFormations,choices:sqlChoices.map(row=>({slot:row.slot_number,name:row.choice_name,formation:row.choice.formation,posture:row.choice.posture}))});
    }
    for(const {id,model} of fullSaves){
      await addMatches(id);
      await setState(id,model,{lesionado:true,previsaoRetorno:"2027-01-20",suspensions:[{competitionId:"league",editionId:"league-2027",remainingMatches:1,effectiveFrom:"2027-01-01"}]},tacticPlayer(0));
      await setState(id,model,{lesionado:false,suspensions:[{competitionId:"league",editionId:"league-2027",remainingMatches:1,effectiveFrom:"2027-01-01"}]},tacticPlayer(10));
      await setState(id,model,{lesionado:false,suspensions:[{competitionId:"league",editionId:"league-2027",remainingMatches:1,effectiveFrom:"2027-01-01"}]},tacticPlayer(11));
      await setState(id,model,{lesionado:true,previsaoRetorno:"2027-01-30",suspensions:[]},tacticPlayer(21));
      const before=await read(id,"?matchId=league-match") as TacticsProofView;
      expect(before.effectiveLineup.starters.find(player=>player.blockedPlayerId===tacticPlayer(0))).toMatchObject({occurrenceId:null,blockingReasons:["injured","suspended_in_competition"]});
      expect(before.players.find(player=>player.occurrenceId===tacticPlayer(10))?.availability.reasons).toEqual(["suspended_in_competition"]);
      expect(before.players.find(player=>player.occurrenceId===tacticPlayer(21))?.availability.reasons).toEqual(["injured"]);
      expect(before.effectiveLineup.reserves).toHaveLength(15);expect(before.effectiveLineup.reserves).toContain(tacticPlayer(26));
      expect(before.effectiveLineup.reserves).not.toContain(tacticPlayer(10));expect(before.effectiveLineup.reserves).not.toContain(tacticPlayer(11));expect(before.effectiveLineup.reserves).not.toContain(tacticPlayer(21));
      expect(before.confirmedAvailability.find(player=>player.occurrenceId===tacticPlayer(0))?.reasons).toEqual(["injured","suspended_in_competition"]);
      expect(before.choices).toHaveLength(3);expect(before.choices.find(choice=>choice.slotNumber===1)?.effective.starters.some(player=>player.blockedPlayerId===tacticPlayer(0))).toBe(true);
      expect(before.choices.find(choice=>choice.slotNumber===3)?.effective.starters.some(player=>player.blockedPlayerId===tacticPlayer(21))).toBe(true);
      const savedBefore=(await admin.query("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2",[account,id])).rows[0].confirmed;
      const validStarters=[1,2,3,4,5,6,7,8,9,12,13].map(tacticPlayer),validReserves=[14,15,16,17,18,19,20,22,23,24,25,26,27,28,29].map(tacticPlayer);
      for(const playerId of [tacticPlayer(0),tacticPlayer(10),tacticPlayer(11),tacticPlayer(21)]){
        const expected=playerId===tacticPlayer(0)?["injured","suspended_in_competition"]:playerId===tacticPlayer(21)?["injured"]:["suspended_in_competition"];
        const asStarter=[...validStarters];asStarter[10]=playerId;
        const starterResult=await confirm(id,before.revision,lineupFor(before,"4-3-3",asStarter,validReserves),"league-match");expect(starterResult.status).toBe(422);
        const starterError=await starterResult.json() as {details:Array<{occurrenceId:string;name:string;reasons:string[]}>};expect(starterError.details).toEqual(expect.arrayContaining([expect.objectContaining({occurrenceId:playerId,reasons:expect.arrayContaining(expected)})]));
        const reserveResult=await confirm(id,before.revision,lineupFor(before,"4-3-3",validStarters,[playerId,...validReserves.slice(0,14)]),"league-match");expect(reserveResult.status).toBe(422);
        const reserveError=await reserveResult.json() as {details:Array<{occurrenceId:string;name:string;reasons:string[]}>};expect(reserveError.details).toEqual(expect.arrayContaining([expect.objectContaining({occurrenceId:playerId,reasons:expect.arrayContaining(expected)})]));
      }
      const unchanged=await read(id,"?matchId=league-match") as TacticsProofView;
      expect(unchanged.revision).toBe(before.revision);expect((await admin.query("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2",[account,id])).rows[0].confirmed).toEqual(savedBefore);
      const cup=await read(id,"?matchId=cup-match") as TacticsProofView;expect(cup.players.find(player=>player.occurrenceId===tacticPlayer(10))?.availability.status).toBe("eligible");
      const cupStarters=[...validStarters];cupStarters[10]=tacticPlayer(10);const cupSaved=await confirm(id,cup.revision,lineupFor(cup,"4-3-3",cupStarters,validReserves),"cup-match");expect(cupSaved.status).toBe(200);const cupBody=await cupSaved.json();
      const leagueAgain=await read(id,"?matchId=league-match") as TacticsProofView;expect(leagueAgain.effectiveLineup.starters.some(player=>player.blockedPlayerId===tacticPlayer(10))).toBe(true);
      const stored=(await admin.query("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2",[account,id])).rows[0].confirmed;
      expect(stored).toEqual(cupBody.confirmed);
      reports.push({saveId:id,worldModel:model,blockedStarter:tacticPlayer(0),simultaneousReasons:before.players.find(player=>player.occurrenceId===tacticPlayer(0))?.availability.reasons,
        blockedReserve:tacticPlayer(10),promotedReserve:tacticPlayer(26),choicePlayerRetained:tacticPlayer(21),leagueOnlySuspensionWorksInCup:true,failedAttempts:8,revisionPreserved:true});
    }
    const restrictedSaves=[{id:await initialize(1,3),model:1},{id:await initialize(2,4),model:2}];
    for(const {id,model} of restrictedSaves){
      await restrictRoster(id,model,22);await addMatches(id);
      await setState(id,model,{lesionado:false,suspensions:[{competitionId:"league",editionId:"league-2027",remainingMatches:1,effectiveFrom:"2027-01-01"}]},tacticPlayer(20));
      await setState(id,model,{lesionado:true,previsaoRetorno:"2027-01-20",suspensions:[{competitionId:"league",editionId:"league-2027",remainingMatches:1,effectiveFrom:"2027-01-01"}]},tacticPlayer(21));
      const league=await read(id,"?matchId=league-match") as TacticsProofView;
      expect(league.players).toHaveLength(22);expect(league.effectiveLineup.starters.filter(player=>player.occurrenceId).length).toBe(11);
      expect(league.effectiveLineup.reserves).toHaveLength(9);
      expect(league.players.find(player=>player.occurrenceId===tacticPlayer(20))?.availability.reasons).toEqual(["suspended_in_competition"]);
      expect(league.players.find(player=>player.occurrenceId===tacticPlayer(21))?.availability.reasons).toEqual(["injured","suspended_in_competition"]);
      const candidateIds=league.recommendation.starters.map(player=>player.occurrenceId).filter((id):id is string=>!!id);
      const bench=league.recommendation.reserves;
      for(const playerId of [tacticPlayer(20),tacticPlayer(21)]){
        const starters=[...candidateIds];starters[10]=playerId;
        const deniedStarter=await confirm(id,league.revision,lineupFor(league,"4-3-3",starters,bench),"league-match");expect(deniedStarter.status).toBe(422);
        const deniedReserve=await confirm(id,league.revision,lineupFor(league,"4-3-3",candidateIds,[playerId,...bench.slice(0,14)]),"league-match");expect(deniedReserve.status).toBe(422);
      }
      expect((await admin.query("SELECT count(*)::int AS count FROM save_tactics WHERE account_id=$1 AND save_id=$2",[account,id])).rows[0].count).toBe(0);
      const cup=await read(id,"?matchId=cup-match") as TacticsProofView;expect(cup.players.find(player=>player.occurrenceId===tacticPlayer(20))?.availability.status).toBe("eligible");
      const cupStarters=cup.recommendation.starters.map(player=>player.occurrenceId).filter((id):id is string=>!!id&&id!==tacticPlayer(20)).slice(0,10);cupStarters.push(tacticPlayer(20));
      const cupReserves=cup.recommendation.reserves.filter(playerId=>!cupStarters.includes(playerId)).slice(0,15);
      expect((await confirm(id,cup.revision,lineupFor(cup,"4-3-3",cupStarters,cupReserves),"cup-match")).status).toBe(200);
      reports.push({saveId:id,worldModel:model,eligibleOnLeague:20,injuredOrSuspended:2,starters:11,availableReserves:league.effectiveLineup.reserves.length,blockedAsStarterAndReserve:true,cupOnlySuspensionEligible:true});
    }
    await mkdir("docs/entregas/evidencias/TASK-019.1",{recursive:true});
    await writeFile("docs/entregas/evidencias/TASK-019.1/api-postgres.json",JSON.stringify({database:"gestor_futebol_test",catalog:"synthetic fixture",reports},null,2)+"\n");
  }finally{account=previousAccount;cookie=previousCookie;}
},120000);

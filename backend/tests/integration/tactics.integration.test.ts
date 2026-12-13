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
import type {Lineup} from "../../src/modules/tactics/domain/lineup.js";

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
async function initialize(model:number) {
  const result=await composition.savesApplication.create(account,randomUUID(),{managerName:"TASK018 fixture",catalogVersion:hash,clubId:tacticsClub,slotNumber:saves.length+1});
  const id=result.save.id;
  if(model===1)await admin.query("UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2",[account,id]);
  const child=spawn(process.execPath,["--env-file-if-exists=.env","--import","tsx","backend/src/workers/main.ts","--target=test",`--save-id=${id}`,"--once"],{windowsHide:true,stdio:"pipe"});
  let log="";child.stdout?.on("data",b=>log+=b);child.stderr?.on("data",b=>log+=b);
  await new Promise<void>((resolve,reject)=>{child.once("error",reject);child.once("exit",code=>code===0?resolve():reject(new Error(log)));});
  expect((await admin.query("SELECT lifecycle_state FROM saves WHERE id=$1",[id])).rows[0].lifecycle_state).toBe("ready");
  saves.push({id,model});return id;
}
async function setState(id:string,model:number,state:unknown) {
  if(model===1)await admin.query("UPDATE save_world_players SET base_state=jsonb_set(base_state,'{initialState}',$3::jsonb) WHERE save_id=$1 AND occurrence_id=$2",[id,tacticPlayer(5),JSON.stringify(state)]);
  else await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4)
    ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=EXCLUDED.state_overrides`,[account,id,tacticPlayer(5),JSON.stringify({initialState:state})]);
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
    expect((await read(id)).confirmed.lineup).toEqual(valid);
    const full=await confirm(id,result.revision,validLineup(15));expect(full.status).toBe(200);const fullResult=await full.json();
    expect((await read(id,"/summary"))).toMatchObject({total:50,formation:"4-3-3",confirmation:"confirmed"});
    const summary=await read(id,"/summary");
    expect(summary.starters).toEqual(validLineup(15).starters.map(p=>({...p,name:p.occurrenceId===tacticPlayer(0)||p.occurrenceId===tacticPlayer(49)?"Alex Homonym":`Tactics Athlete ${p.occurrenceId.slice(-2)}`})));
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
    const roster=await api(`/saves/${id}/world/roster?clubId=${tacticsClub}`).then(r=>r.json());expect(roster.players.find((p:{occurrenceId:string})=>p.occurrenceId===tacticPlayer(5)).initialState).toEqual(state);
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

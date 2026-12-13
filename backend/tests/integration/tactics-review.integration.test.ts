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
import {prepareTacticsFixture,tacticsClub,validLineup} from "../fixtures/catalog/tactics-fixture.js";
import {resolveCareerOrigin} from "../../src/modules/tactics/domain/contract-dates.js";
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
beforeAll(async()=>{
  await verifyDatabaseIdentity(admin,"test","futebas_migrator");await runMigrations(admin,"test","backend/migrations");
  hash=await prepareTacticsFixture(admin,"proposicao_ofensiva");
  const owner=await makeAccount();account=owner.accountId;cookie=owner.cookie;otherCookie=(await makeAccount()).cookie;
  await server.listen({host:"127.0.0.1",port:0});const address=server.addresses()[0] as {address:string;port:number};base=`http://${address.address}:${address.port}`;
  await initialize(1);await initialize(2);
},60000);
afterAll(async()=>{
  await server.close();await composition.close();
  await admin.query("DELETE FROM save_recovery_copies WHERE source_account_id=ANY($1::uuid[])",[accounts]);
  await admin.query("DELETE FROM accounts WHERE id=ANY($1::uuid[])",[accounts]);await admin.end();
});
async function evidence(name:string,value:unknown) {
  await mkdir("docs/entregas/evidencias/TASK-018/revisao",{recursive:true});
  await writeFile(`docs/entregas/evidencias/TASK-018/revisao/${name}.json`,JSON.stringify(value,null,2)+"\n");
}
it("preserves possession, distinguishes proposition, and recognizes all six official coach styles over HTTP",async()=>{
  const observations=[];
  for(const {id,model} of saves) {
    const current=await read(id);
    expect(current.compatibility.suggestion).toEqual({style:"offensive_proposition",requiresConfirmation:true});
    expect(current.confirmed).toBeNull();
    const possession=validLineup();possession.tactic.posture="balanced";
    const first=await confirm(id,current.revision,possession);expect(first.status).toBe(200);const savedPossession=await first.json();
    expect((await api(`/saves/${id}`)).status).toBe(200);
    const reopened=await read(id);
    expect(reopened.confirmed.lineup.tactic).toEqual({style:"possession",posture:"balanced",tempo:"controlled"});
    expect(reopened.compatibility.coach.alignment).toBe("different_choice");
    const proposal=structuredClone(possession);proposal.tactic.style="offensive_proposition";
    const second=await confirm(id,reopened.revision,proposal);expect(second.status).toBe(200);const savedProposal=await second.json();
    expect((await api(`/saves/${id}`)).status).toBe(200);
    const last=await read(id);expect(last.confirmed.lineup.tactic).toEqual(proposal.tactic);
    expect(last.compatibility.coach.alignment).toBe("aligned");
    const row=(await admin.query("SELECT confirmed FROM save_tactics WHERE save_id=$1",[id])).rows[0];expect(row.confirmed).toEqual(last.confirmed);
    expect((await api(`/saves/${id}/tactics`,undefined,randomUUID(),otherCookie)).status).toBe(404);
    const recovery=new PostgresSaveRecovery(admin);const destination=`styles-review-${id}`;
    expect((await recovery.copy(id,destination)).usable).toBe(true);
    expect((await recovery.loadCopy(destination)).tables.save_tactics[0].confirmed).toEqual(last.confirmed);
    observations.push({id,model,sourceStyle:last.compatibility.coach.sourceStyle,possession:savedPossession.confirmed,proposition:savedProposal.confirmed,alignment:[reopened.compatibility.coach.alignment,last.compatibility.coach.alignment]});
  }
  const official=[];
  const originalHash=hash;
  try {
    for(const [source,style] of [["reativo_defensivo","reactive"],["contra_ataque","counter_attack"],["posse_controle","possession"],["vertical","vertical"],["equilibrado","balanced"]] as const) {
      hash=await prepareTacticsFixture(admin,source);
      const id=await initialize(2);
      try {
        const current=await read(id);expect(current.compatibility.suggestion?.style).toBe(style);
        const lineup=validLineup();lineup.tactic={style,posture:"balanced",tempo:"fast"};
        expect((await confirm(id,current.revision,lineup)).status).toBe(200);
        const reopened=await read(id);expect(reopened.confirmed.lineup.tactic).toEqual(lineup.tactic);
        expect(reopened.compatibility.coach.alignment).toBe("aligned");
        official.push({source,style,compatibility:reopened.compatibility});
      } finally {await admin.query("DELETE FROM saves WHERE account_id=$1 AND id=$2",[account,id]);saves.pop();}
    }
  } finally {hash=originalHash;}
  for(const {id} of saves)expect((await read(id)).compatibility.suggestion?.style).toBe("offensive_proposition");
  await evidence("styles-http-postgres",{source:"versioned synthetic fixtures in gestor_futebol_test",observations,otherOfficialStyles:official});
},60000);

async function worldDate(id:string,value:string) {
  await admin.query("UPDATE saves SET world_date=$2 WHERE id=$1",[id,value]);
  await admin.query("UPDATE save_worlds SET world_date=$2 WHERE save_id=$1",[id,value]);
}
async function contractData(id:string,model:number,player:string,data:unknown) {
  if(model===1)await admin.query("UPDATE save_world_players SET base_state=jsonb_set(base_state,'{contractData}',$3::jsonb) WHERE save_id=$1 AND occurrence_id=$2",[id,player,JSON.stringify(data)]);
  else await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4)
    ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=EXCLUDED.state_overrides`,[account,id,player,JSON.stringify({contractData:data})]);
}
async function fingerprint(id:string) {
  const result=[];
  for(const table of ["saves","save_worlds","save_world_players","save_world_player_contracts","save_world_player_overrides","save_world_player_contract_overrides","events","command_receipts","save_tactics"])
    result.push((await admin.query(`SELECT count(*)::int AS count,md5(string_agg(md5(row_to_json(t)::text),'' ORDER BY md5(row_to_json(t)::text))) AS hash FROM ${table} t WHERE ${table==="saves"?"id":"save_id"}=$1`,[id])).rows[0]);
  return result;
}
it("anchors both legacy models through immutable receipts and represents missing provenance without moving the expiry",async()=>{
  const observations=[];
  const independentBefore=await read(saves[1].id);
  for(const {id,model} of saves) {
    const roster=await api(`/saves/${id}/world/roster?clubId=${tacticsClub}`).then(r=>r.json());
    const player=roster.players.find((p:{contract:{yearsRemaining:number}})=>p.contract.yearsRemaining===1).occurrenceId;
    await contractData(id,model,player,{});
    const availability=async()=>{
      expect((await api(`/saves/${id}`)).status).toBe(200);
      const before=await fingerprint(id);const response=await read(id);expect(await fingerprint(id)).toEqual(before);
      return response.players.find((p:{occurrenceId:string})=>p.occurrenceId===player).availability;
    };
    const initial=await availability();expect(initial.contract).toMatchObject({startsOn:"2027-01-01",endsOn:"2028-01-01",origin:{source:"initialization_event"}});
    // Deliberate corruption of disposable test history only; the requested event stays in place for its FK.
    await admin.query("UPDATE events SET payload=jsonb_set(payload,'{worldDate}','null'),effective_game_date=NULL WHERE save_id=$1 AND event_type IN ('save.initialization-requested','save.initialization-completed')",[id]);
    const january=await availability();expect(january.contract).toMatchObject({startsOn:"2027-01-01",endsOn:"2028-01-01",origin:{source:"creation_receipt"}});
    await worldDate(id,"2027-02-01");const february=await availability();expect(february.contract).toEqual(january.contract);
    const recovery=new PostgresSaveRecovery(admin),destination=`origin-review-${id}`;
    expect((await recovery.copy(id,destination)).diagnostics).toEqual([]);
    const copy=await recovery.loadCopy(destination);
    expect(resolveCareerOrigin(id,copy.tables.events,copy.tables.command_receipts)).toEqual(february.contract.origin);
    // Old save.create receipts may have worldDate=null; the published initialization receipt still proves entry.
    await admin.query("UPDATE command_receipts SET result=jsonb_set(result,'{worldDate}','null') WHERE save_id=$1 AND command_type='save.create'",[id]);
    const completed=await availability();expect(completed.contract).toMatchObject({startsOn:"2027-01-01",endsOn:"2028-01-01",origin:{source:"initialization_receipt"}});
    await worldDate(id,"2028-01-01");const expired=await availability();expect(expired.reasons).toEqual(["contract_not_active_on_date"]);expect(expired.contract.endsOn).toBe("2028-01-01");
    await admin.query("UPDATE command_receipts SET result=jsonb_set(result,'{worldDate}','null') WHERE save_id=$1 AND command_type='save.initialization-completed'",[id]);
    await worldDate(id,"2027-01-01");const unknownJanuary=await availability();
    await worldDate(id,"2027-02-01");const unknownFebruary=await availability();
    expect(unknownJanuary.contract).toEqual(unknownFebruary.contract);
    expect(unknownFebruary).toMatchObject({status:"eligibility_unknown",reasons:["contract_dates_unknown"],contract:{startsOn:null,endsOn:null,dateSource:"unknown",origin:null}});
    const current=await read(id);const rejected=await confirm(id,current.revision,validLineup());expect(rejected.status).toBe(422);
    expect((await read(id)).confirmed).toEqual(current.confirmed);
    const unknownDestination=`unknown-review-${id}`;expect((await recovery.copy(id,unknownDestination)).usable).toBe(true);
    const unknownCopy=await recovery.loadCopy(unknownDestination);expect(resolveCareerOrigin(id,unknownCopy.tables.events,unknownCopy.tables.command_receipts)).toBeNull();
    const agreed={startsOn:"2027-01-01",endsOn:"2028-07-01"};await contractData(id,model,player,agreed);
    await worldDate(id,"2027-01-01");const explicitJanuary=await availability();
    await worldDate(id,"2027-02-01");const explicitFebruary=await availability();
    expect(explicitJanuary.contract).toEqual(explicitFebruary.contract);expect(explicitFebruary.contract).toMatchObject({...agreed,dateSource:"effective_contract_dates",origin:null});
    if(model===1)expect(await read(saves[1].id)).toEqual(independentBefore);
    observations.push({id,model,occurrenceId:player,initial,january,february,completed,expired,unknownJanuary,unknownFebruary,explicitJanuary,explicitFebruary,readsUnchanged:true,recoveryPreservesOrigin:true});
  }
  await evidence("contract-dates-http-postgres",{database:"gestor_futebol_test",observations});
},60000);

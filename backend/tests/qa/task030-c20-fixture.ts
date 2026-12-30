import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createSaveLifecycleApplication } from "../../src/modules/save-context/application/use-cases/manage-saves.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { nodeIdGenerator, nodeIdempotentSaveIdGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { PostgresPlayerConsequenceStore } from "../../src/modules/player-health/infrastructure/postgres-player-consequences.js";
import { createBackendComposition } from "../../src/shared/composition.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { assertC20PrivatePath, assertCompatibleC20Snapshots, c20Digest, readC20Profile, type C20Profile } from "./task030-c20-adapter.js";
import { c20SnapshotClubDigests } from "./task030-c20-profile-digest.js";

const [planPath, output] = process.argv.slice(2);
assert(planPath?.endsWith(".private.json") && output?.endsWith(".private.json")); assert(!existsSync(".env"));
assertC20PrivatePath(planPath);assertC20PrivatePath(output);
const plan = JSON.parse(readFileSync(planPath, "utf8")) as { entries: { sample: number; seedSample?:number; originDate: string; targetDate: string;
  reuse?:{profilePath:string;sourceSample:number} }[] };
assert(plan.entries.length > 0 && plan.entries.length <= 5);
const settings = readTestDatabaseSettings();
for (const url of [settings.runtimeUrl, settings.migratorUrl, process.env.DATABASE_ADMIN_URL!]) assert.equal(new URL(url).host, "127.0.0.1:55478");
const admin = createPostgresPool(process.env.DATABASE_ADMIN_URL!, 1), migrator = createPostgresPool(settings.migratorUrl, 1), runtime = createPostgresPool(settings.runtimeUrl, 2);
const app = createBackendComposition("test");
const profile: C20Profile = { schemaVersion: 1, port: "55478", systemId: "7725132425213907052", cluster: "futebas_t030qa55478",
  catalog: "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987", cases: [] };
try {
  await verifyDatabaseIdentity(runtime, "test", "futebas_app");
  const identity = (await admin.query("SELECT (SELECT system_identifier::text FROM pg_control_system()) AS id,current_setting('data_directory') AS directory")).rows[0];
  assert.deepEqual(identity, { id: profile.systemId, directory: "C:/w/t030-runs/pg55478/data" });
  await verifyDatabaseIdentity(migrator, "test", "futebas_migrator");
  const foreign = (await migrator.query("SELECT count(*)::int AS n FROM account_credentials WHERE login_normalized NOT LIKE 'qa_t030_c20_%' ")).rows[0]; assert.equal(foreign.n, 0);
  const club = (await migrator.query<{id:string}>("SELECT home_club_id AS id FROM catalog_world_match_templates WHERE source_sha256=$1 AND projection_version=1 AND edition_id LIKE 'de-bundesliga-2027-28%' ORDER BY match_date,match_id LIMIT 1", [profile.catalog])).rows[0]!.id;
  const saves = createSaveLifecycleApplication(new PostgresUnitOfWork(runtime), { ids: nodeIdGenerator, saveIds: nodeIdempotentSaveIdGenerator,
    payloadHasher: nodePayloadHasher, initializationSeeds: { next: () => Buffer.alloc(32, 0x2a) } });
  const privateCases = [];
  type Journal = { sample:number; originDate:string; targetDate:string; role:"source"|"finance"|"target"; scope:{accountId:string;saveId:string};login:string;password:string;revision:string };
  const journalPath=output+".progress.private.json";
  assert(!existsSync(journalPath)||process.argv[4]==="--resume", "Existing journal requires explicit --resume");
  const journal: Journal[] = existsSync(journalPath) ? JSON.parse(readFileSync(journalPath,"utf8")) as Journal[] : [];
  for (const entry of plan.entries) {
    assert.match(entry.originDate, /^2027-07-\d{2}$/); assert.equal(new Date(Date.parse(entry.originDate+"T12:00:00Z")+86400000).toISOString().slice(0,10), entry.targetDate);
    const roles = [];
    let reused:{profile:C20Profile;privateCase:{roles:Journal[]}}|undefined;
    if(entry.reuse){
      const base=readC20Profile(entry.reuse.profilePath);
      const candidates=base.cases.filter(row=>row.sample===entry.reuse!.sourceSample&&row.targetDate===entry.targetDate);assert.equal(candidates.length,1);
      assert.equal(entry.seedSample,candidates[0]!.seedSample??candidates[0]!.sample,"Replay must explicitly preserve baseline seedSample");
      const raw=JSON.parse(readFileSync(entry.reuse.profilePath,"utf8")) as {privateCases:{sample:number;targetDate:string;roles:Journal[]}[]};
      const privateCase=raw.privateCases.find(row=>row.sample===entry.reuse!.sourceSample&&row.targetDate===entry.targetDate);assert(privateCase);
      reused={profile:base,privateCase};
      profile.archivedScopes=[...new Map([...(profile.archivedScopes??[]),...(base.archivedScopes??[]),...base.cases.flatMap(row=>[row.source,row.finance,row.target])].map(scope=>[scope.saveId,scope])).values()];
    }
    for (const role of ["source", "finance", "target"] as const) {
      if(reused&&role!=="target"){
        const existing=reused.privateCase.roles.find(row=>row.role===role);assert(existing);
        const state=await app.worldAdvance.state(existing.scope);assert.equal(state.worldDate,entry.originDate);assert.equal(state.revision,existing.revision);
        roles.push(existing);continue;
      }
      const prior=journal.find(row=>row.sample===entry.sample&&row.targetDate===entry.targetDate&&row.role===role);
      if(prior){
        assert.equal(prior.originDate,entry.originDate);
        const state=await app.worldAdvance.state(prior.scope);assert.equal(state.worldDate,entry.originDate);assert.equal(state.revision,prior.revision);
        roles.push(prior);continue;
      }
      const login = "qa_t030_c20_" + role + "_" + randomUUID().replaceAll("-", ""); const password = randomBytes(20).toString("hex")+"V8!";
      await app.authApplication.createInitialAccount(login, password);
      const accountId = (await migrator.query<{account_id:string}>("SELECT account_id::text FROM account_credentials WHERE login_normalized=$1", [login])).rows[0]!.account_id;
      const { save } = await saves.create(accountId, randomUUID(), { managerName: "QA TASK030 C20 " + role, catalogVersion: profile.catalog, clubId: club, slotNumber: 1 });
      for (let step=0; step<300; step++) { const result=await app.worldInitializationWorker.runStep({saveId:save.id}); if(!result.claimed||result.terminal) break; }
      const scope = {accountId, saveId:save.id}; assert.equal((await app.savesApplication.get(scope))?.status,"ready");
      let state = await app.worldAdvance.state(scope); assert.equal(state.worldDate,"2027-07-01"); assert(!state.nextMatch||state.nextMatch.date>"2027-08-01");
      while(state.worldDate<entry.originDate) {
        const expected=new Date(Date.parse(state.worldDate+"T12:00:00Z")+86400000).toISOString().slice(0,10);
        await app.worldAdvance.request(scope,randomUUID(),BigInt(state.revision),state.worldDate);
        for(let step=0;step<200;step++){const result=await app.worldAdvance.runStep(save.id);if(result.status==="completed")break;assert(result.claimed&&result.status==="running");}
        state=await app.worldAdvance.state(scope);assert.equal(state.worldDate,expected);
      }
      roles.push({role,scope,login,password,revision:state.revision});
      journal.push({sample:entry.sample,originDate:entry.originDate,targetDate:entry.targetDate,role,scope,login,password,revision:state.revision});
      writeFileSync(journalPath,JSON.stringify(journal,null,2),{mode:0o600});
    }
    const source=roles.find(r=>r.role==="source")!,target=roles.find(r=>r.role==="target")!,finance=roles.find(r=>r.role==="finance")!;
    const identities = async (scope:typeof source.scope) => (await migrator.query("SELECT occurrence_id,person_id::text,club_id,initial_state FROM save_effective_player_identities WHERE account_id=$1 AND save_id=$2 ORDER BY occurrence_id",[scope.accountId,scope.saveId])).rows;
    const a=await identities(source.scope),b=await identities(target.scope); assert.equal(a.length,78405);assert.deepEqual(b,a);
    const clubs=[...new Set(a.flatMap(row=>row.club_id===null?[]:[row.club_id as string]))];
    const store=new PostgresPlayerConsequenceStore(migrator);
    const sourceState=await store.readMany(source.scope,{personIds:[],clubIds:clubs}),targetState=await store.readMany(target.scope,{personIds:[],clubIds:clubs});
    assertCompatibleC20Snapshots(sourceState,targetState);
    const header=async(scope:typeof source.scope)=>(await migrator.query<{world_date:string;revision:string;calendar_revision:number}>("SELECT s.world_date::text,s.revision::text,COALESCE(p.revision,0) AS calendar_revision FROM saves s LEFT JOIN save_calendar_publications p ON (p.account_id,p.save_id)=(s.account_id,s.id) WHERE (s.account_id,s.id)=($1,$2)",[scope.accountId,scope.saveId])).rows[0]!;
    const sourceHeader=await header(source.scope),targetHeader=await header(target.scope);assert.equal(sourceHeader.world_date,targetHeader.world_date);assert.equal(sourceHeader.world_date,entry.originDate);
    profile.cases.push({sample:entry.sample,seedSample:entry.seedSample??entry.sample,targetDate:entry.targetDate,source:source.scope,finance:finance.scope,target:target.scope,mappingDigest:c20Digest(a),
      preflight:{worldDate:entry.originDate,sourceRevision:sourceHeader.revision,targetRevision:targetHeader.revision,calendarRevision:sourceHeader.calendar_revision,sourceOrigin:sourceState.origin,targetOrigin:targetState.origin,clubDigests:c20SnapshotClubDigests(sourceState)}});
    privateCases.push({...entry,roles}); console.info(JSON.stringify({sample:entry.sample,date:entry.targetDate,players:a.length,mappingDigest:c20Digest(a)}));
  }
  writeFileSync(output,JSON.stringify({...profile,privateCases},null,2),{flag:"wx",mode:0o600});
} finally { await Promise.all([admin.end(),migrator.end(),runtime.end(),app.close()]); }

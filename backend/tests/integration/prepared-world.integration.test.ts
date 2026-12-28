import { createHash, randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { createSaveLifecycleApplication } from "../../src/modules/save-context/application/use-cases/manage-saves.js";
import { CatalogWorldBaseNotReadyError } from "../../src/modules/save-context/application/errors.js";
import { PostgresSaveRecovery } from "../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { nodeIdGenerator, nodeIdempotentSaveIdGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { assignChosenClubContracts } from "../../src/modules/world-initialization/domain/initial-contracts.js";
import { PostgresWorldBasePreparation, WORLD_RULES_VERSION } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { PostgresWorldStateReader } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import { createBackendComposition } from "../../src/shared/composition.js";
import { alignmentDefinition } from "../fixtures/catalog/alignment-definition.js";

const accountId=randomUUID();
const migrationDirectory=resolve("backend/migrations");
let pool:Pool;
let admin:Pool;
let sourceSha256="";
let pinnedBaseVersion=0;
let saves:ReturnType<typeof createSaveLifecycleApplication>;
let reader:PostgresWorldStateReader;
const children:ChildProcess[]=[];

function worker(saveId:string):Promise<void>{
  const child=spawn(process.execPath,["--import","tsx","backend/src/workers/main.ts","--target=test",`--save-id=${saveId}`,"--once"],{windowsHide:true,stdio:["ignore","pipe","pipe"]});children.push(child);
  let output="";child.stdout?.on("data",chunk=>output+=String(chunk));child.stderr?.on("data",chunk=>output+=String(chunk));
  return new Promise((resolvePromise,reject)=>{child.once("error",reject);child.once("close",code=>code===0?resolvePromise():reject(new Error(`Worker ${saveId} encerrou com ${code}: ${output.slice(-1200)}`)));});
}

beforeAll(async()=>{
  const settings=readTestDatabaseSettings();pool=createPostgresPool(settings.runtimeUrl,8);admin=createPostgresPool(settings.migratorUrl,4);
  await verifyDatabaseIdentity(pool,"test","futebas_app");await verifyDatabaseIdentity(admin,"test","futebas_migrator");
  await runMigrations(admin,"test",migrationDirectory);
  const document=JSON.parse((await readFile("backend/tests/fixtures/catalog/catalog-alignment-v1.json")).toString("utf8")) as Record<string,unknown>;
  const countries=document.paises as Array<{divisoes:Array<Record<string,unknown>>}>;
  const annual=countries.flatMap(country=>country.divisoes).find(division=>division.id==="fixture-division-annual");
  const annualClubs=annual?.clubes as Array<Record<string,unknown>>|undefined;
  const sourceClub=annualClubs?.[0];
  if(!annualClubs||!sourceClub)throw new Error("A divisão anual não contém clube para ampliar a fixture.");
  for(let index=8;index<17;index+=1){
    const added=structuredClone(sourceClub);
    const clubId=`alignment-recurring-${String(index).padStart(2,"0")}`;
    added.id=clubId;added.clube=clubId;added.treinador=`Coach ${clubId}`;added.cidade=`Test City ${index}`;
    added.estadio={...(added.estadio as Record<string,unknown>),id:`stadium-${clubId}`,nome:`Ground ${clubId}`};
    added.perfil_treinador={...(added.perfil_treinador as Record<string,unknown>),id:`coach-${clubId}`,nome:`Coach ${clubId}`};
    added.jogadores=[];added.ordem_fonte_fixture=index;
    annualClubs.push(added);
  }
  const crossed=countries.flatMap(country=>country.divisoes).find(division=>division.id==="fixture-division-crossed");
  if(!crossed)throw new Error("Divisão cruzada não existe na fixture.");
  crossed.mes_inicio_temporada=9;
  document._fixture={...(document._fixture as Record<string,unknown>),variant:`prepared-world-${randomUUID()}`};
  const bytes=Buffer.from(JSON.stringify(document));sourceSha256=createHash("sha256").update(bytes).digest("hex");
  const validated=validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(admin,pool,false)).execute({sourceSha256,sourceFile:"integration-test/prepared-world.json",sourceBytes:bytes.length,format:validated.document.formato},validated.document,false);
  await new PostgresIdentityReconciliationStore(admin).initializeAssignments(sourceSha256);
  for(const [kind,year] of [["annual",2027],["crossed",2026],["crossed",2027]] as const){
    const definition=alignmentDefinition(kind,year);
    await admin.query("INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition) VALUES($1,$2,$3,$4)",[sourceSha256,`fixture-division-${kind}`,definition.edition.seasonLabel,JSON.stringify(definition)]);
  }
  const firstPreparation=await new PostgresWorldBasePreparation(admin).prepare(sourceSha256);
  firstPreparationMs=firstPreparation.preparationMs;
  expect(firstPreparation).toMatchObject({reused:false,projectionVersion:1,playerCount:16,divisionCount:2,calendarRowCount:24});
  await admin.query("INSERT INTO accounts(id) VALUES($1)",[accountId]);
  const seedA=Buffer.alloc(32);seedA[31]=1;const ids=(await admin.query<{id:string}>("SELECT id FROM catalog_players WHERE source_sha256=$1 AND club_id='alignment-0-0' ORDER BY id",[sourceSha256])).rows.map(row=>row.id);
  const assignmentsA=new Map(assignChosenClubContracts(seedA.toString("hex"),"alignment-0-0",ids).map(row=>[row.occurrenceId,row.yearsRemaining]));
  let seedB=Buffer.alloc(32);seedB[31]=2;let assignmentsB=new Map(assignChosenClubContracts(seedB.toString("hex"),"alignment-0-0",ids).map(row=>[row.occurrenceId,row.yearsRemaining]));
  for(let value=3;value<255&&same(assignmentsA,assignmentsB);value+=1){seedB=Buffer.alloc(32);seedB[31]=value;assignmentsB=new Map(assignChosenClubContracts(seedB.toString("hex"),"alignment-0-0",ids).map(row=>[row.occurrenceId,row.yearsRemaining]));}
  if(same(assignmentsA,assignmentsB))throw new Error("Não foi possível escolher sementes independentes para a fixture.");
  const seedQueue=[Buffer.alloc(32,9),seedA,seedB,Buffer.alloc(32,4)];
  saves=createSaveLifecycleApplication(new PostgresUnitOfWork(pool),{ids:nodeIdGenerator,saveIds:nodeIdempotentSaveIdGenerator,payloadHasher:nodePayloadHasher,initializationSeeds:{next(){const seed=seedQueue.shift();if(!seed)throw new Error("Sementes de integração esgotadas.");return seed;}}});
  reader=new PostgresWorldStateReader(pool);
  // Save pinned to catalog base v1; it must keep reading it after a later projection is published.
  const pinned=await saves.create(accountId,randomUUID(),{name:"Base v1",catalogVersion:sourceSha256,clubId:"alignment-0-0",slotNumber:1});
  await worker(pinned.save.id);
  const changedOccurrences=ids.slice(0,2),changedOccurrence=changedOccurrences[0]!;
  const oldIdentity=(await reader.getRoster({accountId,saveId:pinned.save.id},"alignment-0-0")).players.find(player=>player.occurrenceId===changedOccurrence)?.personId;
  const changedPersonIds=[randomUUID(),randomUUID()];await admin.query("UPDATE identity_occurrence_assignments SET person_id=CASE occurrence_id WHEN $3 THEN $4::uuid ELSE $5::uuid END WHERE source_sha256=$1 AND occurrence_id=ANY($2::text[])",[sourceSha256,changedOccurrences,changedOccurrences[0],changedPersonIds[0],changedPersonIds[1]]);
  await expect(saves.create(accountId,randomUUID(),{name:"Bloqueio enquanto prepara",catalogVersion:sourceSha256,clubId:"alignment-0-0",slotNumber:5})).rejects.toBeInstanceOf(CatalogWorldBaseNotReadyError);
  const trigger=`fail_base_projection_${randomUUID().replaceAll("-","")}`;const triggerFunction=`${trigger}_fn`;
  await admin.query(`CREATE FUNCTION ${triggerFunction}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.projection_version=2 THEN RAISE EXCEPTION 'simulated interrupted preparation'; END IF; RETURN NEW; END $$`);
  await admin.query(`CREATE TRIGGER ${trigger} BEFORE INSERT ON catalog_world_player_base FOR EACH ROW EXECUTE FUNCTION ${triggerFunction}()`);
  try{await expect(new PostgresWorldBasePreparation(admin).prepare(sourceSha256)).rejects.toThrow("simulated interrupted preparation");}
  finally{await admin.query(`DROP TRIGGER ${trigger} ON catalog_world_player_base`);await admin.query(`DROP FUNCTION ${triggerFunction}()`);}
  expect((await admin.query("SELECT count(*)::int AS count FROM catalog_world_base_versions WHERE source_sha256=$1 AND projection_version=2",[sourceSha256])).rows[0]?.count).toBe(0);
  expect((await admin.query("SELECT count(*)::int AS count FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=2",[sourceSha256])).rows[0]?.count).toBe(0);
  const secondPreparation=await new PostgresWorldBasePreparation(admin).prepare(sourceSha256);
  const reusedPreparation=await new PostgresWorldBasePreparation(admin).prepare(sourceSha256);
  expect(secondPreparation).toMatchObject({reused:false,projectionVersion:2});expect(reusedPreparation).toMatchObject({reused:true,projectionVersion:2});
  const afterOldRead=await reader.getRoster({accountId,saveId:pinned.save.id},"alignment-0-0");
  pinnedBaseVersion=afterOldRead.worldBaseVersion;
  expect(afterOldRead.players.find(player=>player.occurrenceId===changedOccurrence)?.personId).toBe(oldIdentity);
  expect(afterOldRead.players.find(player=>player.occurrenceId===changedOccurrence)?.personId).not.toBe(changedPersonIds[0]);
},60000);

afterAll(async()=>{
  for(const child of children)if(child.exitCode===null&&!child.killed)child.kill();
  if(admin&&accountId){await admin.query("DELETE FROM save_recovery_copies WHERE source_account_id=$1",[accountId]);await admin.query("DELETE FROM accounts WHERE id=$1",[accountId]);}
  await Promise.all([admin?.end(),pool?.end()]);
});

it("cria e retoma carreiras por referência, resolve diferenças e prepara calendário e recuperação uma única vez",async()=>{
  const selectedClub="alignment-0-0";
  const create=async(name:string,slotNumber:number,clubId=selectedClub)=>saves.create(accountId,randomUUID(),{name,catalogVersion:sourceSha256,clubId,slotNumber});
  const first=await create("Carreira A",2);const second=await create("Carreira B",3);const crossed=await create("Calendário cruzado",4,"alignment-1-0");
  const start=performance.now();await Promise.all([worker(first.save.id),worker(second.save.id),worker(crossed.save.id)]);const batchElapsed=Math.round(performance.now()-start);
  const firstContext={accountId,saveId:first.save.id};const secondContext={accountId,saveId:second.save.id};
  const rosterStart=performance.now();const rosterA=await reader.getRoster(firstContext,selectedClub);const rosterElapsed=Math.round(performance.now()-rosterStart);
  const rosterB=await reader.getRoster(secondContext,selectedClub);
  expect(rosterA.players).toHaveLength(2);expect(rosterA.players.filter(player=>player.contract?.yearsRemaining===1)).toHaveLength(1);expect(rosterA.players.filter(player=>player.contract?.yearsRemaining===2)).toHaveLength(1);
  expect(rosterA.players.map(player=>[player.occurrenceId,player.contract?.yearsRemaining])).not.toEqual(rosterB.players.map(player=>[player.occurrenceId,player.contract?.yearsRemaining]));
  const stableRoster=await reader.getRoster(firstContext,selectedClub);expect(stableRoster.players).toEqual(rosterA.players);
  const classStart=performance.now();const annualTable=await reader.getStandings(firstContext,"fixture-division-annual");const classElapsed=Math.round(performance.now()-classStart);
  expect(annualTable).toMatchObject({available:true,reason:null});expect(annualTable.tables[0]?.rows.every((row:unknown)=>Number((row as {played:number}).played)===0)).toBe(true);
  const crossedSave=await saves.get({accountId,saveId:crossed.save.id});expect(crossedSave?.worldDate).toBe("2027-09-01");
  const crossTable=await reader.getStandings({accountId,saveId:crossed.save.id},"fixture-division-crossed");
  expect(crossTable).toMatchObject({available:true,reason:null});expect(crossTable.tables[0]?.rows.reduce((sum:number,row:unknown)=>sum+Number((row as {played:number}).played),0)).toBeGreaterThan(0);
  const historical=(await pool.query("SELECT match_id,state,home_goals,away_goals FROM save_world_matches WHERE account_id=$1 AND save_id=$2 ORDER BY match_id",[accountId,crossed.save.id])).rows;
  expect(historical.some((match:{state:string})=>match.state==="confirmed")).toBe(true);
  await worker(crossed.save.id);
  expect((await pool.query("SELECT match_id,state,home_goals,away_goals FROM save_world_matches WHERE account_id=$1 AND save_id=$2 ORDER BY match_id",[accountId,crossed.save.id])).rows).toEqual(historical);
  const divisionCalendars=await pool.query("SELECT world_date::text,temporal_state,active_season_label,is_default FROM catalog_world_calendar_templates WHERE source_sha256=$1 AND projection_version=2 AND division_id='fixture-division-crossed' ORDER BY world_date",[sourceSha256]);
  expect(divisionCalendars.rowCount).toBe(12);expect(divisionCalendars.rows.find(row=>row.world_date==="2027-09-01")).toMatchObject({active_season_label:"2027/28",is_default:true});
  expect(divisionCalendars.rows.find(row=>row.world_date==="2027-07-01")?.active_season_label).toBe("2026/27");
  const moved=rosterA.players[0]!;const released=rosterA.players[1]!;
  await admin.query("INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id) VALUES($1,$2,$3,true,'alignment-1-0')",[accountId,first.save.id,moved.occurrenceId]);
  await admin.query("INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents) VALUES($1,$2,$3,'active','alignment-1-0',3,0)",[accountId,first.save.id,moved.occurrenceId]);
  await admin.query("INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id) VALUES($1,$2,$3,true,NULL)",[accountId,first.save.id,released.occurrenceId]);
  await admin.query("INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents) VALUES($1,$2,$3,'released',NULL,NULL,NULL)",[accountId,first.save.id,released.occurrenceId]);
  await admin.query("INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{\"balanceCents\":\"0\"}'::jsonb)",[accountId,first.save.id,selectedClub]);
  const afterMove=await reader.getRoster(firstContext,selectedClub);expect(afterMove.players.some(player=>player.occurrenceId===moved.occurrenceId||player.occurrenceId===released.occurrenceId)).toBe(false);
  const destinationRoster=await reader.getRoster(firstContext,"alignment-1-0");expect(destinationRoster.players.find(player=>player.occurrenceId===moved.occurrenceId)?.contract?.monthlySalaryCents).toBe("0");
  const market=await reader.getFreeAgents(firstContext);expect(market.players.find(player=>player.occurrenceId===released.occurrenceId)).toMatchObject({clubId:null,contract:null});
  expect((await reader.getRoster(secondContext,selectedClub)).players.map(player=>player.occurrenceId)).toEqual(rosterB.players.map(player=>player.occurrenceId));
  const firstSave=await saves.get(firstContext);const secondSave=await saves.get(secondContext);expect(firstSave?.clubCashCents).toBe("0");expect(secondSave?.clubCashCents).not.toBe("0");
  const counts=await pool.query<{players:string;contracts:string;clubs:string;overrides:string;bytes:string}>(
    `SELECT (SELECT count(*)::text FROM save_world_players WHERE account_id=$1 AND save_id=ANY($2::uuid[])) players,
       (SELECT count(*)::text FROM save_world_player_contracts WHERE account_id=$1 AND save_id=ANY($2::uuid[])) contracts,
       (SELECT count(*)::text FROM save_world_clubs WHERE account_id=$1 AND save_id=ANY($2::uuid[])) clubs,
       ((SELECT count(*) FROM save_world_player_overrides WHERE account_id=$1 AND save_id=ANY($2::uuid[]))+
        (SELECT count(*) FROM save_world_player_contract_overrides WHERE account_id=$1 AND save_id=ANY($2::uuid[]))+
        (SELECT count(*) FROM save_world_club_overrides WHERE account_id=$1 AND save_id=ANY($2::uuid[])))::text overrides,
       ((SELECT COALESCE(sum(pg_column_size(p)),0) FROM save_world_player_overrides p WHERE p.account_id=$1 AND p.save_id=ANY($2::uuid[]))+
        (SELECT COALESCE(sum(pg_column_size(c)),0) FROM save_world_club_overrides c WHERE c.account_id=$1 AND c.save_id=ANY($2::uuid[])))::text bytes`,[accountId,[first.save.id,second.save.id,crossed.save.id]]
  );
  expect(counts.rows[0]).toMatchObject({players:"0",contracts:"0",clubs:"0"});
  const recovery=new PostgresSaveRecovery(admin);const copy=await recovery.copy(first.save.id,`prepared-${accountId}`);expect(copy.usable, JSON.stringify(copy.diagnostics)).toBe(true);
  const recoverySnapshot=await recovery.loadCopy(`prepared-${accountId}`);expect(recoverySnapshot.sharedWorldBase).toMatchObject({projectionVersion:2,rulesVersion:WORLD_RULES_VERSION,playerCount:16});
  expect(recoverySnapshot.tables.catalog_players).toBeUndefined();expect(recoverySnapshot.tables.save_world_players).toHaveLength(0);
  expect(recoverySnapshot.tables.save_world_player_overrides).toHaveLength(2);expect(recoverySnapshot.tables.save_world_player_contract_overrides).toHaveLength(2);
  console.info("PREPARED_WORLD_INTEGRATION "+JSON.stringify({
    preparationMs:firstPreparationMs,projectionVersion:2,reused:true,interruptedProjectionRows:0,
    worldBuildMs:batchElapsed,firstRosterMs:rosterElapsed,firstStandingsMs:classElapsed,
    careerSaveRows:{players:counts.rows[0]?.players,contracts:counts.rows[0]?.contracts,clubs:counts.rows[0]?.clubs,overrides:counts.rows[0]?.overrides,overrideBytes:counts.rows[0]?.bytes},
    pinnedBase1:pinnedBaseVersion,newBase:rosterA.worldBaseVersion,crossedDate:crossedSave?.worldDate,pastMatchCount:historical.filter((match:{state:string})=>match.state==="confirmed").length,
    recovery:{usable:copy.usable,catalogPlayerRows:recoverySnapshot.tables.catalog_players?.length??0}
  }));
});

it("validates the exported partial-cursor copy and separately resumes the source save",async()=>{
  const cursorSaves=createSaveLifecycleApplication(new PostgresUnitOfWork(pool),{
    ids:nodeIdGenerator,saveIds:nodeIdempotentSaveIdGenerator,payloadHasher:nodePayloadHasher,
    initializationSeeds:{next:()=>Buffer.alloc(32,42)}
  });
  const created=await cursorSaves.create(accountId,randomUUID(),{
    name:"Cursor recurring partial",catalogVersion:sourceSha256,clubId:"alignment-0-0",slotNumber:5
  });
  const saveId=created.save.id;
  let revisionBeforeEmptyBatches:string|undefined;
  let composition=createBackendComposition("test");
  try{
    await composition.verifyRuntimeDatabase();
    let initialized=false;
    for(let stepIndex=0;stepIndex<50;stepIndex+=1){
      const result=await composition.worldInitializationWorker.runStep({saveId,batchSize:500});
      if(!result.claimed){initialized=true;break;}
    }
    expect(initialized).toBe(true);
    expect((await cursorSaves.get({accountId,saveId}))?.status).toBe("ready");
    // The recurring schedule is due at month end, not on the entry date.
    await admin.query("UPDATE saves SET world_date='2027-01-31' WHERE account_id=$1 AND id=$2",
      [accountId,saveId]);
    await admin.query("UPDATE save_worlds SET world_date='2027-01-31' WHERE account_id=$1 AND save_id=$2",
      [accountId,saveId]);

    revisionBeforeEmptyBatches=(await admin.query<{revision:string}>(
      "SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2",[accountId,saveId]
    )).rows[0]?.revision;
    const firstBatch=await composition.financeRecurringWorker.runStep({saveId});
    expect(firstBatch).toMatchObject({claimed:true,saveId});
    const partial=(await admin.query<{competence:string;cursor_club_id:string|null;completed:boolean}>(
      "SELECT competence::text,cursor_club_id,completed FROM save_finance_recurring_schedule_progress WHERE account_id=$1 AND save_id=$2",
      [accountId,saveId]
    )).rows[0];
    expect(partial?.completed).toBe(false);
    expect(partial?.cursor_club_id).toBeTruthy();
    await admin.query(
      "INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,'alignment-0-0','{\"balanceCents\":\"0\"}'::jsonb)",
      [accountId,saveId]
    );
    expect((await cursorSaves.get({accountId,saveId}))?.clubCashCents).toBe("0");
    const openingsAfterPartial=await admin.query<{club_id:string}>(
      "SELECT club_id FROM save_finance_openings WHERE account_id=$1 AND save_id=$2 ORDER BY club_id",
      [accountId,saveId]
    );
    // The 17-club fixture has no schedule inputs; a partial cursor alone must not create openings.
    expect(openingsAfterPartial.rows).toEqual([]);
    const firstEventCount=(await admin.query<{count:number}>(
      "SELECT count(*)::int AS count FROM events WHERE account_id=$1 AND save_id=$2 AND event_type='finance.recurring-batch-recorded'",
      [accountId,saveId]
    )).rows[0]?.count;
    expect(firstEventCount).toBe(0);
    expect((await admin.query<{revision:string}>(
      "SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2",[accountId,saveId]
    )).rows[0]?.revision).toBe(revisionBeforeEmptyBatches);

    const recovery=new PostgresSaveRecovery(admin);
    const destination=`prepared-partial-${accountId}`;
    const copy=await recovery.copy(saveId,destination);
    expect(copy.usable,JSON.stringify(copy.diagnostics)).toBe(true);
    // loadCopy validates/materializes the exported snapshot; the module has no restore/import operation.
    const snapshot=await recovery.loadCopy(destination);
    expect(snapshot.sharedWorldBase?.referencedCatalogClubIds).toContain(partial!.cursor_club_id);
    expect(snapshot.tables.save_finance_recurring_schedule_progress).toMatchObject([
      {cursor_club_id:partial!.cursor_club_id,completed:false}
    ]);
    expect(snapshot.sharedWorldBase?.clubCount).toBe(17);
  }finally{
    await composition.close();
  }

  composition=createBackendComposition("test");
  try{
    await composition.verifyRuntimeDatabase();
    // This is the original saveId, resumed after reopening the worker composition, not the exported snapshot.
    const resumed=await composition.financeRecurringWorker.runStep({saveId});
    expect(resumed).toMatchObject({claimed:true,saveId});
    const completed=(await admin.query<{competence:string;cursor_club_id:string|null;completed:boolean}>(
      "SELECT competence::text,cursor_club_id,completed FROM save_finance_recurring_schedule_progress WHERE account_id=$1 AND save_id=$2",
      [accountId,saveId]
    )).rows[0];
    expect(completed).toMatchObject({cursor_club_id:null,completed:true});
    expect((await cursorSaves.get({accountId,saveId}))?.clubCashCents).toBe("0");
    expect((await admin.query<{count:number}>(
      "SELECT count(*)::int AS count FROM save_finance_openings WHERE account_id=$1 AND save_id=$2",
      [accountId,saveId]
    )).rows[0]?.count).toBe(0);
    const batches=await admin.query<{cursor:string|null;completed:string}>(
      `SELECT payload->>'cursor' AS cursor,payload->>'completed' AS completed FROM events
        WHERE account_id=$1 AND save_id=$2 AND event_type='finance.recurring-batch-recorded'
        ORDER BY aggregate_revision,event_index`,
      [accountId,saveId]
    );
    expect(batches.rows).toEqual([]);
    expect((await admin.query<{revision:string}>(
      "SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2",[accountId,saveId]
    )).rows[0]?.revision).toBe(revisionBeforeEmptyBatches);
    const obligationCount=(await admin.query<{count:number}>(
      "SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2",
      [accountId,saveId]
    )).rows[0]?.count;
    // January payroll is also due on the 31st; drain its own cursor after the
    // empty schedule cursor, then prove a repeat is idle.
    let dueSteps=0;
    for(;dueSteps<4;dueSteps+=1){
      if(!(await composition.financeRecurringWorker.runStep({saveId})).claimed)break;
    }
    expect(dueSteps).toBeGreaterThan(0);
    expect(dueSteps).toBeLessThan(4);
    const afterDueCount=(await admin.query<{count:number}>(
      "SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2",
      [accountId,saveId]
    )).rows[0]?.count;
    expect(afterDueCount).toBeGreaterThan(obligationCount??0);
    expect(await composition.financeRecurringWorker.runStep({saveId})).toMatchObject({claimed:false});
    expect((await admin.query<{count:number}>(
      "SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2",
      [accountId,saveId]
    )).rows[0]?.count).toBe(afterDueCount);
    expect((await admin.query<{count:number}>(
      "SELECT count(*)::int AS count FROM events WHERE account_id=$1 AND save_id=$2 AND event_type='finance.recurring-batch-recorded'",
      [accountId,saveId]
    )).rows[0]?.count).toBeGreaterThan(0);
  }finally{
    await composition.close();
  }
},120_000);

let firstPreparationMs=0;
function same(left:Map<string,number>,right:Map<string,number>):boolean{return left.size===right.size&&[...left].every(([key,value])=>right.get(key)===value);}

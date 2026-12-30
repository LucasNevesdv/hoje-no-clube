import { createHash, randomBytes, randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createAuthApplication } from "../../src/modules/auth/application/index.js";
import { PostgresAuthStore } from "../../src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../../src/modules/auth/infrastructure/node-auth-crypto.js";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { createFinanceApplication } from "../../src/modules/finance/application/index.js";
import { FinanceInputError, FinanceInsufficientFundsError, FinanceOriginConflictError } from "../../src/modules/finance/domain/ledger.js";
import { FinanceObligationHasSettlementError } from "../../src/modules/finance/domain/obligations.js";
import { PostgresFinanceStore } from "../../src/modules/finance/infrastructure/postgres/postgres-finance-store.js";
import type { DailyFinancePlan } from "../../src/modules/finance/application/daily-finance-plan.js";
import { PostgresDailyFinanceWriter } from "../../src/modules/finance/infrastructure/postgres/postgres-daily-finance-writer.js";
import { createSaveLifecycleApplication } from "../../src/modules/save-context/application/use-cases/manage-saves.js";
import { SaveRevisionConflictError } from "../../src/modules/save-context/application/errors.js";
import { PostgresSaveRecovery } from "../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import { diagnoseSnapshot, loadSaveSnapshot } from "../../src/modules/save-context/domain/recovery-snapshot.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { nodeIdGenerator, nodeIdempotentSaveIdGenerator, nodePayloadHasher, nodeInitializationSeedGenerator } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresTransaction } from "../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { assignChosenClubContracts, drawOtherClubContractYears } from "../../src/modules/world-initialization/domain/initial-contracts.js";
import { catalogMoneyCents } from "../../src/modules/finance/domain/recurring-contracts.js";
import { createFinanceRecurringWorker } from "../../src/modules/finance/application/finance-recurring-worker.js";
import { generateRecurringInputs, groupAiPayrollInputs } from "../../src/modules/finance/application/recurring-inputs.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { parseApiConfig } from "../../src/presentation/http/api-config.js";
import { buildServer } from "../../src/presentation/http/server.js";
import { alignmentDefinition } from "../fixtures/catalog/alignment-definition.js";
import { seedFinanceOverview } from "../fixtures/finance-overview.js";
import { createBackendComposition } from "../../src/shared/composition.js";

const migrationDirectory = resolve("backend/migrations");
const trustedOrigin = "http://127.0.0.1:5173";

it('TASK-023: overview HTTP concilia caixa, parcelas, perspectiva e leitura sem efeitos nos dois modelos',async()=>{
  const login='task023_'+randomUUID().replaceAll('-',''),secret=randomBytes(24).toString('hex');
  const creator=createAuthApplication(new PostgresAuthStore(adminPool),nodePasswordHasher,createNodeAuthCrypto(readTestDatabaseSettings().runtimeUrl),
    {sessionTtlSeconds:3600,loginWindowSeconds:900,loginMaxFailures:8});
  await creator.createInitialAccount(login,secret);
  const owner=(await adminPool.query<{account_id:string}>('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0]!.account_id;
  transientTestAccountIds.push(owner);
  const session=await api.inject({method:'POST',url:'/auth/login',headers:{origin:trustedOrigin},payload:{login,password:secret}});
  const cookie=session.headers['set-cookie']!.toString().split(';')[0]!;
  for(const model of [2,1]){
    const created=await saves.create(owner,randomUUID(),{managerName:'Finance Overview QA',catalogVersion:sourceSha256,clubId:clubA,slotNumber:model});
    const context={accountId:owner,saveId:created.save.id};await runWorker(context.saveId);
    if(model===1){
      await adminPool.query(`INSERT INTO save_world_clubs(account_id,save_id,club_id,source_sha256,balance_cents)
        SELECT $1,$2,club_id,source_sha256,100000 FROM catalog_world_club_base WHERE source_sha256=$3
        AND projection_version=(SELECT world_base_version FROM saves WHERE id=$2)`,[owner,context.saveId,sourceSha256]);
      await adminPool.query(`INSERT INTO save_world_players(account_id,save_id,occurrence_id,source_sha256,person_id,club_id,age_years,age_basis,base_state,evolution_state)
        SELECT $1,$2,p.id,p.source_sha256,i.person_id,p.club_id,NULL,'unknown','{}'::jsonb,'{}'::jsonb FROM catalog_players p
        JOIN identity_occurrence_assignments i ON i.source_sha256=p.source_sha256 AND i.occurrence_id=p.id
        WHERE p.source_sha256=$3`,[owner,context.saveId,sourceSha256]);
      await adminPool.query(`INSERT INTO save_world_player_contracts(account_id,save_id,occurrence_id,club_id,years_remaining,monthly_salary_cents,assignment_kind)
        SELECT $1,$2,p.id,p.club_id,2,(p.financial_data->>'salario_mensal')::bigint*100,'other-club-draw'
        FROM catalog_players p WHERE p.source_sha256=$3 AND p.club_id IS NOT NULL`,[owner,context.saveId,sourceSha256]);
      await adminPool.query('UPDATE saves SET world_model=1 WHERE id=$1',[context.saveId]);
    }
    await seedFinanceOverview(adminPool,finance,context,clubA);
    const counts=async()=>(await adminPool.query(`SELECT (SELECT count(*) FROM save_finance_transactions WHERE save_id=$1)::text AS ledger,
      (SELECT count(*) FROM save_finance_obligations WHERE save_id=$1)::text AS obligations,
      (SELECT count(*) FROM events WHERE save_id=$1)::text AS events,(SELECT count(*) FROM event_outbox WHERE save_id=$1)::text AS outbox,
      (SELECT count(*) FROM command_receipts WHERE save_id=$1)::text AS receipts`,[context.saveId])).rows;
    const before=await counts();
    const path=`/saves/${context.saveId}/finance/clubs/${clubA}/overview`;
    for(const pageSize of [1,25]){
      const response=await api.inject({method:'GET',url:path+`?period=month&view=full&pageSize=${pageSize}`,headers:{cookie}});
      expect(response.statusCode,response.body).toBe(200);expect(response.headers['cache-control']).toBe('no-store');
      const value=response.json().finance;
      expect(value.summary).toMatchObject({openingCents:'100000',cashCents:'125000',netCents:'25000',revenueCents:'10000',expenseCents:'5000'});
      expect(value.pagination.total).toBe(3);expect(value.entries).toHaveLength(pageSize===1?1:3);
      // Three real player contracts of 400000 cents each, January through December.
      expect(value.projections.map((p:{contractedCents:string})=>p.contractedCents)).toEqual(['-1063000','-14263000']);
      expect(value.composition).toMatchObject({operationalResultCents:'5000',nonOperationalCents:'20000',financingCents:'20000',netCents:'25000'});
      expect(value.composition.categories).toContainEqual({category:'Folha',revenueCents:'0',expenseCents:'5000',resultCents:'-5000'});
      expect(value.agenda.filter((row:{state:string})=>row.state==='scheduled')).toHaveLength(2);
      expect(value.agenda.filter((row:{state:string})=>row.state==='projected')).toHaveLength(36);
      if(pageSize===25)expect(value.entries.find((r:{classification:string})=>r.classification==='Financiamento').cents).toBe('20000');
    }
    const summary=(await api.inject({method:'GET',url:path+'?view=summary',headers:{cookie}})).json().finance;
    expect(summary.entries).toBeUndefined();expect(summary.projections).toBeUndefined();
    const ids=[];
    for(let page=1;page<=3;page++)ids.push((await api.inject({method:'GET',url:path+`?pageSize=1&page=${page}`,headers:{cookie}})).json().finance.entries[0].id);
    expect(new Set(ids).size).toBe(3);
    expect((await api.inject({method:'GET',url:path,headers:{cookie:otherCookie}})).statusCode).toBe(404);
    const otherClubRead = await api.inject({method:'GET',url:path.replace(clubA,clubB),headers:{cookie}});
    expect(otherClubRead.statusCode,otherClubRead.body).toBe(200);
    expect(otherClubRead.json().finance.clubId).toBe(clubB);
    for(const q of ['page=0','period=season','view=bad','pageSize=101'])expect((await api.inject({method:'GET',url:path+'?'+q,headers:{cookie}})).statusCode).toBe(400);
    const simulated=await api.inject({method:'POST',url:path.replace('/overview','/simulate-impact'),headers:{cookie,origin:trustedOrigin},
      payload:{immediateCents:'-100',installments:[{date:'2027-01-31',cents:'-200'},{date:'2028-01-01',cents:'-500'}],
        monthlySalaryCents:'3100',salaryStartsOn:'2027-01-16',salaryEndsOn:'2027-02-01'}});
    expect(simulated.statusCode,simulated.body).toBe(200);
    expect(simulated.json().simulation.impacts).toEqual([{end:'2027-01-31',deltaCents:'-1900'},{end:'2027-12-31',deltaCents:'-1900'}]);
    expect((await api.inject({method:'POST',url:path.replace('/overview','/simulate-impact'),headers:{cookie:otherCookie,origin:trustedOrigin},payload:{}})).statusCode).toBe(400);
    expect((await api.inject({method:'POST',url:path.replace('/overview','/simulate-impact'),headers:{cookie:otherCookie,origin:trustedOrigin},
      payload:{immediateCents:'0',installments:[],monthlySalaryCents:'0',salaryStartsOn:'2027-01-01',salaryEndsOn:'2028-01-01'}})).statusCode).toBe(404);
    expect(await counts()).toEqual(before);
    const snapshotUow=new PostgresUnitOfWork(runtimePool,client=>{
      const store=new PostgresFinanceStore(client),readCareer=store.getCareer.bind(store);
      store.getCareer=async(ctx,lock)=>{
        const career=await readCareer(ctx,lock);
        if(career)await finance.transfer(context,randomUUID(),career.revision,{fromClubId:clubA,toClubId:clubB,
          amountCents:'1',gameDate:career.worldDate,sourceType:'task023-concurrent',sourceId:randomUUID()});
        return career;
      };
      return Object.assign(new PostgresTransaction(client),{finance:store});
    });
    const concurrent=createFinanceApplication(snapshotUow,{ids:nodeIdGenerator,payloadHasher:nodePayloadHasher});
    expect((await concurrent.overview(context,clubA))?.summary.cashCents).toBe('125000');
    expect((await finance.overview(context,clubA))?.summary.cashCents).toBe('124999');
    const transfer=(await finance.reconcile(context,clubA))!.entries.find(row=>row.sourceType==='task023-concurrent')!;
    await finance.reverse(context,randomUUID(),BigInt((await saves.get(context))!.revision),transfer.transactionId);
    const reversed=await finance.overview(context,clubA);
    expect(reversed?.summary.cashCents).toBe('125000');
    expect(reversed?.entries?.find(row=>row.classification==='Estorno')?.cents).toBe('1');
    // Same-day and overdue are distinct, including scheduled rows awaiting the worker.
    for(const category of ['Due today','Pending past','Recorded overdue'])await finance.createObligation(context,randomUUID(),BigInt((await saves.get(context))!.revision),{
      direction:'payable',clubId:clubA,counterpartyType:'organization',counterpartyId:null,counterpartyName:'QA',beneficiaryId:category,
      beneficiaryName:category,category,sourceType:'task023-status',sourceId:category,installmentNumber:1,amountCents:'100',dueDate:category==='Due today'?'2027-01-02':'2027-01-01',currency:'BRL'});
    await adminPool.query("UPDATE saves SET world_date='2027-01-02' WHERE id=$1",[context.saveId]);
    await adminPool.query("UPDATE save_finance_obligations SET state='overdue' WHERE save_id=$1 AND category='Recorded overdue'",[context.saveId]);
    const stateView=await finance.overview(context,clubA);
    expect(stateView?.summary).toMatchObject({overdueCents:'100',pendingProcessingCents:'100'});
    expect(stateView?.agenda?.find(row=>row.category==='Due today')?.date).toBe('2027-01-02');
    await finance.createObligation(context,randomUUID(),BigInt((await saves.get(context))!.revision),{
      direction:'payable',clubId:clubB,counterpartyType:'club',counterpartyId:clubA,counterpartyName:'Clube A',
      beneficiaryId:clubA,beneficiaryName:'Clube A',category:'Transferência',sourceType:'task023-interclub',sourceId:'interclub',
      installmentNumber:1,amountCents:'777',dueDate:'2027-01-20',currency:'BRL'},{type:'system',id:'test:task023'});
    expect((await finance.overview(context,clubA))?.agenda?.find(row=>row.category==='Transferência')).toMatchObject({direction:'receivable',cents:'777'});
    if(model===1){
      // The snapshot query must retain both the original club's dated payroll
      // and the current club's new term after a transfer; a released player
      // still contributes to the original club until the effective cut.
      const transferred=(await adminPool.query<{id:string}>(
        'SELECT id FROM catalog_players WHERE source_sha256=$1 AND club_id=$2 ORDER BY id LIMIT 1',
        [sourceSha256,clubA])).rows[0]!.id;
      const released=(await adminPool.query<{id:string}>(
        'SELECT id FROM catalog_players WHERE source_sha256=$1 AND club_id=$2 ORDER BY id LIMIT 1',
        [sourceSha256,clubB])).rows[0]!.id;
      await adminPool.query(`UPDATE save_world_players SET club_id=$4 WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,
        [owner,context.saveId,transferred,clubB]);
      await adminPool.query(`UPDATE save_world_player_contracts SET club_id=$4 WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,
        [owner,context.saveId,transferred,clubB]);
      await adminPool.query(`UPDATE save_world_players SET club_id=NULL WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,
        [owner,context.saveId,released]);
      await adminPool.query(`DELETE FROM save_world_player_contracts WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,
        [owner,context.saveId,released]);
      await adminPool.query(`INSERT INTO save_finance_salary_cuts(account_id,save_id,kind,subject_id,effective_on,source_type,source_id)
        VALUES($1,$2,'player',$3,'2027-01-02','task024.test','transfer'),
              ($1,$2,'player',$4,'2027-01-02','task024.test','release')`,
        [owner,context.saveId,transferred,released]);
      await adminPool.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,
        club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
        VALUES($1,$2,'task024-transferred','player',$3,'Transferred player',$4,'2027-01-02','2028-01-01',12345,
        'task024.test','transfer')`,[owner,context.saveId,transferred,clubB]);
      const store=new PostgresFinanceStore(runtimePool),career=(await store.getCareer(context))!;
      const original=await store.readProjectionContracts(context,career,clubA,'2027-01-31');
      const destination=await store.readProjectionContracts(context,career,clubB,'2027-01-31');
      expect(original.terms).toContainEqual(expect.objectContaining({termId:`initial:${transferred}`,clubId:clubA,endsOn:'2027-01-02'}));
      expect(original.terms).not.toContainEqual(expect.objectContaining({termId:'task024-transferred'}));
      expect(destination.terms).toContainEqual(expect.objectContaining({termId:'task024-transferred',clubId:clubB,
        subjectId:transferred,monthlySalaryCents:'12345'}));
      expect(destination.terms).toContainEqual(expect.objectContaining({termId:`initial:${released}`,clubId:clubB,
        endsOn:'2027-01-02'}));
    }
  }
  // Explicit zero with no persisted opening remains zero in both formats.
  for(const model of [1,2]){
    const created=await saves.create(owner,randomUUID(),{managerName:'Zero',catalogVersion:sourceSha256,clubId:clubA,slotNumber:model+2});
    await runWorker(created.save.id);const ctx={accountId:owner,saveId:created.save.id};
    if(model===1){
      await adminPool.query(`INSERT INTO save_world_clubs(account_id,save_id,club_id,source_sha256,balance_cents) VALUES($1,$2,$3,$4,0)`,[owner,ctx.saveId,clubA,sourceSha256]);
      await adminPool.query('UPDATE saves SET world_model=1 WHERE id=$1',[ctx.saveId]);
    }else await adminPool.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{"balanceCents":"0"}')`,[owner,ctx.saveId,clubA]);
    expect((await finance.overview(ctx,clubA))?.summary.cashCents).toBe('0');
    expect((await adminPool.query('SELECT * FROM save_finance_openings WHERE save_id=$1',[ctx.saveId])).rowCount).toBe(0);
    if(model===2){
      await adminPool.query(`UPDATE save_world_club_overrides SET field_overrides='{"balanceCents":"2000000000"}' WHERE save_id=$1`,[ctx.saveId]);
      await finance.createObligation(ctx,randomUUID(),BigInt((await saves.get(ctx))!.revision),{
        direction:'payable',clubId:clubA,counterpartyType:'organization',counterpartyId:null,counterpartyName:'Obra',beneficiaryId:'obra',
        beneficiaryName:'Obra',category:'Obra',sourceType:'task023-risk',sourceId:'risk',installmentNumber:1,amountCents:'1500000000',dueDate:'2027-01-20',currency:'BRL'});
      const risk=await finance.overview(ctx,clubA);
      expect(risk?.summary.cashCents).toBe('2000000000');expect(risk?.projections?.[0]?.contractedCents).toBe('498800000');
    }
  }
},90000);
const clubA = "alignment-0-0";
const clubB = "alignment-0-1";
const clubC = "alignment-0-2";
const children: ChildProcess[] = [];
let runtimePool: Pool;
let adminPool: Pool;
let accountId = "";
let otherAccountId = "";
let obligationsAccountId = "";
let sourceSha256 = "";
let saves: ReturnType<typeof createSaveLifecycleApplication>;
let finance: ReturnType<typeof createFinanceApplication>;
let api: ReturnType<typeof buildServer>;
const saveIds: string[] = [];
const transientTestAccountIds: string[] = [];
let ownerLogin = "";
let ownerPassword = "";
let ownerCookie = "";
let otherLogin = "";
let otherPassword = "";
let otherCookie = "";
let obligationsCookie = "";

async function runWorker(saveId: string): Promise<void> {
  const result = await runWorkerCaptured(saveId);
  if (result.code !== 0) throw new Error(`Worker ${saveId} encerrou com ${result.code}: ${result.output.slice(-1200)}`);
}

function recurringStepCount(output: string, saveId: string): number {
  return output.split(/\r?\n/).filter((line) => line.includes(`Receitas e folha da carreira ${saveId}:`)).length;
}

async function runWorkerCaptured(saveId: string, maxSteps?: number): Promise<{ code: number | null; output: string }> {
  const workerArgs = ["--import", "tsx", "backend/src/workers/main.ts", "--target=test", `--save-id=${saveId}`,
    ...(maxSteps === undefined ? ["--once"] : [`--max-steps=${maxSteps}`])];
  const child = spawn(process.execPath, workerArgs, {
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  children.push(child);
  let output = "";
  child.stdout?.on("data", (chunk) => output += String(chunk));
  child.stderr?.on("data", (chunk) => output += String(chunk));
  return new Promise((resolvePromise, reject) => {
    child.once("error", reject);
    child.once("close", (code) => resolvePromise({ code, output }));
  });
}

async function runWorkerOnceForAllSaves(): Promise<{ code: number | null; output: string }> {
  const child = spawn(process.execPath, ["--import", "tsx", "backend/src/workers/main.ts", "--target=test", "--once"], {
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  children.push(child);
  let output = "";
  child.stdout?.on("data", (chunk) => output += String(chunk));
  child.stderr?.on("data", (chunk) => output += String(chunk));
  return new Promise((resolvePromise, reject) => {
    child.once("error", reject);
    child.once("close", (code) => resolvePromise({ code, output }));
  });
}

async function newCareer(slotNumber: number): Promise<string> {
  const created = await saves.create(accountId, `task020-create-${slotNumber}-${randomUUID()}`, {
    managerName: `Livro financeiro ${slotNumber}`,
    catalogVersion: sourceSha256,
    clubId: clubA,
    slotNumber
  });
  saveIds.push(created.save.id);
  await runWorker(created.save.id);
  return created.save.id;
}

async function newIsolatedTask024Career(label: string): Promise<{ accountId: string; saveId: string; cookie: string }> {
  const settings = readTestDatabaseSettings();
  const creator = createAuthApplication(
    new PostgresAuthStore(adminPool), nodePasswordHasher, createNodeAuthCrypto(settings.runtimeUrl),
    { sessionTtlSeconds: 3600, loginWindowSeconds: 900, loginMaxFailures: 8 }
  );
  const login = `task024_${randomUUID().replaceAll("-", "")}`;
  const password = `${randomBytes(24).toString("base64url")}A7!`;
  await creator.createInitialAccount(login, password);
  const isolatedAccountId = (await adminPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [login]
  )).rows[0]!.account_id;
  transientTestAccountIds.push(isolatedAccountId);
  const createdSave = await saves.create(isolatedAccountId, randomUUID(), {
    managerName: label, catalogVersion: sourceSha256, clubId: clubA, slotNumber: 1
  });
  await runWorker(createdSave.save.id);
  const session = await api.inject({ method: "POST", url: "/auth/login", headers: { origin: trustedOrigin }, payload: { login, password } });
  expect(session.statusCode).toBe(200);
  const cookie = session.headers["set-cookie"]?.toString().split(";", 1)[0] ?? "";
  if (!cookie) throw new Error("Sessão isolada TASK-024 ausente.");
  return { accountId: isolatedAccountId, saveId: createdSave.save.id, cookie };
}

async function careerRevision(saveId: string): Promise<bigint> {
  const view = await saves.get({ accountId, saveId });
  if (!view || view.status !== "ready") throw new Error(`Carreira ${saveId} não ficou pronta.`);
  return BigInt(view.revision);
}

beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  runtimePool = createPostgresPool(settings.runtimeUrl, 10);
  adminPool = createPostgresPool(settings.migratorUrl, 5);
  await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
  await verifyDatabaseIdentity(adminPool, "test", "futebas_migrator");
  await runMigrations(adminPool, "test", migrationDirectory);

  const document = JSON.parse((await readFile("backend/tests/fixtures/catalog/catalog-alignment-v1.json")).toString("utf8")) as Record<string, unknown>;
  const freePlayers = document.jogadores_livres as Array<Record<string, unknown>>;
  const sourcePlayer = ((document.paises as Array<{ divisoes: Array<{ clubes: Array<{ jogadores: Array<Record<string, unknown>> }> }> }>)[0]
    ?.divisoes[0]?.clubes[0]?.jogadores[0]);
  const sourceClub = (document.paises as Array<{ divisoes: Array<{ clubes: Array<{ jogadores: Array<Record<string, unknown>> }> }> }>)[0]
    ?.divisoes[0]?.clubes[0];
  if (!sourcePlayer || !sourceClub || !freePlayers) throw new Error("Fixture player source is missing.");
  const transferThenFreePlayer = structuredClone(sourcePlayer);
  transferThenFreePlayer.id = "player-task022-transfer-then-free";
  transferThenFreePlayer.nome = "TASK-022 Transfer Then Free";
  transferThenFreePlayer.clube_id = clubA;
  transferThenFreePlayer.indice_origem = 1000;
  transferThenFreePlayer.contrato = { situacao: "vinculado", anos_restantes_padrao: 2 };
  transferThenFreePlayer.financeiro = { valor_mercado: 100000, salario_mensal: 4000 };
  sourceClub.jogadores.push(transferThenFreePlayer);
  const originalFreePlayer = structuredClone(sourcePlayer);
  originalFreePlayer.id = "player-task022-originally-free";
  originalFreePlayer.nome = "TASK-022 Free Agent";
  originalFreePlayer.clube_id = null;
  originalFreePlayer.indice_origem = 999;
  originalFreePlayer.clube_anterior_id = clubA;
  originalFreePlayer.contrato = { situacao: "livre", anos_restantes_padrao: 0 };
  originalFreePlayer.financeiro = { valor_mercado: 0, salario_mensal: 0 };
  freePlayers.push(originalFreePlayer);
  document._fixture = { ...(document._fixture as Record<string, unknown>), variant: `task020-${randomUUID()}` };
  const bytes = Buffer.from(JSON.stringify(document));
  sourceSha256 = createHash("sha256").update(bytes).digest("hex");
  const validation = await import("../../src/modules/catalog/domain/validate-catalog.js");
  const validated = validation.validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(adminPool, runtimePool, false)).execute({
    sourceSha256,
    sourceFile: "integration-test/task020-finance.json",
    sourceBytes: bytes.length,
    format: validated.document.formato
  }, validated.document, false);
  await new PostgresIdentityReconciliationStore(adminPool).initializeAssignments(sourceSha256);
  for (const [kind, year] of [["annual", 2027], ["crossed", 2026], ["crossed", 2027]] as const) {
    const definition = alignmentDefinition(kind, year);
    await adminPool.query(
      "INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition) VALUES($1,$2,$3,$4)",
      [sourceSha256, `fixture-division-${kind}`, definition.edition.seasonLabel, JSON.stringify(definition)]
    );
  }
  await new PostgresWorldBasePreparation(adminPool).prepare(sourceSha256);

  const creator = createAuthApplication(
    new PostgresAuthStore(adminPool), nodePasswordHasher, createNodeAuthCrypto(settings.runtimeUrl),
    { sessionTtlSeconds: 3600, loginWindowSeconds: 900, loginMaxFailures: 8 }
  );
  ownerLogin = `task020_${randomUUID().replaceAll("-", "")}`;
  ownerPassword = `${randomBytes(24).toString("base64url")}A7!`;
  await creator.createInitialAccount(ownerLogin, ownerPassword);
  const userResult = await adminPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [ownerLogin.toLocaleLowerCase("en-US")]
  );
  accountId = userResult.rows[0]!.account_id;

  otherLogin = `task020_other_${randomUUID().replaceAll("-", "")}`;
  otherPassword = `${randomBytes(24).toString("base64url")}A7!`;
  await creator.createInitialAccount(otherLogin, otherPassword);
  const otherResult = await adminPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [otherLogin.toLocaleLowerCase("en-US")]
  );
  otherAccountId = otherResult.rows[0]!.account_id;

  const obligationsLogin = `task021_${randomUUID().replaceAll("-", "")}`;
  const obligationsPassword = `${randomBytes(24).toString("base64url")}A7!`;
  await creator.createInitialAccount(obligationsLogin, obligationsPassword);
  const obligationsResult = await adminPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [obligationsLogin.toLocaleLowerCase("en-US")]
  );
  obligationsAccountId = obligationsResult.rows[0]!.account_id;

  const saveUow = new PostgresUnitOfWork(runtimePool);
  saves = createSaveLifecycleApplication(saveUow, {
    ids: nodeIdGenerator,
    saveIds: nodeIdempotentSaveIdGenerator,
    payloadHasher: nodePayloadHasher,
    initializationSeeds: nodeInitializationSeedGenerator
  });
  const financeUow = new PostgresUnitOfWork(runtimePool, (client) => Object.assign(new PostgresTransaction(client), {
    finance: new PostgresFinanceStore(client)
  }));
  finance = createFinanceApplication(financeUow, { ids: nodeIdGenerator, payloadHasher: nodePayloadHasher });
  const authRuntime = createAuthApplication(
    new PostgresAuthStore(runtimePool), nodePasswordHasher, createNodeAuthCrypto(settings.runtimeUrl),
    { sessionTtlSeconds: 3600, loginWindowSeconds: 900, loginMaxFailures: 8 }
  );
  api = buildServer(
    parseApiConfig({ ...process.env, API_LOG_LEVEL: "silent", AUTH_ALLOWED_ORIGIN: trustedOrigin }),
    undefined, authRuntime, saves, undefined, undefined, undefined, finance
  );
  const ownerSession = await api.inject({ method: "POST", url: "/auth/login", headers: { origin: trustedOrigin }, payload: { login: ownerLogin, password: ownerPassword } });
  ownerCookie = ownerSession.headers["set-cookie"]?.toString().split(";", 1)[0] ?? "";
  const otherSession = await api.inject({ method: "POST", url: "/auth/login", headers: { origin: trustedOrigin }, payload: { login: otherLogin, password: otherPassword } });
  otherCookie = otherSession.headers["set-cookie"]?.toString().split(";", 1)[0] ?? "";
  const obligationsSession = await api.inject({ method: "POST", url: "/auth/login", headers: { origin: trustedOrigin }, payload: { login: obligationsLogin, password: obligationsPassword } });
  obligationsCookie = obligationsSession.headers["set-cookie"]?.toString().split(";", 1)[0] ?? "";
  if (!obligationsCookie) throw new Error("TASK-021 disposable account session was not created.");
  if (!ownerCookie || !otherCookie) throw new Error("Sessões HTTP da integração financeira não foram criadas.");

  for (const slot of [1, 2, 3, 4, 5]) await newCareer(slot);
}, 90_000);

it("TASK-029 transports daily receipts losslessly and retains transactional rejection", async () => {
  const context = await newIsolatedTask024Career("QA transporte de recibos");
  const client = await runtimePool.connect();
  try {
    await client.query("BEGIN");
    const career = (await new PostgresFinanceStore(client).getCareer(context))!;
    const writer = new PostgresDailyFinanceWriter(new PostgresTransaction(client));
    const key = "key-" + randomUUID() + '\u001e\u001f\r\n"\t\\\u{1f44d}\u00e7';
    const commandType = 'finance.qa-"\u001f\u001e\r\n';
    const payloadHash = nodePayloadHasher.hash([key, commandType]);
    const result = { text: key, quoted: commandType, sequence: [null, false, ""] };
    const receipt = { commandId: randomUUID(), key, commandType,
      expectedRevision: career.revision.toString(), payloadHash, result };
    const plan: DailyFinancePlan = { calculationStages: {}, receipts: [receipt], events: [], obligations: [],
      aiPayrollGroups: [], aiRevenueGroups: [], preparedAiPayrollCompetence: null, settlements: [], overdue: [],
      alerts: [], progress: [], finalRevision: career.revision.toString(), finalBalances: new Map() };
    await writer.write(context, career, plan, new Map());
    const facts = (await client.query("SELECT idempotency_key,command_type,schema_version,expected_revision::text,payload_hash,result " +
      "FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_id=$3",
    [context.accountId,context.saveId,receipt.commandId])).rows[0];
    expect(facts).toEqual({ idempotency_key: key, command_type: commandType, schema_version: 1,
      expected_revision: receipt.expectedRevision, payload_hash: payloadHash, result });

    const failures = [
      { change: { key }, error: { code: "23505" } },
      { change: { key: key + "-null", result: null }, error: { code: "23502" } },
      { change: { key: key + "-surrogate-\uD800" }, error: { message: "FINANCE_DAILY_RECEIPT_INVALID_UNICODE" } }
    ];
    for (const { change, error } of failures) {
      await client.query("SAVEPOINT receipt_boundary");
      const commandId = randomUUID();
      await expect(writer.write(context, career,
        { ...plan, receipts: [{ ...receipt, ...change, commandId }] }, new Map())).rejects.toMatchObject(error);
      await client.query("ROLLBACK TO SAVEPOINT receipt_boundary");
      expect((await client.query("SELECT 1 FROM command_receipts WHERE command_id=$1", [commandId])).rowCount).toBe(0);
      await client.query("RELEASE SAVEPOINT receipt_boundary");
    }
  } finally {
    try { await client.query("ROLLBACK"); } finally { client.release(); }
  }
});

it("TASK-024 0054: settlement novo e antigo mantêm conciliação; transação avulsa inválida é rejeitada", async () => {
  const { accountId: isolatedAccountId, saveId } = await newIsolatedTask024Career("Validação 0054");
  const context = { accountId: isolatedAccountId, saveId };
  const oldSourceId = randomUUID();
  const old = await finance.createObligation(context, randomUUID(), BigInt((await saves.get(context))!.revision), {
    direction: "payable", clubId: clubA, counterpartyType: "organization", counterpartyId: null,
    counterpartyName: "QA", beneficiaryId: "qa-0054", beneficiaryName: "QA",
    category: "QA 0054", sourceType: "qa.0054.old", sourceId: oldSourceId,
    installmentNumber: 1, amountCents: "1", dueDate: "2027-01-01", currency: "BRL"
  });
  const oldId = old.obligation.obligationId;
  const newId = randomUUID(), newSourceId = randomUUID();
  const oldTx = randomUUID(), newTx = randomUUID();
  const recordEvent = randomUUID(), oldSettleEvent = randomUUID(), newSettleEvent = randomUUID();
  const client = await adminPool.connect();
  try {
    await client.query("BEGIN");
    const revision = (await client.query<{ revision: string }>(
      "UPDATE saves SET revision=revision+1 WHERE account_id=$1 AND id=$2 RETURNING revision::text",
      [isolatedAccountId, saveId])).rows[0]!.revision;
    const commandId = randomUUID();
    await client.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
      command_type,schema_version,expected_revision,payload_hash,result)
      VALUES($1,$2,$3,$4,'qa.0054-settle',1,$5,$6,'{}'::jsonb)`,
    [commandId,isolatedAccountId,saveId,randomUUID(),String(BigInt(revision)-1n),"a".repeat(64)]);
    const events = [
      {id:recordEvent,index:0,type:"finance.obligation-recorded",payload:{obligationId:newId,
        sourceType:"qa.0054.new",sourceId:newSourceId,installmentNumber:1,amountCents:"1",clubId:clubA}},
      {id:oldSettleEvent,index:1,type:"finance.obligation-settled",payload:{obligationId:oldId,
        transactionId:oldTx,amountCents:"1",direction:"payable",settledGameDate:"2027-01-01",
        payerClubId:clubA,recipientClubId:null,dueDate:"2027-01-01",sourceType:"qa.0054.old",sourceId:oldSourceId}},
      {id:newSettleEvent,index:2,type:"finance.obligation-settled",payload:{obligationId:newId,
        transactionId:newTx,amountCents:"1",direction:"payable",settledGameDate:"2027-01-01",
        payerClubId:clubA,recipientClubId:null,dueDate:"2027-01-01",sourceType:"qa.0054.new",sourceId:newSourceId}}
    ];
    for (const event of events) {
      await client.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
        aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
        VALUES($1,$2,$3,$4,$4,$5,$6,$7,1,'2027-01-01',$8::jsonb)`,
      [event.id,isolatedAccountId,saveId,commandId,revision,event.index,event.type,JSON.stringify(event.payload)]);
      await client.query("INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)",
        [event.id,isolatedAccountId,saveId]);
    }
    for (const [obligationId,transactionId,eventId] of [[oldId,oldTx,oldSettleEvent],[newId,newTx,newSettleEvent]]) {
      await client.query(`INSERT INTO save_finance_transactions(transaction_id,account_id,save_id,source_sha256,
        transaction_type,game_date,amount_cents,source_type,source_id,source_fingerprint,command_id,event_id)
        VALUES($1,$2,$3,$4,'obligation_payment','2027-01-01',1,
          'finance.obligation-settlement',$5,$6,$7,$8)`,
      [transactionId,isolatedAccountId,saveId,sourceSha256,obligationId,"b".repeat(64),commandId,eventId]);
      await client.query(`INSERT INTO save_finance_entries(account_id,save_id,transaction_id,source_sha256,
        entry_number,club_id,account_code,amount_cents,counterparty_club_id)
        VALUES($1,$2,$3,$4,1,$5,'cash',-1,NULL),
              ($1,$2,$3,$4,2,$5,'operational_expense',1,NULL)`,
      [isolatedAccountId,saveId,transactionId,sourceSha256,clubA]);
    }
    await client.query(`UPDATE save_finance_obligations SET state='settled',settled_game_date='2027-01-01',
      settled_by_type='system',settled_by_id='qa:0054',settlement_transaction_id=$1,
      settlement_event_id=$2,settled_at=clock_timestamp()
      WHERE account_id=$3 AND save_id=$4 AND obligation_id=$5`,
    [oldTx,oldSettleEvent,isolatedAccountId,saveId,oldId]);
    await client.query(`INSERT INTO save_finance_obligations(obligation_id,account_id,save_id,source_sha256,
      club_id,direction,counterparty_type,counterparty_id,counterparty_name,beneficiary_id,
      beneficiary_name,beneficiary_sort_key,category,source_type,source_id,installment_number,
      amount_cents,due_date,origin_fingerprint,created_game_date,created_by_type,created_by_id,
      created_event_id,state,settled_game_date,settled_by_type,settled_by_id,
      settlement_transaction_id,settlement_event_id,settled_at)
      SELECT $1,account_id,save_id,source_sha256,club_id,direction,counterparty_type,counterparty_id,
        counterparty_name,beneficiary_id,beneficiary_name,beneficiary_sort_key,category,
        'qa.0054.new',$2,installment_number,amount_cents,due_date,$3,created_game_date,
        'system','qa:0054',$4,'settled','2027-01-01','system','qa:0054',$5,$6,clock_timestamp()
      FROM save_finance_obligations WHERE account_id=$7 AND save_id=$8 AND obligation_id=$9`,
    [newId,newSourceId,"c".repeat(64),recordEvent,newTx,newSettleEvent,isolatedAccountId,saveId,oldId]);
    const queued = (await client.query<{kind:string;count:number}>(`SELECT kind,count(*)::int count
      FROM finance_validation_queue WHERE xid=pg_current_xact_id() GROUP BY kind ORDER BY kind`)).rows;
    expect(Object.fromEntries(queued.map(row=>[row.kind,row.count]))).toEqual({tx:2,obligation_insert:1,obligation_update:1});
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
  const settled = await adminPool.query<{obligations:number;transactions:number;entries:number;balance:string}>(`SELECT
    (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='settled'
      AND source_type IN ('qa.0054.old','qa.0054.new')) obligations,
    (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2
      AND source_type='finance.obligation-settlement' AND source_id=ANY($3::text[])) transactions,
    (SELECT count(*)::int FROM save_finance_entries WHERE account_id=$1 AND save_id=$2
      AND transaction_id=ANY($4::uuid[])) entries,
    (SELECT coalesce(sum(amount_cents),0)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2
      AND transaction_id=ANY($4::uuid[])) balance`,
  [isolatedAccountId,saveId,[oldId,newId],[oldTx,newTx]]);
  expect(settled.rows[0]).toEqual({obligations:2,transactions:2,entries:4,balance:"0"});
  expect((await finance.reconcile(context,clubA))?.reconciled).toBe(true);

  const standaloneId = randomUUID();
  const rejection = await adminPool.connect();
  try {
    await rejection.query("BEGIN");
    const revision = (await rejection.query<{revision:string}>(
      "UPDATE saves SET revision=revision+1 WHERE account_id=$1 AND id=$2 RETURNING revision::text",
      [isolatedAccountId,saveId])).rows[0]!.revision;
    const commandId=randomUUID(), eventId=randomUUID();
    await rejection.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
      command_type,schema_version,expected_revision,payload_hash,result)
      VALUES($1,$2,$3,$4,'qa.0054-standalone',1,$5,$6,'{}'::jsonb)`,
    [commandId,isolatedAccountId,saveId,randomUUID(),String(BigInt(revision)-1n),"d".repeat(64)]);
    await rejection.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
      aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
      VALUES($1,$2,$3,$4,$4,$5,0,'finance.infrastructure-financing-recorded',1,'2027-01-01','{}'::jsonb)`,
    [eventId,isolatedAccountId,saveId,commandId,revision]);
    await rejection.query("INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)",
      [eventId,isolatedAccountId,saveId]);
    await rejection.query(`INSERT INTO save_finance_transactions(transaction_id,account_id,save_id,source_sha256,
      transaction_type,game_date,amount_cents,source_type,source_id,source_fingerprint,command_id,event_id)
      VALUES($1,$2,$3,$4,'infrastructure_financing','2027-01-01',1,'qa.0054-standalone',$5,$6,$7,$8)`,
    [standaloneId,isolatedAccountId,saveId,sourceSha256,randomUUID(),"e".repeat(64),commandId,eventId]);
    await rejection.query(`INSERT INTO save_finance_entries(account_id,save_id,transaction_id,source_sha256,
      entry_number,club_id,account_code,amount_cents,counterparty_club_id)
      VALUES($1,$2,$3,$4,1,$5,'cash',1,NULL)`,
    [isolatedAccountId,saveId,standaloneId,sourceSha256,clubA]);
    const queued=(await rejection.query<{kind:string}>(
      "SELECT kind FROM finance_validation_queue WHERE xid=pg_current_xact_id()")).rows;
    expect(queued.map(row=>row.kind)).toEqual(["tx"]);
    await expect(rejection.query("COMMIT")).rejects.toMatchObject({code:"23514"});
  } finally { await rejection.query("ROLLBACK"); rejection.release(); }
  expect((await adminPool.query<{count:number}>(
    "SELECT count(*)::int count FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2 AND transaction_id=$3",
    [isolatedAccountId,saveId,standaloneId])).rows[0]?.count).toBe(0);

  const badObligationId=randomUUID(),badTransactionId=randomUUID();
  const badRecordedEvent=randomUUID(),badSettlementEvent=randomUUID(),badSourceId=randomUUID();
  const bad = await adminPool.connect();
  try {
    await bad.query("BEGIN");
    const revision=(await bad.query<{revision:string}>(
      "UPDATE saves SET revision=revision+1 WHERE account_id=$1 AND id=$2 RETURNING revision::text",
      [isolatedAccountId,saveId])).rows[0]!.revision;
    const commandId=randomUUID();
    await bad.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
      command_type,schema_version,expected_revision,payload_hash,result)
      VALUES($1,$2,$3,$4,'qa.0054-bad-insert',1,$5,$6,'{}'::jsonb)`,
    [commandId,isolatedAccountId,saveId,randomUUID(),String(BigInt(revision)-1n),"f".repeat(64)]);
    const badEvents=[
      {id:badRecordedEvent,index:0,type:"finance.obligation-recorded",payload:{
        obligationId:badObligationId,sourceType:"qa.0054.bad",sourceId:badSourceId,
        installmentNumber:1,amountCents:"1",clubId:clubA}},
      {id:badSettlementEvent,index:1,type:"finance.obligation-settled",payload:{
        obligationId:badObligationId,transactionId:badTransactionId,amountCents:"1",
        direction:"payable",settledGameDate:"2027-01-01",payerClubId:clubA,
        recipientClubId:null,dueDate:"2027-01-01",sourceType:"qa.0054.bad",sourceId:badSourceId}}
    ];
    for(const event of badEvents){
      await bad.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
        aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
        VALUES($1,$2,$3,$4,$4,$5,$6,$7,1,'2027-01-01',$8::jsonb)`,
      [event.id,isolatedAccountId,saveId,commandId,revision,event.index,event.type,JSON.stringify(event.payload)]);
      await bad.query("INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)",
        [event.id,isolatedAccountId,saveId]);
    }
    await bad.query(`INSERT INTO save_finance_transactions(transaction_id,account_id,save_id,source_sha256,
      transaction_type,game_date,amount_cents,source_type,source_id,source_fingerprint,command_id,event_id)
      VALUES($1,$2,$3,$4,'obligation_payment','2027-01-01',1,
        'finance.obligation-settlement',$5,$6,$7,$8)`,
    [badTransactionId,isolatedAccountId,saveId,sourceSha256,badObligationId,"a".repeat(64),commandId,badSettlementEvent]);
    await bad.query(`INSERT INTO save_finance_entries(account_id,save_id,transaction_id,source_sha256,
      entry_number,club_id,account_code,amount_cents,counterparty_club_id)
      VALUES($1,$2,$3,$4,1,$5,'cash',-1,NULL)`,
    [isolatedAccountId,saveId,badTransactionId,sourceSha256,clubA]);
    await bad.query(`INSERT INTO save_finance_obligations(obligation_id,account_id,save_id,source_sha256,
      club_id,direction,counterparty_type,counterparty_id,counterparty_name,beneficiary_id,
      beneficiary_name,beneficiary_sort_key,category,source_type,source_id,installment_number,
      amount_cents,due_date,origin_fingerprint,created_game_date,created_by_type,created_by_id,
      created_event_id,state,settled_game_date,settled_by_type,settled_by_id,
      settlement_transaction_id,settlement_event_id,settled_at)
      SELECT $1,account_id,save_id,source_sha256,club_id,direction,counterparty_type,counterparty_id,
        counterparty_name,beneficiary_id,beneficiary_name,beneficiary_sort_key,category,
        'qa.0054.bad',$2,installment_number,amount_cents,due_date,$3,created_game_date,
        'system','qa:0054',$4,'settled','2027-01-01','system','qa:0054',$5,$6,clock_timestamp()
      FROM save_finance_obligations WHERE account_id=$7 AND save_id=$8 AND obligation_id=$9`,
    [badObligationId,badSourceId,"b".repeat(64),badRecordedEvent,badTransactionId,badSettlementEvent,
      isolatedAccountId,saveId,oldId]);
    const kinds=(await bad.query<{kind:string}>(
      "SELECT kind FROM finance_validation_queue WHERE xid=pg_current_xact_id() ORDER BY kind")).rows;
    expect(kinds.map(row=>row.kind)).toEqual(["obligation_insert","tx"]);
    // The generic transaction branch excludes this key; the obligation branch
    // must still reject its missing expense leg at deferred validation.
    await expect(bad.query("COMMIT")).rejects.toMatchObject({code:"23514",
      message:expect.stringContaining("external obligation payment does not match its cash and expense legs")});
  } finally { await bad.query("ROLLBACK"); bad.release(); }
  expect((await adminPool.query<{count:number}>(
    "SELECT count(*)::int count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND obligation_id=$3",
    [isolatedAccountId,saveId,badObligationId])).rows[0]?.count).toBe(0);
}, 90_000);

it("TASK-024: drena obrigação já vencida na data confirmada antes da próxima data", async () => {
  const { accountId: isolatedAccountId, saveId } = await newIsolatedTask024Career("Data financeira inicial");
  const context = { accountId: isolatedAccountId, saveId };
  const composition = createBackendComposition("test");
  try {
    const before = await composition.worldAdvance.state(context);
    expect(before.worldDate).toBe("2027-01-01");
    const created = await composition.financeApplication.createObligation(context, randomUUID(), BigInt(before.revision), {
      direction: "payable", clubId: clubA, counterpartyType: "person", counterpartyId: null,
      counterpartyName: "Credor QA", beneficiaryId: "task024-current-day", beneficiaryName: "Credor QA",
      category: "Folha", sourceType: "task024-current-day", sourceId: randomUUID(),
      installmentNumber: 1, amountCents: "1", dueDate: before.worldDate, currency: "BRL"
    });
    await adminPool.query(`DELETE FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND state='scheduled'
      AND match_date<='2027-01-02'::date AND (home_club_id=$3 OR away_club_id=$3)`, [isolatedAccountId,saveId,clubA]);
    const request = await composition.worldAdvance.requestUntilForTest(context, randomUUID(), BigInt(created.revision), "2027-01-02");
    expect(request.job).not.toBeNull();
    const contenders = await Promise.all([composition.worldAdvance.runStep(saveId), composition.worldAdvance.runStep(saveId)]);
    expect(contenders.some(step => step.claimed)).toBe(true);
    for (let i = 0; i < 1000; i += 1) {
      const step = await composition.worldAdvance.runStep(saveId);
      if (step.status === "completed") break;
    }
    const rows = await adminPool.query<{ settled_game_date: string; game_date: string }>(`SELECT o.settled_game_date::text,t.game_date::text
      FROM save_finance_obligations o JOIN save_finance_transactions t ON t.transaction_id=o.settlement_transaction_id
      WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=$3`, [isolatedAccountId,saveId,created.obligation.obligationId]);
    expect(rows.rows[0]).toEqual({ settled_game_date: "2027-01-01", game_date: "2027-01-01" });
    expect((await composition.worldAdvance.state(context)).worldDate).toBe("2027-01-02");
    expect((await composition.worldAdvance.runStep(saveId)).claimed).toBe(false);
    const settlementCount = await adminPool.query<{ count: number }>(`SELECT count(*)::int FROM save_finance_transactions
      WHERE account_id=$1 AND save_id=$2 AND source_type='finance.obligation-settlement' AND source_id=$3`,
    [isolatedAccountId,saveId,created.obligation.obligationId]);
    expect(settlementCount.rows[0]?.count).toBe(1);
  } finally { await composition.close(); }
}, 90_000);



afterAll(async () => {
  for (const child of children) if (child.exitCode === null && !child.killed) child.kill();
  try {
  if (adminPool && accountId) {
    const ownAccounts = [accountId, otherAccountId, obligationsAccountId, ...transientTestAccountIds].filter(Boolean);
    await adminPool.query("DELETE FROM save_recovery_copies WHERE source_account_id = ANY($1::uuid[])", [ownAccounts]);
    await adminPool.query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [ownAccounts]);
  }
  if (process.env.FUTEBAS_QA_CLEANUP_FINANCE_0054 === "1" && adminPool) {
    const baselineCatalogShas = process.env.FUTEBAS_QA_BASELINE_CATALOG_SHAS?.split(",") ?? [];
    const baselineSet = new Set(baselineCatalogShas);
    if (!/^[a-f0-9]{64}$/.test(sourceSha256) ||
        sourceSha256 === "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987" ||
        baselineCatalogShas.length === 0 || baselineSet.size !== baselineCatalogShas.length ||
        baselineCatalogShas.some(sha => !/^[a-f0-9]{64}$/.test(sha)) ||
        !baselineSet.has("d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987") ||
        process.env.WORLD_TIME_EXPECTED_PORT !== "5434" ||
        process.env.WORLD_TIME_EXPECTED_CLUSTER !== "7722108184948354668")
      throw new Error("QA 0054 catalog cleanup target is not the owned isolated fixture");
    const cleanup = await adminPool.connect();
    try {
      await cleanup.query("BEGIN");
      await cleanup.query("SET LOCAL lock_timeout='5s'");
      await cleanup.query("SET LOCAL statement_timeout='60000ms'");
      const identity = (await cleanup.query<{cluster:string;port:number;db:string;role:string;owner:string;marker:string}>(`SELECT
        (SELECT system_identifier::text FROM pg_control_system()) cluster,inet_server_port() port,
        current_database() db,current_user role,pg_get_userbyid(datdba) owner,
        shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
      if (!identity || identity.cluster !== process.env.WORLD_TIME_EXPECTED_CLUSTER ||
          identity.port !== 5434 || identity.db !== "gestor_futebol_test" ||
          identity.role !== "futebas_migrator" || identity.owner !== "futebas_migrator" ||
          identity.marker !== "futebas:task-004:test")
        throw new Error("QA 0054 catalog cleanup database identity mismatch");
      const owned = (await cleanup.query<{source_sha256:string;source_file:string;status:string;is_active:boolean}>(
        "SELECT source_sha256,source_file,status,is_active FROM catalog_import_versions WHERE source_sha256=$1 FOR UPDATE",
        [sourceSha256])).rows;
      const counts = (await cleanup.query<{accounts:number;saves:number;copies:number}>(`SELECT
        (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
        (SELECT count(*)::int FROM save_recovery_copies) copies`)).rows[0];
      const currentVersions = (await cleanup.query<{sha:string}>(
        "SELECT source_sha256 sha FROM catalog_import_versions ORDER BY source_sha256"))
        .rows.map(row=>row.sha);
      const fixtureWasInBaseline = baselineSet.has(sourceSha256);
      const versionsMatch = currentVersions.length === baselineSet.size + (fixtureWasInBaseline ? 0 : 1) &&
        currentVersions.every(sha=>baselineSet.has(sha) || (!fixtureWasInBaseline && sha === sourceSha256)) &&
        baselineCatalogShas.every(sha=>currentVersions.includes(sha));
      if (owned.length !== 1 || owned[0]!.source_file !== "integration-test/task020-finance.json" ||
          owned[0]!.status !== "complete" || owned[0]!.is_active ||
          counts?.accounts !== 0 || counts.saves !== 0 || counts.copies !== 0 || !versionsMatch)
        throw new Error("QA 0054 catalog cleanup fixture or owned-row guard mismatch");
      if (!fixtureWasInBaseline) {
        // Remove dependent rows first. catalog_players.previous_club_id is a
        // self-reference, so the complete owned player set must be deleted before
        // deleting its clubs; parent catalog rows follow afterward.
        for (const table of ["catalog_world_match_templates","catalog_world_edition_templates",
          "catalog_world_calendar_templates","catalog_world_player_base","catalog_world_club_base",
          "catalog_world_base_versions","catalog_players","catalog_clubs","catalog_divisions",
          "catalog_countries"]) {
          await cleanup.query(`DELETE FROM ${table} WHERE source_sha256=$1`, [sourceSha256]);
        }
        const removed = await cleanup.query(`DELETE FROM catalog_import_versions
          WHERE source_sha256=$1 AND source_file='integration-test/task020-finance.json'
            AND status='complete' AND NOT is_active RETURNING source_sha256`, [sourceSha256]);
        if (removed.rowCount !== 1) throw new Error("QA 0054 catalog cleanup did not remove exactly one owned version");
      }
      await cleanup.query("COMMIT");
    } catch (error) { await cleanup.query("ROLLBACK"); throw error; }
    finally { cleanup.release(); }
  }
  } finally {
    await api?.close();
    await Promise.all([runtimePool?.end(), adminPool?.end()]);
  }
});

it("TASK-024: dia parcial não publica data antes dos efeitos e retoma pelo mesmo job", async () => {
  const { accountId: isolatedAccountId, saveId, cookie } = await newIsolatedTask024Career("Dia financeiro parcial");
  const otherCreated = await saves.create(isolatedAccountId, randomUUID(), {
    managerName: "Outra carreira isolada", catalogVersion: sourceSha256, clubId: clubA, slotNumber: 2
  });
  await runWorker(otherCreated.save.id);
  const context = { accountId: isolatedAccountId, saveId };
  const composition = createBackendComposition("test");
  try {
    const initial = await composition.worldAdvance.state(context);
    const next = new Date(`${initial.worldDate}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const currentDay = next.toISOString().slice(0, 10);
    await composition.financeApplication.createObligation(context, randomUUID(), BigInt(initial.revision), {
      direction: "payable", clubId: clubA, counterpartyType: "person", counterpartyId: null,
      counterpartyName: "TASK-024 current day", beneficiaryId: "task024-current-day",
      beneficiaryName: "TASK-024 current day", category: "QA TASK-024", sourceType: "task024-current-day",
      sourceId: randomUUID(), installmentNumber: 1, amountCents: "1", dueDate: currentDay, currency: "BRL"
    });
    await adminPool.query("UPDATE saves SET world_date=$3::date WHERE account_id=$1 AND id=$2",
      [isolatedAccountId,saveId,currentDay]);
    await adminPool.query("UPDATE save_worlds SET world_date=$3::date WHERE account_id=$1 AND save_id=$2",
      [isolatedAccountId,saveId,currentDay]);
    const before = await composition.worldAdvance.state(context);
    const targetDay = new Date(`${before.worldDate}T00:00:00Z`);
    targetDay.setUTCDate(targetDay.getUTCDate() + 1);
    const target = targetDay.toISOString().slice(0, 10);
    await adminPool.query(`DELETE FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND state='scheduled'
      AND match_date<=$3::date AND (home_club_id=$4 OR away_club_id=$4)`, [isolatedAccountId,saveId,target,clubA]);
    const key = randomUUID();
    const requested = await composition.worldAdvance.requestUntilForTest(context, key, BigInt(before.revision), target);
    expect(requested.job?.status).toBe("accepted");
    expect((await composition.worldAdvance.requestUntilForTest(context, key, BigInt(before.revision), target)).job?.id).toBe(requested.job?.id);
    await expect(composition.worldAdvance.requestUntilForTest(context, randomUUID(), BigInt(before.revision), target))
      .rejects.toMatchObject({ code: "ADVANCE_ALREADY_RUNNING" });
    const first = await composition.worldAdvance.runStep(saveId);
    expect(first.claimed).toBe(true);
    expect((await composition.worldAdvance.state(context)).worldDate).toBe(before.worldDate);
    const denied = await api.inject({ method: "GET", url: `/saves/${saveId}`, headers: { cookie } });
    expect(denied.statusCode).toBe(200);
    expect(denied.json().save.worldDate).toBe(before.worldDate);
    await expect(new PostgresSaveRecovery(adminPool).copy(saveId, `task024-${randomUUID()}`)).rejects.toThrow(/calendário/);
    const partial = await adminPool.query<{ processing_date: string; world_date: string }>(`SELECT j.processing_date::text,s.world_date::text
      FROM save_world_advance_jobs j JOIN saves s ON s.account_id=j.account_id AND s.id=j.save_id WHERE j.id=$1`, [requested.job!.id]);
    expect(partial.rows[0]).toEqual({ processing_date: null, world_date: before.worldDate });
    await adminPool.query(`UPDATE save_world_advance_jobs SET status='diagnostic',failure_code='TASK024_TEST_DIAGNOSTIC'
      WHERE id=$1 AND processing_date IS NULL`, [requested.job!.id]);
    const paused = await adminPool.query<{ revision: string; events: number }>(`SELECT s.revision::text,
      (SELECT count(*)::int FROM events WHERE account_id=s.account_id AND save_id=s.id) AS events
      FROM saves s WHERE s.account_id=$1 AND s.id=$2`, [isolatedAccountId,saveId]);
    expect((await composition.financeRecurringWorker.runStep({ saveId })).claimed).toBe(false);
    expect((await composition.financeObligationWorker.runStep({ saveId })).claimed).toBe(false);
    const stillPaused = await adminPool.query<{ revision: string; events: number }>(`SELECT s.revision::text,
      (SELECT count(*)::int FROM events WHERE account_id=s.account_id AND save_id=s.id) AS events
      FROM saves s WHERE s.account_id=$1 AND s.id=$2`, [isolatedAccountId,saveId]);
    expect(stillPaused.rows[0]).toEqual(paused.rows[0]);
    await adminPool.query(`UPDATE save_world_advance_jobs SET status='accepted',failure_code=NULL
      WHERE id=$1 AND processing_date IS NULL`, [requested.job!.id]);
    let state = await composition.worldAdvance.state(context);
    for (let step = 0; step < 1000 && state.job?.status !== "completed"; step += 1) {
      const worked = await composition.worldAdvance.runStep(saveId);
      expect(worked.claimed).toBe(true);
      state = await composition.worldAdvance.state(context);
    }
    expect(state.job?.status).toBe("completed");
    expect(state.worldDate).toBe(target);
    expect((await composition.worldAdvance.requestUntilForTest(context, key, BigInt(before.revision), target,
      before.worldDate)).replayed).toBe(true);
    const otherSave = await composition.worldAdvance.state({ accountId: isolatedAccountId, saveId: otherCreated.save.id });
    expect(otherSave.worldDate).toBe(initial.worldDate);
    const persisted = await adminPool.query<{ save_date: string; world_date: string; division_dates_equal: boolean; future_effects: string }>(`SELECT
      s.world_date::text AS save_date,w.world_date::text AS world_date,
      NOT EXISTS(SELECT 1 FROM save_world_division_states d WHERE d.account_id=s.account_id AND d.save_id=s.id AND d.world_date<>s.world_date) AS division_dates_equal,
      (SELECT count(*)::text FROM events e WHERE e.account_id=s.account_id AND e.save_id=s.id AND e.effective_game_date>s.world_date) AS future_effects
      FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id WHERE s.id=$1`, [saveId]);
    expect(persisted.rows[0]).toEqual({ save_date: target, world_date: target, division_dates_equal: true, future_effects: "0" });
  } finally { await composition.close(); }
}, 90_000);

it("reconcilia modelo preparado e snapshot, conserva centavos, origem e isolamento por carreira", async () => {
  const [saveA, saveB, saveC, saveD, saveLegacy] = saveIds;
  if (!saveA || !saveB || !saveC || !saveD || !saveLegacy) throw new Error("Carreiras de teste incompletas.");

  await adminPool.query(
    `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
     VALUES($1,$2,$3,$4::jsonb),($1,$2,$5,$6::jsonb),($1,$2,$7,$8::jsonb),($1,$9,$3,$10::jsonb),
           ($1,$11,$3,$12::jsonb),($1,$11,$5,$13::jsonb),($1,$14,$3,$15::jsonb),($1,$14,$5,$16::jsonb)`,
    [accountId, saveA, clubA, JSON.stringify({ balanceCents: "100000" }),
      clubB, JSON.stringify({ balanceCents: "20000" }), clubC, JSON.stringify({ balanceCents: "0" }),
      saveB, JSON.stringify({ balanceCents: "600000" }), saveC,
      JSON.stringify({ balanceCents: "100000" }), JSON.stringify({ balanceCents: "20000" }),
      saveD, JSON.stringify({ balanceCents: "100000" }), JSON.stringify({ balanceCents: "20000" })]
  );

  const contextA = { accountId, saveId: saveA };
  const initialA = await finance.reconcile(contextA, clubA);
  const initialB = await finance.reconcile(contextA, clubB);
  const initialZero = await finance.reconcile(contextA, clubC);
  expect(initialA).toMatchObject({ openingBalanceCents: "100000", balanceCents: "100000", openingPersisted: false, openingSource: "legacy_catalog_override" });
  expect(initialB).toMatchObject({ openingBalanceCents: "20000", balanceCents: "20000", openingPersisted: false });
  expect(initialZero).toMatchObject({ openingBalanceCents: "0", balanceCents: "0", openingPersisted: false });
  expect((await finance.reconcile({ accountId, saveId: saveB }, clubA))?.balanceCents).toBe("600000");

  const startRevision = await careerRevision(saveA);
  const transferInput = { fromClubId: clubA, toClubId: clubB, amountCents: "12535", gameDate: "2027-01-01", sourceType: "infrastructure-test", sourceId: "parcel-a" };
  const transfer = await finance.transfer(contextA, "task020-transfer-a", startRevision, transferInput);
  expect(transfer.result).toMatchObject({ type: "club_transfer", amountCents: "12535", duplicateOrigin: false, balances: { [clubA]: "87465", [clubB]: "32535" } });
  expect(BigInt(transfer.result.balances[clubA]!) + BigInt(transfer.result.balances[clubB]!)).toBe(120000n);
  const openingsAfterFirstTransfer = (await adminPool.query("SELECT count(*)::int AS count FROM save_finance_openings WHERE account_id=$1 AND save_id=$2", [accountId, saveA])).rows[0]?.count;
  expect(openingsAfterFirstTransfer).toBe(2);
  expect((await finance.reconcile({ accountId, saveId: saveB }, clubA))?.balanceCents).toBe("600000");
  const central = await saves.get(contextA);
  expect(central?.clubCashCents).toBe("87465");

  const httpSave = await api.inject({ method: "GET", url: `/saves/${saveA}`, headers: { cookie: ownerCookie } });
  expect(httpSave.statusCode).toBe(200);
  expect(httpSave.json().save.clubCashCents).toBe("87465");
  const httpLedger = await api.inject({ method: "GET", url: `/saves/${saveA}/finance/clubs/${clubA}`, headers: { cookie: ownerCookie } });
  expect(httpLedger.statusCode).toBe(200);
  expect(httpLedger.json().finance).toMatchObject({ openingBalanceCents: "100000", netCashMovementsCents: "-12535", balanceCents: "87465", reconciled: true });
  const denied = await api.inject({ method: "GET", url: `/saves/${saveA}/finance/clubs/${clubA}`, headers: { cookie: otherCookie } });
  expect(denied.statusCode).toBe(404);
  const sameKeyReplay = await finance.transfer(contextA, "task020-transfer-a", startRevision, transferInput);
  expect(sameKeyReplay.replayed).toBe(true);
  expect((await careerRevision(saveA)).toString()).toBe(transfer.result.revision);
  const repeatedOrigin = await finance.transfer(contextA, "task020-transfer-a-new-key", await careerRevision(saveA), transferInput);
  expect(repeatedOrigin.result.duplicateOrigin).toBe(true);
  await expect(finance.transfer(contextA, "task020-origin-conflict", await careerRevision(saveA), {
    ...transferInput, amountCents: "12536"
  })).rejects.toBeInstanceOf(FinanceOriginConflictError);
  expect(await adminPool.query("SELECT count(*)::int AS count FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2 AND source_type=$3 AND source_id=$4", [accountId, saveA, "infrastructure-test", "parcel-a"]).then(r => r.rows[0]?.count)).toBe(1);

  const secondParcel = await finance.transfer(contextA, "task020-transfer-equal", await careerRevision(saveA), {
    ...transferInput, toClubId: clubC, sourceId: "parcel-b"
  });
  expect(secondParcel.result.balances[clubC]).toBe("12535");
  const reverseSecond = await finance.reverse(contextA, "task020-reverse-second", await careerRevision(saveA), secondParcel.result.transactionId);
  expect(reverseSecond.result.balances).toMatchObject({ [clubA]: "87465", [clubC]: "0" });
  const reverseFirst = await finance.reverse(contextA, "task020-reverse-first", await careerRevision(saveA), transfer.result.transactionId);
  expect(reverseFirst.result.balances).toMatchObject({ [clubA]: "100000", [clubB]: "20000" });
  const duplicateReversal = await finance.reverse(contextA, "task020-reverse-first-new-key", await careerRevision(saveA), transfer.result.transactionId);
  expect(duplicateReversal.result.duplicateOrigin).toBe(true);

  const revenueBefore = (await finance.reconcile(contextA, clubA))?.operationalRevenueCents;
  const financing = await finance.recordInfrastructureFinancing(contextA, "task020-financing", await careerRevision(saveA), {
    clubId: clubA, principalCents: "50000", gameDate: "2027-01-01", sourceType: "stadium-test", sourceId: "loan-1"
  });
  expect(financing.result.balances[clubA]).toBe("150000");
  const financed = await finance.reconcile(contextA, clubA);
  expect(financed).toMatchObject({ infrastructureDebtCents: "50000", operationalRevenueCents: revenueBefore, balanceCents: "150000", reconciled: true });
  const undoFinancing = await finance.reverse(contextA, "task020-reverse-financing", await careerRevision(saveA), financing.result.transactionId);
  expect(undoFinancing.result.balances[clubA]).toBe("100000");
  expect((await finance.reconcile(contextA, clubA))?.infrastructureDebtCents).toBe("0");

  const recovery = new PostgresSaveRecovery(adminPool);
  const copyName = `task020-finance-${saveA}`;
  const copyReport = await recovery.copy(saveA, copyName);
  expect(copyReport).toMatchObject({ usable: true, diagnostics: [] });
  const copy = await recovery.loadCopy(copyName);
  expect(copy.tables.save_finance_transactions).toHaveLength(6);
  expect(copy.tables.save_finance_entries).toHaveLength(12);
  expect(copy.tables.save_finance_openings?.length).toBeGreaterThanOrEqual(3);
  const ledgerPages = await Promise.all([1, 2, 3].map((page) => finance.reconcile(contextA, clubA, page, 2)));
  expect(ledgerPages.map((page) => page?.entries.length)).toEqual([2, 2, 2]);
  expect(ledgerPages.map((page) => page?.entriesTotal)).toEqual(["6", "6", "6"]);
  const allMovements = ledgerPages.flatMap((page) => page?.entries ?? []);
  expect(allMovements.find((movement) => movement.transactionId === transfer.result.transactionId)).toBeDefined();
  expect(allMovements.find((movement) => movement.originalTransactionId === transfer.result.transactionId)?.type).toBe("movement_reversal");
  const persistedEffects = await adminPool.query<{ transactions: string; events: string; outbox: string }>(
    `SELECT (SELECT count(*) FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2)::text transactions,
            (SELECT count(*) FROM events WHERE account_id=$1 AND save_id=$2 AND event_type LIKE 'finance.%')::text events,
            (SELECT count(*) FROM event_outbox o JOIN events e USING(account_id,save_id,event_id) WHERE o.account_id=$1 AND o.save_id=$2 AND e.event_type LIKE 'finance.%')::text outbox`,
    [accountId, saveA]
  );
  const qaEventTypes = await adminPool.query<{ event_type: string; event_count: string; outbox_count: string }>(
    `SELECT e.event_type,count(*)::text AS event_count,count(o.event_id)::text AS outbox_count
       FROM events e LEFT JOIN event_outbox o USING(account_id,save_id,event_id)
      WHERE e.account_id=$1 AND e.save_id=$2 AND e.event_type LIKE 'finance.%'
      GROUP BY e.event_type ORDER BY e.event_type`, [accountId, saveA]
  );
  const qaObligationTypes = await adminPool.query<{ source_type: string; obligation_count: string }>(
    `SELECT source_type,count(*)::text AS obligation_count FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 GROUP BY source_type ORDER BY source_type`, [accountId, saveA]
  );
  expect(qaEventTypes.rows).toEqual([
    { event_type: "finance.club-transfer-recorded", event_count: "2", outbox_count: "2" },
    { event_type: "finance.infrastructure-financing-recorded", event_count: "1", outbox_count: "1" },
    { event_type: "finance.movement-reversed", event_count: "3", outbox_count: "3" }
  ]);
  expect(qaObligationTypes.rows).toEqual([]);
  expect(persistedEffects.rows[0]).toEqual({ transactions: "6", events: "6", outbox: "6" });

  const revisionC = await careerRevision(saveC);
  const financeEventsBeforeRollback = (await adminPool.query<{ count: string }>(
    "SELECT count(*)::text AS count FROM events WHERE account_id=$1 AND save_id=$2 AND event_type LIKE 'finance.%'",
    [accountId, saveC]
  )).rows[0]?.count ?? "0";
  const financeEventTypesBeforeRollback = await adminPool.query<{ event_type: string; event_count: string; outbox_count: string }>(
    `SELECT e.event_type,count(*)::text AS event_count,count(o.event_id)::text AS outbox_count
       FROM events e LEFT JOIN event_outbox o USING(account_id,save_id,event_id)
      WHERE e.account_id=$1 AND e.save_id=$2 AND e.event_type LIKE 'finance.%'
      GROUP BY e.event_type ORDER BY e.event_type`, [accountId, saveC]
  );
  const obligationsBeforeRollback = (await adminPool.query<{ count: string }>(
    "SELECT count(*)::text AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2",
    [accountId, saveC]
  )).rows[0]?.count ?? "0";
  const triggerSuffix = randomUUID().replaceAll("-", "");
  const triggerName = `task020_fail_leg_${triggerSuffix}`;
  const functionName = `${triggerName}_fn`;
  await adminPool.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.account_id='${accountId}'::uuid AND NEW.save_id='${saveC}'::uuid AND NEW.entry_number=2 THEN RAISE EXCEPTION 'TASK020_INJECTED_SECOND_LEG_FAILURE'; END IF; RETURN NEW; END $$`);
  await adminPool.query(`CREATE TRIGGER ${triggerName} BEFORE INSERT ON save_finance_entries FOR EACH ROW EXECUTE FUNCTION ${functionName}()`);
  try {
    await expect(finance.transfer({ accountId, saveId: saveC }, "task020-rollback-retry", revisionC, {
      fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "test-failure", sourceId: "retry-after-failure"
    })).rejects.toThrow("TASK020_INJECTED_SECOND_LEG_FAILURE");
  } finally {
    await adminPool.query(`DROP TRIGGER ${triggerName} ON save_finance_entries`);
    await adminPool.query(`DROP FUNCTION ${functionName}()`);
  }
  const rolledBack = await adminPool.query<{ openings: string; transactions: string; entries: string; receipts: string; financeEvents: string; revision: string }>(
    `SELECT (SELECT count(*) FROM save_finance_openings WHERE account_id=$1 AND save_id=$2)::text openings,
            (SELECT count(*) FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2)::text transactions,
            (SELECT count(*) FROM save_finance_entries WHERE account_id=$1 AND save_id=$2)::text entries,
            (SELECT count(*) FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND idempotency_key='task020-rollback-retry')::text receipts,
            (SELECT count(*) FROM events WHERE account_id=$1 AND save_id=$2 AND event_type LIKE 'finance.%')::text "financeEvents",
            (SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2) revision`,
    [accountId, saveC]
  );
  const financeEventTypesAfterRollback = await adminPool.query<{ event_type: string; event_count: string; outbox_count: string }>(
    `SELECT e.event_type,count(*)::text AS event_count,count(o.event_id)::text AS outbox_count
       FROM events e LEFT JOIN event_outbox o USING(account_id,save_id,event_id)
      WHERE e.account_id=$1 AND e.save_id=$2 AND e.event_type LIKE 'finance.%'
      GROUP BY e.event_type ORDER BY e.event_type`, [accountId, saveC]
  );
  const obligationsAfterRollback = (await adminPool.query<{ count: string }>(
    "SELECT count(*)::text AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2",
    [accountId, saveC]
  )).rows[0]?.count ?? "0";
  expect(financeEventTypesAfterRollback.rows).toEqual(financeEventTypesBeforeRollback.rows);
  expect(obligationsAfterRollback).toBe(obligationsBeforeRollback);
  expect(rolledBack.rows[0]).toMatchObject({ openings: "0", transactions: "0", entries: "0", receipts: "0", financeEvents: financeEventsBeforeRollback, revision: revisionC.toString() });
  const retryAfterRollback = await finance.transfer({ accountId, saveId: saveC }, "task020-rollback-retry", revisionC, {
    fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "test-failure", sourceId: "retry-after-failure"
  });
  expect(retryAfterRollback.result.duplicateOrigin).toBe(false);

  const revisionD = await careerRevision(saveD);
  const sameOrigin = () => finance.transfer({ accountId, saveId: saveD }, `task020-concurrent-${randomUUID()}`, revisionD, {
    fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "concurrent-test", sourceId: "same-origin"
  });
  const sameOriginResults = await Promise.allSettled([sameOrigin(), sameOrigin()]);
  expect(sameOriginResults.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(sameOriginResults.filter(result => result.status === "rejected" && result.reason instanceof SaveRevisionConflictError)).toHaveLength(1);
  expect((await adminPool.query("SELECT count(*)::int AS count FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2 AND source_type='concurrent-test' AND source_id='same-origin'", [accountId, saveD])).rows[0]?.count).toBe(1);
  const revisionAfterSameOrigin = await careerRevision(saveD);
  const competing = await Promise.allSettled(["distinct-a", "distinct-b"].map(sourceId => finance.transfer(
    { accountId, saveId: saveD }, `task020-compete-${sourceId}`, revisionAfterSameOrigin,
    { fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "competing-test", sourceId }
  )));
  expect(competing.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(competing.filter(result => result.status === "rejected" && result.reason instanceof SaveRevisionConflictError)).toHaveLength(1);

  const legacyContext = { accountId, saveId: saveLegacy };
  await adminPool.query("UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2", [accountId, saveLegacy]);
  await adminPool.query("UPDATE save_worlds SET storage_model='snapshot_v1',world_base_version=NULL WHERE account_id=$1 AND save_id=$2", [accountId, saveLegacy]);
  await adminPool.query(
    `INSERT INTO save_world_clubs(account_id,save_id,club_id,source_sha256,balance_cents)
     SELECT $1,$2,c.club_id,c.source_sha256,c.balance_cents
       FROM catalog_world_club_base c
      WHERE c.source_sha256=$3 AND c.projection_version=(SELECT world_base_version FROM saves WHERE id=$2)
     ON CONFLICT(account_id,save_id,club_id) DO NOTHING`,
    [accountId, saveLegacy, sourceSha256]
  );
  await adminPool.query(
    `INSERT INTO save_world_players(account_id,save_id,occurrence_id,source_sha256,person_id,club_id,age_years,age_basis,base_state,evolution_state)
     SELECT $1,$2,p.id,p.source_sha256,identity.person_id,p.club_id,NULL,'unknown','{}'::jsonb,'{}'::jsonb
       FROM catalog_players p
       JOIN identity_occurrence_assignments identity ON identity.source_sha256=p.source_sha256 AND identity.occurrence_id=p.id
      WHERE p.source_sha256=$3
     ON CONFLICT(account_id,save_id,occurrence_id) DO NOTHING`,
    [accountId, saveLegacy, sourceSha256]
  );
  await adminPool.query(
    `INSERT INTO save_world_player_contracts(account_id,save_id,occurrence_id,club_id,years_remaining,monthly_salary_cents,assignment_kind)
     SELECT account_id,save_id,occurrence_id,club_id,2,0,'other-club-draw'
       FROM save_world_players WHERE account_id=$1 AND save_id=$2 AND club_id IS NOT NULL
     ON CONFLICT(account_id,save_id,occurrence_id) DO NOTHING`,
    [accountId, saveLegacy]
  );
  await adminPool.query("UPDATE save_world_clubs SET balance_cents=CASE club_id WHEN $3 THEN 100000 WHEN $4 THEN 20000 ELSE balance_cents END WHERE account_id=$1 AND save_id=$2", [accountId, saveLegacy, clubA, clubB]);
  const legacyOpening = await finance.reconcile(legacyContext, clubA);
  expect(legacyOpening).toMatchObject({ openingBalanceCents: "100000", balanceCents: "100000", openingPersisted: false, openingSource: "snapshot_v1" });
  const legacyTransfer = await finance.transfer(legacyContext, "task020-legacy-transfer", await careerRevision(saveLegacy), {
    fromClubId: clubA, toClubId: clubB, amountCents: "12535", gameDate: "2027-01-01", sourceType: "legacy-proof", sourceId: "legacy-pair"
  });
  expect(legacyTransfer.result.balances).toMatchObject({ [clubA]: "87465", [clubB]: "32535" });
  expect((await finance.reconcile(legacyContext, clubA))?.reconciled).toBe(true);
  const legacyReversal = await finance.reverse(legacyContext, "task020-legacy-reverse", await careerRevision(saveLegacy), legacyTransfer.result.transactionId);
  expect(legacyReversal.result.balances).toMatchObject({ [clubA]: "100000", [clubB]: "20000" });
  const legacyRecovery = await recovery.copy(saveLegacy, `task020-legacy-finance-${saveLegacy}`);
  expect(legacyRecovery).toMatchObject({ usable: true, diagnostics: [] });
  const legacyCopy = await recovery.loadCopy(legacyRecovery.destination);
  const invalidLegacyOpening = structuredClone(legacyCopy);
  invalidLegacyOpening.tables.save_finance_openings.push({
    ...invalidLegacyOpening.tables.save_finance_openings[0]!,
    club_id: "qa-absent-snapshot-v1-club"
  });
  expect(diagnoseSnapshot(invalidLegacyOpening)).toContain("FINANCE_OPENING_INVALID");
  expect(() => loadSaveSnapshot(invalidLegacyOpening)).toThrow();

  const otherRead = await finance.reconcile({ accountId: otherAccountId, saveId: saveA }, clubA);
  expect(otherRead).toBeNull();
  const otherCommand = await finance.transfer({ accountId: otherAccountId, saveId: saveA }, "task020-other-account", 0n, {
    fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "other-account", sourceId: "denied"
  }).then(() => "unexpected success", error => error);
  expect(otherCommand).toBeInstanceOf(Error);

  const runtimeUpdate = await runtimePool.query("SELECT has_table_privilege(current_user,'save_finance_entries','UPDATE') AS can_update, has_table_privilege(current_user,'save_finance_entries','DELETE') AS can_delete");
  expect(runtimeUpdate.rows[0]).toEqual({ can_update: false, can_delete: false });
  await expect(runtimePool.query("UPDATE save_finance_entries SET amount_cents=1 WHERE false")).rejects.toMatchObject({ code: "42501" });
  await expect(runtimePool.query("DELETE FROM save_finance_entries WHERE false")).rejects.toMatchObject({ code: "42501" });

  // Baseline reproduction for QA-24..29 and the bidirectional recovery invariant.
  // This save belongs only to the disposable test account in gestor_futebol_test.
  const qaSaveCreated = await saves.create(otherAccountId, `task020-qa-${randomUUID()}`, {
    managerName: "QA financeiro descartável",
    catalogVersion: sourceSha256,
    clubId: clubA,
    slotNumber: 1
  });
  await runWorker(qaSaveCreated.save.id);
  const qaContext = { accountId: otherAccountId, saveId: qaSaveCreated.save.id };
  const qaCareerRevision = async () => {
    const view = await saves.get(qaContext);
    if (!view || view.status !== "ready") throw new Error("A carreira QA descartável não ficou pronta.");
    return BigInt(view.revision);
  };
  await adminPool.query(
    `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
     VALUES($1,$2,$3,$4::jsonb),($1,$2,$5,$6::jsonb),($1,$2,$7,$8::jsonb)
     ON CONFLICT(account_id,save_id,club_id) DO UPDATE SET field_overrides=EXCLUDED.field_overrides`,
    [otherAccountId, qaSaveCreated.save.id, clubA, JSON.stringify({ balanceCents: "10000" }),
      clubB, JSON.stringify({ balanceCents: "0" }), clubC, JSON.stringify({ balanceCents: "0" })]
  );

  let releaseRead!: () => void;
  let reachedRead!: () => void;
  let reconciliationPaused = false;
  const pausedAtReconciliation = new Promise<void>((resolvePromise) => { reachedRead = resolvePromise; });
  const allowReconciliationToContinue = new Promise<void>((resolvePromise) => { releaseRead = resolvePromise; });
  const raceUow = new PostgresUnitOfWork(runtimePool, (client) => {
    const executor = {
      query: async <Row extends import("pg").QueryResultRow>(text: string, values?: readonly unknown[]) => {
        const result = await client.query<Row>(text, values ? [...values] : undefined);
        if (!reconciliationPaused && text.includes("LEFT JOIN save_finance_openings opening")) {
          reconciliationPaused = true;
          reachedRead();
          await allowReconciliationToContinue;
        }
        return result;
      }
    };
    return Object.assign(new PostgresTransaction(client), { finance: new PostgresFinanceStore(executor) });
  });
  const raceFinance = createFinanceApplication(raceUow, { ids: nodeIdGenerator, payloadHasher: nodePayloadHasher });
  const splitRead = raceFinance.reconcile(qaContext, clubA, 1, 10);
  await pausedAtReconciliation;
  let racedWrite: Awaited<ReturnType<typeof finance.transfer>>;
  try {
    racedWrite = await finance.transfer(qaContext, "task020-qa25-race", await qaCareerRevision(), {
      fromClubId: clubA, toClubId: clubB, amountCents: "1", gameDate: "2027-01-01", sourceType: "qa-reconciliation", sourceId: "race"
    });
  } finally {
    releaseRead();
  }
  const mixedRead = await splitRead;
  expect(mixedRead).toMatchObject({ openingBalanceCents: "10000", netCashMovementsCents: "0", balanceCents: "10000", entriesTotal: "0", entries: [] });

  const qaTransferOne = await finance.transfer(qaContext, "task020-qa24-first", await qaCareerRevision(), {
    fromClubId: clubA, toClubId: clubB, amountCents: "9998", gameDate: "2027-01-01", sourceType: "qa-reversal", sourceId: "first"
  });
  const qaTransferTwo = await finance.transfer(qaContext, "task020-qa24-second", await qaCareerRevision(), {
    fromClubId: clubB, toClubId: clubC, amountCents: "9999", gameDate: "2027-01-01", sourceType: "qa-reversal", sourceId: "second"
  });
  const beforeRejectedReversal = await adminPool.query(
    `SELECT (SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2) AS revision,
            (SELECT count(*)::text FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
            (SELECT count(*)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2) AS entries,
            (SELECT count(*)::text FROM events WHERE account_id=$1 AND save_id=$2 AND event_type LIKE 'finance.%') AS events,
            (SELECT count(*)::text FROM event_outbox WHERE account_id=$1 AND save_id=$2) AS outbox,
            (SELECT count(*)::text FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND idempotency_key='task020-qa24-reverse') AS receipt,
            (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2 AND account_code='infrastructure_debt') AS debt`,
    [otherAccountId, qaSaveCreated.save.id]
  );
  await expect(finance.reverse(qaContext, "task020-qa24-reverse", await qaCareerRevision(), qaTransferOne.result.transactionId))
    .rejects.toBeInstanceOf(FinanceInsufficientFundsError);
  const afterRejectedReversal = await adminPool.query(
    `SELECT (SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2) AS revision,
            (SELECT count(*)::text FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
            (SELECT count(*)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2) AS entries,
            (SELECT count(*)::text FROM events WHERE account_id=$1 AND save_id=$2 AND event_type LIKE 'finance.%') AS events,
            (SELECT count(*)::text FROM event_outbox WHERE account_id=$1 AND save_id=$2) AS outbox,
            (SELECT count(*)::text FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND idempotency_key='task020-qa24-reverse') AS receipt,
            (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2 AND account_code='infrastructure_debt') AS debt`,
    [otherAccountId, qaSaveCreated.save.id]
  );
  expect(afterRejectedReversal.rows[0]).toEqual(beforeRejectedReversal.rows[0]);
  const exactRetryFunding = await finance.transfer(qaContext, "task020-qa24-fund-retry", await qaCareerRevision(), {
    fromClubId: clubC, toClubId: clubB, amountCents: "9998", gameDate: "2027-01-01", sourceType: "qa-reversal", sourceId: "retry-funding"
  });
  expect(exactRetryFunding.result.balances).toMatchObject({ [clubB]: "9998", [clubC]: "1" });
  const retryExpectedRevision = await qaCareerRevision();
  const safeRetryReversal = await finance.reverse(qaContext, "task020-qa24-reverse", retryExpectedRevision, qaTransferOne.result.transactionId);
  const replaySafeRetry = await finance.reverse(qaContext, "task020-qa24-reverse", retryExpectedRevision, qaTransferOne.result.transactionId);
  expect(safeRetryReversal.result.balances).toMatchObject({ [clubA]: "9999", [clubB]: "0" });
  expect(replaySafeRetry.replayed).toBe(true);
  const qaHttpLedger = await api.inject({ method: "GET", url: `/saves/${qaSaveCreated.save.id}/finance/clubs/${clubA}?page=1&pageSize=10`, headers: { cookie: otherCookie } });
  expect(qaHttpLedger.statusCode).toBe(200);
  expect(qaHttpLedger.json().finance).toMatchObject({ balanceCents: "9999", reconciled: true });
  const invalidFinancePage = await api.inject({ method: "GET", url: `/saves/${qaSaveCreated.save.id}/finance/clubs/${clubA}?page=0`, headers: { cookie: otherCookie } });
  expect(invalidFinancePage.statusCode).toBe(400);
  const noFinanceWriteRoute = await api.inject({ method: "POST", url: `/saves/${qaSaveCreated.save.id}/finance/clubs/${clubA}`, headers: { cookie: otherCookie }, payload: {} });
  expect(noFinanceWriteRoute.statusCode).toBe(404);
  const qaRecovery = new PostgresSaveRecovery(adminPool);
  const qaCopyReport = await qaRecovery.copy(qaSaveCreated.save.id, `task020-qa-baseline-${qaSaveCreated.save.id}`);
  expect(qaCopyReport.usable).toBe(true);
  const qaCopy = await qaRecovery.loadCopy(qaCopyReport.destination);

  const invalidOpeningCopy = structuredClone(qaCopy);
  const existingOpening = invalidOpeningCopy.tables.save_finance_openings[0]!;
  invalidOpeningCopy.tables.save_finance_openings.push({
    ...existingOpening,
    club_id: "qa-absent-catalog-club",
    opening_balance_cents: "1"
  });
  const invalidOpeningDiagnostics = diagnoseSnapshot(invalidOpeningCopy);
  expect(invalidOpeningDiagnostics).toContain("FINANCE_OPENING_INVALID");
  expect(() => loadSaveSnapshot(invalidOpeningCopy)).toThrow();

  const invalidEntryClubCopy = structuredClone(qaCopy);
  const secondEntry = invalidEntryClubCopy.tables.save_finance_entries.find((entry) => entry.transaction_id === qaTransferTwo.result.transactionId)!;
  secondEntry.club_id = "qa-absent-catalog-club";
  const invalidEntryClubDiagnostics = diagnoseSnapshot(invalidEntryClubCopy);
  expect(invalidEntryClubDiagnostics).toContain("FINANCE_ENTRY_INVALID");

  const invalidOverrideCopy = structuredClone(qaCopy);
  invalidOverrideCopy.tables.save_world_player_overrides.push({
    account_id: otherAccountId,
    save_id: qaSaveCreated.save.id,
    occurrence_id: "qa-existing-occurrence-reference",
    club_override_present: true,
    club_id: "qa-absent-catalog-club",
    state_overrides: {}
  });
  expect(diagnoseSnapshot(invalidOverrideCopy)).toContain("PLAYER_OVERRIDE_INVALID");
  expect(() => loadSaveSnapshot(invalidOverrideCopy)).toThrow();

  const duplicateEntryCopy = structuredClone(qaCopy);
  const secondTransactionEntries = duplicateEntryCopy.tables.save_finance_entries.filter((entry) => entry.transaction_id === qaTransferTwo.result.transactionId);
  secondTransactionEntries[1]!.entry_number = secondTransactionEntries[0]!.entry_number;
  const duplicateEntryDiagnostics = diagnoseSnapshot(duplicateEntryCopy);
  expect(duplicateEntryDiagnostics).toContain("FINANCE_ENTRY_SEQUENCE_INVALID");
  expect(() => loadSaveSnapshot(duplicateEntryCopy)).toThrow();

  const futureDateCopy = structuredClone(qaCopy);
  const secondTransaction = futureDateCopy.tables.save_finance_transactions.find((row) => row.transaction_id === qaTransferTwo.result.transactionId)!;
  secondTransaction.game_date = "2099-12-31";
  const futureDateDiagnostics = diagnoseSnapshot(futureDateCopy);
  expect(futureDateDiagnostics).toContain("FINANCE_GAME_DATE_INVALID");

  const orphanedFinanceCopy = structuredClone(qaCopy);
  orphanedFinanceCopy.tables.save_finance_transactions = orphanedFinanceCopy.tables.save_finance_transactions.filter((row) => row.transaction_id !== qaTransferTwo.result.transactionId);
  orphanedFinanceCopy.tables.save_finance_entries = orphanedFinanceCopy.tables.save_finance_entries.filter((row) => row.transaction_id !== qaTransferTwo.result.transactionId);
  const orphanedFinanceDiagnostics = diagnoseSnapshot(orphanedFinanceCopy);
  expect(orphanedFinanceDiagnostics).toContain("FINANCE_EVENT_ORPHANED");
  expect(orphanedFinanceDiagnostics).toContain("FINANCE_RECEIPT_ORPHANED");
  expect(() => loadSaveSnapshot(orphanedFinanceCopy)).toThrow();

  const unchangedCopy = JSON.stringify(qaCopy);
  const malformedAmountValues = ["valor inválido", "1.5", "1e3", "+5", "-", "9223372036854775808", ""];
  const malformedAmountDiagnostics = malformedAmountValues.map((value) => {
    const malformedAmountCopy = structuredClone(qaCopy);
    malformedAmountCopy.tables.save_finance_transactions.find((row) => row.transaction_id === qaTransferTwo.result.transactionId)!.amount_cents = value;
    const diagnostics = diagnoseSnapshot(malformedAmountCopy);
    expect(diagnostics).toContain("FINANCE_MONEY_VALUE_INVALID");
    expect(() => loadSaveSnapshot(malformedAmountCopy)).toThrow();
    return diagnostics;
  });
  expect(malformedAmountDiagnostics).toHaveLength(malformedAmountValues.length);
  const missingAmountCopy = structuredClone(qaCopy);
  delete missingAmountCopy.tables.save_finance_transactions.find((row) => row.transaction_id === qaTransferTwo.result.transactionId)!.amount_cents;
  expect(diagnoseSnapshot(missingAmountCopy)).toContain("FINANCE_MONEY_VALUE_INVALID");
  const malformedEntryCopy = structuredClone(qaCopy);
  malformedEntryCopy.tables.save_finance_entries.find((entry) => entry.transaction_id === qaTransferTwo.result.transactionId)!.amount_cents = "1.25";
  expect(diagnoseSnapshot(malformedEntryCopy)).toContain("FINANCE_MONEY_VALUE_INVALID");
  const malformedOpeningCopy = structuredClone(qaCopy);
  malformedOpeningCopy.tables.save_finance_openings[0]!.opening_balance_cents = "1e3";
  expect(diagnoseSnapshot(malformedOpeningCopy)).toContain("FINANCE_MONEY_VALUE_INVALID");
  expect(JSON.stringify(qaCopy)).toBe(unchangedCopy);

  const createQaCareer = async (slotNumber: number, balances: Record<string, string>) => {
    const created = await saves.create(otherAccountId, `task020-qa-slot-${slotNumber}-${randomUUID()}`, {
      managerName: `QA financeiro ${slotNumber}`,
      catalogVersion: sourceSha256,
      clubId: clubA,
      slotNumber
    });
    await runWorker(created.save.id);
    for (const [clubId, balanceCents] of [[clubA, balances[clubA] ?? "0"], [clubB, balances[clubB] ?? "0"], [clubC, balances[clubC] ?? "0"]]) {
      await adminPool.query(
        `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
         VALUES($1,$2,$3,$4::jsonb)
         ON CONFLICT(account_id,save_id,club_id) DO UPDATE SET field_overrides=EXCLUDED.field_overrides`,
        [otherAccountId, created.save.id, clubId, JSON.stringify({ balanceCents })]
      );
    }
    return { saveId: created.save.id, context: { accountId: otherAccountId, saveId: created.save.id } };
  };

  const exactCareer = await createQaCareer(2, { [clubA]: "200", [clubB]: "0", [clubC]: "0" });
  const exactTransfer = await finance.transfer(exactCareer.context, "task020-qa24-exact", await saves.get(exactCareer.context).then(view => BigInt(view!.revision)), {
    fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "qa-exact", sourceId: "same-cash"
  });
  const exactReverseRevision = BigInt((await saves.get(exactCareer.context))!.revision);
  const exactReverse = await finance.reverse(exactCareer.context, "task020-qa24-exact-reverse", exactReverseRevision, exactTransfer.result.transactionId);
  expect(exactReverse.result.balances).toMatchObject({ [clubB]: "0", [clubA]: "200" });
  const concurrentTransfer = await finance.transfer(exactCareer.context, "task020-qa24-concurrent-source", BigInt((await saves.get(exactCareer.context))!.revision), {
    fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "qa-exact", sourceId: "concurrent-cash"
  });
  const concurrentRevision = BigInt((await saves.get(exactCareer.context))!.revision);
  const concurrentReversals = await Promise.allSettled(["attempt-a", "attempt-b"].map((key) => finance.reverse(
    exactCareer.context, `task020-qa24-${key}`, concurrentRevision, concurrentTransfer.result.transactionId
  )));
  expect(concurrentReversals.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect((await finance.reconcile(exactCareer.context, clubB))?.balanceCents).toBe("0");

  const centBelowCareer = await createQaCareer(3, { [clubA]: "200", [clubB]: "0", [clubC]: "0" });
  const centBelowTransfer = await finance.transfer(centBelowCareer.context, "task020-qa24-one-cent-main", BigInt((await saves.get(centBelowCareer.context))!.revision), {
    fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "qa-cent", sourceId: "main"
  });
  await finance.transfer(centBelowCareer.context, "task020-qa24-one-cent-spend", BigInt((await saves.get(centBelowCareer.context))!.revision), {
    fromClubId: clubB, toClubId: clubC, amountCents: "1", gameDate: "2027-01-01", sourceType: "qa-cent", sourceId: "spent"
  });
  await expect(finance.reverse(centBelowCareer.context, "task020-qa24-one-cent-reverse", BigInt((await saves.get(centBelowCareer.context))!.revision), centBelowTransfer.result.transactionId))
    .rejects.toBeInstanceOf(FinanceInsufficientFundsError);
  await finance.transfer(centBelowCareer.context, "task020-qa24-one-cent-refund", BigInt((await saves.get(centBelowCareer.context))!.revision), {
    fromClubId: clubC, toClubId: clubB, amountCents: "1", gameDate: "2027-01-01", sourceType: "qa-cent", sourceId: "refund"
  });
  const centBelowRetryRevision = BigInt((await saves.get(centBelowCareer.context))!.revision);
  const centBelowRetry = await finance.reverse(centBelowCareer.context, "task020-qa24-one-cent-reverse", centBelowRetryRevision, centBelowTransfer.result.transactionId);
  expect(centBelowRetry.result.balances).toMatchObject({ [clubA]: "200", [clubB]: "0" });

  const financingCareer = await createQaCareer(4, { [clubA]: "1000", [clubB]: "0", [clubC]: "0" });
  const financingOperation = await finance.recordInfrastructureFinancing(financingCareer.context, "task020-qa24-spent-financing", BigInt((await saves.get(financingCareer.context))!.revision), {
    clubId: clubA, principalCents: "1000", gameDate: "2027-01-01", sourceType: "qa-financing", sourceId: "principal"
  });
  await finance.transfer(financingCareer.context, "task020-qa24-spend-principal", BigInt((await saves.get(financingCareer.context))!.revision), {
    fromClubId: clubA, toClubId: clubB, amountCents: "2000", gameDate: "2027-01-01", sourceType: "qa-financing", sourceId: "spent"
  });
  const debtBeforeRejectedFinancingReverse = await finance.reconcile(financingCareer.context, clubA);
  await expect(finance.reverse(financingCareer.context, "task020-qa24-financing-reverse", BigInt((await saves.get(financingCareer.context))!.revision), financingOperation.result.transactionId))
    .rejects.toBeInstanceOf(FinanceInsufficientFundsError);
  expect((await finance.reconcile(financingCareer.context, clubA))?.infrastructureDebtCents).toBe(debtBeforeRejectedFinancingReverse?.infrastructureDebtCents);
  await finance.transfer(financingCareer.context, "task020-qa24-return-principal", BigInt((await saves.get(financingCareer.context))!.revision), {
    fromClubId: clubB, toClubId: clubA, amountCents: "1000", gameDate: "2027-01-01", sourceType: "qa-financing", sourceId: "returned"
  });
  const financingRetry = await finance.reverse(financingCareer.context, "task020-qa24-financing-reverse", BigInt((await saves.get(financingCareer.context))!.revision), financingOperation.result.transactionId);
  expect(financingRetry.result.balances[clubA]).toBe("0");
  expect((await finance.reconcile(financingCareer.context, clubA))?.infrastructureDebtCents).toBe("0");

  const maxCareer = await createQaCareer(5, { [clubA]: "9223372036854775807", [clubB]: "0", [clubC]: "2" });
  const maxTransfer = await finance.transfer(maxCareer.context, "task020-qa24-max-source", BigInt((await saves.get(maxCareer.context))!.revision), {
    fromClubId: clubA, toClubId: clubB, amountCents: "1", gameDate: "2027-01-01", sourceType: "qa-max", sourceId: "reserved-cent"
  });
  await finance.transfer(maxCareer.context, "task020-qa24-max-incoming", BigInt((await saves.get(maxCareer.context))!.revision), {
    fromClubId: clubC, toClubId: clubA, amountCents: "1", gameDate: "2027-01-01", sourceType: "qa-max", sourceId: "fills-to-max"
  });
  const maxBeforeReverse = await finance.reconcile(maxCareer.context, clubA);
  await expect(finance.reverse(maxCareer.context, "task020-qa24-max-reverse", BigInt((await saves.get(maxCareer.context))!.revision), maxTransfer.result.transactionId))
    .rejects.toBeInstanceOf(FinanceInputError);
  expect((await finance.reconcile(maxCareer.context, clubA))?.balanceCents).toBe(maxBeforeReverse?.balanceCents);
  await mkdir("docs/entregas/evidencias/TASK-020", { recursive: true });
  await writeFile("docs/entregas/evidencias/TASK-020/qa-postfix.json", JSON.stringify({
    database: "gestor_futebol_test",
    qa24: {
      insufficientReversalRejected: true,
      rollbackUnchanged: beforeRejectedReversal.rows[0],
      oneCentBelowRejectedThenRetried: centBelowRetry.result.balances,
      exactCashReversal: exactReverse.result.balances,
      concurrentReversalSuccesses: concurrentReversals.filter(result => result.status === "fulfilled").length,
      debtBeforeRetry: debtBeforeRejectedFinancingReverse?.infrastructureDebtCents,
      debtAfterRetry: (await finance.reconcile(financingCareer.context, clubA))?.infrastructureDebtCents,
      maxBalanceOverflowRejected: maxBeforeReverse?.balanceCents,
      sameKeyRetryReplayed: replaySafeRetry.replayed
    },
    http: { ledgerStatus: qaHttpLedger.statusCode, invalidPageStatus: invalidFinancePage.statusCode, writeEndpointStatus: noFinanceWriteRoute.statusCode, reconciled: qaHttpLedger.json().finance.reconciled },
    qa25: {
      summaryBalanceCents: mixedRead?.balanceCents,
      summaryNetCents: mixedRead?.netCashMovementsCents,
      movementCount: mixedRead?.entries.length,
      movementTotal: mixedRead?.entriesTotal,
      snapshotConsistent: mixedRead?.reconciled,
      committedWriteBalances: racedWrite.result.balances
    },
    qa26: { invalidOpeningDiagnostics, invalidEntryClubDiagnostics, preparedOverrideRejected: true, snapshotV1OpeningRejected: true },
    qa27: { duplicateEntryDiagnostics },
    qa28: { futureDateDiagnostics },
    qa29: { malformedValuesTested: malformedAmountValues.length + 3, diagnosticsStable: true, sourceSnapshotUnchanged: true },
    recoveryOrphan: { orphanedFinanceDiagnostics }
  }, null, 2) + "\n", "utf8");

  await mkdir("docs/entregas/evidencias/TASK-020", { recursive: true });
  await writeFile("docs/entregas/evidencias/TASK-020/postgres-ledger.json", JSON.stringify({
    database: "gestor_futebol_test",
    catalog: "synthetic fixture, version pinned to each disposable career",
    preparedWorld: {
      initial: { clubA: initialA?.balanceCents, clubB: initialB?.balanceCents, zeroClub: initialZero?.balanceCents, untouchedClubReconciled: initialZero?.reconciled },
      transferCents: transfer.result.amountCents,
      afterTransfer: transfer.result.balances,
      summedCashCents: (BigInt(transfer.result.balances[clubA]!) + BigInt(transfer.result.balances[clubB]!)).toString(),
      sameKeyReplay: sameKeyReplay.replayed,
      sameEconomicOriginNewKey: repeatedOrigin.result.duplicateOrigin,
      incompatibleOriginRejected: true,
      equalValueParcelAndReversal: { secondParcel: secondParcel.result.balances, reversedParcel: reverseSecond.result.balances },
      transferReversal: reverseFirst.result.balances,
      duplicateReversal: duplicateReversal.result.duplicateOrigin,
      financing: { cashAfterReceipt: financing.result.balances[clubA], debtCents: financed?.infrastructureDebtCents, operationalRevenueCents: financed?.operationalRevenueCents, afterReversal: undoFinancing.result.balances[clubA] },
      openingsMaterializedAfterFirstTransfer: openingsAfterFirstTransfer,
      recovery: { usable: copyReport.usable, transactionRows: copy.tables.save_finance_transactions.length, entryRows: copy.tables.save_finance_entries.length },
      paginatedHistory: { total: ledgerPages[0]?.entriesTotal, pageLengths: ledgerPages.map((page) => page?.entries.length), originalAndReversalLinked: true },
      eventsAndOutbox: persistedEffects.rows[0]
    },
    rollback: { failedBetweenLegs: true, stateAfterFailure: rolledBack.rows[0], retrySucceeded: !retryAfterRollback.result.duplicateOrigin },
    concurrency: {
      sameOriginSuccessfulWriters: sameOriginResults.filter(result => result.status === "fulfilled").length,
      sameOriginRevisionConflicts: sameOriginResults.filter(result => result.status === "rejected" && result.reason instanceof SaveRevisionConflictError).length,
      distinctOperationSuccessfulWriters: competing.filter(result => result.status === "fulfilled").length,
      distinctOperationRevisionConflicts: competing.filter(result => result.status === "rejected" && result.reason instanceof SaveRevisionConflictError).length
    },
    snapshotWorld: { opening: legacyOpening?.balanceCents, afterTransfer: legacyTransfer.result.balances, afterReversal: legacyReversal.result.balances },
    http: { centralClubCashCents: httpSave.json().save.clubCashCents, reconciled: httpLedger.json().finance.reconciled, otherAccountStatus: denied.statusCode },
    runtimeLedgerPrivileges: runtimeUpdate.rows[0]
  }, null, 2) + "\n", "utf8");
}, 90_000);

it("implementa vencimentos, escolha D02, idempotência, worker, API e recovery sem misturar caixa futuro", async () => {
  const createTestCareer = async (slotNumber: number, balanceCents: string) => {
    const created = await saves.create(obligationsAccountId, `task021-save-${slotNumber}-${randomUUID()}`, {
      managerName: `Agenda financeira ${slotNumber}`, catalogVersion: sourceSha256, clubId: clubA, slotNumber
    });
    await runWorker(created.save.id);
    await adminPool.query(
      `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
       VALUES($1,$2,$3,$4::jsonb)
       ON CONFLICT(account_id,save_id,club_id) DO UPDATE SET field_overrides=EXCLUDED.field_overrides`,
      [obligationsAccountId, created.save.id, clubA, JSON.stringify({ balanceCents })]
    );
    return { accountId: obligationsAccountId, saveId: created.save.id };
  };
  const currentRevision = async (context: { accountId: string; saveId: string }) => {
    const view = await saves.get(context);
    if (!view || view.status !== "ready") throw new Error("TASK-021 fixture career did not reach ready.");
    return BigInt(view.revision);
  };
  const input = (values: Partial<{
    clubId: string;
    direction: "payable" | "receivable"; counterpartyType: "person" | "organization" | "club";
    counterpartyId: string | null; counterpartyName: string; beneficiaryId: string; beneficiaryName: string;
    category: string; sourceType: string; sourceId: string; installmentNumber: number; amountCents: string; dueDate: string;
  }> = {}) => ({
    direction: "payable" as const, clubId: clubA, counterpartyType: "person" as const, counterpartyId: null,
    counterpartyName: "Credor de fixture", beneficiaryId: "ana-id", beneficiaryName: "Ana", category: "Folha",
    sourceType: "task021-fixture", sourceId: randomUUID(), installmentNumber: 1, amountCents: "1",
    dueDate: "2027-01-01", currency: "BRL" as const, ...values
  });
  const create = async (context: { accountId: string; saveId: string }, key: string, obligation: ReturnType<typeof input>) =>
    finance.createObligation(context, key, await currentRevision(context), obligation);

  const insufficient = await createTestCareer(1, "100");
  const futurePayableInput = input({ beneficiaryId: "future-expense", beneficiaryName: "Despesa futura", amountCents: "30", dueDate: "2027-01-02" });
  const futureReceivableInput = input({ direction: "receivable", beneficiaryId: "future-income", beneficiaryName: "Receita contratada", amountCents: "20", dueDate: "2027-01-02" });
  await create(insufficient, "task021-future-payable", futurePayableInput);
  await create(insufficient, "task021-future-receivable", futureReceivableInput);
  const firstAna = input({ beneficiaryId: "employee-ana", beneficiaryName: "Ana", amountCents: "60" });
  const firstCreate = await finance.createObligation(insufficient, "task021-origin-first", await currentRevision(insufficient), firstAna);
  const createReplay = await finance.createObligation(insufficient, "task021-origin-first", BigInt(firstCreate.revision) - 1n, firstAna);
  expect(createReplay.replayed).toBe(true);
  const duplicateOrigin = await finance.createObligation(insufficient, "task021-origin-new-key", await currentRevision(insufficient), firstAna);
  expect(duplicateOrigin.duplicateOrigin).toBe(true);
  await expect(finance.createObligation(insufficient, "task021-origin-conflict", await currentRevision(insufficient), { ...firstAna, amountCents: "61" }))
    .rejects.toMatchObject({ code: "FINANCE_OBLIGATION_ORIGIN_CONFLICT" });
  await create(insufficient, "task021-origin-bruno", input({ beneficiaryId: "employee-bruno", beneficiaryName: "Bruno", amountCents: "50" }));
  await create(insufficient, "task021-origin-carlos", input({ beneficiaryId: "employee-carlos", beneficiaryName: "Carlos", amountCents: "10" }));
  await create(insufficient, "task021-origin-category-b", input({ beneficiaryId: "tax-1", beneficiaryName: "Tributo", category: "Tributos", amountCents: "5" }));

  const beforeDueAgenda = await api.inject({ method: "GET", url: `/saves/${insufficient.saveId}/finance/clubs/${clubA}/obligations`, headers: { cookie: obligationsCookie } });
  expect(beforeDueAgenda.statusCode).toBe(200);
  expect(beforeDueAgenda.json().financeObligations).toMatchObject({
    gameDate: "2027-01-01", cashAvailableCents: "100", reservedCents: "0",
    agenda: { futurePayablesCents: "30", futureReceivablesCents: "20", duePayablesCents: "125", overduePayablesCents: "0" }
  });
  const firstObligationPage = await api.inject({ method: "GET", url: `/saves/${insufficient.saveId}/finance/clubs/${clubA}/obligations?page=1&pageSize=1`, headers: { cookie: obligationsCookie } });
  const secondObligationPage = await api.inject({ method: "GET", url: `/saves/${insufficient.saveId}/finance/clubs/${clubA}/obligations?page=2&pageSize=1`, headers: { cookie: obligationsCookie } });
  const pastObligationPages = await api.inject({ method: "GET", url: `/saves/${insufficient.saveId}/finance/clubs/${clubA}/obligations?page=999&pageSize=1`, headers: { cookie: obligationsCookie } });
  const invalidObligationPage = await api.inject({ method: "GET", url: `/saves/${insufficient.saveId}/finance/clubs/${clubA}/obligations?page=0&pageSize=1`, headers: { cookie: obligationsCookie } });
  expect(firstObligationPage.statusCode).toBe(200);
  expect(secondObligationPage.statusCode).toBe(200);
  expect(firstObligationPage.json().financeObligations.agenda).toMatchObject({ total: 6, obligations: [{ beneficiaryName: "Ana" }] });
  expect(secondObligationPage.json().financeObligations.agenda.obligations).toHaveLength(1);
  expect(pastObligationPages.json().financeObligations.agenda.obligations).toEqual([]);
  expect(invalidObligationPage.statusCode).toBe(400);
  expect((await finance.reconcile(insufficient, clubA))?.operationalRevenueCents).toBe("0");
  await expect(finance.payCategory(insufficient, "task021-pay-future", await currentRevision(insufficient), clubA, "Folha"))
    .rejects.toMatchObject({ code: "FINANCE_OBLIGATION_NOT_FOUND" });

  await runWorker(insufficient.saveId);
  const afterInsufficiency = await api.inject({ method: "GET", url: `/saves/${insufficient.saveId}/finance/clubs/${clubA}/obligations`, headers: { cookie: obligationsCookie } });
  expect(afterInsufficiency.json().financeObligations.agenda).toMatchObject({
    duePayablesCents: "0", overduePayablesCents: "125", overdueCategories: ["Folha", "Tributos"],
    alert: { dueCents: "125", cashCents: "100", shortfallCents: "25", state: "open" }
  });

  const payRevision = await currentRevision(insufficient);
  const payPayload = { expectedRevision: payRevision.toString(), category: "Folha" };
  const payRequest = () => api.inject({
    method: "POST", url: `/saves/${insufficient.saveId}/finance/clubs/${clubA}/obligations/pay-category`,
    headers: { cookie: obligationsCookie, origin: trustedOrigin, "idempotency-key": "task021-pay-folha-same-key" }, payload: payPayload
  });
  const concurrentRetries = await Promise.all([payRequest(), payRequest()]);
  expect(concurrentRetries.map(response => response.statusCode)).toEqual([200, 200]);
  expect(concurrentRetries.map(response => response.json().payment.paid.map((item: { beneficiaryName: string }) => item.beneficiaryName)))
    .toEqual([["Ana"], ["Ana"]]);
  expect(concurrentRetries.map(response => response.headers["idempotency-replayed"]).sort()).toEqual(["false", "true"]);
  const categoryResult = concurrentRetries[0]!.json().payment;
  expect(categoryResult).toMatchObject({
    initialCashCents: "100", finalCashCents: "40", firstUnpaid: { beneficiaryName: "Bruno", amountCents: "50" },
    remainingOverdueCents: "65", remainingCategories: ["Folha", "Tributos"]
  });
  expect(categoryResult.pending.map((item: { beneficiaryName: string }) => item.beneficiaryName)).toEqual(["Bruno", "Carlos"]);
  const staleConcurrentPayment = await api.inject({
    method: "POST", url: `/saves/${insufficient.saveId}/finance/clubs/${clubA}/obligations/pay-category`,
    headers: { cookie: obligationsCookie, origin: trustedOrigin, "idempotency-key": "task021-pay-folha-stale" }, payload: payPayload
  });
  expect(staleConcurrentPayment.statusCode).toBe(409);
  const otherAccountRead = await api.inject({ method: "GET", url: `/saves/${insufficient.saveId}/finance/clubs/${clubA}/obligations`, headers: { cookie: ownerCookie } });
  expect(otherAccountRead.statusCode).toBe(404);
  const paidLedger = await api.inject({ method: "GET", url: `/saves/${insufficient.saveId}/finance/clubs/${clubA}`, headers: { cookie: obligationsCookie } });
  expect(paidLedger.json().finance).toMatchObject({ balanceCents: "40", operationalExpenseCents: "60", reconciled: true });
  expect((await adminPool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2 AND source_type='finance.obligation-settlement'`,
    [insufficient.accountId, insufficient.saveId]
  )).rows[0]?.count).toBe("1");

  const exact = await createTestCareer(2, "110");
  await create(exact, "task021-exact-ana", input({ beneficiaryId: "ana", beneficiaryName: "Ana", amountCents: "60" }));
  await create(exact, "task021-exact-bruno", input({ beneficiaryId: "bruno", beneficiaryName: "Bruno", amountCents: "50" }));
  await create(exact, "task021-exact-other-category", input({ beneficiaryId: "tax", beneficiaryName: "Tributo", category: "Tributos", amountCents: "1" }));
  await runWorker(exact.saveId);
  const exactPaid = await finance.payCategory(exact, "task021-exact-pay", await currentRevision(exact), clubA, "Folha");
  expect(exactPaid).toMatchObject({ initialCashCents: "110", finalCashCents: "0", paid: [{ beneficiaryName: "Ana" }, { beneficiaryName: "Bruno" }], pending: [] });
  expect((await finance.agenda(exact, clubA))?.agenda.overdueCategories).toEqual(["Tributos"]);

  const oneCentBelow = await createTestCareer(3, "109");
  await create(oneCentBelow, "task021-below-ana", input({ beneficiaryId: "ana", beneficiaryName: "Ana", amountCents: "60" }));
  await create(oneCentBelow, "task021-below-bruno", input({ beneficiaryId: "bruno", beneficiaryName: "Bruno", amountCents: "50" }));
  await create(oneCentBelow, "task021-below-other-category", input({ beneficiaryId: "tax", beneficiaryName: "Tributo", category: "Tributos", amountCents: "1" }));
  await runWorker(oneCentBelow.saveId);
  const belowPaid = await finance.payCategory(oneCentBelow, "task021-below-pay", await currentRevision(oneCentBelow), clubA, "Folha");
  expect(belowPaid).toMatchObject({ initialCashCents: "109", finalCashCents: "49", paid: [{ beneficiaryName: "Ana" }], firstUnpaid: { beneficiaryName: "Bruno" } });

  const oneCentCareerCreate = await saves.create(obligationsAccountId, `task021-cent-${randomUUID()}`, {
    managerName: "Limite de um centavo", catalogVersion: sourceSha256, clubId: clubA, slotNumber: 5
  });
  const oneCentContext = { accountId: obligationsAccountId, saveId: oneCentCareerCreate.save.id };
  await runWorker(oneCentContext.saveId);
  await adminPool.query(
    `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
     VALUES($1,$2,$3,jsonb_build_object('balanceCents','1'))
     ON CONFLICT(account_id,save_id,club_id) DO UPDATE
     SET field_overrides=save_world_club_overrides.field_overrides || EXCLUDED.field_overrides`,
    [oneCentContext.accountId, oneCentContext.saveId, clubA]
  );
  const homonymA = input({ beneficiaryId: "person-a", beneficiaryName: "Álex", sourceType: "task021-shared-salary", sourceId: "same-salary", installmentNumber: 1, amountCents: "1" });
  const homonymZ = input({ beneficiaryId: "person-z", beneficiaryName: "Alex", sourceType: "task021-shared-salary", sourceId: "same-salary", installmentNumber: 2, amountCents: "1" });
  await create(oneCentContext, "task021-cent-installment-a", homonymA);
  await create(oneCentContext, "task021-cent-installment-z", homonymZ);
  await create(oneCentContext, "task021-max-future", input({
    beneficiaryId: "max-contract", beneficiaryName: "Recebível de limite",
    category: "Contrato", sourceId: "max-bigint", amountCents: "9223372036854775807", dueDate: "2027-01-02"
  }));
  const oneCentBefore = (await finance.agenda(oneCentContext, clubA))!;
  expect(oneCentBefore).toMatchObject({
    cashAvailableCents: "1", reservedCents: "0",
    agenda: { duePayablesCents: "2", futurePayablesCents: "9223372036854775807" }
  });
  await runWorker(oneCentContext.saveId);
  const oneCentRevision = await currentRevision(oneCentContext);
  const oneCentPaymentResponse = await api.inject({
    method: "POST", url: `/saves/${oneCentContext.saveId}/finance/clubs/${clubA}/obligations/pay-category`,
    headers: { cookie: obligationsCookie, origin: trustedOrigin, "idempotency-key": "task021-cent-payment" },
    payload: { expectedRevision: oneCentRevision.toString(), category: "Folha" }
  });
  expect(oneCentPaymentResponse.statusCode).toBe(200);
  expect(oneCentPaymentResponse.json().payment).toMatchObject({
    initialCashCents: "1", finalCashCents: "0",
    paid: [{ beneficiaryName: "Álex", amountCents: "1" }],
    firstUnpaid: { beneficiaryName: "Alex", amountCents: "1" },
    pending: [{ beneficiaryName: "Alex", amountCents: "1" }]
  });
  const zeroCashRevision = await currentRevision(oneCentContext);
  const zeroCashPayment = await finance.payCategory(oneCentContext, "task021-zero-cash", zeroCashRevision, clubA, "Folha");
  expect(zeroCashPayment).toMatchObject({ initialCashCents: "0", finalCashCents: "0", paid: [], firstUnpaid: { beneficiaryName: "Alex" } });
  expect((await finance.reconcile(oneCentContext, clubA))?.balanceCents).toBe("0");
  const installmentCount = await adminPool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 AND source_type='task021-shared-salary' AND source_id='same-salary'`,
    [oneCentContext.accountId, oneCentContext.saveId]
  );
  expect(installmentCount.rows[0]?.count).toBe("2");

  const restartCareer = await createTestCareer(4, "100");
  await create(restartCareer, "task021-restart-receivable", input({
    direction: "receivable", beneficiaryId: "contracted-income", beneficiaryName: "Receita de contrato", amountCents: "30", dueDate: "2027-01-02"
  }));
  await create(restartCareer, "task021-restart-payable", input({
    beneficiaryId: "contracted-cost", beneficiaryName: "Despesa contratada", amountCents: "50", dueDate: "2027-01-02"
  }));
  expect((await finance.reconcile(restartCareer, clubA))?.balanceCents).toBe("100");
  expect((await finance.reconcile(restartCareer, clubA))?.operationalRevenueCents).toBe("0");
  await runWorker(restartCareer.saveId);
  const stillFuture = await adminPool.query<{ settled: string; due: string }>(
    `SELECT count(*) FILTER (WHERE state='settled')::text settled,
            count(*) FILTER (WHERE state='scheduled')::text due
       FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2`, [restartCareer.accountId, restartCareer.saveId]
  );
  expect(stillFuture.rows[0]).toEqual({ settled: "0", due: "2" });
  await adminPool.query("UPDATE saves SET world_date='2027-01-02' WHERE account_id=$1 AND id=$2", [restartCareer.accountId, restartCareer.saveId]);
  await adminPool.query("UPDATE save_worlds SET world_date='2027-01-02' WHERE account_id=$1 AND save_id=$2", [restartCareer.accountId, restartCareer.saveId]);
  const failureSuffix = randomUUID().replaceAll("-", "");
  const triggerName = `task021_fail_leg_${failureSuffix}`;
  const functionName = `${triggerName}_fn`;
  await adminPool.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.account_id='${restartCareer.accountId}'::uuid AND NEW.save_id='${restartCareer.saveId}'::uuid AND NEW.entry_number=2 AND NEW.transaction_id IN (SELECT transaction_id FROM save_finance_transactions WHERE account_id='${restartCareer.accountId}'::uuid AND save_id='${restartCareer.saveId}'::uuid AND source_type='finance.obligation-settlement') THEN RAISE EXCEPTION 'TASK021_INJECTED_SECOND_LEG_FAILURE'; END IF; RETURN NEW; END $$`);
  await adminPool.query(`CREATE TRIGGER ${triggerName} BEFORE INSERT ON save_finance_entries FOR EACH ROW EXECUTE FUNCTION ${functionName}()`);
  try {
    await expect(runWorker(restartCareer.saveId)).rejects.toThrow("Falha transitória no processamento de obrigações");
  } finally {
    await adminPool.query(`DROP TRIGGER ${triggerName} ON save_finance_entries`);
    await adminPool.query(`DROP FUNCTION ${functionName}()`);
  }
  const rolledBackSettlement = await adminPool.query<{ transactions: string; entries: string; settled: string; receipts: string }>(
    `SELECT (SELECT count(*) FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2 AND source_type='finance.obligation-settlement')::text transactions,
            (SELECT count(*) FROM save_finance_entries WHERE account_id=$1 AND save_id=$2)::text entries,
            (SELECT count(*) FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='settled')::text settled,
            (SELECT count(*) FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type='finance.obligations-process-due')::text receipts`,
    [restartCareer.accountId, restartCareer.saveId]
  );
  expect(rolledBackSettlement.rows[0]).toEqual({ transactions: "0", entries: "0", settled: "0", receipts: "0" });
  await Promise.all([runWorker(restartCareer.saveId), runWorker(restartCareer.saveId)]);
  const afterRestart = await finance.reconcile(restartCareer, clubA);
  expect(afterRestart).toMatchObject({ balanceCents: "80", operationalRevenueCents: "30", operationalExpenseCents: "50", reconciled: true });
  const settledCounts = await adminPool.query<{ settled: string; transactions: string; eventOutbox: string }>(
    `SELECT (SELECT count(*) FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='settled')::text settled,
            (SELECT count(*) FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2 AND source_type='finance.obligation-settlement')::text transactions,
            (SELECT count(*) FROM event_outbox o JOIN events e USING(account_id,save_id,event_id) WHERE o.account_id=$1 AND o.save_id=$2 AND e.event_type='finance.obligation-settled')::text "eventOutbox"`,
    [restartCareer.accountId, restartCareer.saveId]
  );
  expect(settledCounts.rows[0]).toEqual({ settled: "2", transactions: "2", eventOutbox: "2" });

  await adminPool.query(
    `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
     VALUES($1,$2,$3,jsonb_build_object('balanceCents','100'))
     ON CONFLICT(account_id,save_id,club_id) DO UPDATE
     SET field_overrides=save_world_club_overrides.field_overrides || EXCLUDED.field_overrides`,
    [restartCareer.accountId, restartCareer.saveId, clubB]
  );
  await create(restartCareer, "task021-interclub-out", input({
    clubId: clubA, counterpartyType: "club", counterpartyId: clubB, counterpartyName: "Clube B",
    beneficiaryId: clubB, beneficiaryName: "Clube B", category: "Interclubes", sourceType: "task021-interclub",
    sourceId: "pagamento-a-b", amountCents: "10", dueDate: "2027-01-02"
  }));
  await create(restartCareer, "task021-interclub-in", input({
    direction: "receivable", clubId: clubA, counterpartyType: "club", counterpartyId: clubB, counterpartyName: "Clube B",
    beneficiaryId: clubA, beneficiaryName: "Clube A", category: "Interclubes", sourceType: "task021-interclub",
    sourceId: "pagamento-b-a", amountCents: "4", dueDate: "2027-01-02"
  }));
  await runWorker(restartCareer.saveId);
  const interclubBalances = {
    clubA: await finance.reconcile(restartCareer, clubA),
    clubB: await finance.reconcile(restartCareer, clubB)
  };
  expect(interclubBalances.clubA).toMatchObject({ balanceCents: "74", operationalRevenueCents: "30", operationalExpenseCents: "50", reconciled: true });
  expect(interclubBalances.clubB).toMatchObject({ balanceCents: "106", reconciled: true });
  const interclubPostings = await adminPool.query<{ transactions: string; entries: string; counterpartyEntries: string }>(
    `SELECT count(DISTINCT t.transaction_id)::text AS transactions,
            count(e.entry_number)::text AS entries,
            count(e.entry_number) FILTER (WHERE e.counterparty_club_id IS NOT NULL)::text AS "counterpartyEntries"
       FROM save_finance_transactions t
       JOIN save_finance_obligations o ON o.account_id=t.account_id AND o.save_id=t.save_id
         AND o.settlement_transaction_id=t.transaction_id
       JOIN save_finance_entries e ON e.account_id=t.account_id AND e.save_id=t.save_id
         AND e.transaction_id=t.transaction_id
      WHERE t.account_id=$1 AND t.save_id=$2 AND o.source_type='task021-interclub'`,
    [restartCareer.accountId, restartCareer.saveId]
  );
  expect(interclubPostings.rows[0]).toEqual({ transactions: "2", entries: "4", counterpartyEntries: "4" });
  await runWorker(restartCareer.saveId);
  const interclubReplay = await adminPool.query<{ settlements: string; entries: string }>(
    `SELECT count(DISTINCT o.settlement_transaction_id)::text AS settlements,
            count(e.entry_number)::text AS entries
       FROM save_finance_obligations o
       JOIN save_finance_entries e ON e.account_id=o.account_id AND e.save_id=o.save_id
         AND e.transaction_id=o.settlement_transaction_id
      WHERE o.account_id=$1 AND o.save_id=$2 AND o.source_type='task021-interclub'`,
    [restartCareer.accountId, restartCareer.saveId]
  );
  expect(interclubReplay.rows[0]).toEqual({ settlements: "2", entries: "4" });
  const interclubSettlement = await adminPool.query<{ transactionId: string }>(
    `SELECT settlement_transaction_id AS "transactionId" FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 AND source_type='task021-interclub'
      ORDER BY source_id LIMIT 1`, [restartCareer.accountId, restartCareer.saveId]
  );
  await expect(finance.reverse(restartCareer, "task021-no-interclub-reversal", await currentRevision(restartCareer), interclubSettlement.rows[0]!.transactionId))
    .rejects.toBeInstanceOf(FinanceObligationHasSettlementError);

  const recovery = new PostgresSaveRecovery(adminPool);
  const v2Copy = await recovery.copy(insufficient.saveId, `task021-obligations-v2-${randomUUID()}`);
  expect(v2Copy).toMatchObject({ usable: true, diagnostics: [] });
  const v2Snapshot = await recovery.loadCopy(v2Copy.destination);
  expect(v2Snapshot.tables.save_finance_obligations).toHaveLength(6);
  expect(v2Snapshot.tables.save_finance_obligation_alerts).toHaveLength(1);
  const malformedSnapshot = structuredClone(v2Snapshot);
  malformedSnapshot.tables.save_finance_obligations[0]!.amount_cents = "-1";
  expect(diagnoseSnapshot(malformedSnapshot)).toContain("FINANCE_OBLIGATION_INVALID");
  expect(() => loadSaveSnapshot(malformedSnapshot)).toThrow();

  const snapshotV1SaveId = saveIds[4]!;
  const snapshotV1Context = { accountId, saveId: snapshotV1SaveId };
  const v1Obligation = input({ beneficiaryId: "legacy-beneficiary", beneficiaryName: "Despesa legada", amountCents: "100", dueDate: "2027-01-01" });
  await finance.createObligation(snapshotV1Context, "task021-v1-create", await careerRevision(snapshotV1SaveId), v1Obligation);
  await finance.processDue(snapshotV1Context, "task021-v1-process", await careerRevision(snapshotV1SaveId));
  const v1Copy = await recovery.copy(snapshotV1SaveId, `task021-obligations-v1-${randomUUID()}`);
  expect(v1Copy).toMatchObject({ usable: true, diagnostics: [] });
  expect((await recovery.loadCopy(v1Copy.destination)).tables.save_finance_obligations).toHaveLength(1);

  const edgeSettings = readTestDatabaseSettings();
  const edgeCreator = createAuthApplication(
    new PostgresAuthStore(adminPool), nodePasswordHasher, createNodeAuthCrypto(edgeSettings.runtimeUrl),
    { sessionTtlSeconds: 3600, loginWindowSeconds: 900, loginMaxFailures: 8 }
  );
  const edgeLogin = `task021_edge_${randomUUID().replaceAll("-", "")}`;
  const edgePassword = `${randomBytes(24).toString("base64url")}A7!`;
  await edgeCreator.createInitialAccount(edgeLogin, edgePassword);
  const edgeAccountResult = await adminPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [edgeLogin.toLocaleLowerCase("en-US")]
  );
  const edgeAccountId = edgeAccountResult.rows[0]!.account_id;
  transientTestAccountIds.push(edgeAccountId);
  const edgeSession = await api.inject({ method: "POST", url: "/auth/login", headers: { origin: trustedOrigin }, payload: { login: edgeLogin, password: edgePassword } });
  const edgeCookie = edgeSession.headers["set-cookie"]?.toString().split(";", 1)[0] ?? "";
  expect(edgeSession.statusCode).toBe(200);
  expect(edgeCookie).not.toBe("");
  const cascadeCreated = await saves.create(edgeAccountId, `task021-cascade-${randomUUID()}`, {
    managerName: "Crédito no mesmo vencimento", catalogVersion: sourceSha256, clubId: clubA, slotNumber: 2
  });
  const cascade = { accountId: edgeAccountId, saveId: cascadeCreated.save.id };
  await runWorker(cascade.saveId);
  await adminPool.query(
    `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
     VALUES($1,$2,$3,$4::jsonb),($1,$2,$5,$6::jsonb)
     ON CONFLICT(account_id,save_id,club_id) DO UPDATE SET field_overrides=save_world_club_overrides.field_overrides || EXCLUDED.field_overrides`,
    [cascade.accountId, cascade.saveId, clubA, JSON.stringify({ balanceCents: "0" }), clubB, JSON.stringify({ balanceCents: "200" })]
  );
  await create(cascade, "task021-cascade-receivable", input({
    direction: "receivable", clubId: clubA, counterpartyType: "club", counterpartyId: clubB,
    counterpartyName: "Clube B", beneficiaryId: clubA, beneficiaryName: "Clube A", category: "Interclubes",
    sourceType: "task021-cascade", sourceId: "b-pays-a", amountCents: "50", dueDate: "2027-01-01"
  }));
  await create(cascade, "task021-cascade-expense", input({
    beneficiaryId: "cascade-expense", beneficiaryName: "Despesa do clube A", category: "Operação",
    sourceType: "task021-cascade", sourceId: "a-expense", amountCents: "40", dueDate: "2027-01-01"
  }));
  let releaseAgendaRead!: () => void;
  let reachedAgendaSummary!: () => void;
  let agendaSummaryPaused = false;
  const pausedAtAgendaSummary = new Promise<void>((resolvePromise) => { reachedAgendaSummary = resolvePromise; });
  const allowAgendaRead = new Promise<void>((resolvePromise) => { releaseAgendaRead = resolvePromise; });
  const consistentAgendaUow = new PostgresUnitOfWork(runtimePool, (client) => {
    const executor = {
      query: async <Row extends import("pg").QueryResultRow>(text: string, values?: readonly unknown[]) => {
        const result = await client.query<Row>(text, values ? [...values] : undefined);
        if (!agendaSummaryPaused && text.includes("SELECT count(*)::int AS total")) {
          agendaSummaryPaused = true;
          reachedAgendaSummary();
          await allowAgendaRead;
        }
        return result;
      }
    };
    return Object.assign(new PostgresTransaction(client), { finance: new PostgresFinanceStore(executor) });
  });
  const consistentAgendaFinance = createFinanceApplication(consistentAgendaUow, { ids: nodeIdGenerator, payloadHasher: nodePayloadHasher });
  const agendaDuringWritePromise = consistentAgendaFinance.agenda(cascade, clubA, 1, 1);
  await pausedAtAgendaSummary;
  try {
    await create(cascade, "task021-cascade-pagination-concurrent", input({
      beneficiaryId: "future-concurrent", beneficiaryName: "Vencimento futuro concorrente", category: "Contrato",
      sourceType: "task021-cascade", sourceId: "concurrent-future", amountCents: "5", dueDate: "2027-01-03"
    }));
  } finally {
    releaseAgendaRead();
  }
  const agendaDuringWrite = await agendaDuringWritePromise;
  const agendaAfterWrite = await finance.agenda(cascade, clubA);
  expect(agendaDuringWrite?.agenda).toMatchObject({ total: 2, futurePayablesCents: "0", obligations: [{ amountCents: expect.any(String) }] });
  expect(agendaDuringWrite?.agenda.obligations).toHaveLength(1);
  expect(agendaAfterWrite?.agenda).toMatchObject({ total: 3, futurePayablesCents: "5" });
  await runWorker(cascade.saveId);
  const cascadeClubA = await finance.reconcile(cascade, clubA);
  const cascadeClubB = await finance.reconcile(cascade, clubB);
  const cascadeAgenda = await finance.agenda(cascade, clubA);
  expect(cascadeClubA).toMatchObject({ balanceCents: "10", operationalExpenseCents: "40", reconciled: true });
  expect(cascadeClubB).toMatchObject({ balanceCents: "150", reconciled: true });
  expect(cascadeAgenda?.agenda).toMatchObject({ overduePayablesCents: "0", alert: null });

  await create(cascade, "task021-cascade-stale-alert", input({
    beneficiaryId: "late-payee", beneficiaryName: "Vencimento posterior", category: "Folha",
    sourceType: "task021-cascade", sourceId: "a-late-expense", amountCents: "80", dueDate: "2027-01-01"
  }));
  await runWorker(cascade.saveId);
  const initialCascadeAlert = await finance.agenda(cascade, clubA);
  expect(initialCascadeAlert?.agenda.alert).toMatchObject({ dueCents: "80", cashCents: "10", shortfallCents: "70", state: "open" });
  await finance.transfer(cascade, "task021-cascade-fund-part", await currentRevision(cascade), {
    fromClubId: clubB, toClubId: clubA, amountCents: "20", gameDate: "2027-01-01",
    sourceType: "task021-cascade-funding", sourceId: "part-1"
  });
  const alertAfterCashTransfer = await api.inject({
    method: "GET", url: `/saves/${cascade.saveId}/finance/clubs/${clubA}/obligations`, headers: { cookie: edgeCookie }
  });
  const persistedAlertAfterCashTransfer = await adminPool.query<{ due_cents: string; cash_cents: string; shortfall_cents: string }>(
    `SELECT due_cents::text,cash_cents::text,shortfall_cents::text FROM save_finance_obligation_alerts
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND state='open'`,
    [cascade.accountId, cascade.saveId, clubA]
  );
  expect(alertAfterCashTransfer.json().financeObligations.agenda.alert).toMatchObject({
    dueCents: "80", cashCents: "30", shortfallCents: "50", state: "open"
  });
  expect(persistedAlertAfterCashTransfer.rows[0]).toEqual({ due_cents: "80", cash_cents: "30", shortfall_cents: "50" });
  const noPaymentRevision = await currentRevision(cascade);
  const noPaymentRequest = () => api.inject({
    method: "POST", url: `/saves/${cascade.saveId}/finance/clubs/${clubA}/obligations/pay-category`,
    headers: { cookie: edgeCookie, origin: trustedOrigin, "idempotency-key": "task021-cascade-no-payment" },
    payload: { expectedRevision: noPaymentRevision.toString(), category: "Folha" }
  });
  const noPayment = await noPaymentRequest();
  expect(noPayment.statusCode).toBe(200);
  expect(noPayment.json().payment).toMatchObject({ paid: [], initialCashCents: "30", finalCashCents: "30", remainingOverdueCents: "80" });
  expect((await noPaymentRequest()).headers["idempotency-replayed"]).toBe("true");
  const refreshedCascadeAlert = await api.inject({
    method: "GET", url: `/saves/${cascade.saveId}/finance/clubs/${clubA}/obligations`, headers: { cookie: edgeCookie }
  });
  expect(refreshedCascadeAlert.json().financeObligations.agenda.alert).toMatchObject({ dueCents: "80", cashCents: "30", shortfallCents: "50", state: "open" });
  await finance.transfer(cascade, "task021-cascade-fund-rest", await currentRevision(cascade), {
    fromClubId: clubB, toClubId: clubA, amountCents: "70", gameDate: "2027-01-01",
    sourceType: "task021-cascade-funding", sourceId: "part-2"
  });
  const alertAfterFullFunding = await finance.agenda(cascade, clubA);
  expect(alertAfterFullFunding?.agenda.alert).toMatchObject({ dueCents: "80", cashCents: "100", shortfallCents: "0", state: "open" });
  const fundedPayment = await finance.payCategory(cascade, "task021-cascade-retry-new-key", await currentRevision(cascade), clubA, "Folha");
  expect(fundedPayment).toMatchObject({ paid: [{ beneficiaryName: "Vencimento posterior", amountCents: "80" }], finalCashCents: "20", remainingOverdueCents: "0" });
  expect((await finance.agenda(cascade, clubA))?.agenda.alert).toBeNull();

  await create(cascade, "task021-cascade-prior-arrear", input({
    beneficiaryId: "prior-arrear", beneficiaryName: "Atraso anterior", category: "Operação",
    sourceType: "task021-prior-arrear", sourceId: "jan-1", amountCents: "40", dueDate: "2027-01-01"
  }));
  await runWorker(cascade.saveId);
  await create(cascade, "task021-cascade-next-due", input({
    beneficiaryId: "next-due", beneficiaryName: "Vencimento seguinte", category: "Folha",
    sourceType: "task021-prior-arrear", sourceId: "jan-2", amountCents: "50", dueDate: "2027-01-02"
  }));
  await adminPool.query("UPDATE saves SET world_date='2027-01-02' WHERE account_id=$1 AND id=$2", [cascade.accountId, cascade.saveId]);
  await adminPool.query("UPDATE save_worlds SET world_date='2027-01-02' WHERE account_id=$1 AND save_id=$2", [cascade.accountId, cascade.saveId]);
  await runWorker(cascade.saveId);
  const overdueAfterNextDate = await api.inject({
    method: "GET", url: `/saves/${cascade.saveId}/finance/clubs/${clubA}/obligations`, headers: { cookie: edgeCookie }
  });
  expect(overdueAfterNextDate.json().financeObligations).toMatchObject({
    gameDate: "2027-01-02", cashAvailableCents: "20",
    agenda: { duePayablesCents: "0", overduePayablesCents: "90", alert: { gameDate: "2027-01-02", dueCents: "90", cashCents: "20", shortfallCents: "70", state: "open" } }
  });

  const staleDateLogin = `task021_rollover_${randomUUID().replaceAll("-", "")}`;
  const staleDatePassword = `${randomBytes(24).toString("base64url")}A7!`;
  await edgeCreator.createInitialAccount(staleDateLogin, staleDatePassword);
  const staleDateAccountId = (await adminPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [staleDateLogin.toLocaleLowerCase("en-US")]
  )).rows[0]!.account_id;
  transientTestAccountIds.push(staleDateAccountId);
  const staleDateSession = await api.inject({ method: "POST", url: "/auth/login", headers: { origin: trustedOrigin },
    payload: { login: staleDateLogin, password: staleDatePassword } });
  const staleDateCookie = staleDateSession.headers["set-cookie"]?.toString().split(";", 1)[0] ?? "";
  expect(staleDateSession.statusCode).toBe(200);
  const staleDateCreated = await saves.create(staleDateAccountId, `task021-alert-date-rollover-${randomUUID()}`, {
    managerName: "Alerta sem vencimento novo", catalogVersion: sourceSha256, clubId: clubA, slotNumber: 3
  });
  const staleDateContext = { accountId: staleDateAccountId, saveId: staleDateCreated.save.id };
  await runWorker(staleDateContext.saveId);
  await adminPool.query(
    `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
     VALUES($1,$2,$3,jsonb_build_object('balanceCents','100'))
     ON CONFLICT(account_id,save_id,club_id) DO UPDATE
     SET field_overrides=save_world_club_overrides.field_overrides || EXCLUDED.field_overrides`,
    [staleDateContext.accountId, staleDateContext.saveId, clubA]
  );
  await create(staleDateContext, "task021-alert-date-rollover-payable", input({
    beneficiaryId: "rollover-payee", beneficiaryName: "Vencimento anterior", amountCents: "150",
    sourceType: "task021-alert-date-rollover", sourceId: "jan-1", dueDate: "2027-01-01"
  }));
  await runWorker(staleDateContext.saveId);
  const alertBeforeDateRollover = (await finance.agenda(staleDateContext, clubA))?.agenda.alert;
  expect(alertBeforeDateRollover).toMatchObject({
    gameDate: "2027-01-01", dueCents: "150", cashCents: "100", shortfallCents: "50", state: "open"
  });
  const originalRolloverAlertEvent = await adminPool.query<{ event_id: string }>(
    `SELECT event_id FROM save_finance_obligation_alerts
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND game_date='2027-01-01'`,
    [staleDateContext.accountId, staleDateContext.saveId, clubA]
  );
  await adminPool.query("UPDATE saves SET world_date='2027-01-02' WHERE account_id=$1 AND id=$2", [staleDateContext.accountId, staleDateContext.saveId]);
  await adminPool.query("UPDATE save_worlds SET world_date='2027-01-02' WHERE account_id=$1 AND save_id=$2", [staleDateContext.accountId, staleDateContext.saveId]);
  expect((await finance.listDueWork(staleDateContext.saveId)).length).toBe(1);
  await runWorker(staleDateContext.saveId);
  expect(await finance.listDueWork(staleDateContext.saveId)).toEqual([]);
  const alertAfterDateRollover = await api.inject({
    method: "GET", url: `/saves/${staleDateContext.saveId}/finance/clubs/${clubA}/obligations`, headers: { cookie: staleDateCookie }
  });
  expect(alertAfterDateRollover.json().financeObligations).toMatchObject({
    gameDate: "2027-01-02", agenda: { overduePayablesCents: "150", alert: {
      gameDate: "2027-01-02", dueCents: "150", cashCents: "100", shortfallCents: "50", state: "open"
    } }
  });
  const rolloverAlertHistory = await adminPool.query<{ game_date: string; state: string; event_type: string }>(
    `SELECT alert.game_date::text,alert.state,event.event_type
       FROM save_finance_obligation_alerts alert JOIN events event ON event.event_id=alert.event_id
      WHERE alert.account_id=$1 AND alert.save_id=$2 AND alert.club_id=$3 ORDER BY alert.game_date`,
    [staleDateContext.accountId, staleDateContext.saveId, clubA]
  );
  expect(rolloverAlertHistory.rows).toMatchObject([
    { game_date: "2027-01-01", state: "cleared", event_type: "finance.obligation-alert-cleared" },
    { game_date: "2027-01-02", state: "open", event_type: "finance.obligation-shortfall-updated" }
  ]);
  const pendingRolloverWork = await finance.listDueWork(staleDateContext.saveId);
  expect(pendingRolloverWork).toEqual([]);
  await adminPool.query(
    `UPDATE save_finance_obligation_alerts
        SET due_cents=150,cash_cents=100,shortfall_cents=50,state='open',event_id=$4
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND game_date='2027-01-01'`,
    [staleDateContext.accountId, staleDateContext.saveId, clubA, originalRolloverAlertEvent.rows[0]!.event_id]
  );
  const pendingLegacyAlertHistoryWork = await finance.listDueWork(staleDateContext.saveId);
  expect(pendingLegacyAlertHistoryWork).toHaveLength(1);
  await runWorker(staleDateContext.saveId);
  const legacyDuplicateHistory = await adminPool.query<{ game_date: string; state: string; event_type: string }>(
    `SELECT alert.game_date::text,alert.state,event.event_type
       FROM save_finance_obligation_alerts alert JOIN events event ON event.event_id=alert.event_id
      WHERE alert.account_id=$1 AND alert.save_id=$2 AND alert.club_id=$3 ORDER BY alert.game_date`,
    [staleDateContext.accountId, staleDateContext.saveId, clubA]
  );
  expect(legacyDuplicateHistory.rows).toMatchObject([
    { game_date: "2027-01-01", state: "cleared", event_type: "finance.obligation-alert-cleared" },
    { game_date: "2027-01-02", state: "open", event_type: "finance.obligation-shortfall-updated" }
  ]);
  const pendingLegacyAlertHistoryAfter = await finance.listDueWork(staleDateContext.saveId);
  expect(pendingLegacyAlertHistoryAfter).toEqual([]);
  const rolloverAlertRecovery = await recovery.copy(staleDateContext.saveId, `task021-alert-date-rollover-${randomUUID()}`);
  expect(rolloverAlertRecovery).toMatchObject({ usable: true, diagnostics: [] });

  const reversalFunding = await finance.transfer(cascade, "task021-alert-reversal-funding", await currentRevision(cascade), {
    fromClubId: clubB, toClubId: clubA, amountCents: "10", gameDate: "2027-01-02",
    sourceType: "task021-alert-reversal", sourceId: "fund"
  });
  expect((await finance.agenda(cascade, clubA))?.agenda.alert).toMatchObject({ dueCents: "90", cashCents: "30", shortfallCents: "60", state: "open" });
  await finance.reverse(cascade, "task021-alert-reverse-transfer", await currentRevision(cascade), reversalFunding.result.transactionId);
  const alertAfterReversedFunding = await finance.agenda(cascade, clubA);
  expect(alertAfterReversedFunding?.agenda.alert).toMatchObject({ dueCents: "90", cashCents: "20", shortfallCents: "70", state: "open" });
  await finance.recordInfrastructureFinancing(cascade, "task021-alert-financing", await currentRevision(cascade), {
    clubId: clubA, principalCents: "100", gameDate: "2027-01-02",
    sourceType: "task021-alert-financing", sourceId: "increase-cash"
  });
  const alertAfterFinancing = await finance.agenda(cascade, clubA);
  expect(alertAfterFinancing?.agenda.alert).toMatchObject({ dueCents: "90", cashCents: "120", shortfallCents: "0", state: "open" });
  await finance.payCategory(cascade, "task021-alert-pay-operations", await currentRevision(cascade), clubA, "Operação");
  expect((await finance.agenda(cascade, clubA))?.agenda.alert).toMatchObject({ dueCents: "50", cashCents: "80", shortfallCents: "0", state: "open" });
  await finance.payCategory(cascade, "task021-alert-pay-payroll", await currentRevision(cascade), clubA, "Folha");
  expect((await finance.agenda(cascade, clubA))?.agenda.alert).toBeNull();

  const reciprocalCreated = await saves.create(edgeAccountId, `task021-reciprocal-${randomUUID()}`, {
    managerName: "Interclubes recíprocos", catalogVersion: sourceSha256, clubId: clubA, slotNumber: 4
  });
  const reciprocal = { accountId: edgeAccountId, saveId: reciprocalCreated.save.id };
  await runWorker(reciprocal.saveId);
  await adminPool.query(
    `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
     VALUES($1,$2,$3,$4::jsonb),($1,$2,$5,$6::jsonb)
     ON CONFLICT(account_id,save_id,club_id) DO UPDATE SET field_overrides=save_world_club_overrides.field_overrides || EXCLUDED.field_overrides`,
    [edgeAccountId, reciprocal.saveId, clubA, JSON.stringify({ balanceCents: "0" }), clubB, JSON.stringify({ balanceCents: "0" })]
  );
  await create(reciprocal, "task021-reciprocal-a-to-b", input({
    clubId: clubA, counterpartyType: "club", counterpartyId: clubB, counterpartyName: "Clube B",
    beneficiaryId: clubB, beneficiaryName: "Clube B", category: "Interclubes", sourceType: "task021-reciprocal",
    sourceId: "a-to-b", amountCents: "40", dueDate: "2027-01-01"
  }));
  await finance.createObligation(reciprocal, "task021-reciprocal-b-to-a", await currentRevision(reciprocal), input({
    clubId: clubB, counterpartyType: "club", counterpartyId: clubA, counterpartyName: "Clube A",
    beneficiaryId: clubA, beneficiaryName: "Clube A", category: "Interclubes", sourceType: "task021-reciprocal",
    sourceId: "b-to-a", amountCents: "50", dueDate: "2027-01-01"
  }), { type: "system", id: "worker:test-fixture" });
  await runWorker(reciprocal.saveId);
  expect((await finance.reconcile(reciprocal, clubA))?.balanceCents).toBe("0");
  expect((await finance.reconcile(reciprocal, clubB))?.balanceCents).toBe("0");
  expect((await finance.agenda(reciprocal, clubA))?.agenda).toMatchObject({ overduePayablesCents: "40", alert: { dueCents: "40", cashCents: "0", shortfallCents: "40" } });
  expect((await finance.agenda(reciprocal, clubB))?.agenda).toMatchObject({ overduePayablesCents: "50", alert: { dueCents: "50", cashCents: "0", shortfallCents: "50" } });
  const reciprocalTransactions = await adminPool.query<{ count: string }>(
    "SELECT count(*)::text count FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2", [edgeAccountId, reciprocal.saveId]
  );
  expect(reciprocalTransactions.rows[0]?.count).toBe("0");

  const blockedFinanceSaveCreate = await saves.create(edgeAccountId, `task021-worker-error-${randomUUID()}`, {
    managerName: "Erro isolado de obrigações", catalogVersion: sourceSha256, clubId: clubA, slotNumber: 3
  });
  const blockedFinance = { accountId: edgeAccountId, saveId: blockedFinanceSaveCreate.save.id };
  await runWorker(blockedFinance.saveId);
  await adminPool.query(
    `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
     VALUES($1,$2,$3,$4::jsonb)
     ON CONFLICT(account_id,save_id,club_id) DO UPDATE SET field_overrides=save_world_club_overrides.field_overrides || EXCLUDED.field_overrides`,
    [edgeAccountId, blockedFinance.saveId, clubA, JSON.stringify({ balanceCents: "1" })]
  );
  await create(blockedFinance, "task021-worker-error-due", input({
    beneficiaryId: "worker-error", beneficiaryName: "Falha de liquidação", category: "Operação",
    sourceType: "task021-worker-error", sourceId: "injected-failure", amountCents: "1", dueDate: "2027-01-01"
  }));
  const pendingWorld = await saves.create(edgeAccountId, `task021-worker-world-${randomUUID()}`, {
    managerName: "Continuidade da inicialização", catalogVersion: sourceSha256, clubId: clubA, slotNumber: 1
  });
  const workerTriggerName = `task021_worker_failure_${randomUUID().replaceAll("-", "")}`;
  const workerTriggerFunction = `${workerTriggerName}_fn`;
  expect((await finance.listDueWork()).length).toBeGreaterThan(0);
  await adminPool.query(`CREATE FUNCTION ${workerTriggerFunction}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entry_number=2 AND NEW.transaction_id IN (SELECT transaction_id FROM save_finance_transactions WHERE account_id=NEW.account_id AND save_id=NEW.save_id AND source_type='finance.obligation-settlement') THEN RAISE EXCEPTION 'TASK021_INJECTED_WORKER_FINANCE_FAILURE'; END IF; RETURN NEW; END $$`);
  await adminPool.query(`CREATE TRIGGER ${workerTriggerName} BEFORE INSERT ON save_finance_entries FOR EACH ROW EXECUTE FUNCTION ${workerTriggerFunction}()`);
  let workerAfterFinanceFailure: Awaited<ReturnType<typeof runWorkerOnceForAllSaves>>;
  try {
    workerAfterFinanceFailure = await runWorkerOnceForAllSaves();
  } finally {
    await adminPool.query(`DROP TRIGGER ${workerTriggerName} ON save_finance_entries`);
    await adminPool.query(`DROP FUNCTION ${workerTriggerFunction}()`);
  }
  const initializedDespiteFinanceFailure = await saves.get({ accountId: edgeAccountId, saveId: pendingWorld.save.id });
  expect(workerAfterFinanceFailure.output).toContain("Falha transitória no processamento de obrigações");
  expect(workerAfterFinanceFailure.code).toBe(1);
  expect(initializedDespiteFinanceFailure).toMatchObject({ status: "ready" });
  const rolledBackWorkerSettlement = await adminPool.query<{ transactions: string; entries: string; state: string }>(
    `SELECT
       (SELECT count(*)::text FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
       (SELECT count(*)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2) AS entries,
       (SELECT state FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='task021-worker-error') AS state`,
    [edgeAccountId, blockedFinance.saveId]
  );
  expect(rolledBackWorkerSettlement.rows[0]).toEqual({ transactions: "0", entries: "0", state: "scheduled" });
  await runWorker(blockedFinance.saveId);
  await runWorker(blockedFinance.saveId);
  const settledAfterWorkerRetry = await adminPool.query<{ transactions: string; entries: string; state: string }>(
    `SELECT
       (SELECT count(*)::text FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
       (SELECT count(*)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2) AS entries,
       (SELECT state FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='task021-worker-error') AS state`,
    [edgeAccountId, blockedFinance.saveId]
  );
  expect(settledAfterWorkerRetry.rows[0]).toEqual({ transactions: "1", entries: "2", state: "settled" });

  const futureScaleSave = await saves.create(edgeAccountId, `task021-future-risk-${randomUUID()}`, {
    managerName: "Compromisso futuro", catalogVersion: sourceSha256, clubId: clubA, slotNumber: 5
  });
  const futureScaleContext = { accountId: edgeAccountId, saveId: futureScaleSave.save.id };
  await runWorker(futureScaleContext.saveId);
  await adminPool.query(
    `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
     VALUES($1,$2,$3,$4::jsonb)
     ON CONFLICT(account_id,save_id,club_id) DO UPDATE SET field_overrides=save_world_club_overrides.field_overrides || EXCLUDED.field_overrides`,
    [edgeAccountId, futureScaleContext.saveId, clubA, JSON.stringify({ balanceCents: "2000000000" })]
  );
  await create(futureScaleContext, "task021-future-15m", input({
    beneficiaryId: "future-15m", beneficiaryName: "Compromisso em sete dias", category: "Contrato",
    sourceType: "task021-future-risk", sourceId: "fifteen-million", amountCents: "1500000000", dueDate: "2027-01-08"
  }));
  const futureRiskBeforeSpend = await api.inject({
    method: "GET", url: `/saves/${futureScaleContext.saveId}/finance/clubs/${clubA}/obligations`, headers: { cookie: edgeCookie }
  });
  expect(futureRiskBeforeSpend.statusCode).toBe(200);
  expect(futureRiskBeforeSpend.json().financeObligations).toMatchObject({
    cashAvailableCents: "2000000000", reservedCents: "0",
    futureCommitmentWarning: { code: "future_payables_not_reserved", amountCents: "1500000000" },
    agenda: { futurePayablesCents: "1500000000", duePayablesCents: "0" }
  });
  const spendAll = await finance.transfer(futureScaleContext, "task021-future-spend-cash", await currentRevision(futureScaleContext), {
    fromClubId: clubA, toClubId: clubB, amountCents: "2000000000", gameDate: "2027-01-01",
    sourceType: "task021-future-risk", sourceId: "spend-all-current-cash"
  });
  expect(spendAll.result.balances[clubA]).toBe("0");
  const futureRiskAfterSpend = await api.inject({
    method: "GET", url: `/saves/${futureScaleContext.saveId}/finance/clubs/${clubA}/obligations`, headers: { cookie: edgeCookie }
  });
  expect(futureRiskAfterSpend.json().financeObligations).toMatchObject({
    cashAvailableCents: "0", reservedCents: "0",
    futureCommitmentWarning: { code: "future_payables_not_reserved", amountCents: "1500000000" },
    agenda: { futurePayablesCents: "1500000000", duePayablesCents: "0", alert: null }
  });
  await runWorker(futureScaleContext.saveId);
  expect((await finance.agenda(futureScaleContext, clubA))?.agenda.obligations[0]?.state).toBe("scheduled");

  await mkdir("docs/entregas/evidencias/TASK-021", { recursive: true });
  await writeFile("docs/entregas/evidencias/TASK-021/qa-functional-pc2.json", JSON.stringify({
    database: "gestor_futebol_test",
    d02: {
      stopAtFirstUnaffordable: { initialCents: "100", paidBeneficiary: "Ana", firstUnpaid: "Bruno", pending: ["Bruno", "Carlos"], finalCents: "40", secondCategoryUntouched: true },
      exactCash: { initialCents: "110", paid: ["Ana", "Bruno"], finalCents: "0", otherCategoryUntouched: true },
      oneCentBelow: { initialCents: "109", paid: ["Ana"], firstUnpaid: "Bruno", finalCents: "49" },
      boundaries: { oneCentInitial: "1", oneCentPaidBeneficiaryId: "person-a", cashAfterOneCent: "0", zeroCashPaidCount: zeroCashPayment.paid.length,
        sameValueInstallments: installmentCount.rows[0]?.count, maxBigintFutureCents: oneCentBefore.agenda.futurePayablesCents },
      replay: { concurrentSameKeyResponses: concurrentRetries.map(response => response.statusCode), settledLedgerRows: "1", staleDifferentKeyStatus: staleConcurrentPayment.statusCode }
    },
    dates: { createdOn: "2027-01-01", dueOn: "2027-01-02", beforeDueTransactions: stillFuture.rows[0], afterDue: afterRestart?.balanceCents, revenueAfterDate: afterRestart?.operationalRevenueCents },
    failureAndConcurrency: { failedSecondLegRolledBack: rolledBackSettlement.rows[0], concurrentWorkerSettlements: settledCounts.rows[0],
      interclubBalances: { clubA: interclubBalances.clubA?.balanceCents, clubB: interclubBalances.clubB?.balanceCents },
      interclubPostings: interclubPostings.rows[0], repeatedWorker: interclubReplay.rows[0], settlementReversalRejected: true },
    sameDayCredit: { clubAFinalCash: cascadeClubA?.balanceCents, clubAExpensePaidBeforeDueProcessingFinished: cascadeClubA?.operationalExpenseCents,
      clubBFinalCash: cascadeClubB?.balanceCents, noFalseOverdue: cascadeAgenda?.agenda.alert === null },
    alerts: { initialShortfall: initialCascadeAlert?.agenda.alert, noPaymentResponse: noPayment.json().payment,
      afterCashTransfer: persistedAlertAfterCashTransfer.rows[0],
      refreshedAfterCashTransfer: refreshedCascadeAlert.json().financeObligations.agenda.alert,
      afterFullFunding: alertAfterFullFunding?.agenda.alert,
      afterReversedFunding: alertAfterReversedFunding?.agenda.alert,
      afterFinancing: alertAfterFinancing?.agenda.alert,
      priorAndNewArrearsAfterNextDate: overdueAfterNextDate.json().financeObligations.agenda.alert },
    alertDateRollover: { before: alertBeforeDateRollover,
      after: alertAfterDateRollover.json().financeObligations.agenda.alert,
      history: rolloverAlertHistory.rows, pendingWorkAfterReconciliation: pendingRolloverWork.length,
      legacyDuplicateBeforeWorker: pendingLegacyAlertHistoryWork.length,
      legacyDuplicateAfterHistory: legacyDuplicateHistory.rows,
      pendingWorkAfterLegacyDuplicateRecovery: pendingLegacyAlertHistoryAfter.length,
      recoveryCopyUsable: rolloverAlertRecovery.usable, recoveryDiagnostics: rolloverAlertRecovery.diagnostics },
    reciprocalInterclub: { zeroBalancesRemainNonnegative: (await finance.reconcile(reciprocal, clubA))?.balanceCents === "0" && (await finance.reconcile(reciprocal, clubB))?.balanceCents === "0",
      transactions: reciprocalTransactions.rows[0]?.count, clubAAlert: (await finance.agenda(reciprocal, clubA))?.agenda.alert,
      clubBAlert: (await finance.agenda(reciprocal, clubB))?.agenda.alert },
    futureRisk: { beforeSpend: futureRiskBeforeSpend.json().financeObligations, spendAllBalances: spendAll.result.balances,
      afterSpend: futureRiskAfterSpend.json().financeObligations, futureRemainedScheduled: (await finance.agenda(futureScaleContext, clubA))?.agenda.obligations[0]?.state },
    pagination: { firstPageStatus: firstObligationPage.statusCode, secondPageStatus: secondObligationPage.statusCode,
      emptyLastPage: pastObligationPages.json().financeObligations.agenda.obligations.length === 0,
      invalidPageStatus: invalidObligationPage.statusCode, concurrentSnapshotTotal: agendaDuringWrite?.agenda.total,
      totalAfterConcurrentWrite: agendaAfterWrite?.agenda.total, snapshotHeld: agendaDuringWrite?.agenda.futurePayablesCents === "0" },
    workerIsolation: { exitCode: workerAfterFinanceFailure.code, financeErrorLogged: workerAfterFinanceFailure.output.includes("Falha transitória no processamento de obrigações"),
      initializationReady: initializedDespiteFinanceFailure?.status === "ready", rolledBackBeforeRetry: rolledBackWorkerSettlement.rows[0],
      settledExactlyOnceAfterRetry: settledAfterWorkerRetry.rows[0] },
    isolation: { otherAccountStatus: otherAccountRead.statusCode },
    recovery: { snapshotV2: v2Copy.diagnostics, v2Obligations: v2Snapshot.tables.save_finance_obligations?.length,
      snapshotV1: v1Copy.diagnostics, v1Obligations: 1, malformedAmountRejected: true }
  }, null, 2) + "\n", "utf8");
}, 120_000);

it("TASK-023 reuses scheduled and settled future installments by economic identity and rejects real conflicts",async()=>{
 const creator=createAuthApplication(new PostgresAuthStore(adminPool),nodePasswordHasher,createNodeAuthCrypto(readTestDatabaseSettings().runtimeUrl),
  {sessionTtlSeconds:3600,loginWindowSeconds:900,loginMaxFailures:8});
 const login="task023_materialized_"+randomUUID().replaceAll("-","");
 await creator.createInitialAccount(login,randomBytes(24).toString("hex"));
 const owner=(await adminPool.query<{account_id:string}>("SELECT account_id FROM account_credentials WHERE login_normalized=$1",[login])).rows[0]!.account_id;
 transientTestAccountIds.push(owner);
 const recurringUow=new PostgresUnitOfWork(runtimePool,client=>Object.assign(new PostgresTransaction(client),{finance:new PostgresFinanceStore(client)}));
 const recurring=createFinanceRecurringWorker(recurringUow,{ids:nodeIdGenerator,payloadHasher:nodePayloadHasher});
 for(const [slot,mode] of [[1,"scheduled"],[2,"settled"],[3,"conflict"],[4,"partial"]] as const){
  const created=await saves.create(owner,randomUUID(),{managerName:"TASK023 economic reuse "+mode,catalogVersion:sourceSha256,clubId:clubA,slotNumber:slot});
  const context={accountId:owner,saveId:created.save.id};await runWorker(context.saveId);
  if(mode==="scheduled"){
   const scanned=vi.spyOn(recurringUow,"execute");
   try {
    expect((await recurring.runStep({saveId:context.saveId})).claimed).toBe(false);
    expect(scanned.mock.calls.map(([,options])=>options?.readOnly)).toEqual([true]);
   } finally { scanned.mockRestore(); }
  }
  await adminPool.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
    VALUES($1,$2,'existing-future','staff','existing-staff','Current staff label',$3,'2027-01-01','2027-02-01',100,'task023.test','future')`,[owner,context.saveId,clubA]);
  const originalProjection=(await finance.overview(context,clubA))!.projections;
  const readStore=new PostgresFinanceStore(runtimePool),career=(await readStore.getCareer(context))!;
  const clubs=(await adminPool.query<{id:string}>("SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id",[sourceSha256])).rows;
  const generated=[];
  for(const club of clubs){
   const contracts=await readStore.readProjectionContracts(context,career,club.id,"2027-01-31");
   generated.push(...generateRecurringInputs(contracts,"2027-01","due",nodePayloadHasher));
  }
  let staffId="";
  const controlledGenerated=generated.filter(row=>row.clubId===clubA);
  for(const input of mode==="partial"?controlledGenerated.filter(row=>row.sourceType==="salary.staff"):controlledGenerated){
   const staff=input.sourceType==="salary.staff";
   const saved=await finance.createObligation(context,randomUUID(),BigInt((await saves.get(context))!.revision),{
    ...input,...(staff?{counterpartyName:"Original staff label",beneficiaryName:"Original staff label",amountCents:mode==="conflict"?"101":input.amountCents}:{})
   },{type:"system",id:"test:task023-economic-reuse"});
   if(staff)staffId=saved.obligation.obligationId;
  }
  expect(staffId).not.toBe("");
  if(mode!=="conflict")expect((await finance.overview(context,clubA))!.projections).toEqual(originalProjection);
  await adminPool.query("UPDATE saves SET world_date='2027-01-31' WHERE account_id=$1 AND id=$2",[owner,context.saveId]);
  await adminPool.query("UPDATE save_worlds SET world_date='2027-01-31' WHERE account_id=$1 AND save_id=$2",[owner,context.saveId]);
  // The schedule stage is now due on the actual month end. Drain it before
  // asserting the separate salary-due stage and its economic identities.
  expect((await recurring.runStep({saveId:context.saveId})).claimed).toBe(true);
  if(mode==="settled")await finance.processDue(context,randomUUID(),BigInt((await saves.get(context))!.revision));
  const snapshot=async()=>(await adminPool.query(`SELECT
   (SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2) AS revision,
   (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,
   (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
   (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events,
   (SELECT count(*)::int FROM event_outbox WHERE account_id=$1 AND save_id=$2) AS outbox,
   (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) AS receipts,
   (SELECT row_to_json(o) FROM save_finance_obligations o WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=$3) AS staff`,[owner,context.saveId,staffId])).rows[0];
  const before=await snapshot();
  const missingInputs=mode === "partial"
    ? generated.filter(row=>row.clubId!==clubA || row.sourceType==='salary.player')
    : generated.filter(row=>row.clubId!==clubA);
  const expectedPhysicalInputs=groupAiPayrollInputs(missingInputs,clubA,'2027-01',nodePayloadHasher).inputs.length;
  const step=await recurring.runStep({saveId:context.saveId});
  if(mode==="conflict"){
   expect(step.claimed).toBe(false);expect(step.blocked).toContainEqual({saveId:context.saveId,reason:"FINANCE_OBLIGATION_ORIGIN_CONFLICT"});
   expect((await adminPool.query("SELECT * FROM save_finance_recurring_progress WHERE account_id=$1 AND save_id=$2",[owner,context.saveId])).rows).toEqual([]);
  }else{
   expect(step).toMatchObject({claimed:true,obligations:expectedPhysicalInputs});
   expect((await adminPool.query("SELECT competence::text,completed,cursor_club_id FROM save_finance_recurring_progress WHERE account_id=$1 AND save_id=$2",[owner,context.saveId])).rows)
    .toEqual([{competence:"2027-01-01",completed:true,cursor_club_id:null}]);
   expect((await recurring.runStep({saveId:context.saveId})).claimed).toBe(false);
  }
  const after=await snapshot();
  if(mode!=="conflict"){
   const added=expectedPhysicalInputs;
   expect(after).toEqual({...before,revision:(BigInt(before!.revision)+1n).toString(),obligations:before!.obligations+added,
    events:before!.events+added+1,outbox:before!.outbox+added+1,receipts:before!.receipts+1});
  }else expect(after).toEqual(before);
 }
},60_000);

it("preserves initial payroll through renewal and blocks undated club changes", async () => {
  const settings = readTestDatabaseSettings();
  const creator = createAuthApplication(
    new PostgresAuthStore(adminPool), nodePasswordHasher, createNodeAuthCrypto(settings.runtimeUrl),
    { sessionTtlSeconds: 3600, loginWindowSeconds: 900, loginMaxFailures: 8 }
  );
  const login = `task022_payroll_${randomUUID().replaceAll("-", "")}`;
  await creator.createInitialAccount(login, `${randomBytes(24).toString("base64url")}A7!`);
  const payrollAccountId = (await adminPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [login.toLocaleLowerCase("en-US")]
  )).rows[0]!.account_id;
  transientTestAccountIds.push(payrollAccountId);

  await adminPool.query(
    `UPDATE catalog_clubs SET financial_data=COALESCE(financial_data,'{}'::jsonb)||$3::jsonb
      WHERE source_sha256=$1 AND id=$2`,
    [sourceSha256, clubA, JSON.stringify({
      televisao: { pagamento: "mensal", valor_anual: "120000.01" },
      patrocinios_iniciais: [{ categoria: "master", empresa: "Patrocinador QA 60", duracao_anos: 2,
        pagamento: "mensal", valor_anual: "120000.07" }]
    })]
  ).then((result) => expect(result.rowCount).toBe(1));
  const fundedFixtureClubs = await adminPool.query(
    `UPDATE catalog_world_club_base SET balance_cents=1000000000
      WHERE source_sha256=$1 AND club_id LIKE 'alignment-%'`, [sourceSha256]
  );
  expect(fundedFixtureClubs.rowCount).toBe(8);

  const testSeed = Buffer.alloc(32, 42);
  const payrollSaves = createSaveLifecycleApplication(new PostgresUnitOfWork(runtimePool), {
    ids: nodeIdGenerator,
    saveIds: nodeIdempotentSaveIdGenerator,
    payloadHasher: nodePayloadHasher,
    initializationSeeds: { next: () => Buffer.from(testSeed) }
  });
  const createPayrollSave = async (slotNumber: number, name: string): Promise<string> => {
    const created = await payrollSaves.create(payrollAccountId, `task022-${name}-${randomUUID()}`, {
      managerName: `TASK-022 ${name}`, catalogVersion: sourceSha256, clubId: clubA, slotNumber
    });
    const initialWorkerRun = await runWorkerCaptured(created.save.id);
    expect(initialWorkerRun.code).toBe(0);
    expect(recurringStepCount(initialWorkerRun.output, created.save.id)).toBe(0);
    return created.save.id;
  };
  const preparedSaveId = await createPayrollSave(1, "v2-renewal");
  const snapshotSaveId = await createPayrollSave(2, "snapshot-v1");

  const originRows = await adminPool.query<{ world_date: string }>(
    "SELECT world_date::text FROM save_worlds WHERE account_id=$1 AND save_id=$2", [payrollAccountId, preparedSaveId]
  );
  const origin = originRows.rows[0]?.world_date;
  expect(origin).toBe("2027-01-01");
  const salaryPlayers = await adminPool.query<{ occurrence_id: string; name: string }>(
    "SELECT id AS occurrence_id,name FROM catalog_players WHERE source_sha256=$1 AND club_id=$2 ORDER BY id",
    [sourceSha256, clubA]
  );
  const initialAssignments = assignChosenClubContracts(testSeed.toString("hex"), clubA,
    salaryPlayers.rows.map((player) => player.occurrence_id));
  const assignmentByPlayer = new Map(initialAssignments.map((assignment) => [assignment.occurrenceId, assignment]));
  const twoYearPlayer = salaryPlayers.rows.find((player) => assignmentByPlayer.get(player.occurrence_id)?.yearsRemaining === 2);
  const oneYearPlayer = salaryPlayers.rows.find((player) => assignmentByPlayer.get(player.occurrence_id)?.yearsRemaining === 1);
  const transferThenFree = salaryPlayers.rows.find((player) => player.occurrence_id === "player-task022-transfer-then-free");
  if (!twoYearPlayer || !oneYearPlayer || !transferThenFree) throw new Error("Fixture should contain initial, one-year, and transfer-release players.");

  const projection = (await adminPool.query<{ version: number }>(
    "SELECT world_base_version AS version FROM saves WHERE account_id=$1 AND id=$2", [payrollAccountId, snapshotSaveId]
  )).rows[0]?.version;
  if (projection === undefined) throw new Error("Prepared version missing for snapshot-v1 fixture.");
  await adminPool.query("UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2", [payrollAccountId, snapshotSaveId]);
  await adminPool.query("UPDATE save_worlds SET storage_model='snapshot_v1',world_base_version=NULL WHERE account_id=$1 AND save_id=$2", [payrollAccountId, snapshotSaveId]);
  await adminPool.query(
    `INSERT INTO save_world_clubs(account_id,save_id,club_id,source_sha256,balance_cents)
     SELECT $1,$2,c.club_id,c.source_sha256,c.balance_cents
       FROM catalog_world_club_base c WHERE c.source_sha256=$3 AND c.projection_version=$4
     ON CONFLICT(account_id,save_id,club_id) DO NOTHING`,
    [payrollAccountId, snapshotSaveId, sourceSha256, projection]
  );
  await adminPool.query(
    `INSERT INTO save_world_players(account_id,save_id,occurrence_id,source_sha256,person_id,club_id,age_years,age_basis,base_state,evolution_state)
     SELECT $1,$2,p.id,p.source_sha256,identity.person_id,p.club_id,NULL,'unknown','{}'::jsonb,'{}'::jsonb
       FROM catalog_players p JOIN identity_occurrence_assignments identity
         ON identity.source_sha256=p.source_sha256 AND identity.occurrence_id=p.id
      WHERE p.source_sha256=$3 ON CONFLICT(account_id,save_id,occurrence_id) DO NOTHING`,
    [payrollAccountId, snapshotSaveId, sourceSha256]
  );
  for (const player of salaryPlayers.rows) {
    const assignment = assignmentByPlayer.get(player.occurrence_id)!;
    await adminPool.query(
      `INSERT INTO save_world_player_contracts(account_id,save_id,occurrence_id,club_id,years_remaining,monthly_salary_cents,assignment_kind)
       VALUES($1,$2,$3,$4,$5,400000,$6)`,
      [payrollAccountId, snapshotSaveId, player.occurrence_id, clubA, assignment.yearsRemaining, assignment.assignmentKind]
    );
  }
  // A real snapshot initializes contracts for every linked athlete, not only the manager's club.
  // Preserve A's explicit assignments above and populate the remaining original rosters faithfully.
  const otherSnapshotPlayers = await adminPool.query<{ id: string; club_id: string; monthly_salary: string }>(
    `SELECT p.id,p.club_id,p.financial_data->>'salario_mensal' AS monthly_salary
       FROM catalog_players p JOIN save_world_players sp
         ON sp.source_sha256=p.source_sha256 AND sp.occurrence_id=p.id
      WHERE sp.account_id=$1 AND sp.save_id=$2 AND p.source_sha256=$3
        AND p.club_id IS NOT NULL AND p.club_id<>$4 ORDER BY p.id`,
    [payrollAccountId,snapshotSaveId,sourceSha256,clubA]
  );
  for (const player of otherSnapshotPlayers.rows) {
    await adminPool.query(
      `INSERT INTO save_world_player_contracts(account_id,save_id,occurrence_id,club_id,years_remaining,monthly_salary_cents,assignment_kind)
       VALUES($1,$2,$3,$4,$5,$6,'other-club-draw')`,
      [payrollAccountId,snapshotSaveId,player.id,player.club_id,
        drawOtherClubContractYears(testSeed.toString("hex"),player.club_id,player.id),catalogMoneyCents(player.monthly_salary)]
    );
  }

  // snapshot_v1 can encode the final free state as a null snapshot club, no active
  // contract row, dated salary terms, and a final cut. There is no application
  // transfer writer for this legacy format; this fixture exercises its stored shape.
  await adminPool.query(
    "DELETE FROM save_world_player_contracts WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3",
    [payrollAccountId, snapshotSaveId, transferThenFree.occurrence_id]
  );
  await adminPool.query(
    "UPDATE save_world_players SET club_id=NULL WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3",
    [payrollAccountId, snapshotSaveId, transferThenFree.occurrence_id]
  );
  await adminPool.query(
    `INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,
                                           monthly_salary_cents,source_type,source_id)
     VALUES($1,$2,'task022-v1-release-chain-initial','player',$3,$4,$5,'2027-01-01',$6,400000,'task022-test','v1-initial'),
           ($1,$2,'task022-v1-release-chain-origin','player',$3,$4,$5,'2028-01-01','2029-01-01',450000,'task022-test','v1-origin'),
           ($1,$2,'task022-v1-release-chain-destination','player',$3,$4,$7,'2029-01-01','2031-07-01',500000,'task022-test','v1-destination')`,
    [payrollAccountId, snapshotSaveId, transferThenFree.occurrence_id, transferThenFree.name, clubA, "2028-01-01", clubB]
  );
  await adminPool.query(
    `INSERT INTO save_finance_salary_cuts(account_id,save_id,kind,subject_id,effective_on,source_type,source_id)
     VALUES($1,$2,'player',$3,'2028-07-01','task022-test','v1-transfer'),
           ($1,$2,'player',$3,'2031-01-01','task022-test','v1-release-chain')`,
    [payrollAccountId, snapshotSaveId, transferThenFree.occurrence_id]
  );

  const initialEnd = `${Number(origin.slice(0, 4)) + 2}${origin.slice(4)}`;
  const renewalStarts = `${Number(initialEnd.slice(0, 4)) + 1}${initialEnd.slice(4)}`;
  const renewalEnd = `${Number(renewalStarts.slice(0, 4)) + 1}${renewalStarts.slice(4)}`;
  await adminPool.query(
    `INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id)
     VALUES($1,$2,$3,true,$4),($1,$2,$5,true,NULL),($1,$2,$6,true,NULL)`,
    [payrollAccountId, preparedSaveId, twoYearPlayer.occurrence_id, clubB, oneYearPlayer.occurrence_id, transferThenFree.occurrence_id]
  );
  await adminPool.query(
    `INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents)
     VALUES($1,$2,$3,'active',$4,1,500000),($1,$2,$5,'released',NULL,NULL,NULL),($1,$2,$6,'released',NULL,NULL,NULL)`,
    [payrollAccountId, preparedSaveId, twoYearPlayer.occurrence_id, clubB, oneYearPlayer.occurrence_id, transferThenFree.occurrence_id]
  );
  await adminPool.query(
    `INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,
                                           monthly_salary_cents,source_type,source_id)
     VALUES($1,$2,'task022-historical-origin','player',$3,$4,$5,$6,$7,450000,'task022-test','historical-origin'),
           ($1,$2,'task022-renewal','player',$3,$4,$8,$9,$10,500000,'task022-test','renewal'),
           ($1,$2,'task022-staff','staff','task022-coach','TASK-022 Coach',$5,'2027-01-01','2027-02-01',300000,'task022-test','staff')`,
    [payrollAccountId, preparedSaveId, twoYearPlayer.occurrence_id, twoYearPlayer.name, clubA, initialEnd, renewalStarts, clubB, renewalStarts, renewalEnd]
  );
  await adminPool.query(
    `INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,
                                           monthly_salary_cents,source_type,source_id)
     VALUES($1,$2,'task022-release-chain-origin','player',$3,$4,$5,'2028-01-01','2029-01-01',450000,'task022-test','release-chain-origin'),
           ($1,$2,'task022-release-chain-destination','player',$3,$4,$6,'2029-01-01','2031-07-01',500000,'task022-test','release-chain-destination')`,
    [payrollAccountId, preparedSaveId, transferThenFree.occurrence_id, transferThenFree.name, clubA, clubB]
  );
  await adminPool.query(
    `INSERT INTO save_finance_salary_cuts(account_id,save_id,kind,subject_id,effective_on,source_type,source_id)
     VALUES($1,$2,'player',$3,'2027-07-01','task022-test','release'),
           ($1,$2,'player',$4,'2028-07-01','task022-test','release-chain-transfer'),
           ($1,$2,'player',$4,'2031-01-01','task022-test','release-chain')`,
    [payrollAccountId, preparedSaveId, oneYearPlayer.occurrence_id, transferThenFree.occurrence_id]
  );
  await adminPool.query(
    `INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,
                                           monthly_salary_cents,source_type,source_id)
     VALUES($1,$2,'task022-half-cent-staff-cut','staff','task022-half-cent-coach','TASK-022 Half-Cent Coach',$3,
            '2027-01-01','2028-01-01',301,'task022-test','half-cent-staff-cut')`,
    [payrollAccountId, preparedSaveId, clubA]
  );
  await adminPool.query(
    `INSERT INTO save_finance_salary_cuts(account_id,save_id,kind,subject_id,effective_on,source_type,source_id)
     VALUES($1,$2,'staff','task022-half-cent-coach','2027-02-15','task022-test','half-cent-staff-cut')`,
    [payrollAccountId, preparedSaveId]
  );
  await adminPool.query(
    `INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,
                                           monthly_salary_cents,source_type,source_id)
     VALUES($1,$2,'task022-v1-half-cent-staff-cut','staff','task022-v1-half-cent-coach','TASK-022 V1 Half-Cent Coach',$3,
            '2027-01-01','2028-01-01',301,'task022-test','v1-half-cent-staff-cut')`,
    [payrollAccountId, snapshotSaveId, clubA]
  );
  await adminPool.query(
    `INSERT INTO save_finance_salary_cuts(account_id,save_id,kind,subject_id,effective_on,source_type,source_id)
     VALUES($1,$2,'staff','task022-v1-half-cent-coach','2027-02-15','task022-test','v1-half-cent-staff-cut')`,
    [payrollAccountId, snapshotSaveId]
  );
  await adminPool.query("UPDATE saves SET world_date='2031-12-31' WHERE account_id=$1 AND id=$2",
    [payrollAccountId, preparedSaveId]);
  await adminPool.query("UPDATE save_worlds SET world_date='2031-12-31' WHERE account_id=$1 AND save_id=$2",
    [payrollAccountId, preparedSaveId]);
  await adminPool.query("UPDATE saves SET world_date='2031-12-31' WHERE account_id=$1 AND id=$2",
    [payrollAccountId, snapshotSaveId]);
  await adminPool.query("UPDATE save_worlds SET world_date='2031-12-31' WHERE account_id=$1 AND save_id=$2",
    [payrollAccountId, snapshotSaveId]);
  const partialPayrollRun = await runWorkerCaptured(preparedSaveId, 10);
  expect(partialPayrollRun.code).toBe(0);
  expect(recurringStepCount(partialPayrollRun.output, preparedSaveId),partialPayrollRun.output).toBe(10);
  const partialProgress = await adminPool.query<{ stage: string; competence: string; completed: boolean }>(
    `SELECT 'schedule'::text AS stage,competence::text,completed FROM save_finance_recurring_schedule_progress
      WHERE account_id=$1 AND save_id=$2
     UNION ALL
     SELECT 'due'::text AS stage,competence::text,completed FROM save_finance_recurring_progress
      WHERE account_id=$1 AND save_id=$2 ORDER BY stage`,
    [payrollAccountId, preparedSaveId]
  );
  expect(partialProgress.rows).toEqual([
    { stage: "due", competence: "2027-05-01", completed: true },
    { stage: "schedule", competence: "2027-05-01", completed: true }
  ]);
  // A new worker process resumes the committed cursor and completes 60 monthly competencies.
  const preparedPayrollRun = await runWorkerCaptured(preparedSaveId);
  expect(preparedPayrollRun.code).toBe(0);
  expect(preparedPayrollRun.output).not.toContain("FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID");
  expect(preparedPayrollRun.output).not.toContain("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
  expect(recurringStepCount(preparedPayrollRun.output, preparedSaveId)).toBe(110);
  const snapshotPayrollRun = await runWorkerCaptured(snapshotSaveId);
  expect(snapshotPayrollRun.code).toBe(0);
  expect(snapshotPayrollRun.output).not.toContain("FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID");
  expect(snapshotPayrollRun.output).not.toContain("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
  expect(recurringStepCount(snapshotPayrollRun.output, snapshotSaveId)).toBe(120);

  const payrollRows = await adminPool.query<{
    save_id: string; club_id: string; beneficiary_id: string; count: number; amount_cents: string;
    first_due_date: string; last_due_date: string;
  }>(
    `SELECT save_id,club_id,beneficiary_id,count(*)::int AS count,sum(amount_cents)::text AS amount_cents,
            min(due_date)::text AS first_due_date,max(due_date)::text AS last_due_date
       FROM (
         SELECT save_id,club_id,beneficiary_id,amount_cents,due_date
           FROM save_finance_obligations WHERE account_id=$1 AND source_type='salary.player'
         UNION ALL
         SELECT save_id,club_id,beneficiary_id,amount_cents,due_date
           FROM save_finance_ai_payroll_details WHERE account_id=$1 AND source_type='salary.player'
       ) payroll
      WHERE save_id=ANY($2::uuid[]) AND beneficiary_id=ANY($3::text[])
      GROUP BY save_id,club_id,beneficiary_id`,
    [payrollAccountId, [preparedSaveId, snapshotSaveId], [twoYearPlayer.occurrence_id, oneYearPlayer.occurrence_id]]
  );
  const find = (saveId: string, clubId: string, subjectId: string) => payrollRows.rows.find((row) =>
    row.save_id === saveId && row.club_id === clubId && row.beneficiary_id === subjectId);
  expect(find(preparedSaveId, clubA, twoYearPlayer.occurrence_id)).toMatchObject({
    count: 36, amount_cents: "15000000", first_due_date: "2027-01-31", last_due_date: "2029-12-31"
  });
  expect(find(snapshotSaveId, clubA, twoYearPlayer.occurrence_id)).toMatchObject({
    count: 24, amount_cents: "9600000", first_due_date: "2027-01-31", last_due_date: "2028-12-31"
  });
  // The AI club has only a durable monthly total. Its former players are not
  // reconstructed from today's contracts after the fact.
  expect(find(preparedSaveId, clubB, twoYearPlayer.occurrence_id)).toBeUndefined();
  const aggregatedTwoYearPayroll = await adminPool.query<{ groups: number; aggregate_groups: number; first_due_date: string; last_due_date: string }>(
    `SELECT count(*)::int AS groups,count(*) FILTER(WHERE g.details_mode='aggregate')::int AS aggregate_groups,
            min(g.due_date)::text AS first_due_date,max(g.due_date)::text AS last_due_date
       FROM save_finance_ai_payroll_groups g
      WHERE g.account_id=$1 AND g.save_id=$2 AND g.club_id=$3 AND g.category='salario_jogadores'
        AND g.due_date BETWEEN '2030-01-01' AND '2030-12-31'`,
    [payrollAccountId, preparedSaveId, clubB]
  );
  expect(aggregatedTwoYearPayroll.rows[0]).toEqual({
    groups: 12, aggregate_groups: 12, first_due_date: "2030-01-31", last_due_date: "2030-12-31"
  });
  const payrollCounterMismatches = await adminPool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM save_finance_ai_payroll_groups g
      CROSS JOIN LATERAL (
        SELECT count(*)::bigint AS detail_count,coalesce(sum(d.amount_cents),0)::numeric AS detail_amount
          FROM save_finance_ai_payroll_details d
         WHERE d.account_id=g.account_id AND d.save_id=g.save_id
           AND d.group_obligation_id=g.group_obligation_id
      ) details
     WHERE g.account_id=$1 AND g.save_id=ANY($2::uuid[]) AND g.details_mode='individual'
       AND (g.inserted_detail_count IS DISTINCT FROM details.detail_count
         OR g.inserted_detail_amount_cents IS DISTINCT FROM details.detail_amount)`,
    [payrollAccountId, [preparedSaveId, snapshotSaveId]]
  );
  expect(payrollCounterMismatches.rows[0]?.count).toBe(0);
  const initialAndHistoricalTerms = await adminPool.query<{ count: number; amount_cents: string; first_due_date: string; last_due_date: string; distinct_dates: number }>(
    `SELECT count(*)::int AS count,sum(amount_cents)::text AS amount_cents,min(due_date)::text AS first_due_date,
            max(due_date)::text AS last_due_date,count(DISTINCT due_date)::int AS distinct_dates
       FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND club_id=$3
        AND source_type='salary.player' AND beneficiary_id=$4 AND due_date<'2030-01-01'`,
    [payrollAccountId, preparedSaveId, clubA, twoYearPlayer.occurrence_id]
  );
  expect(initialAndHistoricalTerms.rows[0]).toEqual({
    count: 36, amount_cents: "15000000", first_due_date: "2027-01-31", last_due_date: "2029-12-31", distinct_dates: 36
  });
  expect(find(preparedSaveId, clubA, oneYearPlayer.occurrence_id)).toMatchObject({
    count: 6, amount_cents: "2400000", first_due_date: "2027-01-31", last_due_date: "2027-06-30"
  });
  expect(find(snapshotSaveId, clubA, oneYearPlayer.occurrence_id)).toMatchObject({
    count: 12, amount_cents: "4800000", first_due_date: "2027-01-31", last_due_date: "2027-12-31"
  });
  const staffPayroll = await adminPool.query<{ count: number; amount_cents: string }>(
    `SELECT count(*)::int AS count,sum(amount_cents)::text AS amount_cents FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND source_type='salary.staff' AND beneficiary_id='task022-coach'`,
    [payrollAccountId, preparedSaveId, clubA]
  );
  expect(staffPayroll.rows[0]).toEqual({ count: 1, amount_cents: "300000" });

  const releaseChainPayroll = await adminPool.query<{club_id:string;count:number;amount_cents:string;first_due_date:string;last_due_date:string;distinct_dates:number}>(
    `SELECT club_id,count(*)::int AS count,sum(amount_cents)::text AS amount_cents,min(due_date)::text AS first_due_date,
            max(due_date)::text AS last_due_date,count(DISTINCT due_date)::int AS distinct_dates
       FROM (
         SELECT club_id,beneficiary_id,amount_cents,due_date FROM save_finance_obligations
          WHERE account_id=$1 AND save_id=$2 AND source_type='salary.player'
         UNION ALL
         SELECT club_id,beneficiary_id,amount_cents,due_date FROM save_finance_ai_payroll_details
          WHERE account_id=$1 AND save_id=$2 AND source_type='salary.player'
       ) payroll WHERE beneficiary_id=$3 GROUP BY club_id ORDER BY club_id`,
    [payrollAccountId, preparedSaveId, transferThenFree.occurrence_id]
  );
  expect(releaseChainPayroll.rows).toEqual([
    {club_id:clubA,count:18,amount_cents:"7500000",first_due_date:"2027-01-31",last_due_date:"2028-06-30",distinct_dates:18}
  ]);
  const groupedReleaseChainPayroll = await adminPool.query<{ groups: number; aggregate_groups: number; first_due_date: string; last_due_date: string }>(
    `SELECT count(*)::int AS groups,count(*) FILTER(WHERE g.details_mode='aggregate')::int AS aggregate_groups,
            min(g.due_date)::text AS first_due_date,max(g.due_date)::text AS last_due_date
       FROM save_finance_ai_payroll_groups g
      WHERE g.account_id=$1 AND g.save_id=$2 AND g.club_id=$3 AND g.category='salario_jogadores'
        AND g.due_date BETWEEN '2029-01-01' AND '2030-12-31'`,
    [payrollAccountId, preparedSaveId, clubB]
  );
  expect(groupedReleaseChainPayroll.rows[0]).toEqual({
    groups: 24, aggregate_groups: 24, first_due_date: "2029-01-31", last_due_date: "2030-12-31"
  });
  expect((await adminPool.query<{count:number}>(
    `SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
      AND source_type='salary.player' AND beneficiary_id=$3 AND club_id=$4 AND due_date>='2028-07-01'`,
    [payrollAccountId, preparedSaveId, transferThenFree.occurrence_id, clubA]
  )).rows[0]?.count).toBe(0);
  const snapshotReleaseChainPayroll = await adminPool.query<{club_id:string;count:number;amount_cents:string;first_due_date:string;last_due_date:string;distinct_dates:number}>(
    `SELECT club_id,count(*)::int AS count,sum(amount_cents)::text AS amount_cents,min(due_date)::text AS first_due_date,
            max(due_date)::text AS last_due_date,count(DISTINCT due_date)::int AS distinct_dates
       FROM (
         SELECT club_id,beneficiary_id,amount_cents,due_date FROM save_finance_obligations
          WHERE account_id=$1 AND save_id=$2 AND source_type='salary.player'
         UNION ALL
         SELECT club_id,beneficiary_id,amount_cents,due_date FROM save_finance_ai_payroll_details
          WHERE account_id=$1 AND save_id=$2 AND source_type='salary.player'
       ) payroll WHERE beneficiary_id=$3 GROUP BY club_id ORDER BY club_id`,
    [payrollAccountId, snapshotSaveId, transferThenFree.occurrence_id]
  );
  expect(snapshotReleaseChainPayroll.rows).toEqual([
    {club_id:clubA,count:18,amount_cents:"7500000",first_due_date:"2027-01-31",last_due_date:"2028-06-30",distinct_dates:18}
  ]);
  const groupedSnapshotReleaseChainPayroll = await adminPool.query<{ groups: number; aggregate_groups: number; first_due_date: string; last_due_date: string }>(
    `SELECT count(*)::int AS groups,count(*) FILTER(WHERE g.details_mode='aggregate')::int AS aggregate_groups,
            min(g.due_date)::text AS first_due_date,max(g.due_date)::text AS last_due_date
       FROM save_finance_ai_payroll_groups g
      WHERE g.account_id=$1 AND g.save_id=$2 AND g.club_id=$3 AND g.category='salario_jogadores'
        AND g.due_date BETWEEN '2029-01-01' AND '2030-12-31'`,
    [payrollAccountId, snapshotSaveId, clubB]
  );
  expect(groupedSnapshotReleaseChainPayroll.rows[0]).toEqual({
    groups: 24, aggregate_groups: 24, first_due_date: "2029-01-31", last_due_date: "2030-12-31"
  });
  expect((await adminPool.query<{count:number}>(
    `SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
      AND source_type='salary.player' AND beneficiary_id=$3 AND club_id=$4 AND due_date>='2028-07-01'`,
    [payrollAccountId, snapshotSaveId, transferThenFree.occurrence_id, clubA]
  )).rows[0]?.count).toBe(0);
  expect((await adminPool.query<{count:number}>(
    `SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
      AND source_type='salary.player' AND beneficiary_id=$3 AND club_id=$4 AND due_date>='2031-01-01'`,
    [payrollAccountId, preparedSaveId, transferThenFree.occurrence_id, clubB]
  )).rows[0]?.count).toBe(0);
  expect((await adminPool.query<{count:number}>(
    `SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
      AND source_type='salary.player' AND beneficiary_id=$3 AND club_id=$4 AND due_date>='2031-01-01'`,
    [payrollAccountId, snapshotSaveId, transferThenFree.occurrence_id, clubB]
  )).rows[0]?.count).toBe(0);
  const snapshotDuplicateSalaryMonths = await adminPool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM (
       SELECT source_type,beneficiary_id,club_id,due_date FROM save_finance_obligations
        WHERE account_id=$1 AND save_id=$2 AND source_type=ANY($3::text[])
        GROUP BY source_type,beneficiary_id,club_id,due_date HAVING count(*)>1
     ) duplicates`,
    [payrollAccountId, snapshotSaveId, ["salary.player", "salary.staff"]]
  );
  expect(snapshotDuplicateSalaryMonths.rows[0]?.count).toBe(0);

  const recurringProgress = await adminPool.query<{ stage: string; competence: string; cursor_club_id: string | null; completed: boolean }>(
    `SELECT 'schedule'::text AS stage,competence::text,cursor_club_id,completed FROM save_finance_recurring_schedule_progress
      WHERE account_id=$1 AND save_id=$2
     UNION ALL
     SELECT 'due'::text AS stage,competence::text,cursor_club_id,completed FROM save_finance_recurring_progress
      WHERE account_id=$1 AND save_id=$2 ORDER BY stage`,
    [payrollAccountId, preparedSaveId]
  );
  expect(recurringProgress.rows).toEqual([
    { stage: "due", competence: "2031-12-01", cursor_club_id: null, completed: true },
    { stage: "schedule", competence: "2031-12-01", cursor_club_id: null, completed: true }
  ]);
  const monthlyBatchEvents = await adminPool.query<{ stage: string; batches: number; competencies: number; outbox: number }>(
    `SELECT e.payload->>'stage' AS stage,count(*)::int AS batches,
            count(DISTINCT e.payload->>'competence')::int AS competencies,count(o.event_id)::int AS outbox
       FROM events e LEFT JOIN event_outbox o USING(account_id,save_id,event_id)
      WHERE e.account_id=$1 AND e.save_id=$2 AND e.event_type='finance.recurring-batch-recorded'
      GROUP BY e.payload->>'stage' ORDER BY stage`,
    [payrollAccountId, preparedSaveId]
  );
  expect(monthlyBatchEvents.rows).toEqual([
    { stage: "due", batches: 48, competencies: 48, outbox: 48 },
    { stage: "schedule", batches: 24, competencies: 24, outbox: 24 }
  ]);
  const snapshotWorldDate = await adminPool.query<{ save_date: string; world_date: string }>(
    `SELECT saves.world_date::text AS save_date,worlds.world_date::text AS world_date
       FROM saves JOIN save_worlds worlds ON worlds.account_id=saves.account_id AND worlds.save_id=saves.id
      WHERE saves.account_id=$1 AND saves.id=$2`, [payrollAccountId, snapshotSaveId]
  );
  expect(snapshotWorldDate.rows[0]).toEqual({ save_date: "2031-12-31", world_date: "2031-12-31" });
  const snapshotRecurringProgress = await adminPool.query<{ stage: string; competence: string; cursor_club_id: string | null; completed: boolean }>(
    `SELECT 'schedule'::text AS stage,competence::text,cursor_club_id,completed FROM save_finance_recurring_schedule_progress
      WHERE account_id=$1 AND save_id=$2
     UNION ALL
     SELECT 'due'::text AS stage,competence::text,cursor_club_id,completed FROM save_finance_recurring_progress
      WHERE account_id=$1 AND save_id=$2 ORDER BY stage`,
    [payrollAccountId, snapshotSaveId]
  );
  expect(snapshotRecurringProgress.rows).toEqual([
    { stage: "due", competence: "2031-12-01", cursor_club_id: null, completed: true },
    { stage: "schedule", competence: "2031-12-01", cursor_club_id: null, completed: true }
  ]);
  const snapshotMonthlyBatchEvents = await adminPool.query<{ stage: string; batches: number; competencies: number; outbox: number }>(
    `SELECT e.payload->>'stage' AS stage,count(*)::int AS batches,
            count(DISTINCT e.payload->>'competence')::int AS competencies,count(o.event_id)::int AS outbox
       FROM events e LEFT JOIN event_outbox o USING(account_id,save_id,event_id)
      WHERE e.account_id=$1 AND e.save_id=$2 AND e.event_type='finance.recurring-batch-recorded'
      GROUP BY e.payload->>'stage' ORDER BY stage`,
    [payrollAccountId, snapshotSaveId]
  );
  expect(snapshotMonthlyBatchEvents.rows).toEqual([
    { stage: "due", batches: 48, competencies: 48, outbox: 48 },
    { stage: "schedule", batches: 24, competencies: 24, outbox: 24 }
  ]);

  const monthlyRevenue = await adminPool.query<{
    source_type: string; count: number; amount_cents: string; first_due_date: string; last_due_date: string;
    distinct_due_dates: number; distinct_installments: number; first_installment: number; last_installment: number; settled: number;
  }>(
    `SELECT source_type,count(*)::int AS count,sum(amount_cents)::text AS amount_cents,
            min(due_date)::text AS first_due_date,max(due_date)::text AS last_due_date,
            count(DISTINCT due_date)::int AS distinct_due_dates,count(DISTINCT installment_number)::int AS distinct_installments,
            min(installment_number)::int AS first_installment,max(installment_number)::int AS last_installment,
            count(*) FILTER(WHERE state='settled')::int AS settled
       FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
        AND source_type=ANY($3::text[]) GROUP BY source_type ORDER BY source_type`,
    [payrollAccountId, preparedSaveId, ["sponsor.initial-catalog", "tv.initial-catalog"]]
  );
  expect(monthlyRevenue.rows).toEqual([
    { source_type: "sponsor.initial-catalog", count: 24, amount_cents: "24000014", first_due_date: "2027-01-31",
      last_due_date: "2028-12-31", distinct_due_dates: 24, distinct_installments: 24, first_installment: 1, last_installment: 24, settled: 24 },
    { source_type: "tv.initial-catalog", count: 12, amount_cents: "12000001", first_due_date: "2027-01-31",
      last_due_date: "2027-12-31", distinct_due_dates: 12, distinct_installments: 12, first_installment: 1, last_installment: 12, settled: 12 }
  ]);
  const snapshotMonthlyRevenue = await adminPool.query<{
    source_type: string; count: number; amount_cents: string; first_due_date: string; last_due_date: string;
    distinct_due_dates: number; distinct_installments: number; first_installment: number; last_installment: number; settled: number;
  }>(
    `SELECT source_type,count(*)::int AS count,sum(amount_cents)::text AS amount_cents,
            min(due_date)::text AS first_due_date,max(due_date)::text AS last_due_date,
            count(DISTINCT due_date)::int AS distinct_due_dates,count(DISTINCT installment_number)::int AS distinct_installments,
            min(installment_number)::int AS first_installment,max(installment_number)::int AS last_installment,
            count(*) FILTER(WHERE state='settled')::int AS settled
       FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
        AND source_type=ANY($3::text[]) GROUP BY source_type ORDER BY source_type`,
    [payrollAccountId, snapshotSaveId, ["sponsor.initial-catalog", "tv.initial-catalog"]]
  );
  expect(snapshotMonthlyRevenue.rows).toEqual(monthlyRevenue.rows);
  const duplicateInstallments = await adminPool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM (
       SELECT source_type,source_id,installment_number FROM save_finance_obligations
        WHERE account_id=$1 AND save_id=$2 AND source_type=ANY($3::text[])
        GROUP BY source_type,source_id,installment_number HAVING count(*)>1
     ) duplicates`,
    [payrollAccountId, preparedSaveId, ["sponsor.initial-catalog", "tv.initial-catalog"]]
  );
  expect(duplicateInstallments.rows[0]?.count).toBe(0);
  const snapshotDuplicateInstallments = await adminPool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM (
       SELECT source_type,source_id,installment_number FROM save_finance_obligations
        WHERE account_id=$1 AND save_id=$2 AND source_type=ANY($3::text[])
        GROUP BY source_type,source_id,installment_number HAVING count(*)>1
     ) duplicates`,
    [payrollAccountId, snapshotSaveId, ["sponsor.initial-catalog", "tv.initial-catalog"]]
  );
  expect(snapshotDuplicateInstallments.rows[0]?.count).toBe(0);
  const firstInstallments = await adminPool.query<{ source_type: string; installment_number: number; amount_cents: string }>(
    `SELECT source_type,installment_number,amount_cents::text FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 AND source_type=ANY($3::text[]) AND installment_number IN (1,8,12,13,24)
      ORDER BY source_type,installment_number`,
    [payrollAccountId, preparedSaveId, ["sponsor.initial-catalog", "tv.initial-catalog"]]
  );
  expect(firstInstallments.rows).toEqual([
    { source_type: "sponsor.initial-catalog", installment_number: 1, amount_cents: "1000001" },
    { source_type: "sponsor.initial-catalog", installment_number: 8, amount_cents: "1000000" },
    { source_type: "sponsor.initial-catalog", installment_number: 12, amount_cents: "1000000" },
    { source_type: "sponsor.initial-catalog", installment_number: 13, amount_cents: "1000001" },
    { source_type: "sponsor.initial-catalog", installment_number: 24, amount_cents: "1000000" },
    { source_type: "tv.initial-catalog", installment_number: 1, amount_cents: "1000001" },
    { source_type: "tv.initial-catalog", installment_number: 8, amount_cents: "1000000" },
    { source_type: "tv.initial-catalog", installment_number: 12, amount_cents: "1000000" }
  ]);
  const snapshotFirstInstallments = await adminPool.query<{ source_type: string; installment_number: number; amount_cents: string }>(
    `SELECT source_type,installment_number,amount_cents::text FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 AND source_type=ANY($3::text[]) AND installment_number IN (1,8,12,13,24)
      ORDER BY source_type,installment_number`,
    [payrollAccountId, snapshotSaveId, ["sponsor.initial-catalog", "tv.initial-catalog"]]
  );
  expect(snapshotFirstInstallments.rows).toEqual(firstInstallments.rows);
  const halfCentStaff = await adminPool.query<{ count: number; amount_cents: string; first_due_date: string; last_due_date: string; settled: number }>(
    `SELECT count(*)::int AS count,sum(amount_cents)::text AS amount_cents,min(due_date)::text AS first_due_date,
            max(due_date)::text AS last_due_date,count(*) FILTER(WHERE state='settled')::int AS settled
       FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='salary.staff'
        AND beneficiary_id='task022-half-cent-coach'`, [payrollAccountId, preparedSaveId]
  );
  expect(halfCentStaff.rows[0]).toEqual({
    count: 2, amount_cents: "452", first_due_date: "2027-01-31", last_due_date: "2027-02-28", settled: 2
  });
  const halfCentAmounts = await adminPool.query<{ due_date: string; amount_cents: string }>(
    `SELECT due_date::text,amount_cents::text FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 AND source_type='salary.staff' AND beneficiary_id='task022-half-cent-coach'
      ORDER BY due_date`, [payrollAccountId, preparedSaveId]
  );
  expect(halfCentAmounts.rows).toEqual([
    { due_date: "2027-01-31", amount_cents: "301" },
    { due_date: "2027-02-28", amount_cents: "151" }
  ]);
  const snapshotHalfCentStaff = await adminPool.query<{ count: number; amount_cents: string; first_due_date: string; last_due_date: string; settled: number }>(
    `SELECT count(*)::int AS count,sum(amount_cents)::text AS amount_cents,min(due_date)::text AS first_due_date,
            max(due_date)::text AS last_due_date,count(*) FILTER(WHERE state='settled')::int AS settled
       FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='salary.staff'
        AND beneficiary_id='task022-v1-half-cent-coach'`, [payrollAccountId, snapshotSaveId]
  );
  expect(snapshotHalfCentStaff.rows[0]).toEqual({
    count: 2, amount_cents: "452", first_due_date: "2027-01-31", last_due_date: "2027-02-28", settled: 2
  });
  const snapshotHalfCentAmounts = await adminPool.query<{ due_date: string; amount_cents: string }>(
    `SELECT due_date::text,amount_cents::text FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 AND source_type='salary.staff' AND beneficiary_id='task022-v1-half-cent-coach'
      ORDER BY due_date`, [payrollAccountId, snapshotSaveId]
  );
  expect(snapshotHalfCentAmounts.rows).toEqual(halfCentAmounts.rows);
  const settledCash = await adminPool.query<{ obligations: number; settled: number; overdue: number; receivables: string; payables: string; settlement_transactions: number }>(
    `SELECT count(*)::int AS obligations,count(*) FILTER(WHERE state='settled')::int AS settled,
            count(*) FILTER(WHERE state='overdue')::int AS overdue,
            COALESCE(sum(amount_cents) FILTER(WHERE direction='receivable'),'0')::text AS receivables,
            COALESCE(sum(amount_cents) FILTER(WHERE direction='payable'),'0')::text AS payables,
            count(DISTINCT settlement_transaction_id)::int AS settlement_transactions
       FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND club_id=$3`,
    [payrollAccountId, preparedSaveId, clubA]
  );
  expect(settledCash.rows[0]?.overdue).toBe(0);
  expect(settledCash.rows[0]?.settled).toBe(settledCash.rows[0]?.obligations);
  expect(settledCash.rows[0]?.settlement_transactions).toBe(settledCash.rows[0]?.obligations);
  const reconciledCash = await finance.reconcile({ accountId: payrollAccountId, saveId: preparedSaveId }, clubA);
  expect(reconciledCash?.openingBalanceCents).toBe("1000000000");
  expect(reconciledCash?.netCashMovementsCents).toBe("10799563");
  expect(reconciledCash?.balanceCents).toBe("1010799563");
  expect(BigInt(reconciledCash!.openingBalanceCents) + BigInt(reconciledCash!.netCashMovementsCents)).toBe(BigInt(reconciledCash!.balanceCents));
  expect(BigInt(reconciledCash!.netCashMovementsCents)).toBe(
    BigInt(settledCash.rows[0]!.receivables) - BigInt(settledCash.rows[0]!.payables)
  );
  const snapshotSettledCash = await adminPool.query<{ obligations: number; settled: number; overdue: number; receivables: string; payables: string; settlement_transactions: number }>(
    `SELECT count(*)::int AS obligations,count(*) FILTER(WHERE state='settled')::int AS settled,
            count(*) FILTER(WHERE state='overdue')::int AS overdue,
            COALESCE(sum(amount_cents) FILTER(WHERE direction='receivable'),'0')::text AS receivables,
            COALESCE(sum(amount_cents) FILTER(WHERE direction='payable'),'0')::text AS payables,
            count(DISTINCT settlement_transaction_id)::int AS settlement_transactions
       FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND club_id=$3`,
    [payrollAccountId, snapshotSaveId, clubA]
  );
  expect(snapshotSettledCash.rows[0]?.overdue).toBe(0);
  expect(snapshotSettledCash.rows[0]?.settled).toBe(snapshotSettledCash.rows[0]?.obligations);
  expect(snapshotSettledCash.rows[0]?.settlement_transactions).toBe(snapshotSettledCash.rows[0]?.obligations);
  const snapshotReconciledCash = await finance.reconcile({ accountId: payrollAccountId, saveId: snapshotSaveId }, clubA);
  expect(snapshotReconciledCash?.openingBalanceCents).toBe("1000000000");
  expect(snapshotReconciledCash?.netCashMovementsCents).toBe("14099563");
  expect(snapshotReconciledCash?.balanceCents).toBe("1014099563");
  expect(BigInt(snapshotReconciledCash!.openingBalanceCents) + BigInt(snapshotReconciledCash!.netCashMovementsCents)).toBe(BigInt(snapshotReconciledCash!.balanceCents));
  expect(BigInt(snapshotReconciledCash!.netCashMovementsCents)).toBe(
    BigInt(snapshotSettledCash.rows[0]!.receivables) - BigInt(snapshotSettledCash.rows[0]!.payables)
  );
  const beforeIdleRetry = await adminPool.query<{ obligations: string; transactions: string; batches: string }>(
    `SELECT (SELECT count(*)::text FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) obligations,
            (SELECT count(*)::text FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions,
            (SELECT count(*)::text FROM events WHERE account_id=$1 AND save_id=$2 AND event_type='finance.recurring-batch-recorded') batches`,
    [payrollAccountId, preparedSaveId]
  );
  await runWorker(preparedSaveId);
  const afterIdleRetry = await adminPool.query<{ obligations: string; transactions: string; batches: string }>(
    `SELECT (SELECT count(*)::text FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) obligations,
            (SELECT count(*)::text FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions,
            (SELECT count(*)::text FROM events WHERE account_id=$1 AND save_id=$2 AND event_type='finance.recurring-batch-recorded') batches`,
    [payrollAccountId, preparedSaveId]
  );
  expect(afterIdleRetry.rows).toEqual(beforeIdleRetry.rows);
  const snapshotBeforeIdleRetry = await adminPool.query<{ obligations: string; transactions: string; batches: string }>(
    `SELECT (SELECT count(*)::text FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) obligations,
            (SELECT count(*)::text FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions,
            (SELECT count(*)::text FROM events WHERE account_id=$1 AND save_id=$2 AND event_type='finance.recurring-batch-recorded') batches`,
    [payrollAccountId, snapshotSaveId]
  );
  const snapshotIdleRetry = await runWorkerCaptured(snapshotSaveId);
  expect(snapshotIdleRetry.code).toBe(0);
  const snapshotAfterIdleRetry = await adminPool.query<{ obligations: string; transactions: string; batches: string }>(
    `SELECT (SELECT count(*)::text FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) obligations,
            (SELECT count(*)::text FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions,
            (SELECT count(*)::text FROM events WHERE account_id=$1 AND save_id=$2 AND event_type='finance.recurring-batch-recorded') batches`,
    [payrollAccountId, snapshotSaveId]
  );
  expect(snapshotAfterIdleRetry.rows).toEqual(snapshotBeforeIdleRetry.rows);
  console.info("TASK022_60_MONTH_PROOF", JSON.stringify({
    model: "catalog_base_v2",
    worldDate: { start: "2027-01-01", end: "2031-12-31" },
    progress: { partial: partialProgress.rows, final: recurringProgress.rows, batches: monthlyBatchEvents.rows },
    revenues: monthlyRevenue.rows,
    halfCentStaff: halfCentAmounts.rows,
    salary: { initialAndHistorical: initialAndHistoricalTerms.rows[0], releaseChain: releaseChainPayroll.rows,
      snapshotReleaseChain: snapshotReleaseChainPayroll.rows },
    cash: { openingCents: reconciledCash!.openingBalanceCents, netMovementCents: reconciledCash!.netCashMovementsCents,
      finalCents: reconciledCash!.balanceCents, settled: settledCash.rows[0] },
    idempotentIdleRetry: { before: beforeIdleRetry.rows[0], after: afterIdleRetry.rows[0] }
  }));
  console.info("TASK022_SNAPSHOT_V1_60_MONTH_PROOF", JSON.stringify({
    model: "snapshot_v1",
    worldDate: snapshotWorldDate.rows[0],
    progress: { final: snapshotRecurringProgress.rows, batches: snapshotMonthlyBatchEvents.rows },
    revenues: snapshotMonthlyRevenue.rows,
    halfCentStaff: { installments: snapshotHalfCentAmounts.rows, settled: snapshotHalfCentStaff.rows[0] },
    salary: { releaseChain: snapshotReleaseChainPayroll.rows },
    cash: { openingCents: snapshotReconciledCash!.openingBalanceCents, netMovementCents: snapshotReconciledCash!.netCashMovementsCents,
      finalCents: snapshotReconciledCash!.balanceCents, settled: snapshotSettledCash.rows[0] },
    idempotentIdleRetry: { before: snapshotBeforeIdleRetry.rows[0], after: snapshotAfterIdleRetry.rows[0] }
  }));

  const malformedSaveId = await createPayrollSave(3, "club-change-without-contract");
  const malformedPlayer = salaryPlayers.rows[0]!;
  await adminPool.query(
    `INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id)
     VALUES($1,$2,$3,true,NULL)`,
    [payrollAccountId, malformedSaveId, malformedPlayer.occurrence_id]
  );
  await adminPool.query("UPDATE saves SET world_date='2027-01-31' WHERE account_id=$1 AND id=$2", [payrollAccountId, malformedSaveId]);
  await adminPool.query("UPDATE save_worlds SET world_date='2027-01-31' WHERE account_id=$1 AND save_id=$2", [payrollAccountId, malformedSaveId]);
  const releasedWithoutContract = await runWorkerCaptured(malformedSaveId);
  expect(releasedWithoutContract.output).toContain("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
  await adminPool.query(
    "UPDATE save_world_player_overrides SET club_id=$4 WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3",
    [payrollAccountId, malformedSaveId, malformedPlayer.occurrence_id, clubB]
  );
  const transferredWithoutContract = await runWorkerCaptured(malformedSaveId);
  expect(transferredWithoutContract.output).toContain("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
  expect((await adminPool.query(
    "SELECT count(*)::int AS count FROM save_finance_recurring_progress WHERE account_id=$1 AND save_id=$2",
    [payrollAccountId, malformedSaveId]
  )).rows[0]?.count).toBe(0);
  expect((await adminPool.query(
    "SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='salary.player'",
    [payrollAccountId, malformedSaveId]
  )).rows[0]?.count).toBe(0);

  await adminPool.query(
    `INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents)
     VALUES($1,$2,$3,'active',$4,1,500000)`,
    [payrollAccountId, malformedSaveId, malformedPlayer.occurrence_id, clubB]
  );
  await adminPool.query(
    `INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,
                                           monthly_salary_cents,source_type,source_id)
     VALUES($1,$2,'task022-valid-transfer','player',$3,$4,$5,'2027-01-15','2028-01-15',500000,'task022-test','valid-transfer')`,
    [payrollAccountId, malformedSaveId, malformedPlayer.occurrence_id, malformedPlayer.name, clubB]
  );
  const recoveredTransfer = await runWorkerCaptured(malformedSaveId);
  expect(recoveredTransfer.output).not.toContain("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
  const repairedPayroll = await adminPool.query<{ club_id: string; amount_cents: string }>(
    `SELECT club_id,sum(amount_cents)::text AS amount_cents FROM (
       SELECT club_id,amount_cents,beneficiary_id FROM save_finance_obligations
        WHERE account_id=$1 AND save_id=$2 AND source_type='salary.player'
       UNION ALL
       SELECT club_id,amount_cents,beneficiary_id FROM save_finance_ai_payroll_details
        WHERE account_id=$1 AND save_id=$2 AND source_type='salary.player'
     ) payroll WHERE beneficiary_id=$3 GROUP BY club_id ORDER BY club_id`,
    [payrollAccountId, malformedSaveId, malformedPlayer.occurrence_id]
  );
  expect(repairedPayroll.rows).toEqual([
    { club_id: clubA, amount_cents: "180645" }
  ]);
  expect((await adminPool.query<{ count: number; aggregate_count: number }>(
    `SELECT count(*)::int AS count,count(*) FILTER(WHERE details_mode='aggregate')::int AS aggregate_count
       FROM save_finance_ai_payroll_groups
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND category='salario_jogadores' AND due_date='2027-01-31'`,
    [payrollAccountId, malformedSaveId, clubB]
  )).rows[0]).toEqual({ count: 1, aggregate_count: 1 });

  const insertDueSchedule = async (saveId: string) => adminPool.query(
    `INSERT INTO save_finance_recurring_schedule_progress(account_id,save_id,competence,cursor_club_id,completed)
     VALUES($1,$2,'2027-01-01',NULL,true)
     ON CONFLICT(account_id,save_id) DO UPDATE SET competence=EXCLUDED.competence,cursor_club_id=NULL,completed=true`,
    [payrollAccountId, saveId]
  );
  const orphanSaveId = await createPayrollSave(4, "orphan-player-term");
  await adminPool.query("UPDATE saves SET world_date='2027-01-31' WHERE account_id=$1 AND id=$2", [payrollAccountId, orphanSaveId]);
  await adminPool.query("UPDATE save_worlds SET world_date='2027-01-31' WHERE account_id=$1 AND save_id=$2", [payrollAccountId, orphanSaveId]);
  await insertDueSchedule(orphanSaveId);
  await adminPool.query(
    `INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,
                                           monthly_salary_cents,source_type,source_id)
     VALUES($1,$2,'task022-orphan-player-term','player','task022-orphan-player','Missing occurrence',$3,'2027-01-01','2027-02-01',100000,'task022-test','orphan')`,
    [payrollAccountId, orphanSaveId, clubA]
  );
  const orphanRun = await runWorkerCaptured(orphanSaveId);
  expect(orphanRun.output).toContain("FINANCE_RECURRING_PLAYER_TERM_OCCURRENCE_INVALID");
  expect((await adminPool.query("SELECT count(*)::int AS count FROM save_finance_recurring_progress WHERE account_id=$1 AND save_id=$2",
    [payrollAccountId, orphanSaveId])).rows[0]?.count).toBe(0);
  expect((await adminPool.query("SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='salary.player'",
    [payrollAccountId, orphanSaveId])).rows[0]?.count).toBe(0);

  const freeSaveId = await createPayrollSave(5, "free-player-without-club-binding");
  await adminPool.query("UPDATE saves SET world_date='2027-01-31' WHERE account_id=$1 AND id=$2", [payrollAccountId, freeSaveId]);
  await adminPool.query("UPDATE save_worlds SET world_date='2027-01-31' WHERE account_id=$1 AND save_id=$2", [payrollAccountId, freeSaveId]);
  await insertDueSchedule(freeSaveId);
  await adminPool.query(
    `INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,
                                           monthly_salary_cents,source_type,source_id)
     VALUES($1,$2,'task022-free-player-term','player','player-task022-originally-free','TASK-022 Free Agent',$3,'2027-01-01','2027-02-01',100000,'task022-test','free-without-binding')`,
    [payrollAccountId, freeSaveId, clubB]
  );
  const freeRun = await runWorkerCaptured(freeSaveId);
  expect(freeRun.output).toContain("FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID:player-task022-originally-free");
  expect((await adminPool.query("SELECT count(*)::int AS count FROM save_finance_recurring_progress WHERE account_id=$1 AND save_id=$2",
    [payrollAccountId, freeSaveId])).rows[0]?.count).toBe(0);
  expect((await adminPool.query("SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='salary.player'",
    [payrollAccountId, freeSaveId])).rows[0]?.count).toBe(0);
}, 120_000);

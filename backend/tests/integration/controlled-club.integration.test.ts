import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { createBackendComposition } from "../../src/shared/composition.js";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { PostgresSaveRecovery } from "../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import { diagnoseSnapshot, loadSaveSnapshot, upgradeRecoveryCopy, type SnapshotRow } from "../../src/modules/save-context/domain/recovery-snapshot.js";
import { PostgresDailyFinanceProcessor } from "../../src/modules/finance/infrastructure/postgres/postgres-daily-finance-processor.js";
import { PostgresDailyFinanceLoader } from "../../src/modules/finance/infrastructure/postgres/postgres-daily-finance-loader.js";
import { PostgresFinanceStore } from "../../src/modules/finance/infrastructure/postgres/postgres-finance-store.js";
import { PostgresAiPayrollPreparer } from "../../src/modules/finance/infrastructure/postgres/postgres-ai-payroll-preparer.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { PostgresTransaction } from "../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js";
import { PostgresWorldTimeStore } from "../../src/modules/world-time/infrastructure/postgres/postgres-world-time-store.js";
import { nodeIdGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";

const fixturePath = resolve("backend/tests/fixtures/catalog/catalog-small-v1.json");
let source: string;
const settings = readTestDatabaseSettings();
const migratorUrl = new URL(settings.migratorUrl);
const expectedQaPort = Number(process.env.WORLD_TIME_EXPECTED_PORT ?? (migratorUrl.port || "5432"));
const expectedQaCluster = process.env.WORLD_TIME_EXPECTED_CLUSTER;
if (migratorUrl.hostname !== "127.0.0.1" || Number(migratorUrl.port || "5432") !== expectedQaPort ||
    migratorUrl.pathname !== "/gestor_futebol_test" || migratorUrl.username !== "futebas_migrator") {
  throw new Error("Controlled club integration test requires the configured local test database identity");
}
const admin = createPostgresPool(settings.migratorUrl, 1);
const composition = createBackendComposition("test");
const ownedAccounts: string[] = [];

beforeAll(async () => {
  await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
  const document = JSON.parse((await readFile(fixturePath)).toString("utf8")) as {
    _fixture: Record<string, unknown>;
  };
  document._fixture = { ...document._fixture, variant: `controlled-club-${randomUUID()}` };
  const bytes = Buffer.from(JSON.stringify(document));
  source = createHash("sha256").update(bytes).digest("hex");
  const validated = validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(admin, admin, false)).execute({
    sourceSha256: source,
    sourceFile: "integration-test/controlled-club.json",
    sourceBytes: bytes.byteLength,
    format: validated.document.formato
  }, validated.document, false);
  await new PostgresIdentityReconciliationStore(admin).initializeAssignments(source);
  await new PostgresWorldBasePreparation(admin).prepare(source);
}, 180_000);

afterAll(async () => {
  try {
    for (const accountId of ownedAccounts) {
      await admin.query("DELETE FROM save_recovery_copies WHERE source_account_id=$1 AND destination LIKE 'qa-control-%'",[accountId]);
      await admin.query("DELETE FROM save_world_player_contracts WHERE account_id=$1",[accountId]);
      await admin.query("DELETE FROM save_world_players WHERE account_id=$1",[accountId]);
      await admin.query("DELETE FROM accounts WHERE id=$1", [accountId]);
    }
    if (source) {
      for (const table of ["catalog_world_match_templates", "catalog_world_edition_templates",
        "catalog_world_calendar_templates", "catalog_world_club_base", "catalog_world_player_base"])
        await admin.query(`DELETE FROM ${table} WHERE source_sha256=$1`, [source]);
      await admin.query("DELETE FROM catalog_world_base_versions WHERE source_sha256=$1", [source]);
      await admin.query("DELETE FROM identity_occurrence_assignments WHERE source_sha256=$1", [source]);
      for (const table of ["catalog_player_positions", "catalog_players", "catalog_clubs", "catalog_divisions",
        "catalog_countries", "catalog_stadiums", "catalog_coaches", "catalog_alignment_editions",
        "catalog_root_data"])
        await admin.query(`DELETE FROM ${table} WHERE source_sha256=$1`, [source]);
      await admin.query("DELETE FROM catalog_import_versions WHERE source_sha256=$1 AND is_active=false", [source]);
    }
  } finally {
    await Promise.all([composition.close(), admin.end()]);
  }
},600000);

async function fixture(model: 1 | 2) {
  const identity = await admin.query<{ cluster: string; port: number; db: string; owner: string; marker: string }>(
    `SELECT (SELECT system_identifier::text FROM pg_control_system()) cluster,inet_server_port() port,
      current_database() db,pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
      FROM pg_database WHERE datname=current_database()`);
  expect(identity.rows[0]).toMatchObject({ port: expectedQaPort,
    db: "gestor_futebol_test", owner: "futebas_migrator", marker: "futebas:task-004:test" });
  if (expectedQaCluster !== undefined) expect(identity.rows[0]?.cluster).toBe(expectedQaCluster);
  const clubs = await admin.query<{ id: string }>(
    "SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id LIMIT 2", [source]);
  const [a,b] = clubs.rows.map(row => row.id);
  if (!a || !b) throw new Error("Official QA catalog lacks two clubs");
  const base = model === 2 ? await admin.query<{ projection_version: number; rules_version: number }>(
    "SELECT projection_version,rules_version FROM catalog_world_base_versions WHERE source_sha256=$1 ORDER BY projection_version DESC LIMIT 1", [source]) : null;
  const version = base?.rows[0]?.projection_version ?? 0;
  if (model === 2 && !version) throw new Error("Official QA prepared base missing");
  const accountId = randomUUID();
  const saveId = randomUUID();
  ownedAccounts.push(accountId);
  const seed = randomBytes(32);
  await admin.query("INSERT INTO accounts(id) VALUES($1)", [accountId]);
  await admin.query(`INSERT INTO saves(id,account_id,name,manager_name,catalog_version_sha256,club_id,
    lifecycle_state,world_date,initialization_completed_at,last_persisted_at,random_seed,world_model,
    world_base_version,rules_version)
    VALUES($1,$2,'QA controlled club','QA Manager',$3,$4,'ready','2026-01-31',clock_timestamp(),
      clock_timestamp(),$5,$6,$7,$8)`,
    [saveId,accountId,source,a,seed,model,version,base?.rows[0]?.rules_version ?? 1]);
  await admin.query(`INSERT INTO save_worlds(account_id,save_id,source_sha256,selected_club_id,world_date,
    world_date_precision,random_seed,status,initialized_at,storage_model,world_base_version,rules_version)
    VALUES($1,$2,$3,$4,'2026-01-31','exact',$5,'ready',clock_timestamp(),$6,$7,$8)`,
    [accountId,saveId,source,a,seed,model === 1 ? "snapshot_v1" : "catalog_base_v2",
      model === 1 ? null : version,base?.rows[0]?.rules_version ?? 1]);
  if (model === 1) await admin.query(`INSERT INTO save_world_clubs
    (account_id,save_id,club_id,source_sha256,balance_cents)
    VALUES($1,$2,$3,$5,0),($1,$2,$4,$5,0)`,[accountId,saveId,a,b,source]);
  else await admin.query(`INSERT INTO save_world_division_states
    (account_id,save_id,division_id,source_sha256,competition_season,calendar_type,
     season_start_date,world_date,temporal_state)
    SELECT $1,$2,id,$3,'2026','unknown',NULL,'2026-01-31','unconfigured'
    FROM catalog_divisions WHERE source_sha256=$3`,[accountId,saveId,source]);
  return { accountId, saveId, a, b, context: {accountId, saveId} };
}

test('outbox batch validation rejects missing and cross-save events and cascades direct deletion', async () => {
  const first = await fixture(2);
  const second = await fixture(2);
  const commandId = randomUUID();
  const eventId = randomUUID();
  await admin.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
      command_type,schema_version,expected_revision,payload_hash)
    VALUES($1,$2,$3,$4,'qa.outbox',1,0,$5)`,
  [commandId,first.accountId,first.saveId,randomUUID(),'0'.repeat(64)]);
  await admin.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
      aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
    VALUES($1,$2,$3,$4,$4,1,0,'qa.outbox',1,'2026-01-31','{}'::jsonb)`,
  [eventId,first.accountId,first.saveId,commandId]);
  await expect(admin.query(`INSERT INTO event_outbox(event_id,account_id,save_id)
    VALUES($1,$2,$3)`, [randomUUID(),first.accountId,first.saveId]))
    .rejects.toMatchObject({code:'23503'});
  await expect(admin.query(`INSERT INTO event_outbox(event_id,account_id,save_id)
    VALUES($1,$2,$3)`, [eventId,second.accountId,second.saveId]))
    .rejects.toMatchObject({code:'23503'});
  await admin.query(`INSERT INTO event_outbox(event_id,account_id,save_id)
    VALUES($1,$2,$3)`, [eventId,first.accountId,first.saveId]);
  await expect(admin.query(`UPDATE events SET event_id=$4
    WHERE event_id=$1 AND account_id=$2 AND save_id=$3`,
    [eventId,first.accountId,first.saveId,randomUUID()])).rejects.toMatchObject({code:'23514'});
  await expect(admin.query(`UPDATE event_outbox SET event_id=$4
    WHERE event_id=$1 AND account_id=$2 AND save_id=$3`,
    [eventId,first.accountId,first.saveId,randomUUID()])).rejects.toMatchObject({code:'55000'});
  await admin.query(`DELETE FROM events WHERE event_id=$1 AND account_id=$2 AND save_id=$3`,
    [eventId,first.accountId,first.saveId]);
  const outbox = await admin.query<{count:number}>(`SELECT count(*)::int count FROM event_outbox
    WHERE event_id=$1`,[eventId]);
  expect(outbox.rows[0]?.count).toBe(0);
});

test('outbox insert locks its event until commit before a concurrent delete', async () => {
  const save = await fixture(2);
  const commandId = randomUUID();
  const eventId = randomUUID();
  await admin.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
      command_type,schema_version,expected_revision,payload_hash)
    VALUES($1,$2,$3,$4,'qa.outbox',1,0,$5)`,
  [commandId,save.accountId,save.saveId,randomUUID(),'0'.repeat(64)]);
  await admin.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
      aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
    VALUES($1,$2,$3,$4,$4,1,0,'qa.outbox',1,'2026-01-31','{}'::jsonb)`,
  [eventId,save.accountId,save.saveId,commandId]);
  const pool = createPostgresPool(settings.migratorUrl, 2);
  const writer = await pool.connect();
  const deleter = await pool.connect();
  try {
    await writer.query('BEGIN');
    await deleter.query('BEGIN');
    await writer.query('INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)',
      [eventId,save.accountId,save.saveId]);
    await deleter.query("SET LOCAL lock_timeout = '200ms'");
    await expect(deleter.query('DELETE FROM events WHERE event_id=$1 AND account_id=$2 AND save_id=$3',
      [eventId,save.accountId,save.saveId])).rejects.toMatchObject({ code: '55P03' });
    await deleter.query('ROLLBACK');
    await writer.query('COMMIT');
    await admin.query('DELETE FROM events WHERE event_id=$1 AND account_id=$2 AND save_id=$3',
      [eventId,save.accountId,save.saveId]);
    const outbox = await admin.query<{ count: number }>(
      'SELECT count(*)::int count FROM event_outbox WHERE event_id=$1', [eventId]);
    expect(outbox.rows[0]?.count).toBe(0);
  } finally {
    await Promise.allSettled([writer.query('ROLLBACK'),deleter.query('ROLLBACK')]);
    writer.release();
    deleter.release();
    await pool.end();
  }
});

test('AI compact salary stays overdue without cash and settles once after funding',async()=>{
  const {accountId,saveId,b,context}=await fixture(2);
  const originCommand=randomUUID();
  await admin.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
    command_type,schema_version,expected_revision,payload_hash,result)
    VALUES($1,$2,$3,$4,'save.create',1,0,$5,$6::jsonb)`, [originCommand,accountId,saveId,
      randomUUID(),'0'.repeat(64),JSON.stringify({id:saveId,worldDate:'2026-01-01'})]);
  const commandId=randomUUID(),eventId=randomUUID();
  await admin.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
    command_type,schema_version,expected_revision,payload_hash)
    VALUES($1,$2,$3,$4,'qa.ai-posting',1,0,$5)`, [commandId,accountId,saveId,
      randomUUID(),'0'.repeat(64)]);
  await admin.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
    aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
    VALUES($1,$2,$3,$4,$4,1,0,'finance.ai-monthly-posted',1,'2026-01-31',
      '{"clubCount":1,"revenueCents":"0","salaryCents":"10000","paidSalaryCents":"0"}'::jsonb)`,
  [eventId,accountId,saveId,commandId]);
  await admin.query('INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)',
    [eventId,accountId,saveId]);
  await admin.query(`INSERT INTO save_finance_openings(account_id,save_id,source_sha256,club_id,
    opening_balance_cents,opening_source,source_reference)
    VALUES($1,$2,$3,$4,0,'catalog_base_v2','{}'::jsonb)`,[accountId,saveId,source,b]);
  await admin.query(`INSERT INTO save_finance_ai_daily_postings(account_id,save_id,source_sha256,
    club_id,competence,due_date,posted_game_date,event_id,player_salary_cents,player_salary_count,player_paid_override_cents)
    VALUES($1,$2,$3,$4,'2026-01-01','2026-01-31','2026-01-31',$5,10000,1,0)`,
  [accountId,saveId,source,b,eventId]);
  await admin.query(`INSERT INTO save_finance_recurring_schedule_progress(account_id,save_id,competence,completed)
    VALUES($1,$2,'2026-01-01',true)`,[accountId,saveId]);
  await admin.query(`INSERT INTO save_finance_recurring_progress(account_id,save_id,competence,completed)
    VALUES($1,$2,'2026-01-01',true)`,[accountId,saveId]);
  await admin.query('UPDATE saves SET revision=1 WHERE account_id=$1 AND id=$2',[accountId,saveId]);
  const runtime=createPostgresPool(readTestDatabaseSettings().runtimeUrl,2);
  try {
    await expect(runtime.query(`INSERT INTO save_finance_ai_daily_postings(journal_version)
      VALUES(0)`)).rejects.toMatchObject({code:'42501'});
    await expect(runtime.query(`INSERT INTO save_finance_ai_late_settlements(journal_version)
      VALUES(0)`)).rejects.toMatchObject({code:'42501'});
    await expect(runtime.query(`INSERT INTO save_finance_ai_daily_postings(journal_version)
      VALUES(1)`)).rejects.toMatchObject({code:'42501'});
    await expect(runtime.query(`INSERT INTO save_finance_ai_late_settlements(journal_version)
      VALUES(1)`)).rejects.toMatchObject({code:'42501'});
    await expect(runtime.query('INSERT INTO save_finance_ai_journal_entries DEFAULT VALUES'))
      .rejects.toMatchObject({code:'42501'});
    const uow=new PostgresUnitOfWork(runtime,client=>Object.assign(new PostgresTransaction(client),{
      finance:new PostgresFinanceStore(client)}),32);
    const processDay=(date:string)=>uow.execute(async tx=>{
      await tx.saves.lockAndFind(context);
      return new PostgresDailyFinanceProcessor(nodeIdGenerator,nodePayloadHasher)
        .process(tx,context,date,null);
    });
    await processDay('2026-02-01');
    const before=await admin.query<{late:number;state:string}>(`SELECT
      (SELECT count(*)::int FROM save_finance_ai_late_settlements WHERE account_id=$1 AND save_id=$2) late,
      (SELECT state FROM save_finance_obligation_alerts WHERE account_id=$1 AND save_id=$2
        AND club_id=$3 ORDER BY game_date DESC LIMIT 1) state`,[accountId,saveId,b]);
    expect(before.rows[0]).toEqual({late:0,state:'open'});
    const revisionBeforeRepeat=(await new PostgresFinanceStore(runtime).getCareer(context))!.revision;
    expect((await processDay('2026-02-01')).changed).toBe(false);
    expect((await new PostgresFinanceStore(runtime).getCareer(context))!.revision).toBe(revisionBeforeRepeat);
    expect(await new PostgresWorldTimeStore(runtime).hasCurrentDayDueWork(context,'2026-02-01')).toBe(false);
    expect(await new PostgresWorldTimeStore(runtime).hasCurrentDayFinanceWork(context,'2026-02-01')).toBe(true);
    await processDay('2026-02-02');
    expect((await processDay('2026-02-02')).changed).toBe(false);
    expect(await new PostgresWorldTimeStore(runtime).hasCurrentDayDueWork(context,'2026-02-02')).toBe(false);
    const revision=(await new PostgresFinanceStore(runtime).getCareer(context))!.revision;
    await composition.financeApplication.recordInfrastructureFinancing(context,randomUUID(),revision,{
      clubId:b,principalCents:'10000',gameDate:'2026-01-31',
      sourceType:'qa.ai-funding',sourceId:randomUUID()
    });
    await processDay('2026-02-03');
    const after=await admin.query<{amount:string;count:number}>(`SELECT
      COALESCE(sum(amount_cents),0)::text amount,count(*)::int count
      FROM save_finance_ai_late_settlements WHERE account_id=$1 AND save_id=$2 AND club_id=$3`,
      [accountId,saveId,b]);
    expect(after.rows[0]).toEqual({amount:'10000',count:1});
    const stored = await admin.query(`SELECT journal_version,amount_cents::text AS cents
      FROM save_finance_ai_late_settlements WHERE account_id=$1 AND save_id=$2 AND club_id=$3`,
    [accountId,saveId,b]);
    expect(stored.rows).toEqual([{journal_version:2,cents:'10000'}]);
    await expect(admin.query(`UPDATE save_finance_ai_late_settlements SET amount_cents=amount_cents+1
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3`,[accountId,saveId,b]))
      .rejects.toMatchObject({code:'55000'});
    const lateJournal=await admin.query<{entry_number:number;account_code:string;amount_cents:string}>(`
      SELECT entry_number,account_code,amount_cents::text
      FROM save_finance_ai_effective_journal
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND source_kind='late'
      ORDER BY entry_number`,[accountId,saveId,b]);
    expect(lateJournal.rows).toEqual([
      {entry_number:1,account_code:'cash',amount_cents:'-10000'},
      {entry_number:2,account_code:'operational_expense',amount_cents:'10000'}
    ]);
    expect(await new PostgresFinanceStore(runtime).readBalanceCents(context,b)).toBe('0');
    const openAfter=await admin.query<{count:number}>(`SELECT count(*)::int count
      FROM save_finance_obligation_alerts WHERE account_id=$1 AND save_id=$2
        AND club_id=$3 AND state='open'`,[accountId,saveId,b]);
    expect(openAfter.rows[0]?.count).toBe(0);
    await processDay('2026-02-04');
    const repeated=await admin.query<{count:number}>(`SELECT count(*)::int count
      FROM save_finance_ai_late_settlements WHERE account_id=$1 AND save_id=$2 AND club_id=$3`,
      [accountId,saveId,b]);
    expect(repeated.rows[0]?.count).toBe(1);
    expect((await admin.query<{count:number}>(`SELECT count(*)::int count
      FROM save_finance_ai_effective_journal WHERE account_id=$1 AND save_id=$2
        AND club_id=$3 AND source_kind='late'`,[accountId,saveId,b])).rows[0]?.count).toBe(2);
    expect((await admin.query(`SELECT count(*)::int AS n FROM save_finance_ai_journal_entries
      WHERE account_id=$1 AND save_id=$2`,[accountId,saveId])).rows[0]?.n).toBe(0);
    const invalid=await admin.connect();
    try {
      await invalid.query('BEGIN');
      await invalid.query(`INSERT INTO save_finance_ai_journal_entries(account_id,save_id,club_id,
        competence,due_date,source_kind,payment_date,category,event_id,entry_number,
        account_code,amount_cents)
        SELECT account_id,save_id,club_id,competence,due_date,'due',posted_game_date,
          'salario_jogadores',event_id,1,'cash',-100
        FROM save_finance_ai_daily_postings WHERE account_id=$1 AND save_id=$2 AND club_id=$3`,
      [accountId,saveId,b]);
      await expect(invalid.query('COMMIT')).rejects.toMatchObject({code:'23514'});
      await invalid.query('ROLLBACK');
    } finally { invalid.release(); }
    expect((await admin.query<{count:number}>(`SELECT count(*)::int count
      FROM save_finance_ai_journal_entries WHERE account_id=$1 AND save_id=$2
        AND club_id=$3 AND source_kind='due'`,[accountId,saveId,b])).rows[0]?.count).toBe(0);
  } finally { await runtime.end(); }
},120000);

test('two overdue AI competences in one event keep distinct movement identities',async()=>{
  const {accountId,saveId,b,context}=await fixture(2);
  const commandId=randomUUID(),eventId=randomUUID();
  const client=await admin.connect();
  try {
    await client.query('BEGIN');
    await client.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
      command_type,schema_version,expected_revision,payload_hash)
      VALUES($1,$2,$3,$4,'qa.ai-catchup',1,0,$5)`,
    [commandId,accountId,saveId,randomUUID(),'0'.repeat(64)]);
    await client.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
      aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
      VALUES($1,$2,$3,$4,$4,1,0,'finance.ai-monthly-posted',1,'2026-03-02',
        '{"clubCount":1,"revenueCents":"325","salaryCents":"25","paidSalaryCents":"17"}'::jsonb)`,
    [eventId,accountId,saveId,commandId]);
    await client.query('INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)',
      [eventId,accountId,saveId]);
    await client.query(`INSERT INTO save_finance_openings(account_id,save_id,source_sha256,club_id,
      opening_balance_cents,opening_source,source_reference)
      VALUES($1,$2,$3,$4,0,'catalog_base_v2','{}'::jsonb)`,[accountId,saveId,source,b]);
    for (const [competence,dueDate,cents,version] of [
      ['2026-01-01','2026-01-31',100,1],['2026-02-01','2026-02-28',200,2]
    ] as const) {
      const sponsor = version===2 ? 25 : 0;
      const playerSalary = version===2 ? 10 : 0;
      const staffSalary = version===2 ? 15 : 0;
      await client.query(`INSERT INTO save_finance_ai_daily_postings(account_id,save_id,
        source_sha256,club_id,competence,due_date,posted_game_date,event_id,
        tv_cents,tv_count,sponsor_cents,sponsor_count,player_salary_cents,player_salary_count,
        staff_salary_cents,staff_salary_count,staff_paid_override_cents,journal_version)
        VALUES($1,$2,$3,$4,$5,$6,'2026-03-02',$7,$8,1,$9,($9::bigint>0)::int,
          $10,($10::bigint>0)::int,$11,($11::bigint>0)::int,$12,$13)`,
      [accountId,saveId,source,b,competence,dueDate,eventId,cents,sponsor,playerSalary,staffSalary,
        version===2 ? 7 : null,version]);
      if (version===2) continue;
      for (const [entryNumber,accountCode,amount] of [
        [1,'cash',cents],[2,'operational_revenue',-cents]
      ] as const) await client.query(`INSERT INTO save_finance_ai_journal_entries(account_id,
        save_id,club_id,competence,due_date,source_kind,payment_date,category,event_id,
        entry_number,account_code,amount_cents)
        VALUES($1,$2,$3,$4,$5,'due','2026-03-02','direitos_tv',$6,$7,$8,$9)`,
      [accountId,saveId,b,competence,dueDate,eventId,entryNumber,accountCode,amount]);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
  const duplicateColumns=await admin.query(`SELECT attrelid::regclass::text FROM pg_attribute
    WHERE attrelid IN ('save_finance_ai_daily_postings'::regclass,'save_finance_ai_late_settlements'::regclass)
      AND attname='journal_cents' AND NOT attisdropped`);
  expect(duplicateColumns.rows).toEqual([]);
  const generated=await admin.query(`SELECT attname,attgenerated FROM pg_attribute
    WHERE attrelid='save_finance_ai_daily_postings'::regclass AND NOT attisdropped
      AND attname IN ('paid_player_salary_cents','paid_staff_salary_cents','cash_delta_cents')
    ORDER BY attname`);
  expect(generated.rows).toEqual([
    {attname:'cash_delta_cents',attgenerated:'v'},
    {attname:'paid_player_salary_cents',attgenerated:'v'},
    {attname:'paid_staff_salary_cents',attgenerated:'v'}
  ]);
  const stored=await admin.query(`SELECT journal_version,tv_cents::text,sponsor_cents::text,
    paid_player_salary_cents::text,paid_staff_salary_cents::text,cash_delta_cents::text,
    player_paid_override_cents::text,staff_paid_override_cents::text,
    (SELECT count(*)::int FROM save_finance_ai_journal_entries j WHERE j.account_id=p.account_id
      AND j.save_id=p.save_id AND j.competence=p.competence) separate_entries
    FROM save_finance_ai_daily_postings p WHERE p.account_id=$1 AND p.save_id=$2 ORDER BY p.competence`,
  [accountId,saveId]);
  expect(stored.rows).toEqual([
    {journal_version:1,tv_cents:'100',sponsor_cents:'0',paid_player_salary_cents:'0',
      paid_staff_salary_cents:'0',cash_delta_cents:'100',player_paid_override_cents:null,
      staff_paid_override_cents:null,separate_entries:2},
    {journal_version:2,tv_cents:'200',sponsor_cents:'25',paid_player_salary_cents:'10',
      paid_staff_salary_cents:'7',cash_delta_cents:'208',player_paid_override_cents:null,
      staff_paid_override_cents:'7',separate_entries:0}
  ]);
  const categories=await admin.query(`SELECT category,payment_date::text,
    array_agg(account_code ORDER BY entry_number) accounts,
    array_agg(amount_cents::text ORDER BY entry_number) cents FROM save_finance_ai_effective_journal
    WHERE account_id=$1 AND save_id=$2 AND competence='2026-02-01' GROUP BY category,payment_date
    ORDER BY category COLLATE "C"`,[accountId,saveId]);
  expect(categories.rows).toEqual([
    {category:'direitos_tv',payment_date:'2026-03-02',accounts:['cash','operational_revenue'],cents:['200','-200']},
    {category:'patrocinio',payment_date:'2026-03-02',accounts:['cash','operational_revenue'],cents:['25','-25']},
    {category:'salario_funcionarios',payment_date:'2026-03-02',accounts:['cash','operational_expense'],cents:['-7','7']},
    {category:'salario_jogadores',payment_date:'2026-03-02',accounts:['cash','operational_expense'],cents:['-10','10']}
  ]);
  await expect(admin.query(`INSERT INTO save_finance_ai_daily_postings(
    account_id,save_id,source_sha256,club_id,competence,due_date,posted_game_date,event_id,
    tv_cents,tv_count,cash_delta_cents)
    SELECT account_id,save_id,source_sha256,club_id,competence,due_date,posted_game_date,event_id,
      tv_cents,tv_count,tv_cents+1
    FROM save_finance_ai_daily_postings WHERE account_id=$1 AND save_id=$2 AND journal_version=2`,
  [accountId,saveId])).rejects.toMatchObject({code:'428C9'});
  for (const override of [-1,15,16]) {
    await expect(admin.query(`INSERT INTO save_finance_ai_daily_postings(
      account_id,save_id,source_sha256,club_id,competence,due_date,posted_game_date,event_id,
      staff_salary_cents,staff_paid_override_cents)
      SELECT account_id,save_id,source_sha256,club_id,'2026-03-01','2026-03-01',posted_game_date,
        event_id,15,$3 FROM save_finance_ai_daily_postings
      WHERE account_id=$1 AND save_id=$2 AND journal_version=2`,[accountId,saveId,override]))
      .rejects.toMatchObject({code:'23514',constraint:'ai_staff_paid_override_range'});
  }
  await expect(admin.query(`INSERT INTO save_finance_ai_daily_postings(
    account_id,save_id,source_sha256,club_id,competence,due_date,posted_game_date,event_id,tv_cents,sponsor_cents)
    SELECT account_id,save_id,source_sha256,club_id,'2026-03-01','2026-03-01',posted_game_date,event_id,
      '9223372036854775807'::bigint,1 FROM save_finance_ai_daily_postings
    WHERE account_id=$1 AND save_id=$2 AND journal_version=2`,[accountId,saveId]))
    .rejects.toMatchObject({code:'23514',constraint:'ai_daily_cash_bigint_range'});
  await expect(admin.query(`INSERT INTO save_finance_ai_daily_postings(
    account_id,save_id,source_sha256,club_id,competence,due_date,posted_game_date,event_id,
    tv_cents,tv_count,journal_version)
    SELECT account_id,save_id,source_sha256,club_id,'2026-03-01','2026-03-01',posted_game_date,
      event_id,1,1,1 FROM save_finance_ai_daily_postings
    WHERE account_id=$1 AND save_id=$2 AND journal_version=2`,[accountId,saveId]))
    .rejects.toMatchObject({code:'23514',message:expect.stringContaining('two matching balanced entries')});
  const ledger=await new PostgresFinanceStore(admin).readReconciliation(context,b,1,10);
  const payments=ledger?.entries.filter(entry=>entry.sourceType==='finance.ai-daily-summary') ?? [];
  expect(payments).toHaveLength(5);
  expect(new Set(payments.map(entry=>entry.transactionId)).size).toBe(5);
  expect(payments.filter(entry=>JSON.parse(entry.sourceId)[3]==='direitos_tv')
    .map(entry=>entry.amountCents).sort()).toEqual(['100','200']);
},120000);

for (const model of [1,2] as const) test(`resumed world model ${model} posts overdue competence on processing date`,async()=>{
  const {accountId,saveId,b,context}=await fixture(model);
  if (model===1) await admin.query(`INSERT INTO save_world_clubs
    (account_id,save_id,club_id,source_sha256,balance_cents)
    SELECT $1,$2,id,$3,((financial_data->>'caixa_inicial')::numeric*100)::bigint
      FROM catalog_clubs WHERE source_sha256=$3
    ON CONFLICT (account_id,save_id,club_id) DO NOTHING`,[accountId,saveId,source]);
  await admin.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
    command_type,schema_version,expected_revision,payload_hash,result)
    VALUES($1,$2,$3,$4,'save.create',1,0,$5,$6::jsonb)`, [randomUUID(),accountId,saveId,
      randomUUID(),'0'.repeat(64),JSON.stringify({id:saveId,worldDate:'2026-01-01'})]);
  await admin.query(`INSERT INTO save_finance_salary_terms
    (account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,
     monthly_salary_cents,source_type,source_id)
    VALUES($1,$2,'qa-catchup','staff','qa-catchup','QA staff',$3,'2026-01-01','2026-04-01',1000,
      'task024.test','qa-catchup')`,[accountId,saveId,b]);
  const processingDate=model===2?'2026-02-02':'2026-02-01';
  if (model===2) {
    await admin.query(`UPDATE saves SET world_date='2026-02-01' WHERE account_id=$1 AND id=$2`,
      [accountId,saveId]);
    await admin.query(`UPDATE save_worlds SET world_date='2026-02-01' WHERE account_id=$1 AND save_id=$2`,
      [accountId,saveId]);
    await composition.worldAdvance.transitionControlledClub(context,randomUUID(),0n,b);
  }
  const runtime=createPostgresPool(readTestDatabaseSettings().runtimeUrl,2);
  try {
    const uow=new PostgresUnitOfWork(runtime,client=>Object.assign(new PostgresTransaction(client),{
      finance:new PostgresFinanceStore(client)}),32);
    await uow.execute(async tx=>{
      await tx.saves.lockAndFind(context);
      return new PostgresDailyFinanceProcessor(nodeIdGenerator,nodePayloadHasher)
        .process(tx,context,processingDate,null);
    });
    const postings=await admin.query<{due_date:string;posted_game_date:string;effective_game_date:string}>(
      `SELECT p.due_date::text,p.posted_game_date::text,e.effective_game_date::text
         FROM save_finance_ai_daily_postings p JOIN events e
           ON e.account_id=p.account_id AND e.save_id=p.save_id AND e.event_id=p.event_id
        WHERE p.account_id=$1 AND p.save_id=$2`,[accountId,saveId]);
    expect(postings.rows.length).toBeGreaterThan(0);
    expect(postings.rows.every(row=>row.due_date==='2026-01-31' &&
      row.posted_game_date===processingDate && row.effective_game_date===processingDate)).toBe(true);
  } finally { await runtime.end(); }
},120000);

test('inherited compact debt appears in agenda and D02 pays it once with a real ledger transaction',async()=>{
  const {accountId,saveId,b,context}=await fixture(2);
  const commandId=randomUUID(),eventId=randomUUID();
  await admin.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
    command_type,schema_version,expected_revision,payload_hash)
    VALUES($1,$2,$3,$4,'qa.ai-posting',1,0,$5)`, [commandId,accountId,saveId,
      randomUUID(),'0'.repeat(64)]);
  await admin.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
    aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
    VALUES($1,$2,$3,$4,$4,1,0,'finance.ai-monthly-posted',1,'2026-01-31',
      '{"clubCount":1,"revenueCents":"1000","salaryCents":"10000","paidSalaryCents":"0"}'::jsonb)`,
    [eventId,accountId,saveId,commandId]);
  await admin.query('INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)',
    [eventId,accountId,saveId]);
  await admin.query(`INSERT INTO save_finance_openings(account_id,save_id,source_sha256,club_id,
    opening_balance_cents,opening_source,source_reference)
    VALUES($1,$2,$3,$4,0,'catalog_base_v2','{}'::jsonb)`,[accountId,saveId,source,b]);
  await admin.query(`INSERT INTO save_finance_ai_daily_postings(account_id,save_id,source_sha256,
    club_id,competence,due_date,posted_game_date,event_id,tv_cents,tv_count,journal_version,
    staff_salary_cents,staff_salary_count,staff_paid_override_cents)
    VALUES($1,$2,$3,$4,'2026-01-01','2026-01-31','2026-01-31',$5,1000,1,0,10000,1,0)`,
    [accountId,saveId,source,b,eventId]);
  const legacyJournal=await admin.query(`SELECT
    (SELECT count(*)::int FROM save_finance_ai_journal_entries WHERE account_id=$1 AND save_id=$2) physical,
    (SELECT count(*)::int FROM save_finance_ai_effective_journal WHERE account_id=$1 AND save_id=$2) effective`,
  [accountId,saveId]);
  expect(legacyJournal.rows[0]).toEqual({physical:0,effective:0});
  await admin.query(`UPDATE saves SET revision=1,world_date='2026-02-01'
    WHERE account_id=$1 AND id=$2`,[accountId,saveId]);
  await admin.query(`UPDATE save_worlds SET world_date='2026-02-01'
    WHERE account_id=$1 AND save_id=$2`,[accountId,saveId]);
  await composition.worldAdvance.transitionControlledClub(context,randomUUID(),1n,b);
  const lifecycle=await composition.savesApplication.get(context);
  expect(lifecycle?.club.id).toBe(b);
  expect(lifecycle?.clubCashCents).toBe('1000');
  const agenda=await composition.financeApplication.agenda(context,b);
  expect(agenda?.agenda.overduePayablesCents).toBe('10000');
  expect(agenda?.agenda.overdueCategories).toContain('salario_funcionarios');
  const before=await composition.financeApplication.reconcile(context,b,1,20);
  expect(before).toMatchObject({balanceCents:'1000',entriesTotal:'1',reconciled:true});
  expect(before?.entries[0]?.sourceType).toBe('finance.ai-daily-summary');
  await composition.financeApplication.recordInfrastructureFinancing(context,randomUUID(),2n,{
    clubId:b,principalCents:'9000',gameDate:'2026-02-01',
    sourceType:'qa.inherited-debt',sourceId:randomUUID()});
  expect((await new PostgresFinanceStore(admin).getCareer(context))?.revision).toBe(3n);
  const key=randomUUID();
  expect(await new PostgresWorldTimeStore(admin).hasCurrentDayFinanceWork(context,'2026-02-02')).toBe(true);
  const paid=await composition.financeApplication.payCategory(context,key,3n,b,'salario_funcionarios');
  expect(paid.paid).toHaveLength(1);
  await checkInheritedPayment(context,b,paid.paid[0]!.transactionId,BigInt(paid.revision),eventId);
  expect(paid.remainingOverdueCents).toBe('0');
  expect((await composition.financeApplication.payCategory(context,key,3n,b,'salario_funcionarios')).replayed).toBe(true);
  const ledger=await admin.query<{transactions:number;entries:number;late:number}>(`SELECT
    (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2
      AND source_type='finance.ai-summary-settlement') transactions,
    (SELECT count(*)::int FROM save_finance_entries e JOIN save_finance_transactions t
      ON t.account_id=e.account_id AND t.save_id=e.save_id AND t.transaction_id=e.transaction_id
      WHERE t.account_id=$1 AND t.save_id=$2 AND t.source_type='finance.ai-summary-settlement') entries,
    (SELECT count(*)::int FROM save_finance_ai_late_settlements WHERE account_id=$1 AND save_id=$2) late`,
    [accountId,saveId]);
  expect(ledger.rows[0]).toEqual({transactions:1,entries:2,late:0});
  expect(await new PostgresFinanceStore(admin).readCompactOverdue(context,'2026-02-01',b)).toEqual([]);
  expect(await new PostgresFinanceStore(admin).readBalanceCents(context,b)).toBe('0');
  const reconciled=await composition.financeApplication.reconcile(context,b,1,20);
  expect(reconciled).toMatchObject({balanceCents:'0',entriesTotal:'3',reconciled:true});
  expect(reconciled?.entries.map(row=>row.sourceType)).toContain('finance.ai-summary-settlement');
  const recovery = new PostgresSaveRecovery(admin);
  const destination = `qa-control-${randomUUID()}`;
  const report = await recovery.copy(saveId, destination);
  expect(report.usable, report.diagnostics.join("; ")).toBe(true);
  const loaded = await recovery.loadCopy(destination);
  const payment = paid.paid[0]!;
  expect(loaded.save).toMatchObject({id:saveId, account_id:accountId, revision:paid.revision});
  expect(loaded.tables.save_finance_transactions.find(row => row.transaction_id === payment.transactionId))
    .toMatchObject({event_id:payment.eventId, amount_cents:"10000", source_type:"finance.ai-summary-settlement",
      source_id:JSON.stringify([b,"2026-01-01","2026-01-31","salario_funcionarios"])});
  const entries = loaded.tables.save_finance_entries.filter(row => row.transaction_id === payment.transactionId)
    .sort((a,c) => Number(a.entry_number) - Number(c.entry_number));
  expect(entries).toMatchObject([
    {club_id:b, account_code:"cash", amount_cents:"-10000"},
    {club_id:b, account_code:"operational_expense", amount_cents:"10000"}
  ]);
},120000);

for (const model of [1,2] as const) test(`daily cash balance lookup preserves openings, movements and clubs without entries in world model ${model}`, async () => {
  const {accountId,saveId,a,b,context} = await fixture(model);
  const finance = new PostgresFinanceStore(admin);
  const loader = new PostgresDailyFinanceLoader(admin,finance,nodePayloadHasher);
  const career = await finance.getCareer(context);
  if (!career) throw new Error("QA career missing");
  const clubs = await admin.query<{id:string}>(
    "SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id",[source]);
  const clubIds = clubs.rows.map(row => row.id);
  let baseByClub: Map<string,bigint>;
  if (model === 1) {
    // Match the snapshot_v1 initializer: materialize every official club from
    // financial_data.caixa_inicial with its exact decimal-to-cents conversion.
    const catalog = await admin.query<{id:string; opening:string|null}>(
      `SELECT id,financial_data->>'caixa_inicial' AS opening
         FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id`,[source]);
    expect(catalog.rows).toHaveLength(clubIds.length);
    const snapshot = catalog.rows.map(row => {
      if (row.opening === null || !/^\d+(?:\.\d{1,2})?$/.test(row.opening))
        throw new Error(`Invalid official opening for ${row.id}`);
      const [whole,fraction=""] = row.opening.split(".");
      return {club_id:row.id,balance_cents:(BigInt(whole!)*100n+BigInt(fraction.padEnd(2,"0"))).toString()};
    });
    await admin.query(`INSERT INTO save_world_clubs
      (account_id,save_id,club_id,source_sha256,balance_cents)
      SELECT $1,$2,x.club_id,$3,x.balance_cents::bigint
        FROM jsonb_to_recordset($4::jsonb) AS x(club_id text,balance_cents text)
      ON CONFLICT (account_id,save_id,club_id) DO UPDATE
        SET balance_cents=EXCLUDED.balance_cents`,
      [accountId,saveId,source,JSON.stringify(snapshot)]);
    baseByClub = new Map(snapshot.filter(row => row.club_id===a || row.club_id===b)
      .map(row => [row.club_id,BigInt(row.balance_cents)]));
    const persisted = await admin.query<{count:string}>(
      `SELECT count(*)::text AS count FROM save_world_clubs
        WHERE account_id=$1 AND save_id=$2`,[accountId,saveId]);
    expect(Number(persisted.rows[0]?.count)).toBe(clubIds.length);
  } else {
    const base = await admin.query<{club_id:string; balance_cents:string}>(
      `SELECT club_id,balance_cents::text FROM catalog_world_club_base
        WHERE source_sha256=$1 AND projection_version=$2 AND club_id=ANY($3::text[])`,
      [source,career.worldBaseVersion,[a,b]]);
    baseByClub = new Map(base.rows.map(row => [row.club_id,BigInt(row.balance_cents)]));
  }
  expect(baseByClub.size).toBe(2);

  // With no persisted openings or entries, the snapshot/catalog fallback is authoritative.
  const { balances: initially, pendingOpenings: pending } = await loader["loadBalances"](context,career,clubIds);
  expect(initially.size).toBe(clubIds.length);
  expect(initially.get(a)).toBe(baseByClub.get(a));
  expect(initially.get(b)).toBe(baseByClub.get(b));
  expect(pending.get(a)).toEqual({ cents: baseByClub.get(a)!.toString(), source: model === 1 ? 'snapshot_v1' : 'catalog_base_v2' });

  await composition.financeApplication.recordInfrastructureFinancing(context,randomUUID(),career.revision,{
    clubId:a,principalCents:"50000",gameDate:"2026-01-31",
    sourceType:"task024-balance-lookup",sourceId:randomUUID()
  });
  // B has an opening but deliberately has no cash entries. This exercises
  // COALESCE(sum(...),0) in the complete-opening path.
  await admin.query(`INSERT INTO save_finance_openings
    (account_id,save_id,source_sha256,club_id,opening_balance_cents,opening_source,source_reference)
    VALUES($1,$2,$3,$4,$5,$6,'{}'::jsonb)`,
    [accountId,saveId,source,b,baseByClub.get(b)!.toString(),
      model === 1 ? "snapshot_v1" : "catalog_base_v2"]);
  const openings = await admin.query<{club_id:string; cents:string; opening_source:string}>(
    `SELECT club_id,opening_balance_cents::text AS cents,opening_source
       FROM save_finance_openings WHERE account_id=$1 AND save_id=$2 ORDER BY club_id`,
    [accountId,saveId]);
  const openingSource = model === 1 ? "snapshot_v1" : "catalog_base_v2";
  expect(openings.rows).toEqual([
    {club_id:a,cents:baseByClub.get(a)!.toString(),opening_source:openingSource},
    {club_id:b,cents:baseByClub.get(b)!.toString(),opening_source:openingSource}
  ]);
  const bCash = await admin.query<{count:number}>(
    `SELECT count(*)::int AS count FROM save_finance_entries
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND account_code='cash'`,
    [accountId,saveId,b]);
  expect(bCash.rows[0]?.count).toBe(0);
  const { balances: complete, pendingOpenings: completePending } = await loader["loadBalances"](context,career,[a,b]);
  const { balances: fallback, pendingOpenings: fallbackPending } = await loader["loadBalances"](context,career,clubIds);
  const reconciledA = await composition.financeApplication.reconcile(context,a);
  const reconciledB = await composition.financeApplication.reconcile(context,b);
  const expectedA = baseByClub.get(a)!+50000n;
  expect(complete.size).toBe(2);
  expect(fallback.size).toBe(clubIds.length);
  expect(complete.get(a)).toBe(expectedA);
  expect(complete.get(b)).toBe(baseByClub.get(b));
  expect(fallback.get(a)).toBe(expectedA);
  expect(fallback.get(b)).toBe(baseByClub.get(b));
  expect(completePending.size).toBe(0);
  expect(fallbackPending.has(a) || fallbackPending.has(b)).toBe(false);
  expect(reconciledA?.balanceCents).toBe(expectedA.toString());
  expect(reconciledB?.balanceCents).toBe(baseByClub.get(b)!.toString());
  const cash = await admin.query<{club_id:string; cents:string}>(
    `SELECT club_id,sum(amount_cents)::text AS cents FROM save_finance_entries
      WHERE account_id=$1 AND save_id=$2 AND account_code='cash' GROUP BY club_id`,
    [accountId,saveId]);
  expect(cash.rows).toEqual([{club_id:a,cents:"50000"}]);
},120000);

for (const model of [1,2] as const) test(`current club is transactional and idempotent in world model ${model}`, async () => {
  const {accountId,saveId,a,b,context} = await fixture(model);
  await composition.verifyRuntimeDatabase();
  const keys = [randomUUID(),randomUUID()];
  const race = await Promise.allSettled(keys.map(key =>
    composition.worldAdvance.transitionControlledClub(context,key,0n,b)));
  const winners = race.filter(result => result.status === "fulfilled");
  expect(winners).toHaveLength(1);
  const winningKey = keys[race.findIndex(result => result.status === "fulfilled")]!;
  const replay = await composition.worldAdvance.transitionControlledClub(context,winningKey,0n,b);
  expect(replay).toMatchObject({fromClubId:a,toClubId:b,revision:"1",epoch:"1",replayed:true});
  await expect(composition.worldAdvance.transitionControlledClub(context,winningKey,0n,a)).rejects.toThrow();
  const afterB = await admin.query<{ club_id: string; current_club_id: string; control_epoch: string; revision: string }>(
    "SELECT club_id,current_club_id,control_epoch::text,revision::text FROM saves WHERE account_id=$1 AND id=$2",[accountId,saveId]);
  expect(afterB.rows[0]).toMatchObject({club_id:a,current_club_id:b,control_epoch:"1",revision:"1"});
  await expect(admin.query(`INSERT INTO save_finance_ai_payroll_groups
    (account_id,save_id,group_obligation_id,source_sha256,club_id,category,competence,due_date,
     expected_count,expected_amount_cents,details_mode)
    VALUES($1,$2,$3,$4,$5,'salario_jogadores','2026-02-01','2026-02-28',1,100,'aggregate')`,
    [accountId,saveId,randomUUID(),source,b])).rejects.toThrow("non-controlled club");
  await expect(admin.query(`INSERT INTO save_finance_ai_revenue_groups
    (account_id,save_id,group_obligation_id,source_sha256,club_id,competence,due_date,
     expected_count,expected_amount_cents)
    VALUES($1,$2,$3,$4,$5,'2026-02-01','2026-02-28',1,100)`,
    [accountId,saveId,randomUUID(),source,b])).rejects.toThrow("non-controlled club");

  const activeJob = randomUUID();
  await admin.query(`INSERT INTO save_world_advance_jobs(id,account_id,save_id,request_key,requested_revision,
    origin_date,target_date,cursor_date,status)
    VALUES($1,$2,$3,$4,1,'2026-01-31','2026-02-01','2026-01-31','accepted')`,
    [activeJob,accountId,saveId,randomUUID()]);
  await expect(composition.worldAdvance.transitionControlledClub(context,randomUUID(),1n,a))
    .rejects.toThrow("ADVANCE_ALREADY_RUNNING");
  await admin.query("DELETE FROM save_world_advance_jobs WHERE id=$1",[activeJob]);
  await expect(composition.worldAdvance.transitionControlledClub(context,randomUUID(),1n,"unknown-club"))
    .rejects.toThrow("TARGET_CLUB_INVALID");
  const back = await composition.worldAdvance.transitionControlledClub(context,randomUUID(),1n,a);
  expect(back).toMatchObject({fromClubId:b,toClubId:a,revision:"2",epoch:"2",replayed:false});
  const history = await admin.query<{epoch:string;club_id:string}>(
    "SELECT epoch::text,club_id FROM save_controlled_club_history WHERE account_id=$1 AND save_id=$2 ORDER BY epoch",[accountId,saveId]);
  expect(history.rows).toEqual([{epoch:"0",club_id:a},{epoch:"1",club_id:b},{epoch:"2",club_id:a}]);
  const world = await admin.query<{selected_club_id:string}>(
    "SELECT selected_club_id FROM save_worlds WHERE account_id=$1 AND save_id=$2",[accountId,saveId]);
  expect(world.rows[0]?.selected_club_id).toBe(a);
});

test("a failure after control history insertion rolls back state and receipt",async()=>{
  const {accountId,saveId,a,b,context}=await fixture(2);
  const suffix=randomUUID().replaceAll("-","");
  const functionName=`qa_control_fail_${suffix}`;
  const triggerName=`qa_control_fail_trigger_${suffix}`;
  const key=randomUUID();
  await admin.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.save_id='${saveId}'::uuid AND NEW.epoch=1 THEN
      RAISE EXCEPTION 'TASK024_CONTROL_ROLLBACK_PROBE'; END IF; RETURN NEW; END $$`);
  try {
    await admin.query(`CREATE TRIGGER ${triggerName} AFTER INSERT ON save_controlled_club_history
      FOR EACH ROW EXECUTE FUNCTION ${functionName}()`);
    await expect(composition.worldAdvance.transitionControlledClub(context,key,0n,b))
      .rejects.toThrow("TASK024_CONTROL_ROLLBACK_PROBE");
    const state=await admin.query<{club_id:string;current_club_id:string;epoch:string;revision:string;history:string;receipts:string}>(`SELECT
      s.club_id,s.current_club_id,s.control_epoch::text epoch,s.revision::text revision,
      (SELECT count(*)::text FROM save_controlled_club_history h WHERE h.account_id=s.account_id AND h.save_id=s.id) history,
      (SELECT count(*)::text FROM command_receipts r WHERE r.account_id=s.account_id AND r.save_id=s.id
        AND r.idempotency_key=$3) receipts
      FROM saves s WHERE s.account_id=$1 AND s.id=$2`,[accountId,saveId,key]);
    expect(state.rows[0]).toEqual({club_id:a,current_club_id:a,epoch:"0",revision:"0",history:"1",receipts:"0"});
  } finally {
    await admin.query(`DROP TRIGGER IF EXISTS ${triggerName} ON save_controlled_club_history`);
    await admin.query(`DROP FUNCTION ${functionName}()`);
  }
  const retry=await composition.worldAdvance.transitionControlledClub(context,key,0n,b);
  expect(retry).toMatchObject({revision:"1",epoch:"1",replayed:false});
});

test("legacy recurring due writer uses the new current club for the next competence",async()=>{
  const {accountId,saveId,a,b,context}=await fixture(2);
  const oldGroup=await seedOldAiPayroll(accountId,saveId,b,2);
  const moved=await composition.worldAdvance.transitionControlledClub(context,randomUUID(),1n,b);
  expect(moved).toMatchObject({revision:"2",epoch:"1"});
  const roster=await admin.query<{club_id:string;occurrence_id:string}>(`SELECT DISTINCT ON (original_club_id)
    original_club_id club_id,occurrence_id FROM catalog_world_player_base
    WHERE source_sha256=$1 AND projection_version=(SELECT world_base_version FROM saves WHERE id=$2)
      AND original_club_id=ANY($3::text[]) ORDER BY original_club_id,occurrence_id`,[source,saveId,[a,b]]);
  expect(roster.rows.map(row=>row.club_id).sort()).toEqual([a,b].sort());
  for(const player of roster.rows) await admin.query(`INSERT INTO save_finance_salary_terms
    (account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,
     monthly_salary_cents,source_type,source_id)
    VALUES($1,$2,$3,'player',$4,'QA player',$5,'2026-01-31','2026-04-01',100,
     'task024.test',$3)`,[accountId,saveId,`qa-term-${player.club_id}`,player.occurrence_id,player.club_id]);
  await admin.query(`INSERT INTO command_receipts
    (command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result)
    VALUES($1,$2,$3,$4,'save.create',1,0,$5,$6::jsonb)`,[randomUUID(),accountId,saveId,randomUUID(),"0".repeat(64),
      JSON.stringify({id:saveId,worldDate:"2026-01-31"})]);
  await admin.query(`INSERT INTO save_finance_recurring_progress(account_id,save_id,competence,completed)
    VALUES($1,$2,'2026-01-01',true)`,[accountId,saveId]);
  await admin.query(`INSERT INTO save_finance_recurring_schedule_progress(account_id,save_id,competence,completed)
    VALUES($1,$2,'2026-02-01',true)`,[accountId,saveId]);
  await admin.query("UPDATE saves SET world_date='2026-02-28' WHERE account_id=$1 AND id=$2",[accountId,saveId]);
  await admin.query("UPDATE save_worlds SET world_date='2026-02-28' WHERE account_id=$1 AND save_id=$2",[accountId,saveId]);
  const step=await composition.financeRecurringWorker.runStep({saveId});
  expect(step.blocked).toEqual([]);
  expect(step.claimed).toBe(true);
  const rows=await admin.query<{club_id:string;details_mode:string;total:string}>(`SELECT club_id,details_mode,
    count(*)::text total FROM save_finance_ai_payroll_groups WHERE account_id=$1 AND save_id=$2
    AND competence='2026-02-01' GROUP BY club_id,details_mode`,[accountId,saveId]);
  expect(rows.rows).toContainEqual({club_id:a,details_mode:"aggregate",total:"1"});
  const aDetails=await admin.query<{count:string}>(`SELECT count(*)::text count
    FROM save_finance_ai_payroll_details WHERE account_id=$1 AND save_id=$2 AND club_id=$3
      AND due_date='2026-02-28'`,[accountId,saveId,a]);
  expect(Number(aDetails.rows[0]?.count)).toBe(0);
  const expectedPayrollIdentity=await admin.query<{sourceType:string;sourceId:string;installmentNumber:number;
    cents:string;date:string;direction:string;state:string}>(`SELECT d.source_type "sourceType",d.source_id "sourceId",
      d.installment_number "installmentNumber",d.amount_cents::text cents,d.due_date::text date,
      'payable' direction,o.state
    FROM save_finance_ai_payroll_groups g JOIN save_finance_ai_payroll_details d
      ON d.account_id=g.account_id AND d.save_id=g.save_id AND d.group_obligation_id=g.group_obligation_id
    JOIN save_finance_obligations o ON o.account_id=g.account_id AND o.save_id=g.save_id
      AND o.obligation_id=g.group_obligation_id
    WHERE g.account_id=$1 AND g.save_id=$2 AND g.club_id=$3 AND g.due_date='2026-02-28'`,
  [accountId,saveId,a]);
  const overviewData=await new PostgresFinanceStore(admin).readOverviewData(context,a,'2026-02-28',
    '2026-02-01',1,25,false);
  const observedPayroll=overviewData?.identities.filter(row=>row.sourceType==='salary.player' && row.date==='2026-02-28');
  expect(observedPayroll).toHaveLength(0);
  expect(expectedPayrollIdentity.rows).toHaveLength(0);
  expect(overviewData?.legacyAggregatePayrollKeys).toContain(JSON.stringify([a,'salario_jogadores','2026-02-01']));
  const laterOverview=await new PostgresFinanceStore(admin).readOverviewData(context,a,'2026-03-01',
    '2026-03-01',1,25,false);
  // Old origins must remain visible even when their stored due date belongs
  // to a previous month; otherwise projection can duplicate an installment.
  expect(laterOverview?.identities).toEqual(expect.arrayContaining(expectedPayrollIdentity.rows));
  expect(rows.rows.some(row=>row.club_id===b)).toBe(false);
  const bIndividual=await admin.query<{count:string}>(`SELECT count(*)::text count FROM save_finance_obligations
    WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND source_type='salary.player'
      AND due_date='2026-02-28'`,[accountId,saveId,b]);
  expect(Number(bIndividual.rows[0]?.count)).toBeGreaterThan(0);
  const old=await admin.query<{epoch:string}>(`SELECT control_epoch::text epoch FROM save_finance_ai_payroll_groups
    WHERE account_id=$1 AND save_id=$2 AND group_obligation_id=$3`,[accountId,saveId,oldGroup]);
  expect(old.rows[0]?.epoch).toBe("0");
},120000);

test("daily finance planner and writer use the new current club",async()=>{
  const {accountId,saveId,a,b,context}=await fixture(2);
  await composition.worldAdvance.transitionControlledClub(context,randomUUID(),0n,b);
  await admin.query(`INSERT INTO command_receipts
    (command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result)
    VALUES($1,$2,$3,$4,'save.create',1,0,$5,$6::jsonb)`,[randomUUID(),accountId,saveId,randomUUID(),"0".repeat(64),
      JSON.stringify({id:saveId,worldDate:"2026-01-31"})]);
  await admin.query(`INSERT INTO save_finance_recurring_progress(account_id,save_id,competence,completed)
    VALUES($1,$2,'2026-01-01',true)`,[accountId,saveId]);
  await admin.query(`INSERT INTO save_finance_recurring_schedule_progress(account_id,save_id,competence,completed)
    VALUES($1,$2,'2026-02-01',true)`,[accountId,saveId]);
  await admin.query("UPDATE saves SET world_date='2026-02-28' WHERE account_id=$1 AND id=$2",[accountId,saveId]);
  await admin.query("UPDATE save_worlds SET world_date='2026-02-28' WHERE account_id=$1 AND save_id=$2",[accountId,saveId]);
  await admin.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
    VALUES($1,$2,$3,'{"balanceCents":"1234567890"}')`,[accountId,saveId,a]);
  const runtime=createPostgresPool(readTestDatabaseSettings().runtimeUrl,1);
  try {
    const uow=new PostgresUnitOfWork(runtime,client=>Object.assign(new PostgresTransaction(client),{
      finance:new PostgresFinanceStore(client)}),32);
    const openings = () => admin.query<{ club_id:string; cents:string; source:string; reference:unknown }>(
      `SELECT club_id,opening_balance_cents::text AS cents,opening_source AS source,source_reference AS reference
       FROM save_finance_openings WHERE account_id=$1 AND save_id=$2 ORDER BY club_id`,[accountId,saveId]);
    const before = await openings();
    await expect(uow.execute(async tx=>{
      await tx.saves.lockAndFind(context);
      await new PostgresDailyFinanceProcessor(nodeIdGenerator,nodePayloadHasher).process(tx,context,"2026-02-28",null);
      throw new Error('injected opening rollback');
    })).rejects.toThrow('injected opening rollback');
    expect((await openings()).rows).toEqual(before.rows);
    const result=await uow.execute(async tx=>{
      await tx.saves.lockAndFind(context);
      return new PostgresDailyFinanceProcessor(nodeIdGenerator,nodePayloadHasher)
        .process(tx,context,"2026-02-28",null);
    });
    expect(result.changed).toBe(true);
    expect((await openings()).rows.find(row=>row.club_id===a)).toEqual({
      club_id:a,cents:'1234567890',source:'legacy_catalog_override',reference:{ worldModel:2,catalogVersion:source,
        worldBaseVersion:1,worldDate:'2026-02-28',balanceSource:'save_world_club_overrides.balanceCents' }
    });
    const groups=await admin.query<{club_id:string;player_salary_cents:string}>(
      `SELECT club_id,player_salary_cents::text FROM save_finance_ai_daily_postings
       WHERE account_id=$1 AND save_id=$2 AND competence='2026-02-01'
         AND club_id=ANY($3::text[])`,[accountId,saveId,[a,b]]);
    expect(groups.rows).toHaveLength(1);
    expect(groups.rows[0]?.club_id).toBe(a);
    expect(BigInt(groups.rows[0]!.player_salary_cents)).toBeGreaterThan(0n);
    const journal=await admin.query<{expected:number;entries:number;balance:string}>(`
      WITH expected AS (
        SELECT 2 * (CASE WHEN tv_cents<>0 THEN 1 ELSE 0 END
          + CASE WHEN sponsor_cents<>0 THEN 1 ELSE 0 END
          + CASE WHEN paid_player_salary_cents<>0 THEN 1 ELSE 0 END
          + CASE WHEN paid_staff_salary_cents<>0 THEN 1 ELSE 0 END) entries
        FROM save_finance_ai_daily_postings
        WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND competence='2026-02-01'
      ) SELECT (SELECT coalesce(sum(entries),0)::int FROM expected) expected,
        count(*)::int entries,coalesce(sum(amount_cents),0)::text balance
      FROM save_finance_ai_effective_journal WHERE account_id=$1 AND save_id=$2
        AND club_id=$3 AND source_kind='due' AND competence='2026-02-01'`,[accountId,saveId,a]);
    expect(journal.rows[0]!.expected).toBeGreaterThan(0);
    expect(journal.rows[0]).toMatchObject({entries:journal.rows[0]!.expected,balance:'0'});
    const aiReconciliation=await new PostgresFinanceStore(runtime).readReconciliation(context,a,1,20);
    expect(aiReconciliation?.entries.some(entry=>entry.sourceType==='finance.ai-daily-summary')).toBe(true);
    const aDetails=await admin.query<{count:string}>(`SELECT count(*)::text count
      FROM save_finance_ai_payroll_details WHERE account_id=$1 AND save_id=$2 AND club_id=$3
        AND due_date='2026-02-28'`,[accountId,saveId,a]);
    expect(Number(aDetails.rows[0]?.count)).toBe(0);
    expect(groups.rows.some(row=>row.club_id===b)).toBe(false);
    const bIndividual=await admin.query<{count:string}>(`SELECT count(*)::text count FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND source_type='salary.player'
      AND due_date='2026-02-28'`,[accountId,saveId,b]);
    expect(Number(bIndividual.rows[0]?.count)).toBeGreaterThan(0);
  } finally { await runtime.end(); }
},120000);

test('prepared AI salary remains invisible until the due-day transaction publishes it',async()=>{
  const {accountId,saveId,a,b,context}=await fixture(2);
  await admin.query(`INSERT INTO command_receipts
    (command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result)
    VALUES($1,$2,$3,$4,'save.create',1,0,$5,$6::jsonb)`, [randomUUID(),accountId,saveId,
      randomUUID(),'0'.repeat(64),JSON.stringify({id:saveId,worldDate:'2026-01-01'})]);
  await admin.query(`UPDATE saves SET world_date='2026-01-15' WHERE account_id=$1 AND id=$2`,[accountId,saveId]);
  await admin.query(`UPDATE save_worlds SET world_date='2026-01-15' WHERE account_id=$1 AND save_id=$2`,[accountId,saveId]);
  await admin.query(`INSERT INTO save_finance_recurring_schedule_progress(account_id,save_id,competence,completed)
    VALUES($1,$2,'2026-01-01',true)`,[accountId,saveId]);
  const runtime=createPostgresPool(readTestDatabaseSettings().runtimeUrl,2);
  try {
    const preparer=new PostgresAiPayrollPreparer(runtime,nodeIdGenerator,nodePayloadHasher);
    const prepared=await preparer.runStep(saveId);
    expect(prepared).toMatchObject({claimed:true,saveId});
    const pending=await admin.query<{posting_state:string;expected_count:number;amount:string;detail_count:string;obligations:string}>(
      `SELECT g.posting_state,g.expected_count,g.expected_amount_cents::text amount,
         (SELECT count(*)::text FROM save_finance_ai_payroll_details d WHERE d.account_id=g.account_id
           AND d.save_id=g.save_id AND d.group_obligation_id=g.group_obligation_id) detail_count,
         (SELECT count(*)::text FROM save_finance_obligations o WHERE o.account_id=g.account_id
           AND o.save_id=g.save_id AND o.obligation_id=g.group_obligation_id) obligations
        FROM save_finance_ai_payroll_groups g WHERE g.account_id=$1 AND g.save_id=$2
          AND g.competence='2026-01-01' AND g.club_id=$3`,[accountId,saveId,b]);
    expect(pending.rows).toHaveLength(1);
    expect(pending.rows[0]).toMatchObject({posting_state:'pending',obligations:'0'});
    expect(Number(pending.rows[0]!.detail_count)).toBe(0);
    const uow=new PostgresUnitOfWork(runtime,client=>Object.assign(new PostgresTransaction(client),{
      finance:new PostgresFinanceStore(client)}),32);
    await uow.execute(async tx=>{
      await tx.saves.lockAndFind(context);
      return new PostgresDailyFinanceProcessor(nodeIdGenerator,nodePayloadHasher)
        .process(tx,context,'2026-01-31',null);
    });
    const posted=await admin.query<{posting_state:string;amount:string;obligation_amount:string;detail_total:string}>(
      `SELECT g.posting_state,g.expected_amount_cents::text amount,o.amount_cents::text obligation_amount,
         (SELECT sum(d.amount_cents)::text FROM save_finance_ai_payroll_details d
           WHERE d.account_id=g.account_id AND d.save_id=g.save_id
             AND d.group_obligation_id=g.group_obligation_id) detail_total
        FROM save_finance_ai_payroll_groups g JOIN save_finance_obligations o
          ON o.account_id=g.account_id AND o.save_id=g.save_id
          AND o.obligation_id=g.group_obligation_id
       WHERE g.account_id=$1 AND g.save_id=$2 AND g.competence='2026-01-01' AND g.club_id=$3`,
      [accountId,saveId,b]);
    expect(posted.rows).toHaveLength(1);
    expect(posted.rows[0]).toMatchObject({posting_state:'posted',
      obligation_amount:pending.rows[0]!.amount,detail_total:null});
    const controlled=await admin.query<{count:string}>(`SELECT count(*)::text count
      FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND club_id=$3
        AND source_type='salary.player' AND due_date='2026-01-31'`,[accountId,saveId,a]);
    expect(Number(controlled.rows[0]!.count)).toBeGreaterThan(0);
  } finally { await runtime.end(); }
},120000);

test('assumed AI club has aggregate history and individual salary only from the assumption month',async()=>{
  const {accountId,saveId,a,b,context}=await fixture(2);
  await admin.query(`INSERT INTO command_receipts
    (command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result)
    VALUES($1,$2,$3,$4,'save.create',1,0,$5,$6::jsonb)`, [randomUUID(),accountId,saveId,
      randomUUID(),'0'.repeat(64),JSON.stringify({id:saveId,worldDate:'2026-01-01'})]);
  const runtime=createPostgresPool(readTestDatabaseSettings().runtimeUrl,2);
  const uow=new PostgresUnitOfWork(runtime,client=>Object.assign(new PostgresTransaction(client),{
    finance:new PostgresFinanceStore(client)}),32);
  try {
    const preparer=new PostgresAiPayrollPreparer(runtime,nodeIdGenerator,nodePayloadHasher);
    const processMonth=async (day:string) => uow.execute(async tx=>{
      await tx.saves.lockAndFind(context);
      return new PostgresDailyFinanceProcessor(nodeIdGenerator,nodePayloadHasher)
        .process(tx,context,day,null);
    });
    await admin.query(`UPDATE saves SET world_date='2026-01-15' WHERE account_id=$1 AND id=$2`,[accountId,saveId]);
    await admin.query(`UPDATE save_worlds SET world_date='2026-01-15' WHERE account_id=$1 AND save_id=$2`,[accountId,saveId]);
    await admin.query(`INSERT INTO save_finance_recurring_schedule_progress(account_id,save_id,competence,completed)
      VALUES($1,$2,'2026-01-01',true)`,[accountId,saveId]);
    expect((await preparer.runStep(saveId)).claimed).toBe(true);
    await processMonth('2026-01-31');
    const january=await admin.query<{groups:number;details:number}>(`SELECT
      (SELECT count(*)::int FROM save_finance_ai_payroll_groups WHERE account_id=$1 AND save_id=$2
        AND club_id=$3 AND competence='2026-01-01' AND details_mode='aggregate') groups,
      (SELECT count(*)::int FROM save_finance_ai_payroll_details WHERE account_id=$1 AND save_id=$2
        AND club_id=$3 AND due_date='2026-01-31') details`,[accountId,saveId,b]);
    expect(january.rows[0]).toEqual({groups:1,details:0});
    const dueJournal=await admin.query<{expected:number;entries:number;balance:string}>(`
      WITH expected AS (
        SELECT 2 * (CASE WHEN tv_cents<>0 THEN 1 ELSE 0 END
          + CASE WHEN sponsor_cents<>0 THEN 1 ELSE 0 END
          + CASE WHEN paid_player_salary_cents<>0 THEN 1 ELSE 0 END
          + CASE WHEN paid_staff_salary_cents<>0 THEN 1 ELSE 0 END) entries
        FROM save_finance_ai_daily_postings
        WHERE account_id=$1 AND save_id=$2 AND competence='2026-01-01'
      ) SELECT (SELECT coalesce(sum(entries),0)::int FROM expected) expected,
        count(*)::int entries,coalesce(sum(amount_cents),0)::text balance
      FROM save_finance_ai_effective_journal WHERE account_id=$1 AND save_id=$2
        AND source_kind='due' AND competence='2026-01-01'`,[accountId,saveId]);
    expect(dueJournal.rows[0]).toMatchObject({entries:dueJournal.rows[0]!.expected,balance:'0'});
    await admin.query(`UPDATE saves SET world_date='2026-02-01' WHERE account_id=$1 AND id=$2`,[accountId,saveId]);
    await admin.query(`UPDATE save_worlds SET world_date='2026-02-01' WHERE account_id=$1 AND save_id=$2`,[accountId,saveId]);
    const revision=(await new PostgresFinanceStore(runtime).getCareer(context))!.revision;
    await composition.worldAdvance.transitionControlledClub(context,randomUUID(),revision,b);
    await admin.query(`UPDATE save_finance_recurring_schedule_progress SET competence='2026-02-01',completed=true
      WHERE account_id=$1 AND save_id=$2`,[accountId,saveId]);
    expect((await preparer.runStep(saveId)).claimed).toBe(true);
    await processMonth('2026-02-28');
    const february=await admin.query<{individual:number;aggregate_b:number;aggregate_a:number}>(`SELECT
      (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
        AND club_id=$3 AND source_type='salary.player' AND due_date='2026-02-28') individual,
      (SELECT count(*)::int FROM save_finance_ai_payroll_groups WHERE account_id=$1 AND save_id=$2
        AND club_id=$3 AND competence='2026-02-01') aggregate_b,
      (SELECT count(*)::int FROM save_finance_ai_payroll_groups WHERE account_id=$1 AND save_id=$2
        AND club_id=$4 AND competence='2026-02-01' AND details_mode='aggregate') aggregate_a`,
      [accountId,saveId,b,a]);
    expect(february.rows[0]!.individual).toBeGreaterThan(0);
    expect(february.rows[0]).toMatchObject({aggregate_b:0,aggregate_a:1});
    const oldPage=await composition.financeApplication.aiPayrollDetails(context,b,
      (await admin.query<{id:string}>(`SELECT group_obligation_id::text id FROM save_finance_ai_payroll_groups
         WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND competence='2026-01-01'`,
      [accountId,saveId,b])).rows[0]!.id,1,50);
    expect(oldPage).toMatchObject({detailsMode:'aggregate',details:[]});
  } finally { await runtime.end(); }
},120000);

async function seedOldAiPayroll(accountId: string, saveId: string, clubId: string, model: 1 | 2) {
  const client = await admin.connect();
  const commandId = randomUUID();
  const eventId = randomUUID();
  const obligationId = randomUUID();
  const sourceId = `qa-old-ai-${randomUUID()}`;
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO save_finance_openings
      (account_id,save_id,source_sha256,club_id,opening_balance_cents,opening_source,source_reference)
      VALUES($1,$2,$3,$4,1000,$5,'{}'::jsonb)`,
      [accountId,saveId,source,clubId,model === 1 ? "snapshot_v1" : "catalog_base_v2"]);
    await client.query(`INSERT INTO command_receipts
      (command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash)
      VALUES($1,$2,$3,$4,'finance.obligation-create',1,0,$5)`,
      [commandId,accountId,saveId,randomUUID(),"0".repeat(64)]);
    await client.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
      aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
      VALUES($1,$2,$3,$4,$4,1,0,'finance.obligation-recorded',1,'2026-01-31',$5::jsonb)`,
      [eventId,accountId,saveId,commandId,JSON.stringify({obligationId,clubId,sourceType:"salary.ai-payroll-group",
        sourceId,installmentNumber:1,amountCents:"100",direction:"payable",dueDate:"2026-01-31",currency:"BRL"})]);
    await client.query("INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)",
      [eventId,accountId,saveId]);
    await client.query(`INSERT INTO save_finance_obligations
      (obligation_id,account_id,save_id,source_sha256,club_id,direction,counterparty_type,
       counterparty_name,beneficiary_id,beneficiary_name,beneficiary_sort_key,category,source_type,
       source_id,installment_number,amount_cents,due_date,origin_fingerprint,state,created_game_date,
       created_by_type,created_by_id,created_event_id)
      VALUES($1,$2,$3,$4,$5,'payable','organization','QA Payroll',$5,'QA Payroll','QA Payroll',
       'salario_jogadores','salary.ai-payroll-group',$6,1,100,'2026-01-31',$7,'overdue',
       '2026-01-31','system','qa-controlled-club',$8)`,
      [obligationId,accountId,saveId,source,clubId,sourceId,"1".repeat(64),eventId]);
    await client.query(`INSERT INTO save_finance_ai_payroll_groups
      (account_id,save_id,group_obligation_id,source_sha256,club_id,category,competence,due_date,
       expected_count,expected_amount_cents,created_xid,details_mode)
      VALUES($1,$2,$3,$4,$5,'salario_jogadores','2026-01-01','2026-01-31',
       2,100,pg_current_xact_id(),'aggregate')`,
      [accountId,saveId,obligationId,source,clubId]);
    await client.query("UPDATE saves SET revision=1 WHERE account_id=$1 AND id=$2",[accountId,saveId]);
    const proof = await client.query<{type_ok:boolean;id_ok:boolean;source_ok:boolean;installment_ok:boolean;amount_ok:boolean;outbox_ok:boolean}>(`SELECT
      e.event_type='finance.obligation-recorded' type_ok,
      e.payload->>'obligationId'=o.obligation_id::text id_ok,
      e.payload->>'sourceType'=o.source_type AND e.payload->>'sourceId'=o.source_id source_ok,
      e.payload->>'installmentNumber'=o.installment_number::text installment_ok,
      e.payload->>'amountCents'=o.amount_cents::text amount_ok,
      EXISTS(SELECT 1 FROM event_outbox x WHERE x.account_id=o.account_id AND x.save_id=o.save_id AND x.event_id=o.created_event_id) outbox_ok
      FROM save_finance_obligations o JOIN events e ON e.account_id=o.account_id AND e.save_id=o.save_id
        AND e.event_id=o.created_event_id WHERE o.obligation_id=$1`,[obligationId]);
    if (Object.values(proof.rows[0] ?? {}).some(value => value !== true)) throw new Error(`Synthetic obligation proof failed: ${JSON.stringify(proof.rows[0])}`);
    await client.query("COMMIT");
    return obligationId;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

test("runtime cannot create a new AI payroll group without individual detail", async () => {
  const {accountId,saveId,b}=await fixture(2);
  const runtime=createPostgresPool(settings.runtimeUrl,1);
  const groupId=randomUUID();
  try {
    await expect(runtime.query(`INSERT INTO save_finance_ai_payroll_groups
      (account_id,save_id,group_obligation_id,source_sha256,club_id,category,
       competence,due_date,expected_count,expected_amount_cents,details_mode)
      VALUES($1,$2,$3,$4,$5,'salario_jogadores','2027-01-01','2027-01-31',1,100,'aggregate')`,
    [accountId,saveId,groupId,source,b])).rejects.toMatchObject({code:"23514"});
    const groups=await admin.query<{count:number}>(`SELECT count(*)::int AS count
      FROM save_finance_ai_payroll_groups WHERE account_id=$1 AND save_id=$2 AND group_obligation_id=$3`,
    [accountId,saveId,groupId]);
    expect(groups.rows[0]?.count).toBe(0);
  } finally { await runtime.end(); }
});

test("pending AI payroll is reconciled without an obligation and posts only with one", async () => {
  const {accountId,saveId,b}=await fixture(2);
  const groupId=randomUUID(),sourceId=`qa-pending-${randomUUID()}`;
  const client=await admin.connect();
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO save_finance_ai_payroll_groups
      (account_id,save_id,group_obligation_id,source_sha256,club_id,category,
       competence,due_date,expected_count,expected_amount_cents,details_mode,
       posting_state,prepared_input_epoch)
      VALUES($1,$2,$3,$4,$5,'salario_jogadores','2026-01-01','2026-01-31',
       1,100,'individual','pending',0)`,[accountId,saveId,groupId,source,b]);
    await client.query(`INSERT INTO save_finance_ai_payroll_details
      (account_id,save_id,group_obligation_id,source_type,source_id,installment_number,
       club_id,category,due_date,beneficiary_id,beneficiary_name,amount_cents,origin_fingerprint)
      VALUES($1,$2,$3,'salary.player',$4,1,$5,'salario_jogadores','2026-01-31',
       $4,'QA Pending',100,$6)`,[accountId,saveId,groupId,sourceId,b,"3".repeat(64)]);
    await client.query("COMMIT");
    const pending=await client.query<{state:string;count:string;amount:string;obligations:number}>(`SELECT
      g.posting_state state,g.inserted_detail_count::text count,
      g.inserted_detail_amount_cents::text amount,
      (SELECT count(*)::int FROM save_finance_obligations o WHERE o.account_id=g.account_id
        AND o.save_id=g.save_id AND o.obligation_id=g.group_obligation_id) obligations
      FROM save_finance_ai_payroll_groups g WHERE g.account_id=$1 AND g.save_id=$2
        AND g.group_obligation_id=$3`,[accountId,saveId,groupId]);
    expect(pending.rows[0]).toEqual({state:"pending",count:"1",amount:"100",obligations:0});

    await client.query("BEGIN");
    const commandId=randomUUID(),eventId=randomUUID();
    await client.query(`INSERT INTO save_finance_openings
      (account_id,save_id,source_sha256,club_id,opening_balance_cents,opening_source,source_reference)
      VALUES($1,$2,$3,$4,1000,'catalog_base_v2','{}'::jsonb)`,[accountId,saveId,source,b]);
    await client.query(`INSERT INTO command_receipts
      (command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash)
      VALUES($1,$2,$3,$4,'finance.obligation-create',1,0,$5)`,
    [commandId,accountId,saveId,randomUUID(),"0".repeat(64)]);
    await client.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
      aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
      VALUES($1,$2,$3,$4,$4,1,0,'finance.obligation-recorded',1,'2026-01-31',$5::jsonb)`,
    [eventId,accountId,saveId,commandId,JSON.stringify({obligationId:groupId,clubId:b,
      sourceType:"salary.ai-payroll-group",sourceId,installmentNumber:1,amountCents:"100",
      direction:"payable",dueDate:"2026-01-31",currency:"BRL"})]);
    await client.query("INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)",
      [eventId,accountId,saveId]);
    await client.query(`INSERT INTO save_finance_obligations
      (obligation_id,account_id,save_id,source_sha256,club_id,direction,counterparty_type,
       counterparty_name,beneficiary_id,beneficiary_name,beneficiary_sort_key,category,source_type,
       source_id,installment_number,amount_cents,due_date,origin_fingerprint,state,created_game_date,
       created_by_type,created_by_id,created_event_id)
      VALUES($1,$2,$3,$4,$5,'payable','organization','QA Payroll',$5,'QA Payroll','QA Payroll',
       'salario_jogadores','salary.ai-payroll-group',$6,1,100,'2026-01-31',$7,'overdue',
       '2026-01-31','system','qa-pending',$8)`,
    [groupId,accountId,saveId,source,b,sourceId,"1".repeat(64),eventId]);
    await client.query(`UPDATE save_finance_ai_payroll_groups SET posting_state='posted'
      WHERE account_id=$1 AND save_id=$2 AND group_obligation_id=$3`,[accountId,saveId,groupId]);
    await client.query("UPDATE saves SET revision=1 WHERE account_id=$1 AND id=$2",[accountId,saveId]);
    await client.query("COMMIT");
    const posted=await client.query<{state:string;obligations:number}>(`SELECT g.posting_state state,
      (SELECT count(*)::int FROM save_finance_obligations o WHERE o.account_id=g.account_id
        AND o.save_id=g.save_id AND o.obligation_id=g.group_obligation_id) obligations
      FROM save_finance_ai_payroll_groups g WHERE g.account_id=$1 AND g.save_id=$2
        AND g.group_obligation_id=$3`,[accountId,saveId,groupId]);
    expect(posted.rows[0]).toEqual({state:"posted",obligations:1});
  } catch(error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
});

test("salary change invalidates pending payroll and cleanup keeps published history", async () => {
  const {accountId,saveId,b}=await fixture(2);
  const groupId=randomUUID(),subjectId=`qa-staff-${randomUUID()}`;
  const client=await admin.connect();
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO save_finance_ai_payroll_groups
      (account_id,save_id,group_obligation_id,source_sha256,club_id,category,
       competence,due_date,expected_count,expected_amount_cents,details_mode,
       posting_state,prepared_input_epoch)
      VALUES($1,$2,$3,$4,$5,'salario_funcionarios','2026-01-01','2026-01-31',
       1,100,'individual','pending',0)`,[accountId,saveId,groupId,source,b]);
    await client.query(`INSERT INTO save_finance_ai_payroll_details
      (account_id,save_id,group_obligation_id,source_type,source_id,installment_number,
       club_id,category,due_date,beneficiary_id,beneficiary_name,amount_cents,origin_fingerprint)
      VALUES($1,$2,$3,'salary.staff',$4,1,$5,'salario_funcionarios','2026-01-31',
       $4,'QA Staff',100,$6)`,[accountId,saveId,groupId,subjectId,b,"4".repeat(64)]);
    await client.query("COMMIT");
    await client.query(`INSERT INTO save_finance_salary_terms
      (account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,
       ends_on,monthly_salary_cents,source_type,source_id)
      VALUES($1,$2,$3,'staff',$4,'QA Staff',$5,'2026-01-01',
       '2026-12-31',101,'qa.salary-term',$3)`,
    [accountId,saveId,`qa-term-${randomUUID()}`,subjectId,b]);
    const epoch=await client.query<{salary_input_epoch:string}>(
      "SELECT salary_input_epoch::text FROM saves WHERE account_id=$1 AND id=$2",[accountId,saveId]);
    expect(epoch.rows[0]?.salary_input_epoch).toBe("1");
    await expect(client.query(`UPDATE save_finance_ai_payroll_groups SET posting_state='posted'
      WHERE account_id=$1 AND save_id=$2 AND group_obligation_id=$3`,
    [accountId,saveId,groupId])).rejects.toMatchObject({code:"55000"});
    const removed=await client.query<{removed:number}>(
      "SELECT reset_pending_ai_payroll($1,$2,'2026-01-01'::date) removed",[accountId,saveId]);
    expect(removed.rows[0]?.removed).toBe(1);
    const residue=await client.query<{groups:number;details:number}>(`SELECT
      (SELECT count(*)::int FROM save_finance_ai_payroll_groups WHERE account_id=$1 AND save_id=$2) groups,
      (SELECT count(*)::int FROM save_finance_ai_payroll_details WHERE account_id=$1 AND save_id=$2) details`,
    [accountId,saveId]);
    expect(residue.rows[0]).toEqual({groups:0,details:0});
  } finally { client.release(); }
});

async function seedOldAiRevenue(accountId:string,saveId:string,clubId:string,options: {
  expectedCount?: number; expectedAmount?: number | string; detailAmounts?: Array<number | string>;
  detailClubIds?: string[]; detailDueDates?: string[];
} = {}) {
  const client=await admin.connect();
  const commandId=randomUUID(),eventId=randomUUID(),obligationId=randomUUID();
  const sourceId=`qa-old-revenue-${randomUUID()}`;
  const expectedCount=options.expectedCount ?? 1;
  const expectedAmount=options.expectedAmount ?? 100;
  const detailAmounts=options.detailAmounts ?? [100];
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO save_finance_openings
      (account_id,save_id,source_sha256,club_id,opening_balance_cents,opening_source,source_reference)
      VALUES($1,$2,$3,$4,1000,'catalog_base_v2','{}'::jsonb)`,[accountId,saveId,source,clubId]);
    await client.query(`INSERT INTO command_receipts
      (command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash)
      VALUES($1,$2,$3,$4,'finance.obligation-create',1,0,$5)`,
      [commandId,accountId,saveId,randomUUID(),"0".repeat(64)]);
    await client.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
      aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
      VALUES($1,$2,$3,$4,$4,1,0,'finance.obligation-recorded',1,'2026-01-31',$5::jsonb)`,
      [eventId,accountId,saveId,commandId,JSON.stringify({obligationId,clubId,
        sourceType:"revenue.ai-catalog-group",sourceId,installmentNumber:1,amountCents:String(expectedAmount),
        direction:"receivable",dueDate:"2026-01-31",currency:"BRL"})]);
    await client.query("INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)",
      [eventId,accountId,saveId]);
    await client.query(`INSERT INTO save_finance_obligations
      (obligation_id,account_id,save_id,source_sha256,club_id,direction,counterparty_type,
       counterparty_name,beneficiary_id,beneficiary_name,beneficiary_sort_key,category,source_type,
       source_id,installment_number,amount_cents,due_date,origin_fingerprint,state,created_game_date,
       created_by_type,created_by_id,created_event_id)
      VALUES($1,$2,$3,$4,$5,'receivable','organization','QA Broadcaster',$5,'QA Broadcaster',
       'QA Broadcaster','receitas_ia','revenue.ai-catalog-group',$6,1,$9,'2026-01-31',$7,
       'scheduled','2026-01-31','system','qa-controlled-club',$8)`,
       [obligationId,accountId,saveId,source,clubId,sourceId,"2".repeat(64),eventId,expectedAmount]);
    await client.query(`INSERT INTO save_finance_ai_revenue_groups
      (account_id,save_id,group_obligation_id,source_sha256,club_id,competence,due_date,
       expected_count,expected_amount_cents,created_xid)
       VALUES($1,$2,$3,$4,$5,'2026-01-01','2026-01-31',$6,$7,pg_current_xact_id())`,
       [accountId,saveId,obligationId,source,clubId,expectedCount,expectedAmount]);
    for (const [index,amount] of detailAmounts.entries()) {
      await client.query(`INSERT INTO save_finance_ai_revenue_details
        (account_id,save_id,group_obligation_id,source_type,source_id,installment_number,
         club_id,category,due_date,counterparty_name,amount_cents,origin_fingerprint)
        VALUES($1,$2,$3,'tv.initial-catalog',$4,1,$5,'direitos_tv',$6::date,
         'QA Broadcaster',$7,$8)`,
      [accountId,saveId,obligationId,`qa-tv-${randomUUID()}`,options.detailClubIds?.[index] ?? clubId,
        options.detailDueDates?.[index] ?? "2026-01-31",amount,String(amount).padStart(64,"0")]);
    }
    await client.query("UPDATE saves SET revision=1 WHERE account_id=$1 AND id=$2",[accountId,saveId]);
    await client.query("COMMIT");
    return obligationId;
  } catch(error) { await client.query("ROLLBACK");throw error; }
  finally { client.release(); }
}

test("AI revenue detail counters accumulate split statements and reject count or amount overflow",async()=>{
  const {accountId,saveId,b}=await fixture(2);
  await expect(seedOldAiRevenue(accountId,saveId,b,{expectedCount:1,expectedAmount:100,detailAmounts:[50,50]}))
    .rejects.toMatchObject({code:"23514"});
  await expect(seedOldAiRevenue(accountId,saveId,b,{expectedCount:1,expectedAmount:100,detailAmounts:[101]}))
    .rejects.toMatchObject({code:"23514"});
  const afterRejects=await admin.query<{obligations:number;groups:number;details:number}>(`SELECT
    (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
      AND source_type='revenue.ai-catalog-group') obligations,
    (SELECT count(*)::int FROM save_finance_ai_revenue_groups WHERE account_id=$1 AND save_id=$2) groups,
    (SELECT count(*)::int FROM save_finance_ai_revenue_details WHERE account_id=$1 AND save_id=$2) details`,
  [accountId,saveId]);
  expect(afterRejects.rows[0]).toEqual({obligations:0,groups:0,details:0});

  const obligationId=await seedOldAiRevenue(accountId,saveId,b,
    {expectedCount:2,expectedAmount:100,detailAmounts:[40,60]});
  const counters=await admin.query<{inserted_detail_count:string;inserted_detail_amount_cents:string;
    persisted_detail_count:string;persisted_detail_amount_cents:string}>(`SELECT
    g.inserted_detail_count::text inserted_detail_count,g.inserted_detail_amount_cents::text inserted_detail_amount_cents,
    count(d.*)::text persisted_detail_count,coalesce(sum(d.amount_cents),0)::text persisted_detail_amount_cents
    FROM save_finance_ai_revenue_groups g LEFT JOIN save_finance_ai_revenue_details d
      ON d.account_id=g.account_id AND d.save_id=g.save_id AND d.group_obligation_id=g.group_obligation_id
    WHERE g.account_id=$1 AND g.save_id=$2 AND g.group_obligation_id=$3
    GROUP BY g.inserted_detail_count,g.inserted_detail_amount_cents`,[accountId,saveId,obligationId]);
  expect(counters.rows[0]).toEqual({inserted_detail_count:"2",inserted_detail_amount_cents:"100",
    persisted_detail_count:"2",persisted_detail_amount_cents:"100"});
});

test("recovery copy preserves revenue detail counters above JavaScript's safe integer",async()=>{
  const {accountId,saveId,b}=await fixture(2);
  const exact = "9007199254740993";
  const obligationId = await seedOldAiRevenue(accountId,saveId,b,
    {expectedAmount:exact,detailAmounts:[exact]});
  const recovery = new PostgresSaveRecovery(admin);
  const destination = `qa-control-${randomUUID()}`;
  const report = await recovery.copy(saveId,destination);
  expect(report.usable,report.diagnostics.join("; ")).toBe(true);
  const loaded = await recovery.loadCopy(destination);
  const group = loaded.tables.save_finance_ai_revenue_groups.find(row => row.group_obligation_id === obligationId);
  expect(group).toMatchObject({ expected_amount_cents:exact,
    inserted_detail_amount_cents:exact, inserted_detail_count:1 });
  expect(loaded.tables.save_finance_ai_revenue_details).toEqual([
    expect.objectContaining({ group_obligation_id:obligationId, amount_cents:exact })
  ]);
  const falsified=structuredClone(loaded);
  falsified.tables.save_finance_ai_revenue_groups[0]!.inserted_detail_amount_cents="1";
  expect(diagnoseSnapshot(falsified)).toContain("FINANCE_AI_REVENUE_RECONCILIATION_INVALID");
},120_000);

test("AI revenue detail guard rejects a wrong club or due date and rolls the transaction back",async()=>{
  const {accountId,saveId,a,b}=await fixture(2);
  await expect(seedOldAiRevenue(accountId,saveId,b,{expectedCount:2,expectedAmount:100,
    detailAmounts:[50,50],detailClubIds:[b,a]})).rejects.toMatchObject({code:"23514"});
  await expect(seedOldAiRevenue(accountId,saveId,b,{expectedCount:2,expectedAmount:100,
    detailAmounts:[50,50],detailDueDates:["2026-01-31","2026-02-01"]})).rejects.toMatchObject({code:"23514"});
  const after=await admin.query<{obligations:number;groups:number;details:number}>(`SELECT
    (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
      AND source_type='revenue.ai-catalog-group') obligations,
    (SELECT count(*)::int FROM save_finance_ai_revenue_groups WHERE account_id=$1 AND save_id=$2) groups,
    (SELECT count(*)::int FROM save_finance_ai_revenue_details WHERE account_id=$1 AND save_id=$2) details`,
    [accountId,saveId]);
  expect(after.rows[0]).toEqual({obligations:0,groups:0,details:0});
});

test("old AI revenue group settles exactly once after assuming its club",async()=>{
  const {accountId,saveId,a,b,context}=await fixture(2);
  const obligationId=await seedOldAiRevenue(accountId,saveId,b);
  await composition.worldAdvance.transitionControlledClub(context,randomUUID(),1n,b);
  const key=randomUUID();
  const settled=await composition.financeApplication.processDue(context,key,2n);
  expect(settled).toBeDefined();
  const replay=await composition.financeApplication.processDue(context,key,2n);
  expect(replay).toMatchObject({replayed:true});
  const state=await admin.query<{state:string;epoch:string;settlements:string;inserted_detail_count:string;
    inserted_detail_amount_cents:string}>(`SELECT
    o.state,g.control_epoch::text epoch,
    g.inserted_detail_count::text inserted_detail_count,g.inserted_detail_amount_cents::text inserted_detail_amount_cents,
    (SELECT count(*)::text FROM save_finance_transactions t WHERE t.account_id=o.account_id
      AND t.save_id=o.save_id AND t.source_id=o.obligation_id::text
      AND t.source_type='finance.obligation-settlement') settlements
    FROM save_finance_obligations o JOIN save_finance_ai_revenue_groups g
      ON g.account_id=o.account_id AND g.save_id=o.save_id AND g.group_obligation_id=o.obligation_id
    WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=$3`,[accountId,saveId,obligationId]);
  expect(state.rows[0]).toEqual({state:"settled",epoch:"0",settlements:"1",
    inserted_detail_count:"1",inserted_detail_amount_cents:"100"});
  const finance=await composition.financeApplication.reconcile(context,b);
  expect(finance).toMatchObject({balanceCents:"1100",operationalRevenueCents:"100",reconciled:true});
  expect(a).not.toBe(b);
});

for (const model of [1,2] as const) test(`old AI payroll remains payable after assuming its club in model ${model}`, async () => {
  const {accountId,saveId,a,b,context} = await fixture(model);
  const obligationId = await seedOldAiPayroll(accountId,saveId,b,model);
  await expect(admin.query(`UPDATE save_finance_ai_payroll_groups
    SET inserted_detail_count=1,inserted_detail_amount_cents=1
    WHERE account_id=$1 AND save_id=$2 AND group_obligation_id=$3`,
  [accountId,saveId,obligationId])).rejects.toMatchObject({code:"55000"});
  const moved = await composition.worldAdvance.transitionControlledClub(context,randomUUID(),1n,b);
  expect(moved).toMatchObject({fromClubId:a,toClubId:b,revision:"2",epoch:"1"});
  const page = await composition.financeApplication.aiPayrollDetails(context,b,obligationId,1,50);
  expect(page).toMatchObject({detailsMode:"aggregate",aggregateBeforeManagement:true,total:2,
    amountCents:"100",details:[]});
  const paymentKey = randomUUID();
  const paid = await composition.financeApplication.payCategory(context,paymentKey,2n,b,"salario_jogadores");
  expect(paid).toMatchObject({paid:[{obligationId,amountCents:"100"}]});
  const replay = await composition.financeApplication.payCategory(context,paymentKey,2n,b,"salario_jogadores");
  expect(replay).toMatchObject({replayed:true});
  const state = await admin.query<{state:string;control_epoch:string;transactions:string}>(`SELECT
    o.state,g.control_epoch::text,
    (SELECT count(*)::text FROM save_finance_transactions t WHERE t.account_id=o.account_id AND t.save_id=o.save_id
      AND t.source_type='finance.obligation-settlement' AND t.source_id=o.obligation_id::text) transactions
    FROM save_finance_obligations o JOIN save_finance_ai_payroll_groups g
      ON g.account_id=o.account_id AND g.save_id=o.save_id AND g.group_obligation_id=o.obligation_id
    WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=$3`,[accountId,saveId,obligationId]);
  expect(state.rows[0]).toEqual({state:"settled",control_epoch:"0",transactions:"1"});
  const back = await composition.worldAdvance.transitionControlledClub(context,randomUUID(),3n,a);
  expect(back).toMatchObject({toClubId:a,epoch:"2",revision:"4"});
  const history = await admin.query<{epoch:string;club_id:string}>(
    "SELECT epoch::text,club_id FROM save_controlled_club_history WHERE account_id=$1 AND save_id=$2 ORDER BY epoch",
    [accountId,saveId]);
  expect(history.rows).toEqual([{epoch:"0",club_id:a},{epoch:"1",club_id:b},{epoch:"2",club_id:a}]);
  // Keep recovery assertions on the prepared-base model here. A snapshot_v1
  // copy serializes the full official catalog (>197 MB); its recovery path is
  // already exercised by finance-ledger.integration.test.ts.
  if (model === 2) {
    const recovery = new PostgresSaveRecovery(admin);
    const destination=`qa-control-${randomUUID()}`;
    const copy = await recovery.copy(saveId,destination);
    expect(copy.saveId).toBe(saveId);
    expect(copy.usable,copy.diagnostics.join("; ")).toBe(true);
    const loaded = await recovery.loadCopy(destination);
    expect(loaded.save.current_club_id).toBe(a);
    expect(loaded.tables.save_controlled_club_history).toHaveLength(3);
    const missingBase=structuredClone(loaded);
    missingBase.sharedWorldBase!.sourceSha256="f".repeat(64);
    const verificationClient=await admin.connect();
    try {
      await expect(recovery["ensurePreparedBaseAvailable"](verificationClient,missingBase))
        .rejects.toThrow("RECOVERY_PREPARED_BASE_UNAVAILABLE");
    } finally { verificationClient.release(); }
    const miniClubs=(await admin.query<{row:SnapshotRow}>(
      "SELECT to_jsonb(c) row FROM catalog_clubs c WHERE source_sha256=$1 AND id=ANY($2::text[])",[source,[a,b]])).rows.map(row=>row.row);
    const divisionIds=[...new Set(miniClubs.map(row=>String(row.division_id)))];
    const countryIds=[...new Set(miniClubs.map(row=>String(row.country_id)))];
    const divisions=(await admin.query<{row:SnapshotRow}>(
      "SELECT to_jsonb(d) row FROM catalog_divisions d WHERE source_sha256=$1 AND id=ANY($2::text[])",[source,divisionIds])).rows.map(row=>row.row);
    const countries=(await admin.query<{row:SnapshotRow}>(
      "SELECT to_jsonb(c) row FROM catalog_countries c WHERE source_sha256=$1 AND id=ANY($2::text[])",[source,countryIds])).rows.map(row=>row.row);
    const v1=structuredClone(loaded);
    v1.save.world_model=1;
    v1.save.world_base_version=null;
    v1.tables.save_worlds![0]!.storage_model="snapshot_v1";
    v1.tables.save_worlds![0]!.world_base_version=null;
    v1.tables.catalog_clubs=miniClubs;
    v1.tables.catalog_divisions=divisions;
    v1.tables.catalog_countries=countries;
    v1.tables.catalog_players=[];
    v1.tables.save_world_clubs=[a,b].map(clubId=>({account_id:accountId,save_id:saveId,
      club_id:clubId,source_sha256:source,balance_cents:"0"}));
    v1.tables.save_world_division_states=(v1.tables.save_world_division_states ?? [])
      .filter(row=>divisionIds.includes(String(row.division_id)));
    delete v1.sharedWorldBase;
    const upgraded=upgradeRecoveryCopy(v1);
    expect(diagnoseSnapshot(upgraded)).toEqual([]);
    expect(upgraded.save).toMatchObject({current_club_id:a,control_epoch:2});
    expect(upgraded.tables.save_controlled_club_history.map(row => ({epoch:row.epoch,club_id:row.club_id})))
      .toEqual([{epoch:0,club_id:a},{epoch:1,club_id:b},{epoch:2,club_id:a}]);
    expect(upgraded.tables.save_controlled_club_history[0]?.command_id).toBeNull();
    expect(upgraded.tables.save_controlled_club_history.slice(1).every(row => typeof row.command_id === "string"))
      .toBe(true);
    expect(loadSaveSnapshot(upgraded).tables.save_finance_ai_payroll_groups?.[0])
      .toMatchObject({club_id:b,control_epoch:0});
    const falsifiedPayroll=structuredClone(upgraded);
    falsifiedPayroll.tables.save_finance_ai_payroll_groups![0]!.inserted_detail_count=1;
    falsifiedPayroll.tables.save_finance_ai_payroll_groups![0]!.inserted_detail_amount_cents="1";
    expect(diagnoseSnapshot(falsifiedPayroll)).toContain("FINANCE_AI_PAYROLL_RECONCILIATION_INVALID");
    const stored = await admin.query<{snapshot:{save:Record<string,unknown>;tables:Record<string,Array<Record<string,unknown>>>}|null;
      storage_mode:string;chunk_count:number|null;total_bytes:string|null}>(
      "SELECT snapshot,storage_mode,chunk_count,total_bytes::text FROM save_recovery_copies WHERE source_save_id=$1 ORDER BY created_at DESC LIMIT 1",[saveId]);
    expect(stored.rows[0]?.snapshot?.save).toMatchObject({club_id:a,current_club_id:a,control_epoch:2});
    expect(stored.rows[0]?.snapshot?.tables.save_controlled_club_history).toHaveLength(3);
    expect(stored.rows[0]?.snapshot?.tables.save_finance_ai_payroll_groups?.[0]).toMatchObject({control_epoch:0});
    await admin.query("DELETE FROM save_recovery_copies WHERE source_save_id=$1",[saveId]);
  }
  // Keep the existing 120 s guard, not a timeout increase. Pre-change focused
  // runs varied from 40.51 s to 185.29 s while serializing the >197 MB v1
  // snapshot; that full-world copy is now covered by the legacy recovery test.
},120000);

test("chunked recovery rejects corruption, oversize manifests and partial writes",async()=>{
  const {accountId,saveId,a}=await fixture(2);
  const recovery=new PostgresSaveRecovery(admin);
  await admin.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
    VALUES($1,$2,$3,$4::jsonb)`,[accountId,saveId,a,JSON.stringify({qaPad:"x".repeat(4*1024*1024+1024)})]);
  const destination=`qa-control-${randomUUID()}`;
  const copy=await recovery.copy(saveId,destination);
  expect(copy.usable,copy.diagnostics.join("; ")).toBe(true);
  const meta=await admin.query<{id:string;storage_mode:string;chunk_count:number;total_bytes:string}>(
    "SELECT id,storage_mode,chunk_count,total_bytes::text FROM save_recovery_copies WHERE destination=$1",[destination]);
  expect(meta.rows[0]?.storage_mode).toBe("chunked");
  expect(meta.rows[0]?.chunk_count).toBeGreaterThan(1);
  expect((await recovery.loadCopy(destination)).save.id).toBe(saveId);
  await admin.query("UPDATE save_recovery_copy_chunks SET sha256=$2 WHERE copy_id=$1 AND ordinal=0",
    [meta.rows[0]!.id,"0".repeat(64)]);
  await expect(recovery.loadCopy(destination)).rejects.toThrow("RECOVERY_CHUNK_HASH_MISMATCH");
  await admin.query("DELETE FROM save_recovery_copy_chunks WHERE copy_id=$1 AND ordinal=0",[meta.rows[0]!.id]);
  await expect(recovery.loadCopy(destination)).rejects.toThrow("RECOVERY_CHUNK_COUNT_MISMATCH");
  await admin.query("DELETE FROM save_recovery_copies WHERE id=$1",[meta.rows[0]!.id]);

  const oversize=`qa-control-oversize-${randomUUID()}`;
  await expect(admin.query(`INSERT INTO save_recovery_copies
    (id,destination,source_save_id,source_account_id,source_revision,source_format_version,
     catalog_version,status,diagnostics,snapshot,storage_mode,chunk_count,total_bytes,payload_sha256)
    VALUES($1,$2,$3,$4,'0',2,$5,'diagnostic','[]'::jsonb,NULL,'chunked',128,536870913,$6)`,
    [randomUUID(),oversize,saveId,accountId,source,"0".repeat(64)])).rejects.toThrow();
  const oversizeCount=await admin.query<{headers:string;chunks:string}>(`SELECT
    (SELECT count(*)::text FROM save_recovery_copies WHERE destination=$1) headers,
    (SELECT count(*)::text FROM save_recovery_copy_chunks x JOIN save_recovery_copies c ON c.id=x.copy_id
      WHERE c.destination=$1) chunks`,[oversize]);
  expect(oversizeCount.rows[0]).toEqual({headers:"0",chunks:"0"});

  const failDestination=`qa-control-fail-${randomUUID()}`;
  const suffix=randomUUID().replaceAll("-","");
  const fn=`qa_chunk_fail_${suffix}`;
  const trigger=`qa_chunk_fail_trigger_${suffix}`;
  await admin.query(`CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.ordinal=0 AND EXISTS(SELECT 1 FROM save_recovery_copies c
      WHERE c.id=NEW.copy_id AND c.destination='${failDestination}') THEN
      RAISE EXCEPTION 'TASK024_CHUNK_ROLLBACK_PROBE'; END IF; RETURN NEW; END $$`);
  try {
    await admin.query(`CREATE TRIGGER ${trigger} AFTER INSERT ON save_recovery_copy_chunks
      FOR EACH ROW EXECUTE FUNCTION ${fn}()`);
    await expect(recovery.copy(saveId,failDestination)).rejects.toThrow("TASK024_CHUNK_ROLLBACK_PROBE");
  } finally {
    await admin.query(`DROP TRIGGER IF EXISTS ${trigger} ON save_recovery_copy_chunks`);
    await admin.query(`DROP FUNCTION ${fn}()`);
  }
  const rolledBack=await admin.query<{headers:string;chunks:string}>(`SELECT
    (SELECT count(*)::text FROM save_recovery_copies WHERE destination=$1) headers,
    (SELECT count(*)::text FROM save_recovery_copy_chunks x JOIN save_recovery_copies c ON c.id=x.copy_id
      WHERE c.destination=$1) chunks`,[failDestination]);
  expect(rolledBack.rows[0]).toEqual({headers:"0",chunks:"0"});
},30000);

async function checkInheritedPayment(context: { accountId: string; saveId: string }, clubId: string,
  settlementId: string, revision: bigint, postingEventId: string) {
  const store = new PostgresFinanceStore(admin);
  const overview = await store.readOverviewData(context,clubId,'2026-02-01','2026-02-01',1,20,true);
  expect(overview?.entries).toContainEqual(expect.objectContaining({
    id: settlementId + ':1', classification: 'Despesa', category: 'salario_funcionarios', cents: '-10000'
  }));
  expect(overview?.composition.categories).toContainEqual({
    category: 'salario_funcionarios', revenueCents: '0', expenseCents: '10000', resultCents: '-10000'
  });
  expect(await new PostgresWorldTimeStore(admin).hasCurrentDayFinanceWork(context,'2026-02-02')).toBe(false);

  const { accountId, saveId } = context;
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    await expect(client.query(`INSERT INTO save_finance_transactions (
      transaction_id,account_id,save_id,source_sha256,transaction_type,game_date,amount_cents,
      source_type,source_id,source_fingerprint,original_transaction_id,command_id,event_id)
      SELECT $4,t.account_id,t.save_id,t.source_sha256,'movement_reversal',t.game_date,t.amount_cents,
        'system.reversal',t.transaction_id::text,t.source_fingerprint,t.transaction_id,e.command_id,e.event_id
      FROM save_finance_transactions t JOIN events e
        ON e.account_id=t.account_id AND e.save_id=t.save_id AND e.event_id=$5
      WHERE t.account_id=$1 AND t.save_id=$2 AND t.transaction_id=$3`,
    [accountId,saveId,settlementId,randomUUID(),postingEventId])).rejects.toMatchObject({
      code: '23514', message: expect.stringContaining('settled obligation transactions cannot be reversed')
    });
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
  const reversalKey = randomUUID();
  await expect(composition.financeApplication.reverse(context,reversalKey,revision,settlementId))
    .rejects.toMatchObject({code:'FINANCE_OBLIGATION_SETTLEMENT_DEPENDENCY'});
  const attempts = await admin.query(`SELECT
    (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND idempotency_key=$3) receipts,
    (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2
      AND original_transaction_id=$4) reversals,
    (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2
      AND event_type='finance.movement-reversed') events`,[accountId,saveId,reversalKey,settlementId]);
  expect(attempts.rows[0]).toEqual({receipts:0,reversals:0,events:0});
  expect((await store.getCareer(context))?.revision).toBe(revision);
  expect(await store.readBalanceCents(context,clubId)).toBe('0');
}

test('daily balances compare opening club identities for empty, duplicate and mismatched requests',async()=>{
  const {accountId,saveId,a,b,context}=await fixture(2);
  await admin.query(`INSERT INTO save_finance_openings(account_id,save_id,source_sha256,club_id,
    opening_balance_cents,opening_source,source_reference)
    VALUES($1,$2,$3,$4,0,'catalog_base_v2','{}'::jsonb)`,[accountId,saveId,source,a]);
  const store=new PostgresFinanceStore(admin);
  const career=await store.getCareer(context);
  if (!career) throw new Error('QA career missing');
  const loader=new PostgresDailyFinanceLoader(admin,store,nodePayloadHasher);
  const {balances:duplicate}=await loader["loadBalances"](context,career,[a,a]);
  expect([...duplicate]).toEqual([[a,0n]]);
  const {balances:mismatched}=await loader["loadBalances"](context,career,[b]);
  const {balances:empty}=await loader["loadBalances"](context,career,[]);
  const expected=await admin.query<{id:string}>('SELECT id FROM catalog_clubs WHERE source_sha256=$1',[source]);
  expect(new Set(mismatched.keys())).toEqual(new Set(expected.rows.map(row=>row.id)));
  expect(empty).toEqual(mismatched);
  expect(empty.get(a)).toBe(0n);
  expect(empty.get(b)).toBe(BigInt(await store.readBalanceCents(context,b)));
});

test('monthly AI posting belongs to the save catalog and a club in that catalog',async()=>{
  const first=await fixture(1), second=await fixture(1);
  const otherCatalog=randomBytes(32).toString('hex');
  const client=await admin.connect();
  try {
    await client.query('BEGIN');
    // Copy the fixture catalog's parent chain in this transaction so the same
    // club ID genuinely exists in a second catalog version.
    for (const table of ['catalog_import_versions','catalog_countries','catalog_divisions','catalog_clubs']) {
      await client.query(`INSERT INTO ${table}
        SELECT (jsonb_populate_record(NULL::${table},to_jsonb(c)||
          jsonb_build_object('source_sha256',$2::text))).*
        FROM ${table} c WHERE source_sha256=$1`,[source,otherCatalog]);
    }
    const insertPosting=`INSERT INTO save_finance_ai_daily_postings(account_id,save_id,source_sha256,
      club_id,competence,due_date,posted_game_date,event_id,tv_cents,tv_count)
      VALUES($1,$2,$3,$4,'2026-01-01','2026-01-31','2026-01-31',$5,1,1)`;
    const eventIds:string[]=[];
    for (const own of [first,second]) {
      const commandId=randomUUID(), eventId=randomUUID();
      eventIds.push(eventId);
      await client.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
        command_type,schema_version,expected_revision,payload_hash)
        VALUES($1,$2,$3,$4,'qa.ai-posting',1,0,$5)`,[commandId,own.accountId,own.saveId,randomUUID(),'0'.repeat(64)]);
      await client.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
        aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
        VALUES($1,$2,$3,$4,$4,1,0,'finance.ai-monthly-posted',1,'2026-01-31',
          '{"clubCount":1,"revenueCents":"1","salaryCents":"0","paidSalaryCents":"0"}')`,
      [eventId,own.accountId,own.saveId,commandId]);
      await client.query('INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)',
        [eventId,own.accountId,own.saveId]);
    }
    const attempts=[
      {label:'absent club',values:[first.accountId,first.saveId,source,randomUUID(),eventIds[0]]},
      {label:'same club in another catalog',values:[first.accountId,first.saveId,otherCatalog,first.b,eventIds[0]]},
      {label:'account and save from different careers',values:[second.accountId,first.saveId,source,first.b,eventIds[0]]}
    ];
    for (const attempt of attempts) {
      await client.query('SAVEPOINT invalid_posting');
      const outcome=await client.query(insertPosting,attempt.values)
        .then(()=> 'accepted',(error: {code:string})=>error.code);
      await client.query('ROLLBACK TO SAVEPOINT invalid_posting');
      expect.soft(outcome,attempt.label).toBe('23503');
    }
    // A bad row must reject the entire statement, even when another save is valid.
    const validBatch = [first,second].map((own,index) => ({
      account:own.accountId, save:own.saveId, club:own.b, event:eventIds[index], posted:'2026-01-31'
    }));
    const batchSql = `INSERT INTO save_finance_ai_daily_postings(account_id,save_id,source_sha256,
      club_id,competence,due_date,posted_game_date,event_id,tv_cents,tv_count)
      SELECT r.account,r.save,$1,r.club,'2026-01-01','2026-01-31',r.posted,r.event,1,1
      FROM jsonb_to_recordset($2::jsonb) r(account uuid,save uuid,club text,event uuid,posted date)`;
    for (const badRow of [{club:second.a},{posted:'2026-02-01'}]) {
      await client.query('SAVEPOINT invalid_batch');
      await expect(client.query(batchSql,[source,JSON.stringify([
        validBatch[0],{...validBatch[1],...badRow}
      ])])).rejects.toMatchObject({code:'23514'});
      await client.query('ROLLBACK TO SAVEPOINT invalid_batch');
    }
    await client.query(batchSql,[source,JSON.stringify(validBatch)]);
    const facts=await client.query(`SELECT save_id,source_sha256,club_id,cash_delta_cents::text AS cash
      FROM save_finance_ai_daily_postings WHERE save_id=ANY($1::uuid[])`,[[first.saveId,second.saveId]]);
    expect(facts.rows).toHaveLength(2);
    for (const own of [first,second]) expect(facts.rows).toContainEqual({
      save_id:own.saveId,source_sha256:source,club_id:own.b,cash:'1'
    });
    await client.query('SAVEPOINT change_catalog');
    await expect(client.query('UPDATE saves SET catalog_version_sha256=$1 WHERE account_id=$2 AND id=$3',
      [otherCatalog,first.accountId,first.saveId]))
      .rejects.toMatchObject({code:'23503',constraint:'ai_daily_posting_save_catalog_fk'});
    await client.query('ROLLBACK TO SAVEPOINT change_catalog');
    await client.query('DELETE FROM saves WHERE account_id=$1 AND id=$2',[first.accountId,first.saveId]);
    const surviving=await client.query(`SELECT save_id FROM save_finance_ai_daily_postings
      WHERE save_id=ANY($1::uuid[])`,[[first.saveId,second.saveId]]);
    expect(surviving.rows).toEqual([{save_id:second.saveId}]);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

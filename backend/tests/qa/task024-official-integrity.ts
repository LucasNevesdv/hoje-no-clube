import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import type { Pool } from "pg";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { readCatalogJson } from "../../src/modules/catalog/infrastructure/json/read-catalog-json.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { PostgresSaveRecovery } from "../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { createBackendComposition } from "../../src/shared/composition.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { loadOfficialAlignmentBundle } from "../../scripts/load-official-alignment-bundle.js";

const official = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
const phase = process.argv[2];
const output = "runner-results/integrity";

async function verifyDestination(db: Pool, runtime: Pool) {
  await verifyDatabaseIdentity(db, "test", "futebas_migrator");
  await verifyDatabaseIdentity(runtime, "test", "futebas_app");
  const identity = (await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker,
    (SELECT system_identifier::text FROM pg_control_system()) cluster
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  assert.deepEqual(identity, { db: "gestor_futebol_test", role: "futebas_migrator", port: 5433,
    owner: "futebas_migrator", marker: "futebas:task-004:test", cluster: process.env.WORLD_TIME_EXPECTED_CLUSTER });
  return identity;
}

async function verifyInventory(db: Pool, prepared: boolean) {
  const rows = (await db.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM save_world_advance_jobs) jobs,
    (SELECT count(*)::int FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()
      AND backend_type='client backend' AND state<>'idle') active_clients,
    (SELECT count(*)::int FROM pg_trigger WHERE tgname LIKE 'qa_t024_%') qa_triggers,
    (SELECT count(*)::int FROM pg_proc WHERE proname LIKE 'qa_t024_%') qa_functions,
    (SELECT count(*)::int FROM catalog_import_versions) imports,
    (SELECT source_sha256 FROM catalog_import_versions WHERE is_active AND status='complete') source,
    (SELECT count(*)::int FROM catalog_countries WHERE source_sha256=$1) countries,
    (SELECT count(*)::int FROM catalog_divisions WHERE source_sha256=$1) divisions,
    (SELECT count(*)::int FROM catalog_clubs WHERE source_sha256=$1) clubs,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches,
    (SELECT count(*)::int FROM catalog_world_base_versions WHERE source_sha256=$1 AND is_current) current_bases`,
    [official])).rows[0];
  console.info("PostgreSQL inventory", JSON.stringify(rows));
  assert.deepEqual(rows, { accounts: 0, saves: 0, copies: 0, jobs: 0, active_clients: 0, qa_triggers: 0,
    qa_functions: 0, imports: prepared ? 1 : 0, source: prepared ? official : null,
    countries: prepared ? 96 : 0, divisions: prepared ? 200 : 0, clubs: prepared ? 3326 : 0,
    players: prepared ? 78405 : 0, matches: prepared ? 8232 : 0, current_bases: prepared ? 1 : 0 });
  return rows;
}

async function prepareTestCatalog(db: Pool) {
  const sourceFile = "data/source/futebas_base_completa.json.gz";
  const source = await readCatalogJson(sourceFile);
  assert.equal(source.sourceSha256, official);
  const format = (source.document as { formato: string }).formato;
  const imported = await new ImportCatalog(new PostgresCatalogStore(db)).execute(
    { sourceSha256: official, sourceBytes: source.sourceBytes, sourceFile, format }, source.document);
  assert.equal(imported.alreadyImported, false);
  await new PostgresIdentityReconciliationStore(db).initializeAssignments(official);
  await loadOfficialAlignmentBundle(db, official);
  await new PostgresWorldBasePreparation(db).prepare(official);
}

async function exerciseRecovery(db: Pool, model: 1 | 2) {
  const app = createBackendComposition("test");
  const accountId = randomUUID();
  const destination = `qa-task024-${randomUUID()}`;
  try {
    // The two selected clubs have no scheduled match before the end of the proof.
    const clubs = await db.query<{ id: string }>(`SELECT DISTINCT c.id FROM catalog_clubs c
      JOIN catalog_world_calendar_templates t ON t.source_sha256=c.source_sha256 AND t.division_id=c.division_id
      WHERE c.source_sha256=$1 AND t.is_default AND t.calendar_type='annual' AND t.world_date='2027-01-01'
      AND EXISTS (SELECT FROM catalog_players p WHERE p.source_sha256=$1 AND p.club_id=c.id)
      AND NOT EXISTS (SELECT FROM catalog_world_match_templates m WHERE m.source_sha256=$1
        AND m.projection_version=t.projection_version AND m.world_date=t.world_date
        AND (m.home_club_id=c.id OR m.away_club_id=c.id) AND m.match_date BETWEEN t.world_date AND '2027-03-01')
      ORDER BY c.id LIMIT 2`, [official]);
    const a = clubs.rows[0]?.id, b = clubs.rows[1]?.id;
    assert.ok(a && b);
    await db.query("INSERT INTO accounts(id) VALUES($1)", [accountId]);
    const created = await app.savesApplication.create(accountId, randomUUID(),
      { managerName: "QA recovery", catalogVersion: official, clubId: a, slotNumber: 1 });
    const context = { accountId, saveId: created.save.id };
    const ids = [accountId, context.saveId];
    if (model === 1) {
      // Select the existing legacy initialization path before the first worker step.
      assert.equal((await db.query(`UPDATE saves SET world_model=1,world_base_version=0
        WHERE account_id=$1 AND id=$2 AND lifecycle_state='initializing' AND world_model=2`, ids)).rowCount, 1);
    }
    for (let step = 0; step < 2000; step++) {
      const result = await app.worldInitializationWorker.runStep({ saveId: context.saveId, batchSize: 2000 });
      if (result.terminal === "ready") break;
      assert.ok(result.claimed && result.terminal !== "failed", JSON.stringify(result));
    }
    assert.equal((await app.savesApplication.get(context))?.status, "ready");
    const advanceThrough = async (target: string) => {
      let state = await app.worldAdvance.state(context);
      while (state.worldDate < target) {
        const request = await app.worldAdvance.request(context, randomUUID(), BigInt(state.revision), state.worldDate);
        assert.ok(request.job && request.job.targetDate > state.worldDate && request.job.targetDate <= target);
        for (let n = 0; n < 1000; n++) {
          const step = await app.worldAdvance.runStep(context.saveId);
          if (!step.claimed || step.status === "completed") break;
          assert.ok(step.status !== "diagnostic" && step.status !== "recoverable", JSON.stringify(step));
        }
        state = await app.worldAdvance.state(context);
        assert.equal(state.job?.status, "completed");
        assert.equal(state.worldDate, request.job.targetDate);
      }
      assert.equal(state.worldDate, target);
      return state;
    };
    const january = await advanceThrough("2027-02-01");
    const key = randomUUID();
    const move = await app.worldAdvance.transitionControlledClub(context, key, BigInt(january.revision), b);
    assert.equal(move.fromClubId, a);
    assert.equal(move.toClubId, b);
    assert.equal(move.epoch, "1");
    assert.equal((await app.worldAdvance.transitionControlledClub(context, key, BigInt(january.revision), b)).replayed, true);
    const final = await advanceThrough("2027-03-01");
    const financeBefore = await app.financeApplication.reconcile(context, b);
    assert.ok(financeBefore?.reconciled);
    const salary = (await db.query<{ members: number; cents: string }>(`SELECT count(*)::int members,
      sum((financial_data->>'salario_mensal')::numeric*100)::bigint::text cents
      FROM catalog_players WHERE source_sha256=$1 AND club_id=$2 AND NOT is_free`, [official,b])).rows[0]!;
    assert.ok(salary.members > 0 && BigInt(salary.cents) > 0n);
    const recovery = new PostgresSaveRecovery(db);
    const copy = await recovery.copy(context.saveId, destination);
    assert.equal(copy.usable, true, JSON.stringify(copy.diagnostics));
    const loaded = await recovery.loadCopy(destination);
    assert.equal(loaded.save.id, context.saveId);
    assert.equal(loaded.save.account_id, accountId);
    assert.equal(loaded.save.world_date, final.worldDate);
    assert.equal(loaded.save.revision, final.revision);
    assert.equal(loaded.save.current_club_id, b);
    assert.equal(Number(loaded.save.control_epoch), 1);
    const tables = loaded.tables;
    assert.equal(tables.save_worlds?.[0]?.storage_model, model === 1 ? "snapshot_v1" : "catalog_base_v2");
    assert.deepEqual(tables.save_controlled_club_history?.map(row => [Number(row.epoch),row.club_id])
      .sort((left,right) => Number(left[0]) - Number(right[0])), [[0,a],[1,b]]);
    if (model === 1) {
      assert.equal(tables.save_world_clubs?.length, 3326);
      assert.equal(tables.save_world_players?.length, 78405);
    } else assert.equal(loaded.sharedWorldBase?.sourceSha256, official);
    const payroll = tables.save_finance_obligations!.filter(row => row.club_id === b && row.source_type === "salary.player");
    assert.ok(!payroll.some(row => row.due_date === "2027-01-31"));
    const detailed = payroll.filter(row => row.due_date === "2027-02-28");
    assert.equal(detailed.length, salary.members);
    assert.equal(detailed.reduce((sum,row) => sum + BigInt(String(row.amount_cents)),0n).toString(), salary.cents);
    const compact = tables.save_finance_ai_daily_postings!.filter(row => row.club_id === b &&
      row.competence === "2027-01-01" && Number(row.player_salary_count) > 0);
    assert.equal(compact.length, 1);
    assert.equal(Number(compact[0]!.player_salary_count), salary.members);
    assert.equal(compact[0]!.player_salary_cents, salary.cents);
    assert.ok(!tables.save_finance_ai_daily_postings!.some(row => row.club_id === b &&
      row.competence === "2027-02-01" && Number(row.player_salary_count) > 0));
    assert.deepEqual(await app.financeApplication.reconcile(context, b), financeBefore);
    assert.equal((await app.worldAdvance.state(context)).revision, final.revision);
    await writeFile(`${output}/recovery-model-${model}.json`, JSON.stringify({ candidate:process.env.CANDIDATE_SHA,
      model, catalog:official, clubs:[a,b], worldDate:final.worldDate, revision:final.revision,
      controlEpoch:move.epoch, januaryAggregate:salary, februaryIndividual:detailed.length,
      reconciledCents:financeBefore.balanceCents, copyUsable:copy.usable }, null, 2));
  } finally {
    try {
      await db.query("DELETE FROM save_recovery_copies WHERE source_account_id=$1 AND destination=$2", [accountId,destination]);
      await db.query("DELETE FROM save_world_player_contracts WHERE account_id=$1", [accountId]);
      await db.query("DELETE FROM save_world_players WHERE account_id=$1", [accountId]);
      await db.query("DELETE FROM accounts WHERE id=$1", [accountId]);
    } finally { await app.close(); }
  }
}

assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(process.env.RUNNER_ENVIRONMENT, "github-hosted");
assert.match(process.env.CANDIDATE_SHA ?? "", /^[a-f0-9]{40}$/);
assert.match(process.env.WORLD_TIME_EXPECTED_CLUSTER ?? "", /^\d{19}$/);
assert.equal(process.env.WORLD_TIME_EXPECTED_PORT, "5433");
assert.ok(["prepare","check","recovery-v1","recovery-v2"].includes(phase ?? ""));
const settings = readTestDatabaseSettings();
for (const [url,role] of [[settings.migratorUrl,"futebas_migrator"],[settings.runtimeUrl,"futebas_app"]] as const) {
  assert.equal(url, `postgresql://${role}@127.0.0.1:5433/gestor_futebol_test`);
}
const db = createPostgresPool(settings.migratorUrl, 3);
const runtime = createPostgresPool(settings.runtimeUrl, 1);
try {
  const identity = await verifyDestination(db, runtime);
  await verifyInventory(db, phase !== "prepare");
  if (phase === "prepare") await prepareTestCatalog(db);
  if (phase === "recovery-v1" || phase === "recovery-v2") await exerciseRecovery(db, phase === "recovery-v1" ? 1 : 2);
  const inventory = await verifyInventory(db, true);
  const migrations = (await db.query("SELECT version,checksum FROM schema_migrations ORDER BY version")).rows;
  await writeFile(`${output}/inventory-${phase}.json`, JSON.stringify({ identity,inventory,migrations,
    candidate:process.env.CANDIDATE_SHA, workflow:process.env.GITHUB_SHA }, null, 2));
} finally { await Promise.all([db.end(),runtime.end()]); }

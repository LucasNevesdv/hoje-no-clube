import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createSaveLifecycleApplication } from "../../src/modules/save-context/application/use-cases/manage-saves.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { nodeIdGenerator, nodeIdempotentSaveIdGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { createBackendComposition } from "../../src/shared/composition.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";

const [port, cluster, manifestPath, requestedTrials = "5", sampleDate = "2027-07-29"] = process.argv.slice(2);
assert(port && new Set(["55457", "55458"]).has(port));
assert(cluster && /^\d{19}$/.test(cluster));
assert(manifestPath?.endsWith(".private.json"));
assert(new Set(["2027-07-29", "2027-07-30", "2027-07-31"]).has(sampleDate));
const trials = Number(requestedTrials);
assert(Number.isInteger(trials) && trials >= 1 && trials <= 20);
const settings = readTestDatabaseSettings();
for (const url of [settings.runtimeUrl, settings.migratorUrl]) assert.equal(new URL(url).host, "127.0.0.1:" + port);
const admin = createPostgresPool(settings.migratorUrl, 1);
const runtime = createPostgresPool(settings.runtimeUrl, 1);
const app = createBackendComposition("test");
const catalogVersion = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
const startDate = "2027-07-01";
try {
  await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
  await verifyDatabaseIdentity(runtime, "test", "futebas_app");
  const { rows: [identity] } = await admin.query("SELECT system_identifier::text AS id FROM pg_control_system()");
  assert.equal(identity?.id, cluster);
  const { rows: [base] } = await admin.query("SELECT club_count,player_count,match_count,rules_version,projection_version " +
    "FROM catalog_world_base_versions WHERE source_sha256=$1 AND is_current", [catalogVersion]);
  assert.deepEqual(base, { club_count: 3326, player_count: 78405, match_count: 8232, rules_version: 2, projection_version: 1 });
  const { rows: [{ id: clubId }] } = await admin.query<{ id: string }>("SELECT home_club_id AS id FROM catalog_world_match_templates " +
    "WHERE source_sha256=$1 AND projection_version=1 AND edition_id LIKE 'de-bundesliga-2027-28%' ORDER BY match_date,match_id LIMIT 1", [catalogVersion]);
  assert(clubId);
  const saves = createSaveLifecycleApplication(new PostgresUnitOfWork(runtime), {
    ids: nodeIdGenerator, saveIds: nodeIdempotentSaveIdGenerator, payloadHasher: nodePayloadHasher,
    initializationSeeds: { next: () => Buffer.alloc(32, 0x2a) }
  });
  const cases = [];
  for (let trial = 1; trial <= trials; trial++) {
    const login = "qa_t029_clock_" + randomUUID().replaceAll("-", "");
    const password = randomBytes(20).toString("hex") + "V8!";
    await app.authApplication.createInitialAccount(login, password);
    const { rows: [account] } = await admin.query<{ account_id: string }>(
      "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [login]);
    assert(account);
    const { save } = await saves.create(account.account_id, randomUUID(), {
      managerName: "QA relógio TASK-029", catalogVersion, clubId, slotNumber: 1
    });
    const scope = { accountId: account.account_id, saveId: save.id };
    for (let step = 0; step < 300; step++) {
      const result = await app.worldInitializationWorker.runStep({ saveId: save.id });
      if (!result.claimed || result.terminal) break;
    }
    assert.equal((await app.savesApplication.get(scope))?.status, "ready");
    let state = await app.worldAdvance.state(scope);
    assert.equal(state.worldDate, startDate);
    assert(!state.nextMatch || state.nextMatch.date > "2027-08-01");
    let days = 0;
    while (state.worldDate < sampleDate) {
      const expected = new Date(Date.parse(state.worldDate + "T12:00:00Z") + 86_400_000).toISOString().slice(0, 10);
      const accepted = await app.worldAdvance.request(scope, randomUUID(), BigInt(state.revision), state.worldDate);
      assert.equal(accepted.job?.targetDate, expected);
      for (let step = 0; step < 200; step++) {
        const result = await app.worldAdvance.runStep(save.id);
        if (result.status === "completed") break;
        assert(result.claimed && result.status === "running");
      }
      state = await app.worldAdvance.state(scope);
      assert.equal(state.worldDate, expected);
      days++;
    }
    assert.equal(days, Number(sampleDate.slice(-2)) - 1);
    cases.push({ trial, login, password, saveId: save.id });
    console.info(JSON.stringify({ trial, start: sampleDate, days, revision: state.revision }));
  }
  await writeFile(manifestPath, JSON.stringify({ catalogVersion, start: sampleDate, cases }), { flag: "wx", mode: 0o600 });
} finally {
  await Promise.all([admin.end(), runtime.end(), app.close()]);
}

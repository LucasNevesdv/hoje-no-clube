import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { closeSync, openSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { createBackendComposition } from "../../src/shared/composition.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";

const [port, cluster, manifestPath, profilePath, workerLog] = process.argv.slice(2);
assert(port === "55457" || port === "55458");
assert.equal(cluster, port === "55457" ? "7724722903133410308" : "7724723439810978440");
assert(manifestPath?.endsWith(".private.json") && profilePath?.endsWith(".json") && workerLog?.endsWith(".log"));
assert(!process.env.FUTEBAS_PERF_PROFILE_FILE, "O perfil começa no subprocesso após enfileirar a data");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  catalogVersion: string; start: string; cases: { login: string; saveId: string }[]
};
assert.equal(manifest.catalogVersion, "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987");
assert(manifest.start === "2027-01-30" || manifest.start === "2027-07-30");
assert.equal(manifest.cases.length, 1);
const item = manifest.cases[0]!;
assert.match(item.login, /^qa_t029_clock_[a-f0-9]{32}$/);
assert.match(item.saveId, /^[a-f0-9-]{36}$/);
const settings = readTestDatabaseSettings();
for (const url of [settings.migratorUrl, settings.runtimeUrl]) {
  assert.equal(new URL(url).host, `127.0.0.1:${port}`);
  assert.equal(new URL(url).pathname, "/gestor_futebol_test");
}
const guard = createPostgresPool(settings.migratorUrl, 1);
const app = createBackendComposition("test");
try {
  await verifyDatabaseIdentity(guard, "test", "futebas_migrator");
  await app.verifyRuntimeDatabase();
  const { rows: [identity] } = await guard.query("SELECT system_identifier::text AS id FROM pg_control_system()");
  assert.equal(identity?.id, cluster);
  const { rows: [save] } = await guard.query(`SELECT s.account_id, w.world_date::text, s.revision::text,
      (SELECT count(*)::int FROM save_world_advance_jobs j WHERE j.account_id=s.account_id AND j.save_id=s.id
        AND j.status IN ('accepted','running','recoverable','diagnostic')) AS active
    FROM saves s JOIN save_worlds w ON (w.account_id,w.save_id)=(s.account_id,s.id)
    JOIN account_credentials a ON a.account_id=s.account_id
    WHERE s.id=$1 AND a.login_normalized=$2 AND s.lifecycle_state='ready' AND s.catalog_version_sha256=$3`,
  [item.saveId, item.login, manifest.catalogVersion]);
  assert(save);
  assert.equal(save.world_date, manifest.start);
  assert.equal(save.active, 0);
  const scope = { accountId: save.account_id, saveId: item.saveId };
  const accepted = await app.worldAdvance.request(scope, randomUUID(), BigInt(save.revision), manifest.start);
  const expected = manifest.start.replace(/30$/, "31");
  assert.equal(accepted.job?.targetDate, expected);
  const fd = openSync(workerLog, "wx", 0o600);
  try {
    const worker = spawnSync(process.execPath, ["--trace-gc", "--import", "tsx", "backend/src/workers/main.ts",
      "--target=test", "--once", `--save-id=${item.saveId}`], {
      env: { ...process.env, FUTEBAS_PERF_PROFILE_FILE: profilePath, FUTEBAS_AI_PREPARE_BACKGROUND: "0" },
      stdio: ["ignore", fd, fd], timeout: 90_000
    });
    if (worker.error) throw new Error("Worker diagnóstico não concluiu", { cause: worker.error });
    assert.equal(worker.status, 0);
  } finally {
    closeSync(fd);
  }
  const confirmed = await app.worldAdvance.state(scope);
  assert.equal(confirmed.worldDate, expected);
  console.info(JSON.stringify({ date: expected, confirmed: true, port, profile: profilePath }));
} finally {
  await Promise.all([guard.end(), app.close()]);
}

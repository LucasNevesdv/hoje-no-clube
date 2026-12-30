import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { readCatalogJson } from "../../src/modules/catalog/infrastructure/json/read-catalog-json.js";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { OFFICIAL_CATALOG_COUNTS } from "../../src/modules/catalog/domain/model.js";
import { ImportCatalog } from "../../src/modules/catalog/application/index.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { loadOfficialAlignmentBundle } from "../../scripts/load-official-alignment-bundle.js";

const [systemId, output] = process.argv.slice(2);
assert.equal(systemId, "7725132425213907052"); assert.ok(output); assert.ok(!existsSync(".env"));
const settings = readTestDatabaseSettings();
for (const value of [settings.runtimeUrl, settings.migratorUrl, process.env.DATABASE_ADMIN_URL!]) {
  const url = new URL(value); assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.port, "55478");
}
const admin = createPostgresPool(process.env.DATABASE_ADMIN_URL!, 1);
const migrator = createPostgresPool(settings.migratorUrl, 2), runtime = createPostgresPool(settings.runtimeUrl, 2);
try {
  const identity = (await admin.query<{ id: string; port: number; directory: string }>("SELECT (SELECT system_identifier::text FROM pg_control_system()) AS id,inet_server_port() AS port,current_setting('data_directory') AS directory")).rows[0]!;
  assert.equal(identity.id, systemId); assert.equal(identity.port, 55478); assert.equal(identity.directory, "C:/w/t030-runs/pg55478/data");
  await verifyDatabaseIdentity(migrator, "test", "futebas_migrator"); await verifyDatabaseIdentity(runtime, "test", "futebas_app");
  const before = (await migrator.query("SELECT (SELECT count(*)::int FROM accounts) AS accounts,(SELECT count(*)::int FROM saves) AS saves")).rows[0];
  assert.deepEqual(before, { accounts: 0, saves: 0 });
  const source = await readCatalogJson("data/source/futebas_base_completa.json.gz");
  assert.equal(source.sourceSha256, "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987");
  const valid = validateCatalog(source.document);
  for (const [key, value] of Object.entries(OFFICIAL_CATALOG_COUNTS)) assert.equal(valid.counts[key as keyof typeof valid.counts], value);
  const imported = await new ImportCatalog(new PostgresCatalogStore(migrator, runtime, false)).execute({ sourceSha256: source.sourceSha256,
    sourceFile: "data/source/futebas_base_completa.json.gz", sourceBytes: source.sourceBytes, format: valid.document.formato }, source.document);
  await new PostgresIdentityReconciliationStore(migrator).initializeAssignments(source.sourceSha256);
  const alignments = await loadOfficialAlignmentBundle(migrator, source.sourceSha256);
  const prepared = await new PostgresWorldBasePreparation(migrator).prepare(source.sourceSha256);
  const after = (await migrator.query("SELECT (SELECT count(*)::int FROM accounts) AS accounts,(SELECT count(*)::int FROM saves) AS saves,(SELECT count(*)::int FROM catalog_clubs WHERE source_sha256=$1) AS clubs,(SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) AS players", [source.sourceSha256])).rows[0];
  assert.equal(after.accounts, 0); assert.equal(after.saves, 0); assert.equal(after.clubs, 3326); assert.equal(after.players, 78405);
  const proof = { purpose: "C20 setup only, not timed sports calculation", identity, sourceSha256: source.sourceSha256, counts: valid.counts, imported, alignments, prepared, before, after };
  writeFileSync(output, JSON.stringify(proof, null, 2) + "\n", { flag: "wx" }); console.info(JSON.stringify({ after, catalog: source.sourceSha256 }));
} finally { await Promise.all([admin.end(), migrator.end(), runtime.end()]); }

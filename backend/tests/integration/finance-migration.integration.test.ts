import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";

const migrationDirectory = resolve("backend/migrations");
let admin: Pool;
const scopedPools: Pool[] = [];
const schemas: string[] = [];
let legacyDirectory = "";

async function createSchemaPools(schema: string): Promise<{ migrator: Pool; runtime: Pool }> {
  if (!/^[a-z][a-z0-9_]{3,62}$/.test(schema)) throw new Error("Nome de schema de teste inválido.");
  await admin.query(`CREATE SCHEMA ${schema}`);
  schemas.push(schema);
  const settings = readTestDatabaseSettings();
  const migrator = new Pool({ connectionString: settings.migratorUrl, options: `-c search_path=${schema}`, max: 2 });
  const runtime = new Pool({ connectionString: settings.runtimeUrl, options: `-c search_path=${schema}`, max: 2 });
  scopedPools.push(migrator, runtime);
  await verifyDatabaseIdentity(migrator, "test", "futebas_migrator");
  await verifyDatabaseIdentity(runtime, "test", "futebas_app");
  return { migrator, runtime };
}

beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  admin = new Pool({ connectionString: settings.migratorUrl, max: 2 });
  await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
}, 20_000);

afterAll(async () => {
  await Promise.all(scopedPools.map((pool) => pool.end()));
  if (admin) {
    for (const schema of schemas) {
      if (!/^[a-z][a-z0-9_]{3,62}$/.test(schema)) throw new Error("Recusa a limpeza de schema fora do padrão do teste.");
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    }
    await admin.end();
  }
  if (legacyDirectory) {
    const target = resolve(legacyDirectory);
    const tempRoot = resolve(tmpdir()) + sep;
    if (!target.startsWith(tempRoot)) throw new Error("Recusa a limpeza do diretório de migrations fora do diretório temporário.");
    await rm(target, { recursive: true, force: true });
  }
});

it("provisiona o esquema novo e atualiza um mundo snapshot sem duplicar nem reiniciar a carreira", async () => {
  const freshSchema = `task020_new_${randomUUID().replaceAll("-", "")}`;
  const fresh = await createSchemaPools(freshSchema);
  const freshRun = await runMigrations(fresh.migrator, "test", migrationDirectory);
  const migrationVersions = (await readdir(migrationDirectory))
    .filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/i.test(name))
    .map((name) => basename(name, ".sql"))
    .sort();
  expect(freshRun.applied).toEqual(migrationVersions);
  expect(freshRun.versions).toEqual(migrationVersions);
  await fresh.migrator.query(`GRANT USAGE ON SCHEMA ${freshSchema} TO futebas_app`);
  const tablePrivileges = await fresh.runtime.query<{ select_ok: boolean; insert_ok: boolean; update_ok: boolean; delete_ok: boolean }>(
    `SELECT has_table_privilege(current_user,'${freshSchema}.save_finance_openings','SELECT') AS select_ok,
            has_table_privilege(current_user,'${freshSchema}.save_finance_openings','INSERT') AS insert_ok,
            has_table_privilege(current_user,'${freshSchema}.save_finance_openings','UPDATE') AS update_ok,
            has_table_privilege(current_user,'${freshSchema}.save_finance_openings','DELETE') AS delete_ok`
  );
  expect(tablePrivileges.rows[0]).toEqual({ select_ok: true, insert_ok: true, update_ok: false, delete_ok: false });
  expect((await fresh.runtime.query("SELECT count(*)::int AS count FROM save_finance_transactions")).rows[0]?.count).toBe(0);
  const obligationPrivileges = await fresh.runtime.query<{ read_terms: boolean; insert_rows: boolean; mutate_state: boolean; mutate_terms: boolean; delete_rows: boolean; truncate_rows: boolean }>(
    `SELECT has_table_privilege(current_user,'${freshSchema}.save_finance_obligations','SELECT') AS read_terms,
            has_table_privilege(current_user,'${freshSchema}.save_finance_obligations','INSERT') AS insert_rows,
            has_column_privilege(current_user,'${freshSchema}.save_finance_obligations','state','UPDATE') AS mutate_state,
            has_column_privilege(current_user,'${freshSchema}.save_finance_obligations','amount_cents','UPDATE') AS mutate_terms,
            has_table_privilege(current_user,'${freshSchema}.save_finance_obligations','DELETE') AS delete_rows,
            has_table_privilege(current_user,'${freshSchema}.save_finance_obligations','TRUNCATE') AS truncate_rows`
  );
  expect(obligationPrivileges.rows[0]).toEqual({ read_terms: true, insert_rows: true, mutate_state: true, mutate_terms: false, delete_rows: false, truncate_rows: false });
  await expect(fresh.runtime.query("UPDATE save_finance_obligations SET amount_cents=1 WHERE false")).rejects.toMatchObject({ code: "42501" });
  await expect(fresh.runtime.query("DELETE FROM save_finance_obligations WHERE false")).rejects.toMatchObject({ code: "42501" });

  const oldSchema = `task020_old_${randomUUID().replaceAll("-", "")}`;
  const old = await createSchemaPools(oldSchema);
  legacyDirectory = await mkdtemp(join(tmpdir(), "futebas-task020-migrations-"));
  const oldMigrations = (await readdir(migrationDirectory))
    .filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/i.test(name) && name < "0020_finance_ledger.sql")
    .sort();
  for (const name of oldMigrations) await copyFile(join(migrationDirectory, name), join(legacyDirectory, basename(name)));
  const oldRun = await runMigrations(old.migrator, "test", legacyDirectory);
  expect(oldRun.versions).toHaveLength(19);

  const accountId = randomUUID();
  const saveId = randomUUID();
  const sourceSha256 = createHash("sha256").update(randomUUID()).digest("hex");
  await old.migrator.query("INSERT INTO accounts(id) VALUES($1)", [accountId]);
  await old.migrator.query(
    `INSERT INTO catalog_import_versions(source_sha256,source_file,source_bytes,format,status,is_active,expected_counts,imported_counts,completed_at)
     VALUES($1,'task020-legacy-test.json',1,'futebas-paises-enriquecidos-v2','complete',false,'{}'::jsonb,'{}'::jsonb,clock_timestamp())`,
    [sourceSha256]
  );
  await old.migrator.query(
    `INSERT INTO catalog_countries(source_sha256,id,name,source_season,source_file,economic_parameters,extra_fields)
     VALUES($1,'legacy-country','Legacy Testland','2026','test','{}'::jsonb,'{}'::jsonb)`,
    [sourceSha256]
  );
  await old.migrator.query(
    `INSERT INTO catalog_divisions(source_sha256,id,country_id,name,competition_season,pyramid_level,source_order,competition_financial_parameters,extra_fields)
     VALUES($1,'legacy-division','legacy-country','Legacy Test League','2027',1,0,'{}'::jsonb,'{}'::jsonb)`,
    [sourceSha256]
  );
  await old.migrator.query(
    `INSERT INTO catalog_clubs(source_sha256,id,country_id,division_id,name,source_order,reputation,top18_roster_strength,financial_data,initial_academy_data,extra_fields)
     VALUES($1,'legacy-club-a','legacy-country','legacy-division','Legacy A',0,NULL,NULL,'{"caixa_inicial":"0"}'::jsonb,'{}'::jsonb,'{}'::jsonb),
           ($1,'legacy-club-b','legacy-country','legacy-division','Legacy B',1,NULL,NULL,'{"caixa_inicial":"0"}'::jsonb,'{}'::jsonb,'{}'::jsonb)`,
    [sourceSha256]
  );
  const seed = Buffer.alloc(32, 7);
  await old.migrator.query(
    `INSERT INTO saves(id,account_id,revision,name,catalog_version_sha256,club_id,world_date,initialization_completed_at,last_persisted_at,lifecycle_state,manager_name,world_base_version,rules_version,random_seed,world_model)
     VALUES($1,$2,7,'Legacy Save',$3,'legacy-club-a','2027-01-01',clock_timestamp(),clock_timestamp(),'ready','Legacy Manager',0,1,$4,1)`,
    [saveId, accountId, sourceSha256, seed]
  );
  await old.migrator.query(
    `INSERT INTO save_worlds(account_id,save_id,source_sha256,selected_club_id,world_date,world_date_precision,random_seed,status,initialized_at,storage_model)
     VALUES($1,$2,$3,'legacy-club-a','2027-01-01','exact',$4,'ready',clock_timestamp(),'snapshot_v1')`,
    [accountId, saveId, sourceSha256, seed]
  );
  await old.migrator.query(
    `INSERT INTO save_world_clubs(account_id,save_id,club_id,source_sha256,balance_cents)
     VALUES($1,$2,'legacy-club-a',$3,123456),($1,$2,'legacy-club-b',$3,0)`,
    [accountId, saveId, sourceSha256]
  );

  const update = await runMigrations(old.migrator, "test", migrationDirectory);
  expect(update.applied).toEqual(migrationVersions.filter((version) => version >= "0020_finance_ledger"));
  expect(update.versions).toEqual(migrationVersions);
  await old.migrator.query(`GRANT USAGE ON SCHEMA ${oldSchema} TO futebas_app`);
  const openings = await old.runtime.query<{ club_id: string; opening_balance_cents: string; opening_source: string }>(
    `SELECT club_id,opening_balance_cents::text,opening_source FROM save_finance_openings WHERE account_id=$1 AND save_id=$2 ORDER BY club_id`,
    [accountId, saveId]
  );
  expect(openings.rows).toEqual([
    { club_id: "legacy-club-a", opening_balance_cents: "123456", opening_source: "legacy_snapshot_transition" },
    { club_id: "legacy-club-b", opening_balance_cents: "0", opening_source: "legacy_snapshot_transition" }
  ]);
  await runMigrations(old.migrator, "test", migrationDirectory);
  expect((await old.runtime.query("SELECT count(*)::int AS count FROM save_finance_openings WHERE account_id=$1 AND save_id=$2", [accountId, saveId])).rows[0]?.count).toBe(2);
  const preserved = await old.runtime.query<{ revision: string; world_date: string; manager_name: string; world_model: number }>(
    "SELECT revision::text,world_date::text,manager_name,world_model FROM saves WHERE account_id=$1 AND id=$2", [accountId, saveId]
  );
  expect(preserved.rows[0]).toEqual({ revision: "7", world_date: "2027-01-01", manager_name: "Legacy Manager", world_model: 1 });
}, 60_000);

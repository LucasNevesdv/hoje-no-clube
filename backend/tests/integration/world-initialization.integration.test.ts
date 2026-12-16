import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSaveLifecycleApplication } from "../../src/modules/save-context/application/use-cases/manage-saves.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { nodeIdGenerator, nodeIdempotentSaveIdGenerator, nodeInitializationSeedGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";

const migrationDirectory = resolve("backend/migrations");
const fixturePath = resolve("backend/tests/fixtures/catalog/catalog-small-v1.json");
const accountId = randomUUID();
let pool: Pool;
let migratorPool: Pool;
let saves: ReturnType<typeof createSaveLifecycleApplication>;
let catalogVersion: string;
let failureCatalogVersion: string | null = null;
let activeCatalogVariantVersion: string | null = null;
let previousActiveCatalogVersion: string | null = null;

async function importCatalogVariant(label: string, activate: boolean): Promise<string> {
  const source = JSON.parse((await readFile(fixturePath)).toString("utf8")) as Record<string, unknown>;
  source._fixture = { ...(source._fixture as Record<string, unknown>), variant: label };
  const bytes = Buffer.from(JSON.stringify(source));
  const sourceSha256 = createHash("sha256").update(bytes).digest("hex");
  const validated = validateCatalog(source);
  await new ImportCatalog(new PostgresCatalogStore(migratorPool, pool, activate)).execute({
    sourceSha256,
    sourceFile: `integration-test/${label}.json`,
    sourceBytes: bytes.byteLength,
    format: validated.document.formato
  }, validated.document, false);
  return sourceSha256;
}

async function removeCatalogVersion(sourceSha256: string): Promise<void> {
  for (const table of ["catalog_world_match_templates","catalog_world_edition_templates","catalog_world_calendar_templates","catalog_world_club_base","catalog_world_player_base"]) {
    await migratorPool.query(`DELETE FROM ${table} WHERE source_sha256=$1`,[sourceSha256]);
  }
  await migratorPool.query("DELETE FROM catalog_world_base_versions WHERE source_sha256=$1",[sourceSha256]);
  await migratorPool.query("DELETE FROM catalog_players WHERE source_sha256 = $1", [sourceSha256]);
  await migratorPool.query("DELETE FROM catalog_clubs WHERE source_sha256 = $1", [sourceSha256]);
  await migratorPool.query("DELETE FROM catalog_divisions WHERE source_sha256 = $1", [sourceSha256]);
  await migratorPool.query("DELETE FROM catalog_countries WHERE source_sha256 = $1", [sourceSha256]);
  await migratorPool.query("DELETE FROM catalog_root_data WHERE source_sha256 = $1", [sourceSha256]);
  await migratorPool.query("DELETE FROM catalog_import_versions WHERE source_sha256 = $1 AND is_active = false", [sourceSha256]);
}

async function runRealWorker(args: string[]): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [
      "--import", "tsx", "backend/src/workers/main.ts", ...args
    ], { cwd: process.cwd(), env: process.env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code !== 0) reject(new Error(`Worker real encerrou com código ${String(code)}: ${output.slice(-1000)}`));
      else resolvePromise(output);
    });
  });
}

async function createSave(clubId: string, suffix: string): Promise<string> {
  const created = await saves.create(accountId, `world-init-${suffix}-${randomUUID()}`, {
    name: `Fixture ${suffix}`,
    catalogVersion,
    clubId
  });
  // These legacy pipeline tests exercise resumable snapshot_v1 saves.
  await pool.query("UPDATE saves SET world_model=1 WHERE id=$1", [created.save.id]);
  return created.save.id;
}

async function lifecycle(saveId: string): Promise<{ state: string; revision: string; slot: number | null; worldDate: string | null }> {
  const result = await pool.query<{ lifecycle_state: string; revision: string; slot_number: number | null; world_date: string | null }>(
    `SELECT s.lifecycle_state, s.revision::text, slots.slot_number, s.world_date::text
     FROM saves s LEFT JOIN account_save_slots slots ON slots.account_id = s.account_id AND slots.save_id = s.id
     WHERE s.account_id = $1 AND s.id = $2`, [accountId, saveId]
  );
  const row = result.rows[0];
  if (!row) throw new Error("O save de teste não foi encontrado.");
  return { state: row.lifecycle_state, revision: row.revision, slot: row.slot_number, worldDate: row.world_date };
}

describe("inicialização retomável de mundo em PostgreSQL", () => {
  beforeAll(async () => {
    const settings = readTestDatabaseSettings();
    pool = createPostgresPool(settings.runtimeUrl, 5);
    migratorPool = createPostgresPool(settings.migratorUrl, 1);
    try {
      await verifyDatabaseIdentity(pool, "test", "futebas_app");
      await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
      await runMigrations(migratorPool, "test", migrationDirectory);
    } catch (error) { await migratorPool.end(); await pool.end(); throw error; }
    saves = createSaveLifecycleApplication(new PostgresUnitOfWork(pool), {
      ids: nodeIdGenerator, saveIds: nodeIdempotentSaveIdGenerator, payloadHasher: nodePayloadHasher,
      initializationSeeds: nodeInitializationSeedGenerator
    });
    const fixtureBytes = await readFile(fixturePath);
    const fixtureDocument = JSON.parse(fixtureBytes.toString("utf8")) as Record<string, unknown>;
    const validatedFixture = validateCatalog(fixtureDocument);
    catalogVersion = createHash("sha256").update(fixtureBytes).digest("hex");
    await new ImportCatalog(new PostgresCatalogStore(migratorPool, pool, false)).execute({
      sourceSha256: catalogVersion,
      sourceFile: "backend/tests/fixtures/catalog/catalog-small-v1.json",
      sourceBytes: fixtureBytes.byteLength,
      format: validatedFixture.document.formato
    }, validatedFixture.document, false);
    await new PostgresIdentityReconciliationStore(migratorPool).initializeAssignments(catalogVersion);
    await new PostgresWorldBasePreparation(migratorPool).prepare(catalogVersion);
    await pool.query("INSERT INTO accounts (id) VALUES ($1)", [accountId]);
  }, 30_000);

  afterAll(async () => {
    if (!pool) return;
    await migratorPool.query("DELETE FROM accounts WHERE id = $1", [accountId]);
    if (activeCatalogVariantVersion) {
      await migratorPool.query(
        "UPDATE catalog_import_versions SET is_active = false WHERE source_sha256 = $1 AND is_active",
        [activeCatalogVariantVersion]
      );
      if (previousActiveCatalogVersion) {
        const restored = await migratorPool.query(
          "UPDATE catalog_import_versions SET is_active = true WHERE source_sha256 = $1 AND status = 'complete'",
          [previousActiveCatalogVersion]
        );
        if (restored.rowCount !== 1) throw new Error("Catálogo anteriormente ativo não pôde ser restaurado.");
      }
      await removeCatalogVersion(activeCatalogVariantVersion);
    }
    if (failureCatalogVersion) {
      await removeCatalogVersion(failureCatalogVersion);
    }
    await migratorPool.end();
    await pool.end();
  });

  it("inicializa datas anuais e cruzadas, persiste etapas, retoma sem duplicação e isola cada save", async () => {
    const annualA = await createSave("fixture-club-northvale", "annual-a");
    const annualB = await createSave("fixture-club-northvale", "annual-b");
    const crossed = await createSave("fixture-club-lakeside", "crossed");
    const oddRoster = await createSave("fixture-club-eastfield", "odd");
    const activeBefore = await migratorPool.query<{ source_sha256: string }>("SELECT source_sha256 FROM catalog_import_versions WHERE is_active");
    previousActiveCatalogVersion = activeBefore.rows[0]?.source_sha256 ?? null;
    activeCatalogVariantVersion = await importCatalogVariant("world-initialization-new-active", true);
    const activeAfterSwitch = await migratorPool.query<{ source_sha256: string }>("SELECT source_sha256 FROM catalog_import_versions WHERE is_active");
    expect(activeAfterSwitch.rows[0]?.source_sha256).toBe(activeCatalogVariantVersion);

    await runRealWorker(["--target=test", `--save-id=${annualA}`, "--max-steps=1"]);
    await runRealWorker(["--target=test", `--save-id=${annualA}`, "--max-steps=1"]);
    const afterInterruption = await pool.query<{ save_state: string; world_state: string; stage: string; cursor_id: string | null; random_seed: Buffer; divisions: string }>(
      `SELECT s.lifecycle_state AS save_state, w.status AS world_state, j.stage, j.cursor_id, j.random_seed,
        (SELECT count(*) FROM save_world_division_states d WHERE d.account_id = j.account_id AND d.save_id = j.save_id) AS divisions
       FROM saves s JOIN save_worlds w ON w.account_id = s.account_id AND w.save_id = s.id
       JOIN save_world_initializations j ON j.account_id = s.account_id AND j.save_id = s.id
       WHERE s.account_id = $1 AND s.id = $2`, [accountId, annualA]
    );
    expect(afterInterruption.rows[0]).toMatchObject({ save_state: "initializing", world_state: "building", stage: "clubs", cursor_id: "fixture-club-northvale", divisions: "2" });
    const persistedClubBatch = await pool.query<{ count: string }>("SELECT count(*) AS count FROM save_world_clubs WHERE account_id = $1 AND save_id = $2", [accountId, annualA]);
    expect(persistedClubBatch.rows[0]?.count).toBe("3");
    const persistedSeed = afterInterruption.rows[0]!.random_seed.toString("hex");
    await runRealWorker(["--target=test", `--save-id=${annualA}`, "--once"]);

    for (const saveId of [annualB, crossed, oddRoster]) {
      await runRealWorker(["--target=test", `--save-id=${saveId}`, "--once"]);
    }
    expect(await lifecycle(annualA)).toMatchObject({ state: "ready", worldDate: "2027-01-01" });
    expect(await lifecycle(annualB)).toMatchObject({ state: "ready", worldDate: "2027-01-01" });
    expect(await lifecycle(crossed)).toMatchObject({ state: "ready", worldDate: "2027-07-01" });
    expect(await lifecycle(oddRoster)).toMatchObject({ state: "ready", worldDate: "2027-01-01" });
    const alignedDivisions = await pool.query<{ save_id: string; division_id: string; world_date: string; temporal_state: string; history_origin: string; played_matches: number }>(
      `SELECT save_id, division_id, world_date::text, temporal_state, history_origin, played_matches
       FROM save_world_division_states WHERE account_id = $1 AND save_id IN ($2, $3)
       ORDER BY save_id, division_id`, [accountId, annualA, crossed]
    );
    expect(alignedDivisions.rows).toHaveLength(4);
    expect(alignedDivisions.rows.filter((row) => row.save_id === annualA).every((row) => row.world_date === "2027-01-01")).toBe(true);
    expect(alignedDivisions.rows.filter((row) => row.save_id === crossed).every((row) => row.world_date === "2027-07-01")).toBe(true);
    expect(alignedDivisions.rows.every((row) => row.history_origin === "catalog_reference" && row.played_matches === 0)).toBe(true);
    const pinnedVersion = await pool.query<{ source_sha256: string }>(
      "SELECT source_sha256 FROM save_worlds WHERE account_id = $1 AND save_id = $2", [accountId, annualA]
    );
    expect(pinnedVersion.rows[0]?.source_sha256).toBe(catalogVersion);

    const resumedSeed = await pool.query<{ seed: Buffer; status: string }>(
      "SELECT random_seed AS seed, status FROM save_world_initializations WHERE account_id = $1 AND save_id = $2", [accountId, annualA]
    );
    expect(resumedSeed.rows[0]?.seed.toString("hex")).toBe(persistedSeed);
    expect(resumedSeed.rows[0]?.status).toBe("completed");

    const annualContracts = await pool.query<{ one: string; two: string; total: string }>(
      `SELECT count(*) FILTER (WHERE years_remaining = 1) AS one,
        count(*) FILTER (WHERE years_remaining = 2) AS two, count(*) AS total
       FROM save_world_player_contracts WHERE account_id = $1 AND save_id = $2 AND club_id = 'fixture-club-northvale'`,
      [accountId, annualA]
    );
    expect(annualContracts.rows[0]).toMatchObject({ one: "1", two: "1", total: "2" });
    const oddContracts = await pool.query<{ years_remaining: number }>(
      "SELECT years_remaining FROM save_world_player_contracts WHERE account_id = $1 AND save_id = $2 AND club_id = 'fixture-club-eastfield'",
      [accountId, oddRoster]
    );
    expect(oddContracts.rows).toHaveLength(1);
    expect([1, 2]).toContain(oddContracts.rows[0]!.years_remaining);
    const otherClubYears = await pool.query<{ years_remaining: number }>(
      "SELECT years_remaining FROM save_world_player_contracts WHERE account_id = $1 AND save_id = $2 AND club_id <> 'fixture-club-northvale'",
      [accountId, annualA]
    );
    expect(otherClubYears.rows.length).toBe(2);
    expect(otherClubYears.rows.every((row) => [2, 3, 4].includes(row.years_remaining))).toBe(true);

    const roster = await pool.query<{ players: string; linked: string; free: string; free_club: string | null; free_contracts: string }>(
      `SELECT count(*) AS players, count(*) FILTER (WHERE club_id IS NOT NULL) AS linked,
        count(*) FILTER (WHERE occurrence_id = 'fixture-player-free') AS free,
        max(club_id) FILTER (WHERE occurrence_id = 'fixture-player-free') AS free_club,
        (SELECT count(*) FROM save_world_player_contracts c WHERE c.account_id = $1 AND c.save_id = $2 AND c.occurrence_id = 'fixture-player-free') AS free_contracts
       FROM save_world_players WHERE account_id = $1 AND save_id = $2`, [accountId, annualA]
    );
    expect(roster.rows[0]).toMatchObject({ players: "5", linked: "4", free: "1", free_club: null, free_contracts: "0" });

    const homonyms = await pool.query<{ occurrence_id: string; person_id: string; club_id: string | null }>(
      `SELECT occurrence_id, person_id, club_id FROM save_world_players
       WHERE account_id = $1 AND save_id = $2 AND occurrence_id IN ('fixture-player-homonym-a', 'fixture-player-homonym-b')
       ORDER BY occurrence_id`, [accountId, annualA]
    );
    expect(homonyms.rows).toHaveLength(2);
    expect(homonyms.rows[0]!.person_id).not.toBe(homonyms.rows[1]!.person_id);
    expect(homonyms.rows[0]!.club_id).not.toBe(homonyms.rows[1]!.club_id);

    const ageProgress = await pool.query<{ annual_age: number; crossed_age: number }>(
      `SELECT annual.age_years AS annual_age, crossed.age_years AS crossed_age
       FROM save_world_players annual JOIN save_world_players crossed
         ON crossed.account_id = annual.account_id AND crossed.occurrence_id = annual.occurrence_id
       WHERE annual.account_id = $1 AND annual.save_id = $2 AND crossed.save_id = $3
         AND annual.occurrence_id = 'fixture-player-homonym-a'`, [accountId, annualA, crossed]
    );
    expect(ageProgress.rows[0]).toEqual({ annual_age: 26, crossed_age: 26 });

    const beforeCatalog = await pool.query<{ balance: string; salary: string }>(
      `SELECT (c.financial_data->>'caixa_inicial')::numeric::text AS balance,
        (p.financial_data->>'salario_mensal')::numeric::text AS salary
       FROM catalog_clubs c JOIN catalog_players p ON p.source_sha256 = c.source_sha256 AND p.club_id = c.id
       WHERE c.source_sha256 = $1 AND c.id = 'fixture-club-northvale' AND p.id = 'fixture-player-homonym-a'`, [catalogVersion]
    );
    await pool.query(
      "UPDATE save_world_clubs SET balance_cents = 1234567 WHERE account_id = $1 AND save_id = $2 AND club_id = 'fixture-club-northvale'",
      [accountId, annualA]
    );
    await pool.query(
      `UPDATE save_world_player_contracts SET years_remaining = 4, monthly_salary_cents = 765432
       WHERE account_id = $1 AND save_id = $2 AND occurrence_id = 'fixture-player-homonym-a'`, [accountId, annualA]
    );
    await pool.query(
      `UPDATE save_world_players SET evolution_state = '{"development_points": 9}'::jsonb
       WHERE account_id = $1 AND save_id = $2 AND occurrence_id = 'fixture-player-homonym-a'`, [accountId, annualA]
    );
    const isolated = await pool.query<{ changed_balance: string; other_balance: string; changed_contract: number; other_contract: number; evolution: Record<string, unknown>; other_evolution: Record<string, unknown>; catalog_balance: string; catalog_salary: string }>(
      `SELECT changed.balance_cents::text AS changed_balance, other.balance_cents::text AS other_balance,
        changed_contract.years_remaining AS changed_contract, other_contract.years_remaining AS other_contract,
        changed_player.evolution_state AS evolution, other_player.evolution_state AS other_evolution,
        (catalog.financial_data->>'caixa_inicial')::numeric::text AS catalog_balance,
        (catalog_player.financial_data->>'salario_mensal')::numeric::text AS catalog_salary
       FROM save_world_clubs changed
       JOIN save_world_clubs other ON other.account_id = changed.account_id AND other.club_id = changed.club_id AND other.save_id = $3
       JOIN save_world_player_contracts changed_contract ON changed_contract.account_id = changed.account_id AND changed_contract.save_id = changed.save_id AND changed_contract.occurrence_id = 'fixture-player-homonym-a'
       JOIN save_world_player_contracts other_contract ON other_contract.account_id = other.account_id AND other_contract.save_id = other.save_id AND other_contract.occurrence_id = changed_contract.occurrence_id
       JOIN save_world_players changed_player ON changed_player.account_id = changed.account_id AND changed_player.save_id = changed.save_id AND changed_player.occurrence_id = changed_contract.occurrence_id
       JOIN save_world_players other_player ON other_player.account_id = other.account_id AND other_player.save_id = other.save_id AND other_player.occurrence_id = changed_contract.occurrence_id
       JOIN catalog_clubs catalog ON catalog.source_sha256 = $4 AND catalog.id = changed.club_id
       JOIN catalog_players catalog_player ON catalog_player.source_sha256 = $4 AND catalog_player.id = changed_contract.occurrence_id
       WHERE changed.account_id = $1 AND changed.save_id = $2 AND changed.club_id = 'fixture-club-northvale'`,
      [accountId, annualA, annualB, catalogVersion]
    );
    expect(isolated.rows[0]).toMatchObject({
      changed_balance: "1234567", other_balance: "5000000", changed_contract: 4,
      other_contract: expect.any(Number), evolution: { development_points: 9 }, other_evolution: {},
      catalog_balance: beforeCatalog.rows[0]!.balance, catalog_salary: beforeCatalog.rows[0]!.salary
    });

    console.info("TASK-012 fixture evidence " + JSON.stringify({
      interruption: { saveState: afterInterruption.rows[0]?.save_state, worldState: afterInterruption.rows[0]?.world_state, persistedStage: afterInterruption.rows[0]?.stage, persistedClubs: persistedClubBatch.rows[0]?.count },
      catalogVersionPinned: pinnedVersion.rows[0]?.source_sha256 === catalogVersion,
      worldDates: { annual: "2027-01-01", crossed: "2027-07-01" },
      otherDivisionsShareSaveDate: true,
      selectedClubEvenSplit: { oneYear: annualContracts.rows[0]?.one, twoYears: annualContracts.rows[0]?.two },
      selectedClubOddSplit: oddContracts.rows[0]?.years_remaining === 1 ? { oneYear: 1, twoYears: 0 } : { oneYear: 0, twoYears: 1 },
      otherClubContractYears: otherClubYears.rows.map((row) => row.years_remaining).sort(),
      freePlayer: { occurrences: Number(roster.rows[0]?.free), contracts: Number(roster.rows[0]?.free_contracts) },
      homonymOccurrenceIds: homonyms.rows.map((row) => row.occurrence_id),
      ageProgress: ageProgress.rows[0],
      isolatedSaveAndCatalog: isolated.rows[0]
    }));

    const initialEvent = await pool.query<{ event_id: string }>(
      "SELECT event_id FROM events WHERE account_id = $1 AND save_id = $2 AND event_type = 'save.initialization-requested' LIMIT 1", [accountId, annualA]
    );
    await pool.query("UPDATE event_outbox SET dispatched_at = NULL WHERE event_id = $1", [initialEvent.rows[0]!.event_id]);
    await runRealWorker(["--target=test", `--save-id=${annualA}`, "--once"]);
    expect(await lifecycle(annualA)).toMatchObject({ state: "ready", worldDate: "2027-01-01" });
    const afterStaleRequest = await pool.query<{ players: string; clubs: string; contracts: string; world_state: string }>(
      `SELECT (SELECT count(*) FROM save_world_players WHERE account_id = $1 AND save_id = $2) AS players,
        (SELECT count(*) FROM save_world_clubs WHERE account_id = $1 AND save_id = $2) AS clubs,
        (SELECT count(*) FROM save_world_player_contracts WHERE account_id = $1 AND save_id = $2) AS contracts,
        (SELECT status FROM save_worlds WHERE account_id = $1 AND save_id = $2) AS world_state`, [accountId, annualA]
    );
    expect(afterStaleRequest.rows[0]).toEqual({ players: "5", clubs: "3", contracts: "4", world_state: "ready" });
  }, 60_000);

  it("marca falha definitiva, libera a vaga e permite recuperação pela transição da TASK-011", async () => {
    const source = JSON.parse((await readFile(fixturePath)).toString("utf8")) as Record<string, unknown>;
    source._fixture = { ...(source._fixture as Record<string, unknown>), variant: "world-initialization-failure" };
    const bytes = Buffer.from(JSON.stringify(source));
    failureCatalogVersion = createHash("sha256").update(bytes).digest("hex");
    const validated = validateCatalog(source);
    await new ImportCatalog(new PostgresCatalogStore(migratorPool, pool, false)).execute({
      sourceSha256: failureCatalogVersion,
      sourceFile: "integration-test/world-initialization-failure.json",
      sourceBytes: bytes.byteLength,
      format: validated.document.formato
    }, validated.document, false);
    const identities = new PostgresIdentityReconciliationStore(migratorPool);
    await identities.initializeAssignments(failureCatalogVersion);
    await new PostgresWorldBasePreparation(migratorPool).prepare(failureCatalogVersion);
    const failureSave = await saves.create(accountId, `world-init-recover-${randomUUID()}`, {
      name: "Fixture recuperável", catalogVersion: failureCatalogVersion, clubId: "fixture-club-lakeside"
    });
    const saveId = failureSave.save.id;
    await pool.query("UPDATE saves SET world_model=1 WHERE id=$1", [saveId]);
    await migratorPool.query(
      "DELETE FROM identity_occurrence_assignments WHERE source_sha256 = $1 AND occurrence_id = 'fixture-player-homonym-a'",
      [failureCatalogVersion]
    );
    await runRealWorker(["--target=test", `--save-id=${saveId}`, "--once"]);
    expect(await lifecycle(saveId)).toMatchObject({ state: "failed", slot: null, worldDate: "2027-07-01" });
    const failedJob = await pool.query<{ status: string; failure_code: string; random_seed: Buffer }>(
      "SELECT status, failure_code, random_seed FROM save_world_initializations WHERE account_id = $1 AND save_id = $2", [accountId, saveId]
    );
    expect(failedJob.rows[0]?.status).toBe("failed");
    expect(failedJob.rows[0]?.failure_code).toBe("IDENTITY_ASSIGNMENT_MISSING");
    const originalSeed = failedJob.rows[0]!.random_seed.toString("hex");

    await identities.initializeAssignments(failureCatalogVersion);
    const failed = await lifecycle(saveId);
    await saves.retryInitialization({ accountId, saveId }, `retry-${randomUUID()}`, BigInt(failed.revision));
    await runRealWorker(["--target=test", `--save-id=${saveId}`, "--once"]);
    expect(await lifecycle(saveId)).toMatchObject({ state: "ready", slot: 5, worldDate: "2027-07-01" });
    const retriedJob = await pool.query<{ status: string; random_seed: Buffer }>(
      "SELECT status, random_seed FROM save_world_initializations WHERE account_id = $1 AND save_id = $2", [accountId, saveId]
    );
    expect(retriedJob.rows[0]?.status).toBe("completed");
    expect(retriedJob.rows[0]?.random_seed.toString("hex")).toBe(originalSeed);
  }, 60_000);
});

import { resolve } from "node:path";
import { DetectIdentityCandidates } from "../src/modules/identity-reconciliation/application/index.js";
import { PostgresIdentityReconciliationStore } from "../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { ImportCatalog, QueryCatalog } from "../src/modules/catalog/application/index.js";
import type { CatalogCounts, SourceObject } from "../src/modules/catalog/domain/model.js";
import { validateCatalog } from "../src/modules/catalog/domain/validate-catalog.js";
import { readCatalogJson } from "../src/modules/catalog/infrastructure/json/read-catalog-json.js";
import { PostgresCatalogStore } from "../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { createPostgresPool } from "../src/modules/save-context/infrastructure/postgres/database-pool.js";
import {
  runMigrations,
  verifyDatabaseIdentity
} from "../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../src/shared/config/database-config.js";

const fixturePath = "backend/tests/fixtures/catalog/catalog-small-v1.json";
const fixtureSourceFile = fixturePath;
const expectedCounts: CatalogCounts = {
  countries: 1,
  divisions: 2,
  clubs: 3,
  linkedPlayers: 4,
  freePlayers: 1,
  playerOccurrences: 5,
  stadiums: 3,
  coaches: 3,
  playerPositions: 6
};

function record(value: unknown, label: string): SourceObject {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`A consulta não retornou ${label}.`);
  }
  return value as SourceObject;
}

function assertCounts(actual: CatalogCounts): void {
  for (const [key, expected] of Object.entries(expectedCounts)) {
    if (actual[key as keyof CatalogCounts] !== expected) {
      throw new Error(
        `Contagem da fixture divergiu em ${key}: esperado ${expected}, recebido ${actual[key as keyof CatalogCounts]}.`
      );
    }
  }
}

async function loadAndVerify(): Promise<void> {
  const read = await readCatalogJson(resolve(fixturePath));
  const validated = validateCatalog(read.document);
  const fixture = record(validated.document._fixture, "marcador de fixture") as {
    id?: unknown;
    kind?: unknown;
    fullCatalogEligible?: unknown;
  };
  if (
    fixture.id !== "catalog-small-v1" ||
    fixture.kind !== "synthetic-test-only" ||
    fixture.fullCatalogEligible !== false
  ) {
    throw new Error("A fixture não está identificada como sintética e exclusiva de teste.");
  }
  assertCounts(validated.counts);

  const settings = readTestDatabaseSettings();
  const runtimePool = createPostgresPool(settings.runtimeUrl, 5);
  const migratorPool = createPostgresPool(settings.migratorUrl, 2);
  try {
    // Confirm both database name/marker and least-privilege roles before migrations or import writes.
    await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    await runMigrations(migratorPool, "test", resolve("backend/migrations"));

    const store = new PostgresCatalogStore(migratorPool, runtimePool);
    const importer = new ImportCatalog(store);
    const metadata = {
      sourceSha256: read.sourceSha256,
      sourceFile: fixtureSourceFile,
      sourceBytes: read.sourceBytes,
      format: validated.document.formato
    };
    const imported = await importer.execute(metadata, validated.document, false);
    assertCounts(imported.counts);

    const active = await store.getActiveImportSummary();
    if (!active || active.sourceSha256 !== read.sourceSha256) {
      throw new Error("A fixture não ficou ativa no banco exclusivo de teste.");
    }
    assertCounts(active.counts);

    const identityScan = await new DetectIdentityCandidates(
      new PostgresIdentityReconciliationStore(migratorPool)
    ).execute();
    if (identityScan.sourceSha256 !== read.sourceSha256 || identityScan.occurrenceCount !== 5) {
      throw new Error("A inicialização das identidades não corresponde à fixture ativa.");
    }

    const queries = new QueryCatalog(store);
    const countries = await queries.listCountriesWithDivisions();
    const country = countries.find((item) => item.id === "fixture-country-testland");
    if (!country || countries.length !== 1 || country.divisions.length !== 2) {
      throw new Error("A consulta de países/divisões não retornou a fixture esperada.");
    }
    const annual = country.divisions.find((item) => item.id === "fixture-division-annual");
    const crossed = country.divisions.find((item) => item.id === "fixture-division-crossed");
    if (!annual || !crossed) {
      throw new Error("A consulta não retornou as duas divisões da fixture.");
    }
    const annualFields = record(annual.extraFields, "metadados da divisão anual");
    const crossedFields = record(crossed.extraFields, "metadados da divisão cruzada");
    if (
      annual.competitionSeason !== "2027" ||
      annualFields.tipo_calendario_teste !== "annual" ||
      crossed.competitionSeason !== "2026/2027" ||
      crossedFields.tipo_calendario_teste !== "crossed" ||
      crossedFields.mes_inicio_temporada !== 7
    ) {
      throw new Error("Os metadados sintéticos dos calendários anual e cruzado não foram consultados.");
    }

    const clubs = await queries.listClubs({
      countryId: country.id,
      divisionId: "fixture-division-annual",
      page: 1,
      pageSize: 10
    });
    const clubIds = clubs.items.map((item) => item.id).sort();
    if (
      clubs.total !== 2 ||
      JSON.stringify(clubIds) !== JSON.stringify(["fixture-club-eastfield", "fixture-club-northvale"])
    ) {
      throw new Error("A consulta por divisão não retornou os dois clubes esperados.");
    }

    const profile = await queries.getClubProfile("fixture-club-northvale");
    if (!profile) throw new Error("O perfil do clube fixture não foi encontrado.");
    const stadium = record(profile.stadium, "estádio");
    const coach = record(profile.coach, "treinador");
    const profileClub = record(profile.club, "clube");
    const clubExtra = record(profileClub.extra_fields, "campos adicionais do clube");
    const testLimits = record(clubExtra.limites_teste, "limites de elenco da fixture");
    const roster = profile.roster;
    if (
      stadium.name !== "Ground Northvale FC" ||
      stadium.estimated_capacity !== 12000 ||
      coach.id !== "fixture-coach-fixture-club-northvale" ||
      testLimits.max_elenco !== 18 ||
      testLimits.max_inscritos !== 16 ||
      !Array.isArray(roster) || roster.length !== 2
    ) {
      throw new Error("A consulta do perfil não preservou estádio, treinador, elenco e metadados de teste.");
    }

    const freePlayers = await queries.listFreePlayers({ page: 1, pageSize: 10 });
    if (
      freePlayers.total !== 1 ||
      freePlayers.items[0]?.id !== "fixture-player-free" ||
      freePlayers.items[0]?.clubId !== null
    ) {
      throw new Error("A consulta de jogadores livres não retornou o registro esperado.");
    }

    const homonymA = await queries.getPlayerById("fixture-player-homonym-a");
    const homonymB = await queries.getPlayerById("fixture-player-homonym-b");
    if (
      !homonymA ||
      !homonymB ||
      homonymA.name !== homonymB.name ||
      homonymA.id === homonymB.id ||
      homonymA.occurrenceId === homonymB.occurrenceId ||
      !homonymA.personId ||
      !homonymB.personId ||
      homonymA.personId === homonymB.personId
    ) {
      throw new Error("Os homônimos não permaneceram consultáveis por ID e com identidades distintas.");
    }

    const replay = await importer.execute(metadata, validated.document, false);
    const activeAfterReplay = await store.getActiveImportSummary();
    if (
      !replay.alreadyImported ||
      JSON.stringify(replay.counts) !== JSON.stringify(imported.counts) ||
      activeAfterReplay?.sourceSha256 !== read.sourceSha256 ||
      JSON.stringify(activeAfterReplay.counts) !== JSON.stringify(active.counts)
    ) {
      throw new Error("A repetição da importação alterou a versão ou as contagens do catálogo de teste.");
    }
    const identityReplay = await new DetectIdentityCandidates(
      new PostgresIdentityReconciliationStore(migratorPool)
    ).execute();
    if (identityReplay.initializedOccurrences !== 0 || identityReplay.occurrenceCount !== 5) {
      throw new Error("A repetição da preparação de identidades criou atribuições duplicadas.");
    }

    console.info(JSON.stringify({
      database: active.databaseName,
      fixture: fixture.id,
      sourceSha256: read.sourceSha256,
      importedThisRun: !imported.alreadyImported,
      replayAlreadyImported: replay.alreadyImported,
      counts: activeAfterReplay.counts,
      queryChecks: {
        countries: countries.length,
        divisions: country.divisions.length,
        clubsInAnnualDivision: clubs.total,
        roster: roster.length,
        coach: coach.name,
        stadiumCapacity: stadium.estimated_capacity,
        freePlayers: freePlayers.total,
        homonymOccurrenceIds: [homonymA.occurrenceId, homonymB.occurrenceId],
        distinctPersonIds: homonymA.personId !== homonymB.personId
      },
      identityCandidates: identityScan.detectedCandidates,
      identityAssignmentsCreated: identityScan.initializedOccurrences
    }, null, 2));
  } finally {
    await Promise.all([runtimePool.end(), migratorPool.end()]);
  }
}

try {
  const operation = process.argv[2];
  if (operation !== undefined && operation !== "verify") {
    throw new Error("Uso: catalog-fixture-cli.ts [verify].");
  }
  await loadAndVerify();
} catch (error) {
  const detail = error instanceof Error ? error.message : "Erro não identificado.";
  console.error(`Fixture de catálogo não concluída: ${detail}`);
  process.exitCode = 1;
}

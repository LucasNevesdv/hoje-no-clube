import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { ImportCatalog, QueryCatalog } from "../src/modules/catalog/application/index.js";
import { validateCatalog } from "../src/modules/catalog/domain/validate-catalog.js";
import { readCatalogJson } from "../src/modules/catalog/infrastructure/json/read-catalog-json.js";
import { PostgresCatalogStore } from "../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { createPostgresPool } from "../src/modules/save-context/infrastructure/postgres/database-pool.js";
import {
  runMigrations,
  verifyDatabaseIdentity
} from "../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import {
  readMigratorDatabaseUrl,
  readRuntimeDatabaseUrl
} from "../src/shared/config/database-config.js";
import { OFFICIAL_CATALOG_COUNTS } from "../src/modules/catalog/domain/model.js";
import { PostgresWorldBasePreparation } from "../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { PostgresIdentityReconciliationStore } from "../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { loadOfficialAlignmentBundle } from "./load-official-alignment-bundle.js";

const sourceFile = existsSync("data/source/futebas_base_completa.json")
  ? "data/source/futebas_base_completa.json"
  : "data/source/futebas_base_completa.json.gz";
const auditFile = "data/source/futebas_auditoria_enriquecimento.json";

interface CatalogAudit {
  contagens?: {
    paises?: number;
    divisoes_grupos?: number;
    clubes?: number;
    registros_jogadores_total?: number;
    jogadores_vinculados?: number;
    livres?: number;
    perfis_treinadores?: number;
  };
  validacao?: {
    json_valido?: boolean;
    contagem_preservada?: boolean;
    ids_unicos?: boolean;
    nomes_vinculos_e_estadios_preservados_salvo_liberacoes?: boolean;
  };
}

function assertMatchesAudit(
  actual: ReturnType<typeof validateCatalog>["counts"],
  audit: CatalogAudit
): void {
  const counts = audit.contagens;
  if (!counts) throw new Error("A auditoria não contém contagens.");
  const expected: Record<string, number | undefined> = {
    paises: actual.countries,
    divisoes_grupos: actual.divisions,
    clubes: actual.clubs,
    registros_jogadores_total: actual.playerOccurrences,
    jogadores_vinculados: actual.linkedPlayers,
    livres: actual.freePlayers,
    perfis_treinadores: actual.coaches
  };
  for (const [key, value] of Object.entries(expected)) {
    if (counts[key as keyof NonNullable<CatalogAudit["contagens"]>] !== value) {
      throw new Error(
        `A contagem ${key} diverge da auditoria: auditoria ${String(counts[key as keyof NonNullable<CatalogAudit["contagens"]>])}, JSON ${String(value)}.`
      );
    }
  }
  if (
    audit.validacao?.json_valido !== true ||
    audit.validacao.contagem_preservada !== true ||
    audit.validacao.ids_unicos !== true ||
    audit.validacao.nomes_vinculos_e_estadios_preservados_salvo_liberacoes !== true
  ) {
    throw new Error("A auditoria existente não confirma as garantias estruturais esperadas.");
  }
}

function assertOfficialCounts(
  counts: ReturnType<typeof validateCatalog>["counts"]
): void {
  for (const [key, expected] of Object.entries(OFFICIAL_CATALOG_COUNTS)) {
    if (counts[key as keyof typeof OFFICIAL_CATALOG_COUNTS] !== expected) {
      throw new Error(
        `Contagem oficial divergente em ${key}: esperado ${expected}, recebido ${counts[key as keyof typeof OFFICIAL_CATALOG_COUNTS]}.`
      );
    }
  }
}

async function importOfficialCatalog(): Promise<void> {
  const sourcePath = resolve(sourceFile);
  const auditPath = resolve(auditFile);
  const read = await readCatalogJson(sourcePath);
  const validated = validateCatalog(read.document);
  assertOfficialCounts(validated.counts);
  const audit = JSON.parse(await readFile(auditPath, "utf8")) as CatalogAudit;
  assertMatchesAudit(validated.counts, audit);

  const pool = createPostgresPool(readMigratorDatabaseUrl("development"), 1);
  try {
    await verifyDatabaseIdentity(pool, "development", "futebas_migrator");
    await runMigrations(pool, "development", resolve("backend/migrations"));
    const store = new PostgresCatalogStore(pool);
    const importer = new ImportCatalog(store);
    const result = await importer.execute(
      {
        sourceSha256: read.sourceSha256,
        sourceFile,
        sourceBytes: read.sourceBytes,
        format: validated.document.formato
      },
      read.document
    );
    await new PostgresIdentityReconciliationStore(pool).initializeAssignments(result.sourceSha256);
    const alignments = await loadOfficialAlignmentBundle(pool, result.sourceSha256);
    const prepared = await new PostgresWorldBasePreparation(pool).prepare(result.sourceSha256);
    console.info(
      `${result.alreadyImported ? "Catálogo já importado" : "Catálogo importado e publicado"}: ${result.sourceSha256}`
    );
    console.info(JSON.stringify(result.counts));
    console.info(`Edições esportivas versionadas: ${JSON.stringify(alignments)}`);
    console.info(`Base do mundo ${prepared.reused ? "reutilizada" : "preparada e publicada"}: ${JSON.stringify(prepared)}`);
  } finally {
    await pool.end();
  }
}

async function prepareWorldBase(): Promise<void> {
  const pool = createPostgresPool(readMigratorDatabaseUrl("development"), 1);
  try {
    await verifyDatabaseIdentity(pool, "development", "futebas_migrator");
    await runMigrations(pool, "development", resolve("backend/migrations"));
    const active = await pool.query<{ source_sha256: string }>(
      "SELECT source_sha256 FROM catalog_import_versions WHERE is_active AND status='complete'"
    );
    const sourceSha256 = active.rows[0]?.source_sha256;
    const alignments = sourceSha256 ? await loadOfficialAlignmentBundle(pool, sourceSha256) : { applied: 0, matched: false };
    if (!sourceSha256) throw new Error("Não há catálogo completo ativo em gestor_futebol_dev.");
    const preparedTableBytes = async () => Number((await pool.query<{ bytes: string }>(
      `SELECT (pg_total_relation_size('public.catalog_world_player_base'::regclass)+
               pg_total_relation_size('public.catalog_world_club_base'::regclass)+
               pg_total_relation_size('public.catalog_world_calendar_templates'::regclass)+
               pg_total_relation_size('public.catalog_world_edition_templates'::regclass)+
               pg_total_relation_size('public.catalog_world_match_templates'::regclass))::text AS bytes`
    )).rows[0]?.bytes ?? "0");
    const bytesBefore = await preparedTableBytes();
    const prepared = await new PostgresWorldBasePreparation(pool).prepare(sourceSha256);
    const bytesAfter = await preparedTableBytes();
    console.info(JSON.stringify({ database: "gestor_futebol_dev", alignments, preparedTableBytesBefore: bytesBefore,
      preparedTableBytesAfter: bytesAfter, preparedTableBytesDelta: bytesAfter-bytesBefore, ...prepared }, null, 2));
  } finally {
    await pool.end();
  }
}

async function verifyOfficialCatalog(): Promise<void> {
  const pool = createPostgresPool(readRuntimeDatabaseUrl("development"), 1);
  try {
    await verifyDatabaseIdentity(pool, "development", "futebas_app");
    const store = new PostgresCatalogStore(pool);
    const active = await store.getActiveImportSummary();
    if (!active) throw new Error("Não há catálogo completo ativo em gestor_futebol_dev.");
    assertOfficialCounts(active.counts);
    const queries = new QueryCatalog(store);
    const countries = await queries.listCountriesWithDivisions();
    const firstCountry = countries[0];
    const firstDivision = firstCountry?.divisions[0];
    if (!firstCountry || !firstDivision) {
      throw new Error("Consulta ativa não retornou país e divisão para conferência.");
    }
    const clubs = await queries.listClubs({
      countryId: firstCountry.id,
      divisionId: firstDivision.id,
      page: 1,
      pageSize: 1
    });
    const firstClub = clubs.items[0];
    if (!firstClub) throw new Error("Consulta ativa não retornou clube para conferência.");
    const clubProfile = await queries.getClubProfile(firstClub.id);
    if (!clubProfile) throw new Error("Consulta de perfil de clube não retornou estádio/treinador.");
    const freePlayers = await queries.listFreePlayers({ page: 1, pageSize: 10 });
    const playerSearch = await queries.searchPlayers({
      countryId: firstCountry.id,
      isFree: false,
      page: 1,
      pageSize: 1
    });
    if (freePlayers.total !== OFFICIAL_CATALOG_COUNTS.freePlayers || playerSearch.total < 1) {
      throw new Error("As consultas de jogadores vinculados/livres não conciliam com o catálogo.");
    }
    console.info(
      JSON.stringify(
        {
          database: active.databaseName,
          sourceSha256: active.sourceSha256,
          counts: active.counts,
          queryChecks: {
            countriesWithDivisions: countries.length,
            clubsInSampleDivision: clubs.total,
            profileRoster: Array.isArray(clubProfile.roster)
              ? clubProfile.roster.length
              : null,
            freePlayerSearch: freePlayers.total,
            linkedPlayerSearchInSampleCountry: playerSearch.total
          }
        },
        null,
        2
      )
    );
  } finally {
    await pool.end();
  }
}

const operation = process.argv[2];
try {
  if (operation === "import") await importOfficialCatalog();
  else if (operation === "prepare-world") await prepareWorldBase();
  else if (operation === "verify") await verifyOfficialCatalog();
  else throw new Error("Uso: catalog-cli.ts <import|prepare-world|verify>.");
} catch (error) {
  const detail = error instanceof Error ? error.message : "Erro não identificado.";
  console.error(`Operação de catálogo interrompida: ${detail}`);
  process.exitCode = 1;
}

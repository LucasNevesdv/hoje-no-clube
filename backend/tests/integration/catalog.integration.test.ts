import { createHash, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it
} from "vitest";
import { ImportCatalog, QueryCatalog } from "../../src/modules/catalog/application/index.js";
import type { CatalogDocument, SourceObject } from "../../src/modules/catalog/domain/model.js";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { readCatalogJson } from "../../src/modules/catalog/infrastructure/json/read-catalog-json.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import {
  runMigrations,
  verifyDatabaseIdentity
} from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import {
  DetectIdentityCandidates,
  ManageIdentityReconciliation
} from "../../src/modules/identity-reconciliation/application/index.js";
import type { IdentityEvidence } from "../../src/modules/identity-reconciliation/domain/model.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { SPORTS_CATALOG_SCHEMA_VERSION, type SportsCatalogDocument } from "../../src/modules/competition-catalog/domain/model.js";
import { validateSportsCatalogDocument } from "../../src/modules/competition-catalog/domain/validate.js";
import { PostgresCatalogCoverageReader } from "../../src/modules/competition-catalog/infrastructure/postgres/postgres-catalog-coverage-reader.js";
import type { Pool } from "pg";

const migrationDirectory = resolve(process.cwd(), "backend/migrations");
const developmentFixtureFile = "backend/tests/fixtures/catalog/catalog-small-v1.json";
const fixtureHashes: string[] = [];
let runtimePool: Pool;
let migratorPool: Pool;
let catalogStore: PostgresCatalogStore;
let previousActiveCatalogVersion: string | null = null;

function player(
  id: string,
  name: string,
  clubId: string | null,
  sourceIndex: number,
  primaryPosition = "CM",
  secondaryPositions: string[] = [],
  previousClubId?: string
): SourceObject {
  return {
    id,
    nome: name,
    clube_id: clubId,
    ...(previousClubId ? { clube_anterior_id: previousClubId } : {}),
    indice_origem: sourceIndex,
    data_nascimento: "2000-01-02",
    idade_base_2026: 26,
    altura_cm: 180,
    peso_kg: 75,
    pe_preferido: "direito",
    perna_ruim: 3,
    habilidade_drible_estrelas: 3,
    posicao: primaryPosition,
    posicoes_secundarias: secondaryPositions,
    overall: 60,
    atributos: { passe_curto: 62, velocidade: 58 },
    resumo_atributos: { ritmo: 58, passe: 62 },
    overall_por_posicao: { CM: 60, RB: 51 },
    potencial: { intervalo: { min: 60, max: 67 }, dinamico: true, confianca: 0.5 },
    perfil: { reputacao: 20 },
    estado_inicial: { moral: 70, condicao_fisica: 100 },
    financeiro: { valor_mercado: 100000, salario_mensal: clubId ? 4000 : 0 },
    contrato: { situacao: clubId ? "vinculado" : "livre", anos_restantes_padrao: 2 },
    origem_dados: { tipo: "estimativa_contextual", biografia_estimada: true }
  };
}

function club(
  id: string,
  countryId: string,
  divisionId: string,
  clubName: string,
  players: SourceObject[],
  stadiumId = "stadium-shared"
): SourceObject {
  return {
    treinador: "Técnico de teste",
    estadio: {
      id: stadiumId,
      nome: `Estádio ${clubName}`,
      capacidade_estimada: 12000,
      conforto: 55,
      ocupacao_base_estimada: 0.6,
      preco_ingresso_base: 25,
      ingressos_por_categoria: { liga: 25 },
      melhorias: { custo_por_assento_adicional: 1000 }
    },
    jogadores: players,
    clube: clubName,
    id,
    pais_id: countryId,
    divisao_id: divisionId,
    perfil_treinador: {
      id: `coach-${id}`,
      nome: "Técnico de teste",
      overall: 58,
      estrelas: 3,
      estilo_preferido: "equilibrado",
      formacao_preferida: "4-3-3",
      dominio_estilos: { equilibrado: 58 },
      atributos: { leitura_tatica: 60 },
      salario_mensal: 5000,
      origem_perfil: "fixture"
    },
    reputacao: 30,
    forca_elenco_top18: 55.5,
    financeiro: { moeda: "BRL_JOGO", caixa_inicial: 500000 },
    base_inicial: { jogadores: [], capacidade_maxima: 30 },
    cidade: "Cidade de teste",
    estado: "UF"
  };
}

function sampleCatalog(): CatalogDocument {
  const countryA = "country-a";
  const countryB = "country-b";
  const divisionA = "division-a";
  const divisionB = "division-b";
  const clubA1 = "club-a1";
  const clubA2 = "club-a2";
  const clubB1 = "club-b1";
  return {
    formato: "futebas-paises-enriquecidos-v2",
    paises: [
      {
        pais: "País A",
        temporada_origem: "2026/2027",
        arquivo_origem: "country-a.json",
        divisoes: [
          {
            nome: "Primeira divisão",
            clubes: [
              club(clubA1, countryA, divisionA, "Clube A1", [
                player("player-a1", "Alex Silva", clubA1, 0),
                player("player-a2", "Alex Silva", clubA1, 1, "CB", ["RB"])
              ]),
              club(clubA2, countryA, divisionA, "Clube A2", [
                player("player-a3", "Alex Silva", clubA2, 0, "RB")
              ])
            ],
            temporada_competicao: "2026/27",
            nivel_piramide: 1,
            id: divisionA,
            parametros_financeiros_competicoes: { moeda: "BRL_JOGO" }
          }
        ],
        id: countryA,
        parametros_economicos: { influencia: 0.5 }
      },
      {
        pais: "País B",
        temporada_origem: "2026",
        arquivo_origem: "country-b.json",
        divisoes: [
          {
            nome: "Liga nacional",
            clubes: [
              club(clubB1, countryB, divisionB, "Clube B1", [
                player("player-b1", "João Costa", clubB1, 0)
              ])
            ],
            temporada_competicao: "2027",
            nivel_piramide: 1,
            id: divisionB,
            parametros_financeiros_competicoes: { moeda: "BRL_JOGO" }
          }
        ],
        id: countryB,
        parametros_economicos: { influencia: 0.3 }
      }
    ],
    jogadores_livres: [
      player("player-free", "Alex Silva", null, 0, "CM", ["RB"], clubA1)
    ],
    metadados_preparacao: { fixture: true, run_id: randomUUID() },
    regras_inicializacao: { fixture: true },
    catalogo_patrocinadores: [],
    parametros_mercado: { fixture: true },
    parametros_continentais_financeiros: { fixture: true }
  };
}

async function metadataFor(document: CatalogDocument) {
  const bytes = Buffer.from(JSON.stringify(document));
  const validated = validateCatalog(document);
  const sourceSha256 = createHash("sha256").update(bytes).digest("hex");
  fixtureHashes.push(sourceSha256);
  return {
    metadata: {
      sourceSha256,
      sourceFile: "integration-test/catalog-fixture.json",
      sourceBytes: bytes.byteLength,
      format: document.formato,
      counts: validated.counts
    },
    validated
  };
}

beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  runtimePool = createPostgresPool(settings.runtimeUrl, 5);
  migratorPool = createPostgresPool(settings.migratorUrl, 2);
  await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
  await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
  await runMigrations(migratorPool, "test", migrationDirectory);
  const active = await migratorPool.query<{ source_sha256: string }>(
    "SELECT source_sha256 FROM catalog_import_versions WHERE status='complete' AND is_active"
  );
  previousActiveCatalogVersion = active.rows[0]?.source_sha256 ?? null;
  catalogStore = new PostgresCatalogStore(migratorPool, runtimePool);
});

afterAll(async () => {
  if (migratorPool) {
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    const client = await migratorPool.connect();
    try {
      await client.query("BEGIN");
      const cleanupHashes = [...new Set(fixtureHashes)];
      const retained = await client.query<{ source_sha256: string }>(
        `SELECT source_sha256 FROM catalog_world_base_versions WHERE source_sha256=ANY($1::text[])
         UNION SELECT catalog_version_sha256 AS source_sha256 FROM saves WHERE catalog_version_sha256=ANY($1::text[])`,
        [cleanupHashes]
      );
      const retainedHashes = new Set(retained.rows.map((row) => row.source_sha256));
      const removable = cleanupHashes.filter((hash) => !retainedHashes.has(hash));
      if (cleanupHashes.length > 0) {
        await client.query("UPDATE catalog_import_versions SET is_active=false WHERE source_sha256=ANY($1::text[]) AND is_active", [cleanupHashes]);
      }
      if (removable.length > 0) {
        await client.query("DELETE FROM catalog_players WHERE source_sha256 = ANY($1::text[])", [removable]);
        await client.query("DELETE FROM catalog_import_versions WHERE source_sha256 = ANY($1::text[])", [removable]);
      }
      if (previousActiveCatalogVersion) {
        const restored = await client.query(
          "UPDATE catalog_import_versions SET is_active=true WHERE source_sha256=$1 AND status='complete'",
          [previousActiveCatalogVersion]
        );
        if (restored.rowCount !== 1) throw new Error("Catálogo anteriormente ativo não pôde ser restaurado.");
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  await Promise.all([runtimePool?.end(), migratorPool?.end()]);
});

describe("catalog import and PostgreSQL queries", () => {
  it("imports representative relations, preserves homonyms, and skips the same hash", async () => {
    const document = sampleCatalog();
    const { metadata, validated } = await metadataFor(document);
    const importer = new ImportCatalog(catalogStore);
    const first = await importer.execute(metadata, document, false);
    expect(first.alreadyImported).toBe(false);
    expect(first.counts).toMatchObject({
      countries: 2,
      divisions: 2,
      clubs: 3,
      linkedPlayers: 4,
      freePlayers: 1,
      playerOccurrences: 5,
      stadiums: 3,
      coaches: 3
    });
    expect(validated.counts.playerPositions).toBeGreaterThan(5);

    const repeated = await importer.execute(metadata, document, false);
    expect(repeated.alreadyImported).toBe(true);

    const queries = new QueryCatalog(catalogStore);
    const countries = await queries.listCountriesWithDivisions();
    expect(countries).toHaveLength(2);
    expect(countries.find((item) => item.id === "country-a")?.divisions).toHaveLength(1);

    const clubs = await queries.listClubs({ countryId: "country-a", page: 1, pageSize: 1 });
    expect(clubs.total).toBe(2);
    expect(clubs.items).toHaveLength(1);

    const profile = await queries.getClubProfile("club-a1");
    expect(profile).not.toBeNull();
    const profileData = profile as {
      stadium: { name: string; estimated_capacity: number };
      coach: { name: string; attributes: { leitura_tatica: number } };
      roster: Array<{ id: string; name: string; positions: Array<{ code: string }> }>;
    };
    expect(profileData.stadium.name).toBe("Estádio Clube A1");
    expect(profileData.stadium.estimated_capacity).toBe(12000);
    expect(profileData.coach.attributes.leitura_tatica).toBe(60);
    expect(profileData.roster).toHaveLength(2);
    expect(profileData.roster[1]?.positions.map((item) => item.code)).toContain("RB");

    const homonyms = await queries.searchPlayers({ namePrefix: "Alex", page: 1, pageSize: 100 });
    expect(homonyms.total).toBe(4);
    expect(new Set(homonyms.items.map((item) => item.id)).size).toBe(4);

    const free = await queries.listFreePlayers({ page: 1, pageSize: 10 });
    expect(free.total).toBe(1);
    expect(free.items[0]?.clubId).toBeNull();
    expect(free.items[0]?.isFree).toBe(true);

    const secondaryPosition = await queries.searchPlayers({
      position: "RB",
      isFree: false,
      page: 1,
      pageSize: 10
    });
    expect(secondaryPosition.total).toBe(2);
  });

  it("validates contract references against rows actually imported in PostgreSQL", async () => {
    const active = await new PostgresCatalogCoverageReader(runtimePool).readActiveReferenceIndex();
    expect(active).not.toBeNull();
    expect(active?.references.countries.has("country-a")).toBe(true);
    expect(active?.references.divisions.has("division-a")).toBe(true);
    expect(active?.references.clubs.has("club-a1")).toBe(true);
    expect(active?.references.playerOccurrences.has("player-a1")).toBe(true);

    const document: SportsCatalogDocument = {
      schemaVersion: SPORTS_CATALOG_SCHEMA_VERSION,
      sourceCatalogSha256: active!.sourceSha256,
      confederations: [],
      associations: [],
      countryAssociationMappings: [{
        countryId: "country-a",
        associationId: {
          status: "pending",
          ownerTask: "DAT-001",
          missing: "Associação ausente neste fixture de integração sintético."
        }
      }],
      competitions: [],
      editions: [],
      history: [{
        id: "synthetic-unknown-history",
        subject: { kind: "player", occurrenceId: "player-a1" },
        metric: "goals",
        fact: { status: "unknown", reason: "Fixture não fornece histórico pré-save." }
      }]
    };
    expect(validateSportsCatalogDocument(document, active!.references)).toEqual([]);
    document.countryAssociationMappings[0]!.countryId = "country-not-imported";
    expect(validateSportsCatalogDocument(document, active!.references).some((item) => item.code === "reference.country")).toBe(true);
  });

  it("keeps a partially written import failed and leaves the prior active version visible", async () => {
    const initialSummary = await catalogStore.getActiveImportSummary();
    expect(initialSummary?.counts.countries).toBe(2);
    const document = sampleCatalog();
    const badClub = document.paises[0]?.divisoes as SourceObject[];
    const firstDivision = badClub[0] as SourceObject;
    const clubs = firstDivision.clubes as SourceObject[];
    clubs[1]!.clube = "Clube inválido\u0000";
    const { metadata } = await metadataFor(document);

    await expect(
      new ImportCatalog(catalogStore).execute(metadata, document, false)
    ).rejects.toThrow(/registro club-a2/);

    const failed = await migratorPool.query<{
      status: string;
      is_active: boolean;
      clubs: string;
    }>(
      `SELECT v.status, v.is_active,
         (SELECT count(*) FROM catalog_clubs c WHERE c.source_sha256 = v.source_sha256) AS clubs
       FROM catalog_import_versions v WHERE v.source_sha256 = $1`,
      [metadata.sourceSha256]
    );
    expect(failed.rows[0]).toMatchObject({ status: "failed", is_active: false, clubs: "1" });
    const activeAfterFailure = await catalogStore.getActiveImportSummary();
    expect(activeAfterFailure?.sourceSha256).toBe(initialSummary?.sourceSha256);
    expect((await new QueryCatalog(catalogStore).listCountriesWithDivisions())).toHaveLength(2);
  });

  it("detects identity candidates and records correctable, audited decisions without changing catalog occurrences", async () => {
    const identityStore = new PostgresIdentityReconciliationStore(migratorPool);
    const manager = new ManageIdentityReconciliation(identityStore);
    const detector = new DetectIdentityCandidates(identityStore);
    const scan = await detector.execute();
    expect(scan.occurrenceCount).toBe(5);
    expect(scan.detectedCandidates).toBe(6);
    expect(scan.initializedOccurrences).toBe(5);
    const initialOne = await manager.getResult("player-a1");
    const initialHomonym = await manager.getResult("player-a2");
    expect(initialOne?.personId).not.toBe(initialHomonym?.personId);

    const repeatedScan = await detector.execute();
    expect(repeatedScan.detectedCandidates).toBe(6);
    expect(repeatedScan.initializedOccurrences).toBe(0);

    const candidates = await manager.listCandidates({
      countryId: "country-a",
      page: 1,
      pageSize: 20
    });
    expect(candidates.total).toBe(6);
    const filteredByClub = await manager.listCandidates({
      clubId: "club-a2",
      page: 1,
      pageSize: 20
    });
    expect(filteredByClub.total).toBeGreaterThan(0);

    const pair = candidates.items.find((item) =>
      [item.left.occurrenceId, item.right.occurrenceId].includes("player-a1") &&
      [item.left.occurrenceId, item.right.occurrenceId].includes("player-a2")
    );
    const linkedPair = candidates.items.find((item) =>
      [item.left.occurrenceId, item.right.occurrenceId].includes("player-a1") &&
      [item.left.occurrenceId, item.right.occurrenceId].includes("player-a3")
    );
    expect(pair).toBeDefined();
    expect(linkedPair).toBeDefined();

    const conclusiveEvidence: IdentityEvidence[] = [{
      category: "identity_record",
      source: "registro primário de teste",
      reference: "registro/identidade-42",
      description: "Evidência independente de que os dois registros representam a mesma pessoa.",
      conclusive: true
    }];
    const differenceEvidence: IdentityEvidence[] = [{
      category: "identity_record",
      source: "registros primários de teste",
      reference: "registro/pessoas-42-e-84",
      description: "Registros primários identificam duas pessoas diferentes.",
      conclusive: true
    }];

    const distinctDecisionInput = {
      candidateId: pair!.candidateId,
      decision: "different_people" as const,
      justification: "Os registros primários identificam homônimos distintos.",
      evidence: differenceEvidence
    };
    const distinctFirst = await manager.recordDecision(distinctDecisionInput);
    const distinctRetry = await manager.recordDecision(distinctDecisionInput);
    expect(distinctFirst.revision).toBe(1);
    expect(distinctRetry.alreadyApplied).toBe(true);
    expect(await manager.listDecisionHistory(pair!.candidateId)).toHaveLength(1);

    const refusedLinkConflict = {
      candidateId: linkedPair!.candidateId,
      decision: "same_person" as const,
      justification: "A evidência primária confirmou a mesma identidade.",
      evidence: conclusiveEvidence
    };
    await expect(manager.recordDecision(refusedLinkConflict)).rejects.toThrow(/vínculos distintos/);

    const samePersonInput = {
      ...refusedLinkConflict,
      validLinkOccurrenceId: "player-a1",
      linkReference: "elenco-base v2 de teste"
    };
    const samePersonFirst = await manager.recordDecision(samePersonInput);
    const samePersonRetry = await manager.recordDecision(samePersonInput);
    expect(samePersonFirst.alreadyApplied).toBe(false);
    expect(samePersonRetry.alreadyApplied).toBe(true);
    let reconciled = await manager.getResult("player-a1");
    expect(reconciled?.occurrences.map((item) => item.occurrenceId).sort()).toEqual([
      "player-a1",
      "player-a3"
    ]);
    expect(reconciled?.linkResolutions).toHaveLength(1);
    expect(reconciled?.occurrences.map((item) => item.sourceLink.clubId).sort()).toEqual([
      "club-a1",
      "club-a2"
    ]);
    expect((await manager.getResult("player-a2"))?.personId).not.toBe(reconciled?.personId);

    const corrected = await manager.recordDecision({
      candidateId: linkedPair!.candidateId,
      decision: "different_people",
      justification: "A revisão corrigiu a decisão: os registros são homônimos.",
      evidence: differenceEvidence
    });
    expect(corrected.revision).toBe(2);
    expect(await manager.listDecisionHistory(linkedPair!.candidateId)).toHaveLength(2);
    reconciled = await manager.getResult("player-a1");
    const separate = await manager.getResult("player-a3");
    expect(reconciled?.personId).not.toBe(separate?.personId);

    const wrongReference = await manager.recordDecision({
      candidateId: linkedPair!.candidateId,
      decision: "incorrect_reference",
      incorrectOccurrenceId: "player-a3",
      linkReference: "elenco-base v2 de teste",
      justification: "A fonte primária confirma que a referência de clube está incorreta.",
      evidence: [{
        category: "identity_record",
        source: "registro primário de teste",
        reference: "registro/vinculo-84",
        description: "A fonte identifica o vínculo de origem correto para a ocorrência.",
        conclusive: true
      }]
    });
    expect(wrongReference.revision).toBe(3);
    expect(await manager.listDecisionHistory(linkedPair!.candidateId)).toHaveLength(3);
    const correctedCandidate = await manager.getCandidate(linkedPair!.candidateId);
    expect(correctedCandidate?.latestDecision?.decision).toBe("incorrect_reference");
    const runtimeIdentityQuery = new ManageIdentityReconciliation(
      new PostgresIdentityReconciliationStore(runtimePool)
    );
    expect((await runtimeIdentityQuery.getResult("player-a1"))?.occurrences).toHaveLength(1);
    const catalogSearch = await new QueryCatalog(catalogStore).searchPlayers({
      namePrefix: "Alex",
      isFree: false,
      page: 1,
      pageSize: 10
    });
    expect(catalogSearch.items.every((item) => item.occurrenceId === item.id)).toBe(true);
    expect(catalogSearch.items.every((item) => typeof item.personId === "string")).toBe(true);
    const clubProfile = await new QueryCatalog(catalogStore).getClubProfile("club-a1") as {
      roster: Array<{ id: string; occurrenceId: string; personId: string }>;
    };
    expect(clubProfile.roster.every((item) => item.occurrenceId === item.id)).toBe(true);
    expect(clubProfile.roster.every((item) => typeof item.personId === "string")).toBe(true);

    const originalRows = await migratorPool.query<{
      id: string;
      name: string;
      club_id: string | null;
    }>(
      `SELECT id, name, club_id FROM catalog_players
       WHERE source_sha256 = $1 AND id = ANY($2::text[]) ORDER BY id`,
      [scan.sourceSha256, ["player-a1", "player-a2", "player-a3"]]
    );
    expect(originalRows.rows).toEqual([
      { id: "player-a1", name: "Alex Silva", club_id: "club-a1" },
      { id: "player-a2", name: "Alex Silva", club_id: "club-a1" },
      { id: "player-a3", name: "Alex Silva", club_id: "club-a2" }
    ]);
  });

  it("imports the fixed development fixture, queries its relations, and rejects it as the official full catalog", async () => {
    const read = await readCatalogJson(resolve(developmentFixtureFile));
    const parsed = read.document as SourceObject;
    const source = { ...parsed, _fixture: { ...(parsed._fixture as SourceObject), variant: `catalog-integration-${randomUUID()}` } };
    const sourceBytes = Buffer.from(JSON.stringify(source));
    const sourceSha256 = createHash("sha256").update(sourceBytes).digest("hex");
    const { document, counts } = validateCatalog(source);
    const marker = document._fixture as SourceObject;
    expect(marker).toMatchObject({
      id: "catalog-small-v1",
      kind: "synthetic-test-only",
      fullCatalogEligible: false
    });
    fixtureHashes.push(sourceSha256);

    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    const existing = await migratorPool.query<{ source_file: string }>(
      "SELECT source_file FROM catalog_import_versions WHERE source_sha256 = $1",
      [sourceSha256]
    );
    expect(existing.rows.every((row) => row.source_file === developmentFixtureFile)).toBe(true);
    const cleared = await migratorPool.query(
      "SELECT source_sha256 FROM catalog_import_versions WHERE source_sha256 = $1",
      [sourceSha256]
    );
    expect(cleared.rowCount).toBe(existing.rowCount);

    const metadata = {
      sourceSha256,
      sourceFile: developmentFixtureFile,
      sourceBytes: sourceBytes.length,
      format: document.formato,
      counts
    };
    const importer = new ImportCatalog(catalogStore);
    await expect(importer.execute(metadata, document)).rejects.toThrow(/Contagem oficial divergente/);
    const afterRejectedOfficialImport = await migratorPool.query(
      "SELECT source_sha256 FROM catalog_import_versions WHERE source_sha256 = $1",
      [sourceSha256]
    );
    expect(afterRejectedOfficialImport.rowCount).toBe(0);

    const firstImport = await importer.execute(metadata, document, false);
    expect(firstImport.alreadyImported).toBe(false);
    expect(firstImport.counts).toMatchObject({
      countries: 1,
      divisions: 2,
      clubs: 3,
      coaches: 3,
      stadiums: 3,
      linkedPlayers: 4,
      freePlayers: 1,
      playerOccurrences: 5,
      playerPositions: 6
    });

    const identities = new DetectIdentityCandidates(
      new PostgresIdentityReconciliationStore(migratorPool)
    );
    const firstIdentityScan = await identities.execute();
    expect(firstIdentityScan.sourceSha256).toBe(sourceSha256);
    expect(firstIdentityScan.initializedOccurrences).toBe(5);
    expect(firstIdentityScan.detectedCandidates).toBe(1);

    const queries = new QueryCatalog(catalogStore);
    const countries = await queries.listCountriesWithDivisions();
    expect(countries).toHaveLength(1);
    const country = countries[0];
    expect(country?.divisions).toHaveLength(2);
    expect(country?.divisions.find((item) => item.id === "fixture-division-annual"))
      .toMatchObject({ competitionSeason: "2027", extraFields: { tipo_calendario_teste: "annual" } });
    expect(country?.divisions.find((item) => item.id === "fixture-division-crossed"))
      .toMatchObject({ competitionSeason: "2026/2027", extraFields: { tipo_calendario_teste: "crossed" } });

    const annualClubs = await queries.listClubs({
      countryId: "fixture-country-testland",
      divisionId: "fixture-division-annual",
      page: 1,
      pageSize: 10
    });
    expect(annualClubs.total).toBe(2);
    expect(annualClubs.items.map((item) => item.id).sort()).toEqual([
      "fixture-club-eastfield",
      "fixture-club-northvale"
    ]);

    const profile = await queries.getClubProfile("fixture-club-northvale");
    expect(profile).not.toBeNull();
    const profileData = profile as SourceObject;
    const stadium = profileData.stadium as SourceObject;
    const coach = profileData.coach as SourceObject;
    const clubData = profileData.club as SourceObject;
    const clubFinancial = clubData.financial_data as SourceObject;
    const clubExtra = clubData.extra_fields as SourceObject;
    expect(stadium).toMatchObject({ name: "Ground Northvale FC", estimated_capacity: 12000 });
    expect(coach).toMatchObject({ id: "fixture-coach-fixture-club-northvale", name: "Coach Northvale FC" });
    expect(profileData.roster).toHaveLength(2);
    expect(clubFinancial.caixa_inicial).toBe(50000);
    expect(clubExtra.limites_teste).toEqual({ max_elenco: 18, max_inscritos: 16 });

    const eastfieldProfile = await queries.getClubProfile("fixture-club-eastfield") as SourceObject;
    const lakesideProfile = await queries.getClubProfile("fixture-club-lakeside") as SourceObject;
    const eastfieldClub = eastfieldProfile.club as SourceObject;
    const lakesideClub = lakesideProfile.club as SourceObject;
    expect((eastfieldClub.financial_data as SourceObject).caixa_inicial).toBe(8000000);
    expect((lakesideClub.financial_data as SourceObject).caixa_inicial).toBe(320000);

    const freePlayers = await queries.listFreePlayers({ page: 1, pageSize: 10 });
    expect(freePlayers.total).toBe(1);
    expect(freePlayers.items[0]).toMatchObject({
      id: "fixture-player-free",
      occurrenceId: "fixture-player-free",
      clubId: null,
      isFree: true
    });

    const homonymA = await queries.getPlayerById("fixture-player-homonym-a");
    const homonymB = await queries.getPlayerById("fixture-player-homonym-b");
    expect(homonymA).toMatchObject({ id: "fixture-player-homonym-a", name: "Alex Example" });
    expect(homonymB).toMatchObject({ id: "fixture-player-homonym-b", name: "Alex Example" });
    expect(homonymA?.occurrenceId).not.toBe(homonymB?.occurrenceId);
    expect(homonymA?.personId).toBeTruthy();
    expect(homonymB?.personId).toBeTruthy();
    expect(homonymA?.personId).not.toBe(homonymB?.personId);

    const secondImport = await importer.execute(metadata, document, false);
    expect(secondImport.alreadyImported).toBe(true);
    expect(secondImport.counts).toEqual(firstImport.counts);
    const active = await catalogStore.getActiveImportSummary();
    expect(active).toMatchObject({ sourceSha256, counts: firstImport.counts });
    const secondIdentityScan = await identities.execute();
    expect(secondIdentityScan.initializedOccurrences).toBe(0);
    expect(secondIdentityScan.occurrenceCount).toBe(5);
  });
});

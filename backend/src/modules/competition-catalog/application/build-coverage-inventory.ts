import type {
  ActiveCatalogCoverageSnapshot,
  CatalogCoverageInventory,
  CoverageDivisionRecord,
  CoveragePyramidLevel
} from "../domain/model.js";

export const OFFICIAL_COMPETITION_COVERAGE = {
  countries: 96,
  sourceDivisionRecords: 200,
  clubs: 3326
} as const;

export function buildCoverageInventory(
  snapshot: ActiveCatalogCoverageSnapshot
): CatalogCoverageInventory {
  if (snapshot.databaseName !== "gestor_futebol_dev") {
    throw new Error(`A geração de inventário exige gestor_futebol_dev; recebido ${snapshot.databaseName}.`);
  }
  if (!/^[0-9a-f]{64}$/.test(snapshot.sourceSha256)) {
    throw new Error("A versão ativa não contém um SHA-256 válido.");
  }

  const countries = [...snapshot.countries]
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id))
    .map((country) => {
      const levels = new Map<number, CoverageDivisionRecord[]>();
      for (const division of country.divisions) {
        const records = levels.get(division.pyramidLevel) ?? [];
        records.push({
          catalogDivisionId: division.id,
          name: division.name,
          competitionSeason: division.competitionSeason,
          sourceOrder: division.sourceOrder,
          clubCount: division.clubs.length,
          clubIds: division.clubs.map((club) => club.id),
          financeParametersStatus: division.financeParametersStatus
        });
        levels.set(division.pyramidLevel, records);
      }
      const pyramidLevels: CoveragePyramidLevel[] = [...levels.entries()]
        .sort(([left], [right]) => left - right)
        .map(([pyramidLevel, sourceRecords]) => {
          const orderedRecords = sourceRecords.sort((a, b) => a.sourceOrder - b.sourceOrder || a.catalogDivisionId.localeCompare(b.catalogDivisionId));
          return {
            levelId: `${country.id}:pyramid:${pyramidLevel}`,
            pyramidLevel,
            sourceRecordRelationship: orderedRecords.length > 1
              ? "multiple_source_records_same_level"
              : "single_source_record",
            competitionTopology: orderedRecords.length > 1
              ? "requires_DAT_confirmation"
              : "not_applicable",
            sourceRecords: orderedRecords
          };
        });
      return {
        countryId: country.id,
        name: country.name,
        sourceSeason: country.sourceSeason,
        sourceFile: country.sourceFile,
        associationId: null,
        associationStatus: "not_present_in_imported_catalog" as const,
        confederationId: null,
        confederationStatus: "resolve_through_association_membership" as const,
        pyramidLevels
      };
    });

  if (new Set(countries.map((country) => country.countryId)).size !== countries.length) {
    throw new Error("O catálogo ativo contém IDs de país repetidos.");
  }

  const allLevels = countries.flatMap((country) => country.pyramidLevels);
  const sourceDivisionRecords = allLevels.flatMap((level) => level.sourceRecords);
  const clubIds = sourceDivisionRecords.flatMap((division) => division.clubIds);
  if (new Set(sourceDivisionRecords.map((record) => record.catalogDivisionId)).size !== sourceDivisionRecords.length) {
    throw new Error("O catálogo ativo contém registros de divisão duplicados entre níveis.");
  }
  if (new Set(clubIds).size !== clubIds.length) {
    throw new Error("Um clube do catálogo foi associado a mais de um registro de divisão.");
  }
  const multipleRecordLevels = allLevels.filter((level) => level.sourceRecords.length > 1);
  const counts = {
    countries: countries.length,
    sourceDivisionRecords: sourceDivisionRecords.length,
    distinctPyramidLevels: allLevels.length,
    levelsWithMultipleSourceRecords: multipleRecordLevels.length,
    recordsAtLevelsWithMultipleSourceRecords: multipleRecordLevels.reduce((total, level) => total + level.sourceRecords.length, 0),
    clubsReferenced: new Set(clubIds).size
  };
  if (
    counts.countries !== OFFICIAL_COMPETITION_COVERAGE.countries ||
    counts.sourceDivisionRecords !== OFFICIAL_COMPETITION_COVERAGE.sourceDivisionRecords ||
    counts.clubsReferenced !== OFFICIAL_COMPETITION_COVERAGE.clubs
  ) {
    throw new Error(`Contagem do catálogo ativo diverge da base aprovada: ${JSON.stringify(counts)}.`);
  }

  return {
    schemaVersion: "futebas-catalog-coverage-v1",
    databaseName: snapshot.databaseName,
    sourceCatalogSha256: snapshot.sourceSha256,
    sourceFile: snapshot.sourceFile,
    format: snapshot.format,
    counts,
    regulatoryFieldCoverage: {
      countryAndDivisionIdentifiers: "available_in_imported_catalog",
      countrySourceSeason: "available_in_imported_catalog",
      pyramidLevelAndSourceOrder: "available_in_imported_catalog",
      sourceClubMembership: "available_in_imported_catalog",
      financeCalibration: "available_but_not_a_regulation",
      sportingAssociation: "to_be_filled_by_DAT",
      confederationByAssociationMembership: "to_be_filled_by_DAT_and_CON",
      competitionExistenceAndCategory: "partial_reference_pending_validation",
      editionDatesAndCalendar: "to_be_filled_by_DAT_or_CON",
      phasesGroupsAndTiebreakers: "to_be_filled_by_DAT_or_CON",
      promotionRelegationAndEligibility: "to_be_filled_by_DAT_or_CON",
      continentalQualification: "to_be_filled_by_CON",
      transferWindowsAndSubstitutionLimits: "to_be_filled_by_DAT_or_CON",
      prizeAmounts: "finance_calibration_pending"
    },
    regulationReference: {
      path: "docs/futebas/referencias/FUTEBAS_Regulamentos_96_Paises.md",
      status: "partial_reference_not_a_fully_validated_catalog"
    },
    countries
  };
}

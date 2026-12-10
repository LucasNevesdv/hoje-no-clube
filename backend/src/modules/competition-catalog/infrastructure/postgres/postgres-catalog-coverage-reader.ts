import type { Pool } from "pg";
import type {
  ActiveCatalogCoverageSnapshot,
  ActiveCatalogReferenceSnapshot,
  CoverageSourceCountry,
  CoverageSourceDivision,
  CoverageSourceClub
} from "../../domain/model.js";
import type { ActiveCatalogCoverageReader, ActiveCatalogReferenceReader } from "../../application/ports.js";

interface CoverageRow {
  databaseName: string;
  sourceSha256: string;
  sourceFile: string;
  format: string;
  countryId: string;
  countryName: string;
  sourceSeason: string;
  countrySourceFile: string;
  divisionId: string | null;
  divisionName: string | null;
  competitionSeason: string | null;
  pyramidLevel: number | null;
  sourceOrder: number | null;
  financeParametersStatus: string | null;
  clubs: CoverageSourceClub[] | null;
}

export class PostgresCatalogCoverageReader implements ActiveCatalogCoverageReader, ActiveCatalogReferenceReader {
  constructor(private readonly pool: Pool) {}

  async readActiveCatalog(): Promise<ActiveCatalogCoverageSnapshot | null> {
    const result = await this.pool.query<CoverageRow>(
      `SELECT current_database() AS "databaseName",
         v.source_sha256 AS "sourceSha256", v.source_file AS "sourceFile", v.format,
         c.id AS "countryId", c.name AS "countryName", c.source_season AS "sourceSeason",
         c.source_file AS "countrySourceFile",
         d.id AS "divisionId", d.name AS "divisionName",
         d.competition_season AS "competitionSeason", d.pyramid_level AS "pyramidLevel",
         d.source_order AS "sourceOrder",
         d.competition_financial_parameters ->> 'status' AS "financeParametersStatus",
         COALESCE(
           jsonb_agg(jsonb_build_object('id', club.id, 'name', club.name)
             ORDER BY club.source_order, club.id) FILTER (WHERE club.id IS NOT NULL),
           '[]'::jsonb
         ) AS clubs
       FROM catalog_import_versions v
       JOIN catalog_countries c ON c.source_sha256 = v.source_sha256
       LEFT JOIN catalog_divisions d
         ON d.source_sha256 = c.source_sha256 AND d.country_id = c.id
       LEFT JOIN catalog_clubs club
         ON club.source_sha256 = d.source_sha256 AND club.division_id = d.id
       WHERE v.status = 'complete' AND v.is_active
       GROUP BY v.source_sha256, v.source_file, v.format,
         c.id, c.name, c.source_season, c.source_file,
         d.id, d.name, d.competition_season, d.pyramid_level,
         d.source_order, d.competition_financial_parameters
       ORDER BY c.name, c.id, d.source_order, d.id`
    );
    const first = result.rows[0];
    if (!first) return null;

    const countriesById = new Map<string, CoverageSourceCountry>();
    for (const row of result.rows) {
      let country = countriesById.get(row.countryId);
      if (!country) {
        country = {
          id: row.countryId,
          name: row.countryName,
          sourceSeason: row.sourceSeason,
          sourceFile: row.countrySourceFile,
          divisions: []
        };
        countriesById.set(country.id, country);
      }
      if (row.divisionId === null || row.divisionName === null || row.pyramidLevel === null || row.sourceOrder === null) continue;
      const clubs = row.clubs ?? [];
      const division: CoverageSourceDivision = {
        id: row.divisionId,
        name: row.divisionName,
        competitionSeason: row.competitionSeason ?? row.sourceSeason,
        pyramidLevel: row.pyramidLevel,
        sourceOrder: row.sourceOrder,
        financeParametersStatus: row.financeParametersStatus,
        clubs
      };
      country.divisions.push(division);
    }
    return {
      databaseName: first.databaseName,
      sourceSha256: first.sourceSha256,
      sourceFile: first.sourceFile,
      format: first.format,
      countries: [...countriesById.values()]
    };
  }

  async readActiveReferenceIndex(): Promise<ActiveCatalogReferenceSnapshot | null> {
    const active = await this.pool.query<{ sourceSha256: string }>(
      "SELECT source_sha256 AS \"sourceSha256\" FROM catalog_import_versions WHERE status = 'complete' AND is_active"
    );
    const sourceSha256 = active.rows[0]?.sourceSha256;
    if (!sourceSha256) return null;
    const [countries, divisions, clubs, players, people] = await Promise.all([
      this.pool.query<{ id: string; name: string }>(
        "SELECT id, name FROM catalog_countries WHERE source_sha256 = $1",
        [sourceSha256]
      ),
      this.pool.query<{ id: string; countryId: string; pyramidLevel: number }>(
        `SELECT id, country_id AS "countryId", pyramid_level AS "pyramidLevel"
         FROM catalog_divisions WHERE source_sha256 = $1`,
        [sourceSha256]
      ),
      this.pool.query<{ id: string; countryId: string; divisionId: string }>(
        `SELECT id, country_id AS "countryId", division_id AS "divisionId"
         FROM catalog_clubs WHERE source_sha256 = $1`,
        [sourceSha256]
      ),
      this.pool.query<{ id: string }>(
        "SELECT id FROM catalog_players WHERE source_sha256 = $1",
        [sourceSha256]
      ),
      this.pool.query<{ personId: string }>(
        `SELECT DISTINCT assignments.person_id AS "personId"
         FROM identity_occurrence_assignments assignments
         JOIN catalog_players players
           ON players.source_sha256 = assignments.source_sha256
          AND players.id = assignments.occurrence_id
         WHERE assignments.source_sha256 = $1`,
        [sourceSha256]
      )
    ]);
    return {
      sourceSha256,
      references: {
        countries: new Map(countries.rows.map((row) => [row.id, { name: row.name }])),
        divisions: new Map(divisions.rows.map((row) => [row.id, { countryId: row.countryId, pyramidLevel: row.pyramidLevel }])),
        clubs: new Map(clubs.rows.map((row) => [row.id, { countryId: row.countryId, divisionId: row.divisionId }])),
        playerOccurrences: new Set(players.rows.map((row) => row.id)),
        personIds: new Set(people.rows.map((row) => row.personId)),
        associations: new Set(),
        confederations: new Set()
      }
    };
  }
}

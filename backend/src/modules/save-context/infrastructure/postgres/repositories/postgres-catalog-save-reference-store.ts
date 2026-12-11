import type { CatalogSaveReferenceStore } from "../../../application/ports.js";
import { CatalogWorldBaseNotReadyError } from "../../../application/errors.js";
import type { PostgresQueryExecutor } from "../postgres-transaction.js";

export class PostgresCatalogSaveReferenceStore implements CatalogSaveReferenceStore {
  constructor(private readonly executor: PostgresQueryExecutor) {}

  async getWorldCreationContext(catalogVersion: string, clubId: string): Promise<{
    worldDate: string;
    worldBaseVersion: number;
    rulesVersion: number;
  } | null> {
    const result = await this.executor.query<{
      club_exists: boolean;
      projection_version: number | null;
      rules_version: number | null;
      world_date: string | null;
    }>(
      `SELECT EXISTS (
         SELECT 1 FROM catalog_import_versions v JOIN catalog_clubs c ON c.source_sha256 = v.source_sha256
         WHERE v.source_sha256 = $1 AND v.status = 'complete' AND c.id = $2
       ) AS club_exists,
       base.projection_version, base.rules_version, calendar.world_date::text
       FROM (SELECT 1) seed
       LEFT JOIN LATERAL (
         SELECT projection_version, rules_version FROM catalog_world_base_versions
         WHERE source_sha256 = $1 AND is_current ORDER BY projection_version DESC LIMIT 1
       ) base ON true
       LEFT JOIN catalog_clubs club ON club.source_sha256 = $1 AND club.id = $2
       LEFT JOIN catalog_world_calendar_templates calendar
         ON calendar.source_sha256 = $1 AND calendar.projection_version = base.projection_version
        AND calendar.division_id = club.division_id AND calendar.is_default`,
      [catalogVersion, clubId]
    );
    const row = result.rows[0];
    if (!row?.club_exists) return null;
    if (row.projection_version === null || row.rules_version === null || row.world_date === null) {
      throw new CatalogWorldBaseNotReadyError();
    }
    return { worldDate: row.world_date, worldBaseVersion: row.projection_version, rulesVersion: row.rules_version };
  }
}

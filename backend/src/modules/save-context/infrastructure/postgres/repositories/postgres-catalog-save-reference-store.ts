import type { CatalogSaveReferenceStore } from "../../../application/ports.js";
import type { PostgresQueryExecutor } from "../postgres-transaction.js";

export class PostgresCatalogSaveReferenceStore implements CatalogSaveReferenceStore {
  constructor(private readonly executor: PostgresQueryExecutor) {}

  async containsCompleteClub(catalogVersion: string, clubId: string): Promise<boolean> {
    const result = await this.executor.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1
         FROM catalog_import_versions v
         JOIN catalog_clubs c ON c.source_sha256 = v.source_sha256
         WHERE v.source_sha256 = $1 AND v.status = 'complete' AND c.id = $2
       ) AS exists`,
      [catalogVersion, clubId]
    );
    return result.rows[0]?.exists ?? false;
  }
}

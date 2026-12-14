import type { Pool } from "pg";
import { readCatalogJson } from "../../../backend/src/modules/catalog/infrastructure/json/read-catalog-json.js";
import { validateCatalog } from "../../../backend/src/modules/catalog/domain/validate-catalog.js";
import { ImportCatalog } from "../../../backend/src/modules/catalog/application/use-cases/import-catalog.js";
import { PostgresCatalogStore } from "../../../backend/src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { PostgresIdentityReconciliationStore } from "../../../backend/src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { PostgresWorldBasePreparation } from "../../../backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { loadOfficialAlignmentBundle } from "../../../backend/scripts/load-official-alignment-bundle.js";

export const officialVersion = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
export async function prepareCrestTestCatalog(pool: Pool) {
  const database = await pool.query("SELECT current_database() AS name");
  if (database.rows[0].name !== "gestor_futebol_test") throw new Error("Crest scenarios only write the test database");
  const existing = await pool.query("SELECT 1 FROM catalog_import_versions WHERE source_sha256=$1 AND status='complete'",[officialVersion]);
  if (!existing.rowCount) {
    const source = await readCatalogJson("data/source/futebas_base_completa.json.gz");
    if (source.sourceSha256 !== officialVersion) throw new Error("Unexpected official source catalog");
    const validated = validateCatalog(source.document);
    await new ImportCatalog(new PostgresCatalogStore(pool,pool,false)).execute({sourceSha256:source.sourceSha256,sourceFile:"data/source/futebas_base_completa.json.gz",sourceBytes:source.sourceBytes,format:validated.document.formato},validated.document,false);
  }
  await new PostgresIdentityReconciliationStore(pool).initializeAssignments(officialVersion);
  await loadOfficialAlignmentBundle(pool,officialVersion);
  const prepared=await new PostgresWorldBasePreparation(pool).prepare(officialVersion);
  console.info(`Base oficial E2E pronta: versão ${prepared.projectionVersion}; reutilizada=${prepared.reused}; atletas=${prepared.playerCount}.`);
}

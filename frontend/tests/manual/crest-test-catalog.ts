import type { Pool } from "pg";
import { readCatalogJson } from "../../../backend/src/modules/catalog/infrastructure/json/read-catalog-json.js";
import { validateCatalog } from "../../../backend/src/modules/catalog/domain/validate-catalog.js";
import { ImportCatalog } from "../../../backend/src/modules/catalog/application/use-cases/import-catalog.js";
import { PostgresCatalogStore } from "../../../backend/src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { PostgresIdentityReconciliationStore } from "../../../backend/src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { PostgresWorldBasePreparation } from "../../../backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { loadOfficialAlignmentBundle } from "../../../backend/scripts/load-official-alignment-bundle.js";

export const officialVersion = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";

async function measured<T>(step:string,operation:()=>Promise<T>):Promise<T>{
  const started=performance.now();
  console.info(`FUTEBAS_E2E_PROGRESS ${JSON.stringify({at:new Date().toISOString(),step:`crest-catalog:${step}`,phase:"start"})}`);
  try{
    return await operation();
  }finally{
    console.info(`FUTEBAS_E2E_PROGRESS ${JSON.stringify({at:new Date().toISOString(),step:`crest-catalog:${step}`,phase:"end",durationMs:Math.round(performance.now()-started)})}`);
  }
}

export async function prepareCrestTestCatalog(pool: Pool) {
  const database = await pool.query("SELECT current_database() AS name");
  if (database.rows[0].name !== "gestor_futebol_test") throw new Error("Crest scenarios only write the test database");
  const existing = await pool.query("SELECT 1 FROM catalog_import_versions WHERE source_sha256=$1 AND status='complete'",[officialVersion]);
  if (!existing.rowCount) {
    const source = await measured("read-official-source",()=>readCatalogJson("data/source/futebas_base_completa.json.gz"));
    if (source.sourceSha256 !== officialVersion) throw new Error("Unexpected official source catalog");
    const validated = validateCatalog(source.document);
    await measured("import-official-catalog",()=>new ImportCatalog(new PostgresCatalogStore(pool,pool,false)).execute({sourceSha256:source.sourceSha256,sourceFile:"data/source/futebas_base_completa.json.gz",sourceBytes:source.sourceBytes,format:validated.document.formato},validated.document,false));
  }
  await measured("initialize-identities",()=>new PostgresIdentityReconciliationStore(pool).initializeAssignments(officialVersion));
  await measured("load-alignment-bundle",()=>loadOfficialAlignmentBundle(pool,officialVersion));
  await measured("analyze-world-base-join-statistics",async()=>{
    // Bulk import and identity assignment can finish before PostgreSQL's automatic analyze.
    // The world-base insert immediately joins all official player occurrences; refresh the
    // planner statistics first so a fresh test database does not use fixture-sized estimates.
    await pool.query("ANALYZE catalog_players");
    await pool.query("ANALYZE identity_occurrence_assignments");
  });
  const prepared=await measured("prepare-world-base",()=>new PostgresWorldBasePreparation(pool).prepare(officialVersion));
  console.info(`Base oficial E2E pronta: versão ${prepared.projectionVersion}; reutilizada=${prepared.reused}; atletas=${prepared.playerCount}.`);
}

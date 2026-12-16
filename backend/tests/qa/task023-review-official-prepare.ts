/** Imports repository official source into isolated QA only; never activates or rewrites another version. */
import { strict as assert } from 'node:assert';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import pg from 'pg';
import { ImportCatalog } from '../../src/modules/catalog/application/use-cases/import-catalog.js';
import { readCatalogJson } from '../../src/modules/catalog/infrastructure/json/read-catalog-json.js';
import { validateCatalog } from '../../src/modules/catalog/domain/validate-catalog.js';
import { PostgresCatalogStore } from '../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js';
import { PostgresIdentityReconciliationStore } from '../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js';
import { PostgresWorldBasePreparation } from '../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js';
import { loadOfficialAlignmentBundle } from '../../scripts/load-official-alignment-bundle.js';
assert.equal(process.env.QA_TASK023_WRITE_AUTH,'isolated-5435');
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){
 const url=new URL(process.env[key]!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'5435');assert.equal(url.pathname,'/gestor_futebol_test');
}
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL});
const report:Record<string,unknown>={};
try{
 const identity=(await pool.query(`SELECT inet_server_port() AS port,pg_get_userbyid(datdba) AS owner,shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 assert.equal(identity.port,5435);assert.equal(identity.owner,'futebas_migrator');assert.equal(identity.marker,'futebas:task-004:test');
 const activeBefore=(await pool.query('SELECT source_sha256 FROM catalog_import_versions WHERE is_active ORDER BY source_sha256')).rows;
 report.activeBefore=activeBefore;
 const sourceFile=existsSync('data/source/futebas_base_completa.json')?'data/source/futebas_base_completa.json':'data/source/futebas_base_completa.json.gz';
 let start=performance.now();const source=await readCatalogJson(sourceFile);const validated=validateCatalog(source.document);
 report.readValidateMs=performance.now()-start;report.sourceSha256=source.sourceSha256;report.counts=validated.counts;
 start=performance.now();
 report.import=await new ImportCatalog(new PostgresCatalogStore(pool,pool,false)).execute({sourceSha256:source.sourceSha256,sourceFile,sourceBytes:source.sourceBytes,format:validated.document.formato},validated.document);
 report.importMs=performance.now()-start;start=performance.now();
 report.identity=await new PostgresIdentityReconciliationStore(pool).initializeAssignments(source.sourceSha256);
 report.identityMs=performance.now()-start;start=performance.now();
 report.alignment=await loadOfficialAlignmentBundle(pool,source.sourceSha256);
 report.prepared=await new PostgresWorldBasePreparation(pool).prepare(source.sourceSha256);
 report.prepareMs=performance.now()-start;
 report.activeAfter=(await pool.query('SELECT source_sha256 FROM catalog_import_versions WHERE is_active ORDER BY source_sha256')).rows;
 assert.deepEqual(report.activeAfter,activeBefore,'Official QA preparation cannot change prior active catalogs');
 console.log(JSON.stringify(report));
}catch(error){report.failure=error instanceof Error?error.stack:String(error);throw error;}
finally{await writeFile('docs/entregas/evidencias/TASK-023/revisao-2026-12-16/qa-official-preparation.json',JSON.stringify(report,null,2));await pool.end();}

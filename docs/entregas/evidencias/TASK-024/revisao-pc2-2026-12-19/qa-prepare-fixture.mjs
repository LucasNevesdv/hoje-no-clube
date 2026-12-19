import {evidencePath} from './qa-artifacts.mjs';
import './qa-guard.mjs';
import process from 'node:process';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {ImportCatalog} from '../../../../../backend/src/modules/catalog/application/index.ts';
import {validateCatalog} from '../../../../../backend/src/modules/catalog/domain/validate-catalog.ts';
import {readCatalogJson} from '../../../../../backend/src/modules/catalog/infrastructure/json/read-catalog-json.ts';
import {PostgresCatalogStore} from '../../../../../backend/src/modules/catalog/infrastructure/postgres/postgres-catalog-store.ts';
import {PostgresIdentityReconciliationStore} from '../../../../../backend/src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.ts';
import {PostgresWorldBasePreparation} from '../../../../../backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.ts';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
try{
 const before=(await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active`)).rows[0];
 if(before.accounts||before.saves||before.copies||before.active)throw Error('Expected freshly provisioned empty isolated QA database; refusing fixture activation');
 const fixture=await readCatalogJson(resolve('backend/tests/fixtures/catalog/catalog-small-v1.json'));
 const validated=validateCatalog(fixture.document);
 await new ImportCatalog(new PostgresCatalogStore(pool,pool)).execute({sourceSha256:fixture.sourceSha256,
 sourceFile:'backend/tests/fixtures/catalog/catalog-small-v1.json',sourceBytes:fixture.sourceBytes,
 format:validated.document.formato},validated.document,false);
 await new PostgresIdentityReconciliationStore(pool).initializeAssignments(fixture.sourceSha256);
 const prepared=await new PostgresWorldBasePreparation(pool).prepare(fixture.sourceSha256);
 await pool.query("UPDATE catalog_import_versions SET is_active=true WHERE source_sha256=$1 AND status='complete'",[fixture.sourceSha256]);
 await writeFile(evidencePath('qa-fixture-prepared.json'),JSON.stringify({at:new Date().toISOString(),before,prepared,source:fixture.sourceSha256},null,2));
}finally{await pool.end();}

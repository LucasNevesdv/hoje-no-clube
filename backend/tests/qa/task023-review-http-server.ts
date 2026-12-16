/** QA-only real application server; no .env, resets, fixture activation, or background writes. */
import { strict as assert } from 'node:assert';
import { createBackendComposition } from '../../src/shared/composition.js';
import { parseApiConfig } from '../../src/presentation/http/api-config.js';
import { buildServer } from '../../src/presentation/http/server.js';
for (const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']) {
 const url=new URL(process.env[key]!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'5435');assert.equal(url.pathname,'/gestor_futebol_test');
}
const app=createBackendComposition('test');await app.verifyRuntimeDatabase();
const config=parseApiConfig({...process.env,API_HOST:'127.0.0.1',API_PORT:'3015',API_LOG_LEVEL:'silent',AUTH_ALLOWED_ORIGIN:'http://127.0.0.1:5185'});
const server=buildServer(config,app.application,app.authApplication,app.savesApplication,app.catalogApplication,
 app.worldStateReader,app.tacticsApplication,app.financeApplication);
let closing=false;
async function close(){if(closing)return;closing=true;await server.close();await app.close();}
process.on('SIGTERM',()=>void close());process.on('SIGINT',()=>void close());
await server.listen({host:config.host,port:config.port});console.log('QA application ready on 127.0.0.1:3015; Node '+process.version);

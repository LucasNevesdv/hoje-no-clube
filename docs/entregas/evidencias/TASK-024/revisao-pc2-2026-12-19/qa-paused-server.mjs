import { expectedPort, expectedCluster } from './qa-guard.mjs';
import process from 'node:process';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
import {parseApiConfig} from '../../../../../backend/src/presentation/http/api-config.ts';
import {buildServer} from '../../../../../backend/src/presentation/http/server.ts';

const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
if(identity.db!=='gestor_futebol_test'||identity.role!=='futebas_migrator'||identity.port!==expectedPort||
 identity.cluster!==expectedCluster)throw Error('qa-cluster-identity-mismatch');
await db.end();
const app=createBackendComposition('test');
const config=parseApiConfig({...process.env,API_LOG_LEVEL:'silent',API_PORT:'3017'});
const server=buildServer(config,app.application,app.authApplication,app.savesApplication,
 app.catalogApplication,app.worldStateReader,app.tacticsApplication,app.financeApplication,app.worldAdvance);
await server.listen({host:config.host,port:config.port});
process.send?.({type:'ready',port:config.port});
let closing=false;
async function close(){if(closing)return;closing=true;await server.close();await app.close();process.exit(0);}
process.on('SIGTERM',()=>{void close();});
process.on('SIGINT',()=>{void close();});

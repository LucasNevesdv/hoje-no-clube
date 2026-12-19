import console from 'node:console';
import './qa-guard.mjs';
import process from 'node:process';
import {spawn} from 'node:child_process';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
import {parseApiConfig} from '../../../../../backend/src/presentation/http/api-config.ts';
import {buildServer} from '../../../../../backend/src/presentation/http/server.ts';
const app=createBackendComposition('test');
const config=parseApiConfig({...process.env,API_PORT:'3017',API_HOST:'127.0.0.1',API_LOG_LEVEL:'silent',AUTH_ALLOWED_ORIGIN:'http://127.0.0.1:5187'});
const server=buildServer(config,app.application,app.authApplication,app.savesApplication,
 app.catalogApplication,app.worldStateReader,app.tacticsApplication,app.financeApplication,app.worldAdvance);
await app.verifyRuntimeDatabase();await server.listen({host:config.host,port:config.port});
const worker=process.env.QA_START_WORKER==='true'?spawn(process.execPath,['--import','tsx','backend/src/workers/main.ts','--target=test'],
 {env:process.env,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true}):null;
worker?.stdout.on('data',data=>process.stdout.write(data));worker?.stderr.on('data',data=>process.stderr.write(data));
let closing=false;
async function close(){if(closing)return;closing=true;
 if(worker&&worker.exitCode===null){worker.send({type:'shutdown'});await new Promise(resolve=>worker.once('exit',resolve));}
 await server.close();await app.close();process.exit(0);}
process.on('SIGINT',()=>void close());process.on('SIGTERM',()=>void close());
process.on('message',message=>{if(message?.type==='shutdown')void close();});
console.info(`QA API ready on 3017; normal worker=${Boolean(worker)}`);

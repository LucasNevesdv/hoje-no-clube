import {test,expect} from '@playwright/test';
import pg from 'pg';
import {randomBytes,randomUUID} from 'node:crypto';
import {appendFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {createAuthApplication} from '../../../../../backend/src/modules/auth/application/index.js';
import {PostgresAuthStore} from '../../../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js';
import {createNodeAuthCrypto,nodePasswordHasher} from '../../../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js';
import {readTestDatabaseSettings} from '../../../../../backend/src/shared/config/database-config.js';

const dir='docs/entregas/evidencias/TASK-021/diagnostico-pool-pc1';
const settings=readTestDatabaseSettings();
const migrator=new pg.Pool({connectionString:settings.migratorUrl,max:1});
const admin=new pg.Pool({connectionString:process.env.DATABASE_ADMIN_URL,max:1,application_name:'futebas-qa-observer'});
const runtime=new pg.Pool({connectionString:settings.runtimeUrl,max:1});
let accountId:string|undefined;
let sampler:NodeJS.Timeout|undefined;
let sampleBusy=false;
const sample=async()=>{
  if(sampleBusy)return;sampleBusy=true;
  try{
    const rows=(await admin.query(`SELECT pid,application_name,state,wait_event_type,wait_event,pg_blocking_pids(pid) AS blocking_pids,
      CASE WHEN xact_start IS NULL THEN NULL ELSE round(1000*extract(epoch FROM clock_timestamp()-xact_start))::bigint END AS xact_age_ms,
      CASE WHEN query_start IS NULL THEN NULL ELSE round(1000*extract(epoch FROM clock_timestamp()-query_start))::bigint END AS query_age_ms
      FROM pg_stat_activity WHERE datname='gestor_futebol_test' AND pid<>pg_backend_pid() ORDER BY pid`)).rows;
    appendFileSync(`${dir}/pg-activity.ndjson`,JSON.stringify({at:new Date().toISOString(),experiment:'control',rows})+'\n');
  }finally{sampleBusy=false;}
};
test.setTimeout(120000);
test('controle leve: uma carreira e leituras de saves/táticas',async({page})=>{
  const cluster=(await admin.query('SELECT system_identifier::text AS id FROM pg_control_system()')).rows[0]?.id;
  const identity=(await admin.query("SELECT pg_get_userbyid(datdba) AS owner,shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname='gestor_futebol_test'")).rows[0];
  const counts=(await migrator.query('SELECT (SELECT count(*)::int FROM schema_migrations) migrations,(SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies')).rows[0];
  expect({cluster,identity,counts}).toEqual({cluster:'7719575185206327136',identity:{owner:'futebas_migrator',marker:'futebas:task-004:test'},counts:{migrations:24,accounts:0,saves:0,copies:0}});
  sampler=setInterval(()=>void sample().catch(()=>{}),250);await sample();
  const secret=`${randomBytes(24).toString('base64url')}A7!`;
  const login=`qa_pool_${randomUUID().replaceAll('-','')}`;
  const auth=createAuthApplication(new PostgresAuthStore(migrator),nodePasswordHasher,createNodeAuthCrypto(settings.runtimeUrl),{sessionTtlSeconds:43200,loginWindowSeconds:900,loginMaxFailures:8});
  await auth.createInitialAccount(login,secret);
  accountId=(await migrator.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login.toLowerCase()])).rows[0]?.account_id;
  expect(accountId).toBeTruthy();
  const requests=new Map<object,number>();
  page.on('request',r=>{const p=new URL(r.url()).pathname;if(p==='/saves'||p.endsWith('/tactics/summary'))requests.set(r,performance.now());});
  page.on('response',r=>{const p=new URL(r.url()).pathname;if(p==='/saves'||p.endsWith('/tactics/summary'))appendFileSync(`${dir}/http-pool.ndjson`,JSON.stringify({at:new Date().toISOString(),experiment:'control',method:r.request().method(),route:p==='/saves'?'/saves':'/saves/:id/tactics/summary',status:r.status(),durationMs:Math.round(performance.now()-(requests.get(r.request())??performance.now())),pool:null})+'\n');});
  await page.goto('/login');await page.getByLabel('Login').fill(login);await page.getByLabel('Senha').fill(secret);await page.getByRole('button',{name:'Entrar'}).click();
  await expect(page.getByRole('heading',{name:'Meus jogos'})).toBeVisible();
  const active=(await migrator.query('SELECT source_sha256 FROM catalog_import_versions WHERE is_active AND status=$1 LIMIT 1',['complete'])).rows[0]?.source_sha256;
  expect(active).toMatch(/^[0-9a-f]{64}$/);
  const created=await page.evaluate(async({active})=>{const response=await fetch('http://127.0.0.1:3000/saves',{method:'POST',credentials:'include',headers:{'content-type':'application/json','idempotency-key':crypto.randomUUID()},body:JSON.stringify({managerName:'QA diagnóstico',catalogVersion:active,clubId:'fixture-club-northvale',slotNumber:1})});return {status:response.status,body:await response.json()};},{active});
  expect(created.status).toBe(201);
  const saveId=created.body.save.id as string;
  await expect.poll(async()=> (await migrator.query('SELECT lifecycle_state FROM saves WHERE id=$1',[saveId])).rows[0]?.lifecycle_state,{timeout:60000}).toBe('ready');
  const reads=[] as Array<{route:string,status:number,durationMs:number}>;
  for(let i=0;i<5;i++)for(const route of ['/saves',`/saves/${saveId}/tactics/summary`]){
    const started=performance.now();const status=await page.evaluate(async route=>(await fetch(`http://127.0.0.1:3000${route}`,{credentials:'include',cache:'no-store'})).status,route);
    reads.push({route:route==='/saves'?'/saves':'/saves/:id/tactics/summary',status,durationMs:Math.round(performance.now()-started)});expect(status).toBe(200);
  }
  appendFileSync(`${dir}/http-pool.ndjson`,JSON.stringify({at:new Date().toISOString(),experiment:'control-summary',reads,pool:null})+'\n');
});
test.afterAll(async()=>{
  if(sampler)clearInterval(sampler);await sample();
  if(accountId){await migrator.query('DELETE FROM accounts WHERE id=$1',[accountId]);}
  await Promise.all([migrator.end(),runtime.end(),admin.end()]);
});

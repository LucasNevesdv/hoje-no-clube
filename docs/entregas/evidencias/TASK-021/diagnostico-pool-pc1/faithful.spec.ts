import {test,expect} from '@playwright/test';
import pg from 'pg';
import {randomBytes,randomUUID} from 'node:crypto';
import {appendFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {createAuthApplication} from '../../../../../backend/src/modules/auth/application/index.js';
import {PostgresAuthStore} from '../../../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js';
import {createNodeAuthCrypto,nodePasswordHasher} from '../../../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js';
import {readTestDatabaseSettings} from '../../../../../backend/src/shared/config/database-config.js';
import {crestScenario} from './crest-scenario-diag.js';

const dir='docs/entregas/evidencias/TASK-021/diagnostico-pool-pc1';
const settings=readTestDatabaseSettings();
const migrator=new pg.Pool({connectionString:settings.migratorUrl,max:2});
const admin=new pg.Pool({connectionString:process.env.DATABASE_ADMIN_URL,max:1,application_name:'futebas-qa-observer'});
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
    appendFileSync(`${dir}/pg-activity.ndjson`,JSON.stringify({at:new Date().toISOString(),experiment:'faithful',rows})+'\n');
  }finally{sampleBusy=false;}
};
test.setTimeout(240000);
test('TASK-017.1 diagnóstico fiel: catálogo oficial, três saves',async({page,browser})=>{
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
  page.on('response',r=>{const p=new URL(r.url()).pathname;if(p==='/saves'||p.endsWith('/tactics/summary'))appendFileSync(`${dir}/http-pool.ndjson`,JSON.stringify({at:new Date().toISOString(),experiment:'faithful',method:r.request().method(),route:p==='/saves'?'/saves':'/saves/:id/tactics/summary',status:r.status(),durationMs:Math.round(performance.now()-(requests.get(r.request())??performance.now())),pool:null})+'\n');});
  await page.goto('/login');await page.getByLabel('Login').fill(login);await page.getByLabel('Senha').fill(secret);await page.getByRole('button',{name:'Entrar'}).click();
  await expect(page.getByRole('heading',{name:'Meus jogos'})).toBeVisible();
  await crestScenario(page,browser,migrator,accountId!);
});
test.afterAll(async()=>{
  test.setTimeout(420000);
  if(sampler)clearInterval(sampler);await sample();
  if(accountId){
    for(let i=0;i<30;i++){const pending=(await migrator.query("SELECT count(*)::int AS n FROM save_world_initializations WHERE account_id=$1 AND status IN ('pending','running')",[accountId])).rows[0]?.n;if(!pending)break;await new Promise(r=>setTimeout(r,1000));}
    await migrator.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  }
  await Promise.all([migrator.end(),admin.end()]);
});

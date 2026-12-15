import {expect, test, type Page} from '@playwright/test';
import pg from 'pg';
import {randomBytes, randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {createAuthApplication} from '../../../../../backend/src/modules/auth/application/index.js';
import {PostgresAuthStore} from '../../../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js';
import {createNodeAuthCrypto, nodePasswordHasher} from '../../../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js';
import {readTestDatabaseSettings} from '../../../../../backend/src/shared/config/database-config.js';
import {prepareCrestTestCatalog, officialVersion} from '../../../../../frontend/tests/manual/crest-test-catalog.js';

const dir = 'docs/entregas/evidencias/TASK-021/final-pc1';
const bayern = 'c_0fd83f65af3938e6';
const novori = 'c_958561530db5b3b2';
const settings = readTestDatabaseSettings();
const db = new pg.Pool({connectionString: settings.migratorUrl, max: 2});
const admin = new pg.Pool({connectionString: process.env.DATABASE_ADMIN_URL, max: 1});
let accountId: string | undefined;
let previousCatalog: string | undefined;
let sampler: NodeJS.Timeout | undefined;
let sampleBusy = false;
const results = {head: process.env.QA_HEAD ?? 'unknown', at: new Date().toISOString(), steps: [] as Array<{name: string; durationMs: number}>, browser: {responses: 0, http500: 0, requestFailed: 0, consoleErrors: 0, consoleKinds: [] as string[], consoleDetails: [] as Array<{message: string; route: string}>, auth401: [] as string[], pageErrors: 0}, pg: {maxSessions: 0, maxActive: 0, blockedSamples: 0}, models: [] as number[], workerOverlapObserved: false, workerStatusAtNavigation: null as string|null, persistentLineup: false, cleanup: 'pending'};
const started = () => performance.now();
async function step(name: string, fn: () => Promise<void>) {const t=started(); await fn(); results.steps.push({name,durationMs:Math.round(started()-t)});}
function monitor(page: Page) {
  page.on('response', r => {if (new URL(r.url()).port !== '3000') return; results.browser.responses++; if (r.status() >= 500) results.browser.http500++;if(process.env.QA_CONSOLE_PROBE==='1'&&r.status()===401)results.browser.auth401.push(new URL(r.url()).pathname);});
  page.on('requestfailed', r => {if (new URL(r.url()).port === '3000') results.browser.requestFailed++;});
  page.on('console', m => {if (m.type() !== 'error') return; results.browser.consoleErrors++; const message=m.text();results.browser.consoleKinds.push(/ERR_ABORTED/.test(message)?'navigation-aborted':/404/.test(message)?'http-404':/500/.test(message)?'http-500':/Failed to load resource/.test(message)?'resource-error':'other-redacted');if(process.env.QA_CONSOLE_PROBE==='1')results.browser.consoleDetails.push({message:message.replace(/https?:\/\/[^\s]+/g,'<url>').replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi,':id'),route:new URL(m.location().url||'http://127.0.0.1/').pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi,':id')});});
  page.on('pageerror', () => {results.browser.pageErrors++;});
}
async function sample() {if(sampleBusy)return;sampleBusy=true;try{const rows=(await admin.query("SELECT state, cardinality(pg_blocking_pids(pid)) AS blockers FROM pg_stat_activity WHERE datname='gestor_futebol_test' AND pid<>pg_backend_pid()")).rows;results.pg.maxSessions=Math.max(results.pg.maxSessions,rows.length);results.pg.maxActive=Math.max(results.pg.maxActive,rows.filter(r=>r.state==='active').length);results.pg.blockedSamples+=rows.filter(r=>Number(r.blockers)>0).length;}finally{sampleBusy=false;}}

test.setTimeout(240_000);
test('TASK-021 final: navegação real, dois modelos e concorrência delimitada', async ({page, context}) => {
  const cluster=(await admin.query('SELECT system_identifier::text AS id FROM pg_control_system()')).rows[0]?.id;
  const identity=(await admin.query("SELECT pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname='gestor_futebol_test'")).rows[0];
  const counts=(await db.query('SELECT (SELECT count(*)::int FROM schema_migrations) migrations,(SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies')).rows[0];
  expect({cluster,identity,counts}).toEqual({cluster:'7719575185206327136',identity:{owner:'futebas_migrator',marker:'futebas:task-004:test'},counts:{migrations:24,accounts:0,saves:0,copies:0}});
  if(process.env.QA_CONSOLE_PROBE==='1'){monitor(page);await page.goto('/login');await expect(page.getByLabel('Login')).toBeVisible();await page.waitForTimeout(500);return;}
  sampler=setInterval(()=>void sample().catch(()=>{}),250);
  previousCatalog=(await db.query('SELECT source_sha256 FROM catalog_import_versions WHERE is_active')).rows[0]?.source_sha256;
  await step('prepare-official-catalog',async()=>{await prepareCrestTestCatalog(db);await db.query('UPDATE catalog_import_versions SET is_active=false WHERE is_active');await db.query('UPDATE catalog_import_versions SET is_active=true WHERE source_sha256=$1',[officialVersion]);});
  const login=`qa21final_${randomUUID().replaceAll('-','')}`,password=`${randomBytes(24).toString('base64url')}A7!`;
  const auth=createAuthApplication(new PostgresAuthStore(db),nodePasswordHasher,createNodeAuthCrypto(settings.runtimeUrl),{sessionTtlSeconds:43200,loginWindowSeconds:900,loginMaxFailures:8});
  await auth.createInitialAccount(login,password);
  accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login.toLowerCase()])).rows[0]?.account_id;
  expect(accountId).toBeTruthy();
  monitor(page); await page.setViewportSize({width:1440,height:900});
  await step('login-and-list',async()=>{await page.goto('/login');await page.getByLabel('Login').fill(login);await page.getByLabel('Senha').fill(password);await page.getByRole('button',{name:'Entrar'}).click();await expect(page.getByRole('heading',{name:'Meus jogos'})).toBeVisible();await expect(page.locator('.slot-empty')).toHaveCount(5);});
  let modern='';
  await step('create-catalog-career-ui-and-worker',async()=>{
    await page.locator('.slot-empty').filter({hasText:'Vaga 1'}).getByRole('button',{name:'Novo jogo'}).click();
    await page.getByLabel('Nome do gestor').fill('QA final');
    for(const [label,value] of [['País','Alemanha'],['Divisão','Bundesliga']] as const){await page.getByRole('combobox',{name:label,exact:true}).fill(value);await page.getByRole('option',{name:value,exact:true}).click();}
    await page.getByLabel('Buscar clube').fill('Bayern');await page.getByRole('button',{name:/Bayern/}).click();
    await page.getByRole('button',{name:'Iniciar jogo'}).click();
    await expect(page).toHaveURL(/\/career\/[a-f0-9-]+$/,{timeout:120000});modern=page.url().split('/').at(-1)!;
    await expect(page.locator('[data-panel-id="finances"]')).toBeVisible();
  });
  let legacy='';
  await step('create-snapshot-career-and-navigate-during-worker',async()=>{
    await db.query(`CREATE OR REPLACE FUNCTION qa21_final_legacy() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.manager_name='QA final legado' THEN NEW.world_model=1; END IF; RETURN NEW; END $$`);
    await db.query('CREATE TRIGGER qa21_final_legacy BEFORE INSERT ON saves FOR EACH ROW EXECUTE FUNCTION qa21_final_legacy()');
    try{legacy=await page.evaluate(async body=>{const r=await fetch('http://127.0.0.1:3000/saves',{method:'POST',credentials:'include',headers:{'content-type':'application/json','idempotency-key':crypto.randomUUID()},body:JSON.stringify(body)});if(!r.ok)throw Error(`create ${r.status}`);return (await r.json()).save.id as string;},{managerName:'QA final legado',catalogVersion:officialVersion,clubId:novori,slotNumber:2});}
    finally{await db.query('DROP TRIGGER qa21_final_legacy ON saves');await db.query('DROP FUNCTION qa21_final_legacy()');}
    let state: string|null=null;
    for(let i=0;i<20;i++){state=(await db.query('SELECT status FROM save_world_initializations WHERE save_id=$1',[legacy])).rows[0]?.status??null;if(state==='pending'||state==='running'||state==='completed')break;await new Promise(resolve=>setTimeout(resolve,50));}
    results.workerStatusAtNavigation=state;results.workerOverlapObserved=state==='pending'||state==='running';
    await page.goto(`/career/${modern}`);await expect(page.locator('[data-panel-id="squad-tactics"]')).toBeVisible();
    await expect.poll(async()=>(await db.query('SELECT lifecycle_state FROM saves WHERE id=$1',[legacy])).rows[0]?.lifecycle_state,{timeout:180000}).toBe('ready');
  });
  if(process.env.QA_FOLLOWUP==='1'){expect(results.browser.http500).toBe(0);expect(results.browser.pageErrors).toBe(0);return;}
  await step('saves-central-squad-finance-refresh-switch',async()=>{
    await page.getByRole('button',{name:'Meus jogos'}).click();await expect(page.locator('.save-card')).toHaveCount(2);
    for(const id of [modern,legacy]){await page.goto(`/career/${id}`);await expect(page.locator('[data-panel-id="finances"]')).toBeVisible();await page.locator('[data-panel-id="squad-tactics"]').click();await expect(page.locator('.squad-row').first()).toBeVisible();await page.reload();await expect(page.locator('.squad-row').first()).toBeVisible();await page.locator('.squad-tabs a').filter({hasText:'Escala'}).click();await expect(page.getByRole('heading',{name:'Escalação'})).toBeVisible();}
  });
  const models=(await db.query('SELECT world_model FROM saves WHERE account_id=$1',[accountId])).rows;results.models=models.map(r=>Number(r.world_model));expect(results.models.sort()).toEqual([1,2]);
  await step('two-tabs-lineup-write-while-other-reads',async()=>{
    await page.goto(`/career/${modern}/squad/lineup`);await expect(page.getByRole('heading',{name:'Escalação'})).toBeVisible();
    const second=await context.newPage();monitor(second);await second.goto(`/career/${modern}/squad/lineup`);await expect(second.getByRole('heading',{name:'Escalação'})).toBeVisible();
    const style=page.getByRole('combobox',{name:'Estilo'});const options=await style.locator('option').evaluateAll(nodes=>nodes.map(n=>(n as HTMLOptionElement).value));const current=await style.inputValue();await style.selectOption(options.find(x=>x!==current)!);
    const read=second.evaluate(async id=>(await fetch(`http://127.0.0.1:3000/saves/${id}/tactics/summary`,{credentials:'include'})).status,modern);
    await page.getByRole('button',{name:'Salvar escalação'}).click();expect(await read).toBe(200);await expect(page.getByText('Escalação confirmada',{exact:false}).first()).toBeVisible();
    await page.reload();await expect(page.getByText('Escalação confirmada',{exact:false}).first()).toBeVisible();results.persistentLineup=true;await second.close();
  });
  const finance=await page.evaluate(async({id,club})=>{const r=await fetch(`http://127.0.0.1:3000/saves/${id}/finance/clubs/${club}`,{credentials:'include'});return {status:r.status,body:r.ok?await r.json():null};},{id:modern,club:bayern});
  expect(finance.status).toBe(200);expect(finance.body?.finance).toBeTruthy();
  await page.goto('/saves');await expect(page.locator('.save-card')).toHaveCount(2);
  expect(results.browser.http500).toBe(0);expect(results.browser.pageErrors).toBe(0);
});

test.afterAll(async()=>{
  test.setTimeout(420_000);
  if(sampler)clearInterval(sampler);await sample().catch(()=>{});
  if(accountId){await expect.poll(async()=>(await db.query("SELECT count(*)::int AS n FROM save_world_initializations WHERE account_id=$1 AND status IN ('pending','running')",[accountId])).rows[0]?.n,{timeout:180000}).toBe(0);await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);}
  if(previousCatalog){await db.query('UPDATE catalog_import_versions SET is_active=false WHERE is_active');await db.query('UPDATE catalog_import_versions SET is_active=true WHERE source_sha256=$1',[previousCatalog]);}
  const counts=(await db.query('SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies')).rows[0];
  results.cleanup=counts.accounts===0&&counts.saves===0&&counts.copies===0?'zero':'nonzero';
  await writeFile(`${dir}/${process.env.QA_CONSOLE_PROBE==='1'?'console-probe':process.env.QA_FOLLOWUP==='1'?'followup':'result'}.json`,JSON.stringify(results,null,2)+'\n');await Promise.all([db.end(),admin.end()]);
});

/** Run only after ALL concurrent imports/heavy tests end; elapsed browser/HTTP times are observed, never estimates. */
import {strict as assert} from 'node:assert';import {readFile,writeFile} from 'node:fs/promises';import {randomUUID} from 'node:crypto';import {performance} from 'node:perf_hooks';
import pg from 'pg';import {chromium,expect} from '@playwright/test';import {createBackendComposition} from '../../src/shared/composition.js';
assert.equal(process.env.QA_TASK023_WRITE_AUTH,'isolated-5435');
assert.equal(process.env.QA_TASK023_IDLE_BENCHMARK,'confirmed','Coordinator must confirm no competing heavy load');
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[key]!);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5435');assert.equal(u.pathname,'/gestor_futebol_test');}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16';const prepared=JSON.parse(await readFile(`${path}/qa-official-preparation.json`,'utf8'));assert(!prepared.failure);assert.equal(prepared.counts.playerOccurrences,78405);
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL}),app=createBackendComposition('test'),browser=await chromium.launch({headless:true});
const report:Record<string,unknown>={catalogVersion:prepared.sourceSha256,officialOccurrences:prepared.counts.playerOccurrences,concurrentHeavyLoad:false,nodeVersion:process.version,chromiumVersion:browser.version()};
try{
 await app.verifyRuntimeDatabase();report.postgresVersion=(await db.query('SHOW server_version')).rows[0].server_version;const login='qa023_official_'+randomUUID().replaceAll('-',''),password=randomUUID()+randomUUID();await app.authApplication.createInitialAccount(login,password);
 const accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id as string;
 const club=(await db.query("SELECT id,name FROM catalog_clubs WHERE source_sha256=$1 AND lower(name) LIKE '%novorizontino%' ORDER BY id LIMIT 1",[prepared.sourceSha256])).rows[0];assert(club);
 let start=performance.now();const save=await app.savesApplication.create(accountId,randomUUID(),{managerName:'Independent QA official finance',catalogVersion:prepared.sourceSha256,clubId:club.id,slotNumber:1});
 for(let i=0;i<200;i++)if(!(await app.worldInitializationWorker.runStep({saveId:save.save.id,batchSize:500})).claimed)break;
 report.fixtureSetupMs=performance.now()-start;report.club=club;report.saveId=save.save.id;const ctx={accountId,saveId:save.save.id};
 const counts=async()=>(await db.query(`SELECT s.revision::text,
  (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,
  (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
  (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events,
  (SELECT count(*)::int FROM event_outbox WHERE account_id=$1 AND save_id=$2) AS outbox,
  (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) AS receipts,
  (SELECT count(*)::int FROM save_finance_openings WHERE account_id=$1 AND save_id=$2) AS openings FROM saves s WHERE s.account_id=$1 AND s.id=$2`,[accountId,ctx.saveId])).rows[0];
 const before=await counts();
 const context=await browser.newContext({viewport:{width:1440,height:900},locale:'pt-BR'}),page=await context.newPage();page.setDefaultTimeout(15000);
 await page.goto('http://127.0.0.1:5185/');await page.getByLabel('Login',{exact:true}).fill(login);await page.getByLabel('Senha',{exact:true}).fill(password);await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Meus jogos',exact:true})).toBeVisible();
 const samples:unknown[]=[];
 for(let sample=0;sample<3;sample++){
  await page.goto('http://127.0.0.1:5185/saves');await expect(page.getByRole('heading',{name:'Meus jogos',exact:true})).toBeVisible();
  start=performance.now();await page.locator('.save-card').filter({hasText:'Independent QA official finance'}).getByRole('button',{name:'Continuar jogo',exact:true}).click();
  const card=page.locator('[data-panel-id="finances"]');await expect(card.getByText(/Líquido do mês/)).toBeVisible();const continueAndSummaryMs=performance.now()-start;
  start=performance.now();await card.click();await expect(page.locator('.finance-projections article')).toHaveCount(2);const financeUsableMs=performance.now()-start;
  samples.push({sample:sample+1,continueAndSummaryMs,financeUsableMs});
 }
 report.browserSamples=samples;
 const requests:unknown[]=[];
 for(const view of ['summary','full']as const)for(let sample=0;sample<5;sample++){
  start=performance.now();const response=await context.request.get(`http://127.0.0.1:3015/saves/${ctx.saveId}/finance/clubs/${club.id}/overview?period=year&view=${view}&page=1&pageSize=25`);
  const data=await response.json();const elapsedMs=performance.now()-start;assert.equal(response.status(),200);assert.equal('projections'in data.finance,view==='full');
  requests.push({view,sample:sample+1,elapsedMs,responseBytes:(await response.body()).length});
 }
 report.httpSamples=requests;assert.deepEqual(await counts(),before);report.readOnlyCounts=before;
 const version=(await db.query('SELECT world_base_version FROM saves WHERE account_id=$1 AND id=$2',[accountId,ctx.saveId])).rows[0].world_base_version;
 report.relevantPlayerCount=(await db.query('SELECT count(*)::int AS count FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=$2 AND original_club_id=$3',[prepared.sourceSha256,version,club.id])).rows[0].count;
 report.plan=(await db.query(`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT b.occurrence_id,b.original_club_id AS club_id,
  CASE WHEN COALESCE(po.club_override_present,false) THEN po.club_id ELSE b.original_club_id END AS current_club_id,
  p.name,p.contract_data,NULL::smallint AS years_remaining,COALESCE(po.club_override_present,false) AS club_override_present,
  NULL::text AS monthly_salary_cents,NULL::text AS assignment_kind,p.financial_data->>'salario_mensal' AS initial_salary,
  co.state AS override_state,co.club_id AS contract_override_club_id
  FROM catalog_world_player_base b JOIN catalog_players p ON p.source_sha256=b.source_sha256 AND p.id=b.occurrence_id
  LEFT JOIN save_world_player_overrides po ON po.account_id=$1 AND po.save_id=$2 AND po.occurrence_id=b.occurrence_id
  LEFT JOIN save_world_player_contract_overrides co ON co.account_id=$1 AND co.save_id=$2 AND co.occurrence_id=b.occurrence_id
  WHERE b.source_sha256=$3 AND b.projection_version=$4 AND b.occurrence_id IN (
   SELECT occurrence_id FROM catalog_world_player_base WHERE source_sha256=$3 AND projection_version=$4 AND original_club_id=ANY($5::text[])
   UNION SELECT occurrence_id FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND club_override_present AND club_id=ANY($5::text[]))`,
  [accountId,ctx.saveId,prepared.sourceSha256,version,[club.id]])).rows;
 await page.screenshot({path:`${path}/qa-official-finance-desktop.png`,fullPage:true});
 report.model='catalog_base_v2';report.snapshotPerformanceLimitation='Official full snapshot not generated solely for benchmark; snapshot behavior independently proved with faithful complete fixtures.';
 await context.close();console.log(JSON.stringify({browserSamples:samples,httpSamples:requests,relevantPlayerCount:report.relevantPlayerCount}));
}catch(error){report.failure=error instanceof Error?error.stack:String(error);throw error;}
finally{await writeFile(`${path}/qa-official-performance.json`,JSON.stringify(report,null,2));await browser.close();await Promise.all([db.end(),app.close()]);}

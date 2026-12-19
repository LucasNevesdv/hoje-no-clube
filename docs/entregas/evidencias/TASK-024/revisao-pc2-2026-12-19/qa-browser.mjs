import {evidencePath} from './qa-artifacts.mjs';
import { expectedPort, expectedCluster } from './qa-guard.mjs';
import process from 'node:process';
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const db = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
const fixture = '54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
let accountId;
let otherAccountId;
let browser;
let mainPage;
let checkpointNumber=0;
let expectedUnauthorized=false;
const report = { at: new Date().toISOString(), checks: [], errors: [] };
async function checkpoint(label,page=mainPage){
  const state={at:new Date().toISOString(),label,url:page?.url(),title:await page?.title(),
    headings:await page?.getByRole('heading').allTextContents(),alerts:await page?.getByRole('alert').allTextContents(),
    checks:report.checks,errors:report.errors,lastHttp:report.lastHttp};
  await writeFile(evidencePath(`qa-browser-checkpoint-${++checkpointNumber}.json`),JSON.stringify(state,null,2));
}
function check(ok, label, detail = {}) {
  report.checks.push({ label, passed: Boolean(ok), ...detail });
  if (!ok) throw new Error(`Browser QA failed: ${label}`);
}
async function count() {
  return (await db.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active_catalog,
    (SELECT md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) FROM saves t) saves_digest,
    (SELECT md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) FROM save_worlds t) worlds_digest,
    (SELECT md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) FROM save_recovery_copies t) copies_digest`)).rows[0];
}
try {
  const identity = (await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
  check(identity.cluster === expectedCluster && identity.port === expectedPort && identity.db === 'gestor_futebol_test' &&
    identity.role === 'futebas_migrator', 'qa-db-identity', identity);
  const before = await count(); report.before = before;
  check(Number.isInteger(before.accounts) && Number.isInteger(before.saves) && Number.isInteger(before.copies) && before.active_catalog === fixture,
    'qa-baseline-inventory-and-fixture-active', before);
  const login = `qa_browser_024_${randomUUID().replaceAll('-','')}`;
  const password = `${randomBytes(24).toString('base64url')}A7!`;
  // The real account API enforces the same validation as a normal player account.
  const { createBackendComposition } = await import('../../../../../backend/src/shared/composition.ts');
  const composition = createBackendComposition('test');
  try { await composition.authApplication.createInitialAccount(login,password); }
  finally { await composition.close(); }
  accountId = (await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0]?.account_id;
  check(Boolean(accountId),'account-created');
  const otherLogin = `qa_browser_other_${randomUUID().replaceAll('-','')}`;
  const otherPassword = `${randomBytes(24).toString('base64url')}A7!`;
  const otherComposition = createBackendComposition('test');
  try { await otherComposition.authApplication.createInitialAccount(otherLogin,otherPassword); }
  finally { await otherComposition.close(); }
  otherAccountId = (await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[otherLogin])).rows[0]?.account_id;
  check(Boolean(otherAccountId),'other-account-created');

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ locale:'pt-BR', timezoneId:'America/Sao_Paulo', viewport:{width:1440,height:900} });
  context.setDefaultTimeout(20000);context.setDefaultNavigationTimeout(30000);
  const page = await context.newPage();
  mainPage=page;
  page.on('pageerror', error => report.errors.push({ type:'pageerror', message:error.message }));
  page.on('console', message=>{if(message.type()==='error'){
    const text=message.text();
    if(text.includes('401 (Unauthorized)')){
      report.expectedAuthNoise??=[];
      report.expectedAuthNoise.push({message:text,afterLogoutOrExpiry:expectedUnauthorized});
    }else report.errors.push({type:'console',message:text});
  }});
  page.on('response', response=>{report.lastHttp={url:response.url(),status:response.status(),method:response.request().method()};});
  page.on('response', response => { if (response.status() >= 500) report.errors.push({ type:'http', status:response.status(), url:response.url() }); });
  await page.goto('http://127.0.0.1:5187/login');
  await page.getByLabel('Login').fill(login);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button',{name:'Entrar'}).click();
  await page.getByRole('heading',{name:'Meus jogos'}).waitFor();
  await checkpoint('desktop-login-complete');
  await page.locator('.slot-empty').filter({hasText:'Vaga 1'}).getByRole('button',{name:'Novo jogo'}).click();
  await page.getByLabel('Nome do gestor').fill('QA Calendário');
  await page.getByRole('combobox',{name:'País',exact:true}).fill('Testland');
  await page.getByRole('option',{name:'Testland',exact:true}).click();
  await page.getByRole('combobox',{name:'Divisão',exact:true}).fill('Annual Test League');
  await page.getByRole('option',{name:'Annual Test League',exact:true}).click();
  await page.getByLabel('Buscar clube').fill('Northvale');
  await page.getByRole('button',{name:/Northvale FC/}).click();
  await page.getByRole('button',{name:'Iniciar jogo'}).click();
  await page.waitForURL(/\/career\/[0-9a-f-]+$/, {timeout:90_000});
  const saveId = page.url().split('/').at(-1);
  report.saveId = saveId;
  await checkpoint('career-created');
  check(Boolean(saveId),'career-created-via-browser');
  // Owned synthetic contract fixture: creates a real alert at the first monthly checkpoint.
  await db.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
    VALUES($1,$2,'fixture-player-homonym-a',$3)`,[accountId,saveId,
    JSON.stringify({contractData:{startsOn:'2027-01-01',endsOn:'2027-07-31'}})]);
  await page.reload();
  const outsider = await browser.newContext({locale:'pt-BR',viewport:{width:1440,height:900}});
  outsider.setDefaultTimeout(20000);outsider.setDefaultNavigationTimeout(30000);
  const foreign = await outsider.newPage();
  await foreign.goto('http://127.0.0.1:5187/login');
  await foreign.getByLabel('Login').fill(otherLogin);
  await foreign.getByLabel('Senha').fill(otherPassword);
  await foreign.getByRole('button',{name:'Entrar'}).click();
  await foreign.getByRole('heading',{name:'Meus jogos'}).waitFor();
  const foreignStatus = await foreign.evaluate(async id => (await globalThis.fetch(
    `http://127.0.0.1:3017/saves/${id}/world-time`,{credentials:'include'})).status,saveId);
  check(foreignStatus === 404,'foreign-account-cannot-read-world-time',{status:foreignStatus});
  await outsider.close();
  await page.getByText('1 de janeiro de 2027').first().waitFor();
  await page.getByRole('button',{name:'Continuar',exact:true}).waitFor();
  async function inspectClub(label) {
    await page.locator('[data-panel-id="squad-tactics"]').click();
    await page.getByRole('heading',{name:'Elenco profissional'}).waitFor();
    const firstPlayer = page.locator('.squad-row').first();
    const name = await firstPlayer.locator('.squad-name strong').innerText();
    const rosterContract = await firstPlayer.locator('small').last().innerText();
    await firstPlayer.click();
    await page.getByRole('heading',{name:name,exact:true}).waitFor();
    const profileContract = await page.locator('.player-block').filter({has:page.getByRole('heading',{name:'Contrato'})}).innerText();
    check(profileContract.includes(rosterContract),`${label}-roster-profile-contract`,{name,rosterContract,profileContract});
    await page.getByRole('link',{name:/Voltar ao elenco/}).click();
    await page.getByRole('link',{name:/Central da carreira/}).click();
    await page.locator('[data-panel-id="finances"]').click();
    await page.getByRole('heading',{name:'Financeiro',exact:true}).waitFor();
    const cash = await page.locator('.finance-summary strong').first().innerText();
    await page.getByRole('link',{name:/Voltar à central/}).click();
    report[label] = {name,rosterContract,profileContract,cash};
  }
  await inspectClub('before-advance');
  const nextDateBeforeLocator = page.locator('.career-world-time p').filter({hasText:'31/01/2027'});
  await nextDateBeforeLocator.waitFor({timeout:30_000});
  const nextDateBefore = await nextDateBeforeLocator.innerText();
  check(nextDateBefore.includes('31/01/2027') && !nextDateBefore.includes('2027-01-31'),
    'qa-024-02-civil-date-before',{text:nextDateBefore});
  await page.screenshot({path:evidencePath('qa-browser-before-1440x900.png')});
  const stateBefore = await page.evaluate(async id => {
    const res = await globalThis.fetch(`http://127.0.0.1:3017/saves/${id}/world-time`,{credentials:'include'});
    return { status:res.status, body:await res.json() };
  },saveId);
  check(stateBefore.status === 200 && stateBefore.body.worldDate === '2027-01-01','api-before',
    {status:stateBefore.status,date:stateBefore.body.worldDate});
  const secondTab = await context.newPage();
  await secondTab.goto(`http://127.0.0.1:5187/career/${saveId}`);
  await secondTab.getByRole('button',{name:'Continuar',exact:true}).waitFor();
  const clicks = await Promise.allSettled([
    page.getByRole('button',{name:'Continuar',exact:true}).click(),
    secondTab.getByRole('button',{name:'Continuar',exact:true}).click()
  ]);
  report.twoTabClicks = clicks.map(item => item.status);
  check(clicks.some(item => item.status === 'fulfilled'),'one-tab-started-advance',{clicks:report.twoTabClicks});
  await page.getByRole('status').filter({hasText:'Sua carreira foi atualizada.'}).waitFor({timeout:90_000});
  await page.getByText('31 de janeiro de 2027').first().waitFor({timeout:30_000});
  await inspectClub('after-advance');
  const nextDateAfterLocator = page.locator('.career-world-time p').filter({hasText:'28/02/2027'});
  await nextDateAfterLocator.waitFor({timeout:30_000});
  const nextDateAfter = await nextDateAfterLocator.innerText();
  check(nextDateAfter.includes('28/02/2027') && !nextDateAfter.includes('2027-02-28'),
    'qa-024-02-civil-date-after',{text:nextDateAfter});
  check(report['before-advance'].rosterContract !== report['after-advance'].rosterContract,
    'contract-duration-changes-with-world-date');
  check(report['before-advance'].cash !== report['after-advance'].cash,
    'finance-cash-changes-after-due-date');
  await page.screenshot({path:evidencePath('qa-browser-after-1440x900.png')});
  const stateAfter = await page.evaluate(async id => {
    const res = await globalThis.fetch(`http://127.0.0.1:3017/saves/${id}/world-time`,{credentials:'include'});
    return { status:res.status, body:await res.json() };
  },saveId);
  check(stateAfter.status === 200 && stateAfter.body.worldDate === '2027-01-31' && stateAfter.body.job?.status === 'completed',
    'api-after', {status:stateAfter.status,date:stateAfter.body.worldDate,job:stateAfter.body.job?.status});
  const dbAfter = (await db.query(`SELECT s.world_date::text save_date,w.world_date::text world_date,
    (SELECT count(*)::int FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id) jobs
    FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
    WHERE s.account_id=$1 AND s.id=$2`,[accountId,saveId])).rows[0];
  check(dbAfter.save_date === '2027-01-31' && dbAfter.world_date === '2027-01-31' && dbAfter.jobs === 1,
    'db-after',dbAfter);
  await secondTab.close();
  await checkpoint('desktop-advance-complete');
  const alertCounts = async () => (await db.query(`SELECT
    (SELECT count(*)::int FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2) alerts,
    (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) events,
    (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) receipts`,[accountId,saveId])).rows[0];
  const alertsBeforeReload = await alertCounts();
  check(alertsBeforeReload.alerts>0,'alert-persisted-before-five-reloads');
  for(let i=0;i<5;i++){
    await page.reload();
    await page.getByRole('heading',{name:'Contratos próximos do vencimento'}).waitFor();
    check(await page.locator('.career-world-time li').count()>0,`visual-alert-reload-${i+1}`);
  }
  check(JSON.stringify(await alertCounts())===JSON.stringify(alertsBeforeReload),'five-visual-reloads-no-new-effects');
  await checkpoint('five-reloads-complete');
  await page.locator('[data-panel-id="finances"]').click();
  await page.getByRole('heading',{name:'Financeiro',exact:true}).waitFor();
  await page.goBack();
  await page.getByRole('heading',{name:'Calendário da carreira'}).waitFor();
  await page.goForward();
  await page.getByRole('heading',{name:'Financeiro',exact:true}).waitFor();
  await page.getByRole('link',{name:/Voltar à central/}).click();
  check(true,'browser-history-back-forward');
  for (const [width,height] of [[844,390],[667,375]]) {
    const phone = await browser.newContext({locale:'pt-BR',timezoneId:'Pacific/Auckland',viewport:{width,height},isMobile:true,hasTouch:true});
    phone.setDefaultTimeout(20000);phone.setDefaultNavigationTimeout(30000);
    const p = await phone.newPage();
    // Reauthenticate as a real second device; no local storage or intercepted API.
    await p.goto('http://127.0.0.1:5187/login');
    await p.getByLabel('Login').fill(login); await p.getByLabel('Senha').fill(password);
    await p.getByRole('button',{name:'Entrar'}).click();
    await p.getByRole('heading',{name:'Meus jogos'}).waitFor();
    await p.goto(`http://127.0.0.1:5187/career/${saveId}`);
    await p.getByText('31 de janeiro de 2027').first().waitFor();
    await p.locator('.career-world-time p').filter({hasText:'28/02/2027'}).waitFor({timeout:30_000});
    const overflow = await p.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.innerWidth);
    check(overflow <= 0,`phone-${width}-no-horizontal-overflow`,{overflow});
    await p.locator('[data-panel-id="finances"]').tap();
    await p.getByRole('heading',{name:'Financeiro',exact:true}).waitFor();
    await p.getByRole('link',{name:/Voltar à central/}).tap();
    await p.getByText('31 de janeiro de 2027').first().waitFor();
    const mobileNextDateLocator = p.locator('.career-world-time p').filter({hasText:'28/02/2027'});
    await mobileNextDateLocator.waitFor({timeout:30_000});
    const mobileNextDate = await mobileNextDateLocator.innerText();
    check(mobileNextDate.includes('28/02/2027') && !mobileNextDate.includes('2027-02-28'),
      `qa-024-02-civil-date-${width}x${height}`,{text:mobileNextDate});
    // Separate disposable career for touch activation; original desktop save remains unchanged.
    if(width===844){
      const {createBackendComposition}=await import('../../../../../backend/src/shared/composition.ts');
      const touchApp=createBackendComposition('test');
      let touchSave;
      try{
        touchSave=(await touchApp.savesApplication.create(accountId,randomUUID(),{
          managerName:'QA Touch',catalogVersion:fixture,clubId:'fixture-club-northvale',slotNumber:2})).save.id;
        for(let n=0;n<80;n++){
          if((await touchApp.savesApplication.get({accountId,saveId:touchSave}))?.status==='ready')break;
          await touchApp.worldInitializationWorker.runStep({saveId:touchSave});
        }
      }finally{await touchApp.close();}
      await p.goto('http://127.0.0.1:5187/saves');
      await p.getByRole('heading',{name:'Meus jogos'}).waitFor();
      await p.locator('.slot-card').filter({hasText:'QA Touch'}).getByRole('button',{name:'Continuar jogo'}).tap();
      await p.getByText('1 de janeiro de 2027').first().waitFor();
      await p.getByRole('button',{name:'Continuar',exact:true}).tap();
      await p.getByText('31 de janeiro de 2027').first().waitFor({timeout:90_000});
      const touchState=(await db.query(`SELECT world_date::text date,
        (SELECT count(*)::int FROM save_world_advance_jobs WHERE save_id=s.id) jobs FROM saves s WHERE account_id=$1 AND id=$2`,[accountId,touchSave])).rows[0];
      check(touchState.date==='2027-01-31'&&touchState.jobs===1,'touch-advance-real-worker',touchState);
      await p.screenshot({path:evidencePath('qa-touch-advance.png')});
      await p.getByRole('button',{name:'Continuar',exact:true}).focus();
      await p.keyboard.press('Enter');
      await p.getByText('28 de fevereiro de 2027').first().waitFor({timeout:90_000});
      check((await db.query('SELECT world_date::text date FROM saves WHERE account_id=$1 AND id=$2',[accountId,touchSave])).rows[0].date==='2027-02-28','keyboard-activate-advance');
      await checkpoint('touch-and-keyboard-advance-complete',p);
    }
    await p.screenshot({path:evidencePath(`qa-browser-after-${width}x${height}.png`)});
    await phone.close();
  }
  await page.reload();
  await checkpoint('desktop-reload-after-phone');
  await page.getByText('31 de janeiro de 2027').first().waitFor();
  expectedUnauthorized=true;
  await page.getByRole('button',{name:'Sair'}).click();
  await checkpoint('desktop-logout');
  await page.getByRole('heading',{name:'Entrar no Gestor de Futebol'}).waitFor();
  await page.getByLabel('Login').fill(login); await page.getByLabel('Senha').fill(password);
  await page.getByRole('button',{name:'Entrar'}).click();
  await page.getByRole('heading',{name:'Meus jogos'}).waitFor();
  await page.goto(`http://127.0.0.1:5187/career/${saveId}`);
  await page.getByText('31 de janeiro de 2027').first().waitFor();
  check(true,'logout-login-persistence');
  await checkpoint('desktop-relogin-persistence');
  await db.query(`UPDATE auth_sessions SET created_at=clock_timestamp()-interval '2 seconds',
      expires_at=clock_timestamp()-interval '1 second' WHERE account_id=$1 AND revoked_at IS NULL`,[accountId]);
  await page.reload();
  await checkpoint('expired-session-reload');
  await page.getByRole('heading',{name:'Entrar no Gestor de Futebol'}).waitFor();
  check(true,'expired-session-returns-login');
  await page.getByLabel('Login').fill(login);await page.getByLabel('Senha').fill(password);
  await page.getByRole('button',{name:'Entrar'}).click();
  await page.getByRole('heading',{name:'Meus jogos'}).waitFor();
  check((await db.query('SELECT world_date::text date FROM saves WHERE account_id=$1 AND id=$2',[accountId,saveId])).rows[0].date==='2027-01-31','expired-session-preserves-world-date');
  check(report.errors.length===0,'browser-no-unexpected-errors',{errors:report.errors,expectedAuthNoise:report.expectedAuthNoise??[]});
  await context.close();
} catch(error){
  report.error={name:error.name,message:error.message};process.exitCode=1;
  if(mainPage&&!mainPage.isClosed()){
    await checkpoint('failure').catch(()=>undefined);
    await mainPage.screenshot({path:evidencePath('qa-browser-failure.png')}).catch(()=>undefined);
  }
} finally {
  await browser?.close();
  if (otherAccountId) await db.query('DELETE FROM accounts WHERE id=$1',[otherAccountId]);
  if (accountId) await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  report.after = await count();
  report.cleanupPassed = JSON.stringify(report.after) === JSON.stringify(report.before) && report.after.active_catalog === fixture;
  await writeFile(evidencePath('qa-browser.json'),`${JSON.stringify(report,null,2)}\n`);
  await db.end();
  if (!report.cleanupPassed) process.exitCode = 1;
}

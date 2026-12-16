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
const report = { at: new Date().toISOString(), checks: [], errors: [] };
function check(ok, label, detail = {}) {
  report.checks.push({ label, passed: Boolean(ok), ...detail });
  if (!ok) throw new Error(`Browser QA failed: ${label}`);
}
async function count() {
  return (await db.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active_catalog`)).rows[0];
}
try {
  const identity = (await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
  check(identity.cluster === '7719575185206327136' && identity.port === 5433 && identity.db === 'gestor_futebol_test' &&
    identity.role === 'futebas_migrator', 'qa-db-identity', identity);
  const before = await count(); report.before = before;
  check(before.accounts === 0 && before.saves === 0 && before.copies === 0 && before.active_catalog === fixture,
    'qa-empty-fixture-active', before);
  const login = `qa_browser_024_${randomUUID().replaceAll('-','')}`;
  const password = `${randomBytes(24).toString('base64url')}A7!`;
  // The real account API enforces the same validation as a normal player account.
  const { createBackendComposition } = await import('../../../../backend/src/shared/composition.ts');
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
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push({ type:'pageerror', message:error.message }));
  page.on('response', response => { if (response.status() >= 500) report.errors.push({ type:'http', status:response.status(), url:response.url() }); });
  await page.goto('http://127.0.0.1:5173/login');
  await page.getByLabel('Login').fill(login);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button',{name:'Entrar'}).click();
  await page.getByRole('heading',{name:'Meus jogos'}).waitFor();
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
  check(Boolean(saveId),'career-created-via-browser');
  const outsider = await browser.newContext({locale:'pt-BR',viewport:{width:1440,height:900}});
  const foreign = await outsider.newPage();
  await foreign.goto('http://127.0.0.1:5173/login');
  await foreign.getByLabel('Login').fill(otherLogin);
  await foreign.getByLabel('Senha').fill(otherPassword);
  await foreign.getByRole('button',{name:'Entrar'}).click();
  await foreign.getByRole('heading',{name:'Meus jogos'}).waitFor();
  const foreignStatus = await foreign.evaluate(async id => (await globalThis.fetch(
    `http://127.0.0.1:3000/saves/${id}/world-time`,{credentials:'include'})).status,saveId);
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
  await page.screenshot({path:'docs/entregas/evidencias/TASK-024/qa-browser-before-1440x900.png'});
  const stateBefore = await page.evaluate(async id => {
    const res = await globalThis.fetch(`http://127.0.0.1:3000/saves/${id}/world-time`,{credentials:'include'});
    return { status:res.status, body:await res.json() };
  },saveId);
  check(stateBefore.status === 200 && stateBefore.body.worldDate === '2027-01-01','api-before',
    {status:stateBefore.status,date:stateBefore.body.worldDate});
  const secondTab = await context.newPage();
  await secondTab.goto(`http://127.0.0.1:5173/career/${saveId}`);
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
  await page.screenshot({path:'docs/entregas/evidencias/TASK-024/qa-browser-after-1440x900.png'});
  const stateAfter = await page.evaluate(async id => {
    const res = await globalThis.fetch(`http://127.0.0.1:3000/saves/${id}/world-time`,{credentials:'include'});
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
  for (const [width,height] of [[844,390],[667,375]]) {
    const phone = await browser.newContext({locale:'pt-BR',timezoneId:'Pacific/Auckland',viewport:{width,height},isMobile:true,hasTouch:true});
    const p = await phone.newPage();
    // Reauthenticate as a real second device; no local storage or intercepted API.
    await p.goto('http://127.0.0.1:5173/login');
    await p.getByLabel('Login').fill(login); await p.getByLabel('Senha').fill(password);
    await p.getByRole('button',{name:'Entrar'}).click();
    await p.getByRole('heading',{name:'Meus jogos'}).waitFor();
    await p.goto(`http://127.0.0.1:5173/career/${saveId}`);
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
    await p.screenshot({path:`docs/entregas/evidencias/TASK-024/qa-browser-after-${width}x${height}.png`});
    await phone.close();
  }
  await page.reload();
  await page.getByText('31 de janeiro de 2027').first().waitFor();
  await page.getByRole('button',{name:'Sair'}).click();
  await page.getByRole('heading',{name:'Entrar no Gestor de Futebol'}).waitFor();
  await page.getByLabel('Login').fill(login); await page.getByLabel('Senha').fill(password);
  await page.getByRole('button',{name:'Entrar'}).click();
  await page.getByRole('heading',{name:'Meus jogos'}).waitFor();
  await page.goto(`http://127.0.0.1:5173/career/${saveId}`);
  await page.getByText('31 de janeiro de 2027').first().waitFor();
  check(true,'logout-login-persistence');
  check(report.errors.length === 0,'browser-no-unexpected-errors',{errors:report.errors});
  await context.close();
} finally {
  await browser?.close();
  if (otherAccountId) await db.query('DELETE FROM accounts WHERE id=$1',[otherAccountId]);
  if (accountId) await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  report.after = await count();
  report.cleanupPassed = report.after.accounts === 0 && report.after.saves === 0 && report.after.copies === 0 &&
    report.after.active_catalog === fixture;
  await writeFile('docs/entregas/evidencias/TASK-024/qa-browser.json',`${JSON.stringify(report,null,2)}\n`);
  await db.end();
  if (!report.cleanupPassed) process.exitCode = 1;
}

import process from 'node:process';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import pg from 'pg';
import { chromium } from '@playwright/test';
import { createBackendComposition } from '../../../../backend/src/shared/composition.ts';

const fixture = '54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const db = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
const app = createBackendComposition('test');
const report = { at: new Date().toISOString(), checks: [] };
let accountId, browser, release, appClosed = false;
function check(ok, name, data = {}) { report.checks.push({ name, passed: Boolean(ok), ...data }); if (!ok) throw Error(name); }
async function counts() { return (await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
  (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
  (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active`)).rows[0]; }
try {
  const identity = (await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
  check(identity.db === 'gestor_futebol_test' && identity.role === 'futebas_migrator' &&
    identity.port === 5433 && identity.cluster === '7719575185206327136','qa-identity',identity);
  report.before = await counts();
  check(report.before.accounts === 0 && report.before.saves === 0 && report.before.copies === 0 &&
    report.before.active === fixture,'qa-before',report.before);
  const login = `qa_browser_loading_${randomUUID().replaceAll('-','')}`;
  const password = `${randomBytes(24).toString('base64url')}A7!`;
  await app.authApplication.createInitialAccount(login,password);
  accountId = (await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
  const save = await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Loading',
    catalogVersion:fixture,clubId:'fixture-club-northvale',slotNumber:1});
  const context = { accountId, saveId:save.save.id };
  for (let i=0;i<80;i++) { if ((await app.savesApplication.get(context))?.status === 'ready') break;
    await app.worldInitializationWorker.runStep({saveId:context.saveId}); }
  check((await app.savesApplication.get(context))?.status === 'ready','save-ready');
  await app.close(); appClosed = true;
  browser = await chromium.launch({headless:true});
  const page = await browser.newPage({viewport:{width:1440,height:900},locale:'pt-BR'});
  await page.goto('http://127.0.0.1:5173/login');
  await page.getByLabel('Login').fill(login); await page.getByLabel('Senha').fill(password);
  await page.getByRole('button',{name:'Entrar'}).click();
  await page.getByRole('heading',{name:'Meus jogos'}).waitFor();
  let blocked = 0;
  const hold = new Promise(resolve => { release = resolve; });
  await page.route(`**/saves/${context.saveId}/world-time`, async route => {
    if (route.request().method() !== 'GET') return route.continue();
    blocked++; await hold; await route.continue();
  });
  await page.goto(`http://127.0.0.1:5173/career/${context.saveId}`);
  await page.getByRole('heading',{name:'Calendário da carreira'}).waitFor();
  await page.getByText('Consultando calendário e próximos compromissos...').waitFor();
  report.blocked = blocked;
  report.beforeResponseText = await page.locator('.career-world-time p').first().innerText();
  report.beforeResponseBusy = await page.locator('.career-world-time').getAttribute('aria-busy');
  report.emptyVisibleBeforeGet = await page.getByText('Ainda não há próximo compromisso confirmado.').isVisible();
  report.continueDisabledBeforeGet = await page.getByRole('button',{name:'Consultando calendário'}).isDisabled();
  await page.screenshot({path:'docs/entregas/evidencias/TASK-024/qa-browser-loading-before-get.png'});
  check(blocked > 0 && report.beforeResponseText === 'Consultando calendário e próximos compromissos...' &&
    report.beforeResponseBusy === 'true' && !report.emptyVisibleBeforeGet && report.continueDisabledBeforeGet,
    'honest-loading-before-first-get',{blocked,text:report.beforeResponseText,busy:report.beforeResponseBusy});
  release(); release = null;
  const real = page.locator('.career-world-time p').filter({hasText:'31/01/2027'});
  await real.waitFor({timeout:30_000});
  report.afterResponseText = await real.innerText();
  check(report.afterResponseText.includes('31/01/2027'),'real-commitment-after-get',
    {text:report.afterResponseText});
  await page.screenshot({path:'docs/entregas/evidencias/TASK-024/qa-browser-loading-after-get.png'});
} catch (error) { report.error = {name:error?.name,message:error?.message}; process.exitCode = 1; }
finally {
  release?.(); await browser?.close();
  try { if (accountId) await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
    report.after = await counts(); report.cleanupPassed = report.after.accounts === 0 &&
      report.after.saves === 0 && report.after.copies === 0 && report.after.active === fixture;
    if (!report.cleanupPassed) process.exitCode = 1;
  } catch (error) { report.cleanupError = {name:error?.name,message:error?.message}; process.exitCode = 1; }
  await writeFile('docs/entregas/evidencias/TASK-024/qa-browser-loading.json',JSON.stringify(report,null,2)+'\n');
  if (!appClosed) await app.close(); await db.end();
}

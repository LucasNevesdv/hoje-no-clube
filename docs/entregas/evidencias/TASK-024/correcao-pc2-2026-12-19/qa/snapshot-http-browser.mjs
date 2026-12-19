import process from 'node:process';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath, URL } from 'node:url';
import { join } from 'node:path';
import { chromium } from 'playwright';

const fetchHttp = globalThis.fetch.bind(globalThis);
const root = process.cwd();
const webBase = 'http://127.0.0.1:5173';
const safeReport = { viewportRuns: [], checks: [], expectedSessionCookieOnlyInMemory: true };
function check(ok, id, detail = {}) { safeReport.checks.push({ id, passed: Boolean(ok), ...detail }); if (!ok) throw new Error(id); }

async function waitForWeb(child) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) throw new Error('Vite exited before browser startup');
    try { const response = await fetchHttp(webBase); if (response.ok) return; } catch { /* wait for local Vite */ }
    await delay(250);
  }
  throw new Error('Vite did not become ready');
}

async function scenario(browser, viewport, hasTouch, login, password, screenshotLabel) {
  const context = await browser.newContext({ viewport, isMobile: hasTouch, hasTouch });
  const page = await context.newPage();
  const badHttp = []; const pageErrors = [];
  const activate = (locator) => hasTouch ? locator.tap() : locator.click();
  page.on('response', (response) => { if (response.status() >= 500) badHttp.push(response.status()); });
  page.on('pageerror', (error) => pageErrors.push(error.name));
  try {
    await page.goto(webBase, { waitUntil: 'domcontentloaded' });
    await page.getByLabel('Login').fill(login);
    await page.getByLabel('Senha').fill(password);
    await activate(page.getByRole('button', { name: 'Entrar', exact: true }));
    await page.getByRole('heading', { name: 'Meus jogos' }).waitFor();
    const card = page.locator('article.slot-card').filter({ hasText: 'QA Snapshot Source' });
    await activate(card.getByRole('button', { name: 'Continuar jogo' }));
    await page.getByText('Gestor: QA Snapshot Source').waitFor({ timeout: 15000 });
    await page.getByText('Data mundial').waitFor();
    await page.locator('.career-essential-date dd').getByText('31 de janeiro de 2027', { exact: true }).waitFor();
    const financeLink = page.getByRole('link', { name: 'Financeiro: Abrir financeiro' });
    await activate(financeLink);
    await page.getByRole('heading', { name: 'Financeiro' }).waitFor();
    const financeSummary = page.getByRole('region', { name: 'Resumo financeiro' });
    await financeSummary.getByText(/R\$\s*43\.000,00/).waitFor();
    await page.getByText('Receita operacional').waitFor();
    await page.screenshot({ path: fileURLToPath(new URL(`./screenshots/${screenshotLabel}-finance-before-reload.png`, import.meta.url)), fullPage: true });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Financeiro' }).waitFor();
    await page.locator('.finance-screen header .auth-eyebrow').getByText('2027-01-31').waitFor();
    await page.getByRole('region', { name: 'Resumo financeiro' }).getByText(/R\$\s*43\.000,00/).waitFor();
    await page.screenshot({ path: fileURLToPath(new URL(`./screenshots/${screenshotLabel}-finance-after-reload.png`, import.meta.url)), fullPage: true });
    safeReport.viewportRuns.push({ viewport, hasTouch, visibleWorldDate: '31 de janeiro de 2027', financeDate: '2027-01-31', visibleCash: 'R$ 43.000,00', reloadPreserved: true, badHttp5xx: badHttp.length, pageErrors });
    check(badHttp.length === 0 && pageErrors.length === 0, `${screenshotLabel}-no-http-or-page-errors`);
  } finally { await context.close(); }
}

export async function verifySnapshotCareerBrowser({ apiBase, login, password }) {
  const vite = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '5173', '--strictPort'], {
    cwd: join(root, 'frontend'),
    env: { ...process.env, VITE_API_BASE_URL: apiBase },
    stdio: ['ignore', 'ignore', 'ignore'],
    windowsHide: true
  });
  let browser;
  try {
    await mkdir(fileURLToPath(new URL('./screenshots/', import.meta.url)), { recursive: true });
    await waitForWeb(vite);
    browser = await chromium.launch({ headless: true });
    await scenario(browser, { width: 1440, height: 900 }, false, login, password, 'desktop-1440x900');
    await scenario(browser, { width: 844, height: 390 }, true, login, password, 'landscape-844x390');
    await scenario(browser, { width: 667, height: 375 }, true, login, password, 'landscape-667x375');
    return safeReport;
  } finally {
    if (browser) await browser.close();
    vite.kill('SIGTERM');
    await new Promise((resolve) => vite.once('exit', resolve));
  }
}

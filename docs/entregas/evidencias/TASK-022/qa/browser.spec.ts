import {expect, test, type Page} from '@playwright/test';
import pg from 'pg';
import {randomBytes, randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import process from 'node:process';
import {createAuthApplication} from '../../../../../backend/src/modules/auth/application/index.js';
import {PostgresAuthStore} from '../../../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js';
import {createNodeAuthCrypto, nodePasswordHasher} from '../../../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js';

const evidence = 'docs/entregas/evidencias/TASK-022/qa';
const bayern = 'c_0fd83f65af3938e6';
const officialSha = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const dbUrl = process.env.MIGRATOR_DATABASE_URL ?? '';
const runtimeUrl = process.env.DATABASE_URL ?? '';
const adminUrl = process.env.DATABASE_ADMIN_URL ?? '';
const db = new pg.Pool({connectionString: dbUrl, max: 2});
const admin = new pg.Pool({connectionString: adminUrl, max: 1});
const result = {at: new Date().toISOString(), head: process.env.QA_HEAD ?? 'unknown',
  actions: [] as string[], http500: [] as string[], pageErrors: [] as string[],
  requestFailed: [] as Array<{kind: string; path: string}>, screenshots: [] as string[], financeApi: [] as Array<{status: number; path: string}>,
  cleanup: 'pending'};
let accountId: string | undefined;
let login = '';
let password = '';
let saveId = '';
let secondSaveId = '';

function observe(page: Page) {
  page.on('response', r => {if (r.status() >= 500) result.http500.push(`${r.status()} ${new URL(r.url()).pathname}`);});
  page.on('pageerror', e => result.pageErrors.push(e.name));
  page.on('requestfailed', r => {
    const reason = r.failure()?.errorText ?? 'unknown';
    const kind = /ERR_ABORTED/.test(reason) && r.isNavigationRequest() ? 'navigation-aborted' :
      /ERR_CONNECTION_REFUSED/.test(reason) ? 'connection-refused' : 'unexpected';
    result.requestFailed.push({kind, path: new URL(r.url()).pathname});
  });
}
async function loginThroughUi(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Login').fill(login);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', {name: 'Entrar'}).click();
  await expect(page.getByRole('heading', {name: 'Meus jogos'})).toBeVisible();
}

test.beforeAll(async () => {
  const u = new URL(dbUrl);
  const r = new URL(runtimeUrl);
  if (process.env.QA22_BROWSER_APPROVED !== '1' || u.hostname !== '127.0.0.1' || u.port !== '5433' ||
      u.pathname !== '/gestor_futebol_dev' || r.hostname !== u.hostname || r.port !== u.port ||
      r.pathname !== u.pathname) throw new Error('QA dev target/approval mismatch');
  const [{rows: [cluster]}, {rows: [identity]}] = await Promise.all([
    admin.query('SELECT system_identifier::text AS id FROM pg_control_system()'),
    admin.query("SELECT pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname='gestor_futebol_dev'")
  ]);
  if (cluster?.id !== '7719575185206327136' || identity?.owner !== 'futebas_migrator' ||
      identity?.marker !== 'futebas:task-004:development') throw new Error('QA dev identity mismatch');
  const {rows: [catalog]} = await db.query("SELECT source_sha256 FROM catalog_import_versions WHERE is_active AND status='complete'");
  if (catalog?.source_sha256 !== officialSha) throw new Error('QA dev official catalog SHA must be active before browser test');
  login = `qa22_${randomUUID().replaceAll('-', '')}`;
  password = `${randomBytes(24).toString('base64url')}A7!`;
  const auth = createAuthApplication(new PostgresAuthStore(db), nodePasswordHasher,
    createNodeAuthCrypto(runtimeUrl), {sessionTtlSeconds: 43200, loginWindowSeconds: 900, loginMaxFailures: 8});
  await auth.createInitialAccount(login, password);
  accountId = (await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0]?.account_id;
  expect(accountId).toBeTruthy();
});

test('desktop: login, carreira, central, elenco, ficha, escalação, financeiro e refresh', async ({page}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({width: 1440, height: 900});
  observe(page);
  await loginThroughUi(page); result.actions.push('desktop login/saves');
  await page.locator('.slot-empty').filter({hasText: 'Vaga 1'}).getByRole('button', {name: 'Novo jogo'}).click();
  await page.getByLabel('Nome do gestor').fill('QA TASK-022');
  for (const [label, value] of [['País', 'Alemanha'], ['Divisão', 'Bundesliga']] as const) {
    await page.getByRole('combobox', {name: label, exact: true}).fill(value);
    await page.getByRole('option', {name: value, exact: true}).click();
  }
  await page.getByLabel('Buscar clube').fill('Bayern');
  await page.getByRole('button', {name: /Bayern/}).click();
  await page.getByRole('button', {name: 'Iniciar jogo'}).click();
  await expect(page).toHaveURL(/\/career\/[a-f0-9-]+$/ , {timeout: 180_000});
  saveId = page.url().split('/').at(-1)!;
  await expect(page.locator('[data-panel-id="finances"]')).toBeVisible();
  result.actions.push('desktop create/central');
  await page.screenshot({path: `${evidence}/desktop-central.png`}); result.screenshots.push('desktop-central.png');
  await page.locator('[data-panel-id="squad-tactics"]').click();
  await expect(page.locator('.squad-row').first()).toBeVisible();
  await page.locator('.squad-row').first().click();
  await expect(page.locator('.player-hero h1')).toBeVisible();
  result.actions.push('desktop squad/player');
  await page.goBack();
  await page.locator('.squad-tabs a').filter({hasText: 'Escala'}).click();
  await expect(page.getByRole('heading', {name: 'Escalação'})).toBeVisible();
  const formation = page.getByLabel('Formação', {exact: true});
  const before = await formation.inputValue();
  const options = await formation.locator('option').evaluateAll(nodes => nodes.map(n => (n as HTMLOptionElement).value));
  const chosen = options.find(value => value && value !== before);
  expect(chosen).toBeTruthy();
  await formation.selectOption(chosen!);
  await page.getByLabel('Estilo').selectOption('vertical');
  await page.getByRole('button', {name: 'Salvar escalação', exact: true}).click();
  await expect(page.getByRole('status')).toContainText('salvo');
  await page.reload();
  await expect(page.getByLabel('Formação', {exact: true})).toHaveValue(chosen!);
  const choice = page.locator('.saved-choice-editor');
  if ((await choice.getAttribute('open')) === null) await choice.locator('summary').click();
  await page.getByLabel('Vaga de escolha técnica').selectOption('1');
  await page.locator('#save-choice-name').fill('Plano QA 22');
  await page.getByRole('button', {name: 'Salvar escolha técnica', exact: true}).click();
  await expect(page.getByRole('status')).toContainText('guardada');
  await page.reload();
  const choiceList = page.locator('.saved-choice-list');
  if ((await choiceList.getAttribute('open')) === null) await choiceList.locator('summary').click();
  await expect(choiceList.locator('li').filter({hasText: 'Plano QA 22'})).toBeVisible();
  result.actions.push('desktop formation/style/choice persisted');
  await page.goto(`/career/${saveId}`);
  const response = await page.evaluate(async ({id, club}) => {
    const r = await fetch(`http://127.0.0.1:3000/saves/${id}/finance/clubs/${club}`, {credentials: 'include'});
    return {status: r.status, body: r.ok ? await r.json() : null};
  }, {id: saveId, club: bayern});
  result.financeApi.push({status: response.status, path: '/saves/:id/finance/clubs/:clubId'});
  expect(response.status).toBe(200);
  expect(response.body?.finance).toBeTruthy();
  await page.reload();
  await expect(page.locator('[data-panel-id="finances"]')).toBeVisible();
  result.actions.push('desktop finance/refresh');
  secondSaveId = await page.evaluate(async ({club, catalogVersion}) => {
    const response = await fetch('http://127.0.0.1:3000/saves', {method: 'POST', credentials: 'include',
      headers: {'content-type': 'application/json', 'idempotency-key': crypto.randomUUID()},
      body: JSON.stringify({managerName: 'QA TASK-022 segundo', catalogVersion, clubId: club, slotNumber: 2})});
    if (!response.ok) throw new Error(`Second save creation failed: ${response.status}`);
    return (await response.json()).save.id as string;
  }, {club: bayern, catalogVersion: officialSha});
  await expect.poll(async () => (await db.query('SELECT lifecycle_state FROM saves WHERE id=$1', [secondSaveId])).rows[0]?.lifecycle_state,
    {timeout: 180_000}).toBe('ready');
  await page.getByRole('button', {name: 'Meus jogos'}).click();
  await expect(page.locator('.save-card')).toHaveCount(2);
  await page.goto(`/career/${secondSaveId}`);
  await expect(page.locator('[data-panel-id="finances"]')).toBeVisible();
  await page.goto(`/career/${saveId}/squad/lineup`);
  await expect(page.getByLabel('Formação', {exact: true})).toHaveValue(chosen!);
  result.actions.push('desktop menu/switch saves/persisted lineup');
});

test('telefone paisagem: toque, menu, elenco, escalação e financeiro', async ({browser}) => {
  test.setTimeout(180_000);
  expect(saveId).toBeTruthy();
  const context = await browser.newContext({viewport: {width: 844, height: 390}, isMobile: true,
    hasTouch: true, deviceScaleFactor: 1, locale: 'pt-BR'});
  const page = await context.newPage(); observe(page);
  try {
    await loginThroughUi(page);
    await page.goto(`/career/${saveId}`);
    await expect(page.locator('[data-panel-id="finances"]')).toBeVisible();
    await page.screenshot({path: `${evidence}/landscape-central.png`}); result.screenshots.push('landscape-central.png');
    await page.locator('[data-panel-id="squad-tactics"]').tap();
    await expect(page.locator('.squad-row').first()).toBeVisible();
    await page.locator('.squad-tabs a').filter({hasText: 'Escala'}).tap();
    await expect(page.getByRole('heading', {name: 'Escalação'})).toBeVisible();
    result.actions.push('landscape touch central/squad/lineup');
    await page.goto(`/career/${saveId}`);
    await expect(page.locator('[data-panel-id="finances"]')).toBeVisible();
    result.actions.push('landscape finance');
  } finally {await context.close();}
});

test.afterAll(async () => {
  test.setTimeout(420_000);
  try {
    if (accountId) {
      await expect.poll(async () => (await db.query("SELECT count(*)::int AS n FROM save_world_initializations WHERE account_id=$1 AND status IN ('pending','running')", [accountId])).rows[0]?.n,
        {timeout: 180_000}).toBe(0);
      await db.query('DELETE FROM accounts WHERE id=$1', [accountId]);
      result.cleanup = 'account deleted';
    }
    expect(result.http500).toEqual([]);
    expect(result.pageErrors).toEqual([]);
    expect(result.requestFailed.filter(r => r.kind !== 'navigation-aborted')).toEqual([]);
    const remaining = (await db.query('SELECT count(*)::int AS n FROM accounts WHERE id=$1', [accountId])).rows[0]?.n;
    expect(remaining).toBe(0);
  } finally {
    await writeFile(`${evidence}/browser-result.json`, `${JSON.stringify({...result, saveId, secondSaveId}, null, 2)}\n`);
    await Promise.all([db.end(), admin.end()]);
  }
});

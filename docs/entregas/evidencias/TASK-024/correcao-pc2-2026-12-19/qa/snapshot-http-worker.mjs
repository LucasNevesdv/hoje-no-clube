import process from 'node:process';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { readFile, writeFile } from 'node:fs/promises';
import { URL } from 'node:url';
import pg from 'pg';
import { createBackendComposition } from '../../../../../../backend/src/shared/composition.js';
import { buildServer } from '../../../../../../backend/src/presentation/http/server.js';
import { parseApiConfig } from '../../../../../../backend/src/presentation/http/api-config.js';
import { ImportCatalog } from '../../../../../../backend/src/modules/catalog/application/use-cases/import-catalog.js';
import { validateCatalog } from '../../../../../../backend/src/modules/catalog/domain/validate-catalog.js';
import { PostgresCatalogStore } from '../../../../../../backend/src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js';
import { PostgresIdentityReconciliationStore } from '../../../../../../backend/src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js';
import { PostgresWorldBasePreparation } from '../../../../../../backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js';
import { initialRevenueForCompetence } from '../../../../../../backend/src/modules/finance/domain/recurring-contracts.js';
import { verifySnapshotCareerBrowser } from './snapshot-http-browser.mjs';

const official = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const fixtureSha = '54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const expectedCluster = '7721002215889191840';
const fetchHttp = globalThis.fetch.bind(globalThis);
for (const name of ['TEST_DATABASE_URL', 'TEST_MIGRATOR_DATABASE_URL']) {
  const url = new URL(process.env[name] ?? '');
  if (!['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error('Nonlocal QA source URL');
  url.hostname = '127.0.0.1'; url.port = '5438'; url.pathname = '/gestor_futebol_test'; process.env[name] = url.toString();
}
const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 3 });
const app = createBackendComposition('test');
const report = { at: new Date().toISOString(), environment: { node: process.version, cluster: expectedCluster, port: 5438 }, checks: [] };
let accountId; let variant; let server; let workerOutput = ''; let sessionCookie;
const origin = process.env.AUTH_ALLOWED_ORIGIN || 'http://127.0.0.1:5173';
function check(ok, id, detail = {}) { report.checks.push({ id, passed: Boolean(ok), ...detail }); if (!ok) throw new Error(id); }
async function inventory() {
  return (await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT count(*)::int FROM catalog_import_versions) catalog_versions,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
    (SELECT count(*)::int FROM schema_migrations) migrations`, [official])).rows[0];
}
async function request(path, options = {}) {
  const response = await fetchHttp(`${report.apiBase}${path}`, { ...options, headers: { ...(options.headers ?? {}), ...(sessionCookie ? { cookie: sessionCookie } : {}), origin } });
  const raw = await response.text(); let body; try { body = JSON.parse(raw); } catch { body = raw; }
  return { status: response.status, body, headers: Object.fromEntries(response.headers) };
}
async function runWorker(saveId) {
  const child = spawn(process.execPath, ['--env-file-if-exists=.env', '--import', 'tsx', 'backend/src/workers/main.ts', '--target=test', '--once', `--save-id=${saveId}`], { cwd: process.cwd(), env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (chunk) => { workerOutput += chunk.toString(); });
  child.stderr.on('data', (chunk) => { workerOutput += chunk.toString(); });
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  check(code === 0, 'real-worker-cli-exit', { code, tail: workerOutput.slice(-3000) });
}
try {
  const identity = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  check(identity.db === 'gestor_futebol_test' && identity.role === 'futebas_migrator' && identity.owner === 'futebas_migrator' &&
    identity.port === 5438 && identity.cluster === expectedCluster && identity.marker === 'futebas:task-004:test', 'db-identity', identity);
  report.before = await inventory();
  check(report.before.accounts === 0 && report.before.saves === 0 && report.before.copies === 0 && report.before.official_players === 78405 && report.before.migrations === 30, 'empty-qa-and-official-catalog', report.before);
  const source = JSON.parse(await readFile('backend/tests/fixtures/catalog/catalog-small-v1.json', 'utf8'));
  source._fixture = { ...source._fixture, variant: `qa-snapshot-http-${randomUUID()}` };
  const club = source.paises.flatMap(x => x.divisoes).flatMap(x => x.clubes).find(x => x.id === 'fixture-club-northvale');
  check(Boolean(club), 'fixture-club-present');
  club.financeiro.patrocinios_iniciais = [{ categoria: 'master', empresa: 'QA Receita Mensal', duracao_anos: 2, pagamento: 'mensal', valor_anual: '12000.00', valor_mensal: '1000.00' }];
  const bytes = Buffer.from(JSON.stringify(source)); variant = createHash('sha256').update(bytes).digest('hex');
  const parsed = validateCatalog(source);
  await new ImportCatalog(new PostgresCatalogStore(pool, pool, false)).execute({ sourceSha256: variant, sourceFile: 'qa/task024-snapshot-http', sourceBytes: bytes.length, format: parsed.document.formato }, parsed.document, false);
  await new PostgresIdentityReconciliationStore(pool).initializeAssignments(variant);
  await pool.query(`INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition)
    SELECT $1,division_id,season_label,definition FROM catalog_alignment_editions WHERE source_sha256=$2`, [variant, fixtureSha]);
  await new PostgresWorldBasePreparation(pool).prepare(variant);
  const config = parseApiConfig({ ...process.env, API_HOST: '127.0.0.1', API_PORT: '3000', API_LOG_LEVEL: 'silent' });
  server = buildServer(config, app.application, app.authApplication, app.savesApplication, app.catalogApplication,
    app.worldStateReader, app.tacticsApplication, app.financeApplication, app.worldAdvance);
  const address = await server.listen({ host: '127.0.0.1', port: 0 }); report.apiBase = address;
  const login = `qa_snapshot_${randomUUID().replaceAll('-', '')}`; const password = `${randomBytes(24).toString('base64url')}Z7!`;
  await app.authApplication.createInitialAccount(login, password);
  const auth = await request('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password }) });
  report.auth = { status: auth.status, accountCreatedForQa: true };
  check(auth.status === 200 && typeof auth.body.accountId === 'string', 'http-authenticated-login');
  sessionCookie = auth.headers['set-cookie']?.split(';')[0]; report.auth.cookieIssued = Boolean(sessionCookie); check(Boolean(sessionCookie), 'session-cookie-issued');
  accountId = auth.body.accountId;
  const makeSave = async (name, slot, clubId) => request('/saves', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() }, body: JSON.stringify({ managerName: name, catalogVersion: variant, clubId, slotNumber: slot }) });
  const created = await makeSave('QA Snapshot Source', 1, 'fixture-club-northvale');
  const control = await makeSave('QA Snapshot Control', 2, 'fixture-club-eastfield');
  check(created.status === 201 && control.status === 201, 'saves-created-via-http', { sourceStatus: created.status, controlStatus: control.status });
  const sourceId = created.body.save.id; const controlId = control.body.save.id; report.saves = { source: 'save-A', control: 'save-B', model: 'snapshot_v1', fixture: 'catalog-small-v1, derived disposable fixture' };
  for (const id of [sourceId, controlId]) {
    for (let i = 0; i < 300; i++) { const s = await request(`/saves/${id}`); if (s.body?.save?.status === 'ready') break; await runWorker(id); }
    const s = await request(`/saves/${id}`); check(s.body?.save?.status === 'ready', 'snapshot-save-ready');
  }
  const world0 = await request(`/saves/${sourceId}/world-time`); const control0 = await request(`/saves/${controlId}/world-time`);
  const finance0 = await request(`/saves/${sourceId}/finance/clubs/fixture-club-northvale`);
  report.preAdvanceResponses = { world: world0, finance: finance0, control: control0 };
  check(world0.status === 200 && finance0.status === 200 && control0.status === 200, 'pre-advance-http-reads', { world: world0.status, finance: finance0.status, control: control0.status });
  const state = world0.body; const revenue = initialRevenueForCompetence({ startsOn: state.worldDate, durationMonths: 24, payment: 'mensal', annualCents: '1200000', monthlyCents: '100000' }, '2027-01');
  report.beforeAdvance = { world: state, finance: finance0.body.finance, controlWorld: control0.body, independentRevenue: revenue };
  check(Boolean(revenue) && revenue.dueDate > state.worldDate, 'independent-cents-oracle-due-date', { revenue });
  const idem = randomUUID();
  const advance = await request(`/saves/${sourceId}/world-time/continue`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': idem }, body: JSON.stringify({ expectedRevision: state.revision }) });
  report.advanceRequest = { status: advance.status, targetDate: advance.body.job?.targetDate, statusJob: advance.body.job?.status };
  check(advance.status === 202 && advance.body.job?.targetDate === revenue.dueDate, 'http-advance-request-to-finance-due-date');
  await runWorker(sourceId);
  let afterWorld; for (let i = 0; i < 30; i++) { afterWorld = await request(`/saves/${sourceId}/world-time`); if (afterWorld.body?.job?.status === 'completed') break; await runWorker(sourceId); }
  const finance1 = await request(`/saves/${sourceId}/finance/clubs/fixture-club-northvale`);
  const control1 = await request(`/saves/${controlId}/world-time`);
    const paid = (await pool.query(`SELECT o.due_date::text due_date,o.amount_cents::text amount_cents,o.state,
      t.game_date::text transaction_date,t.transaction_id FROM save_finance_obligations o
      LEFT JOIN save_finance_transactions t ON t.transaction_id=o.settlement_transaction_id
      WHERE o.account_id=$1 AND o.save_id=$2 AND o.club_id=$3 ORDER BY o.due_date`, [accountId, sourceId, 'fixture-club-northvale'])).rows;
  report.afterAdvance = { world: afterWorld.body, finance: finance1.body?.finance, control: control1.body, obligations: paid };
  check(afterWorld.status === 200 && afterWorld.body.job?.status === 'completed' && afterWorld.body.worldDate === revenue.dueDate, 'world-job-completed-at-due-date');
  check(finance1.status === 200 && paid.some(x => x.due_date === revenue.dueDate && x.amount_cents === revenue.amountCents && x.transaction_date === revenue.dueDate), 'finance-post-advance-and-ledger-match-independent-oracle', { paid, revenue });
  check(control1.body.worldDate === control0.body.worldDate, 'control-save-isolated');
  const replayCounts = async () => (await pool.query(`SELECT (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) receipts,
    (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) events,
    (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions`, [accountId, sourceId])).rows[0];
  const beforeReplay = await replayCounts();
  const replay = await request(`/saves/${sourceId}/world-time/continue`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': idem }, body: JSON.stringify({ expectedRevision: state.revision }) });
  const afterReplay = await replayCounts();
  report.replay = { status: replay.status, replayed: replay.headers['idempotency-replayed'], before: beforeReplay, after: afterReplay };
  check(replay.status === 202 && replay.headers['idempotency-replayed'] === 'true' && JSON.stringify(beforeReplay) === JSON.stringify(afterReplay), 'same-key-replay-no-duplicate-effects');
  report.browser = await verifySnapshotCareerBrowser({ apiBase: report.apiBase, login, password });
} catch (error) { report.error = { name: error?.name, message: error?.message }; process.exitCode = 1; }
finally {
  try {
    if (server) await server.close();
    if (accountId) await pool.query('DELETE FROM accounts WHERE id=$1', [accountId]);
    if (variant) { const c = await pool.connect(); try { await c.query('BEGIN'); for (const table of ['catalog_world_match_templates','catalog_world_edition_templates','catalog_world_calendar_templates','catalog_world_player_base','catalog_world_club_base','catalog_world_base_versions','catalog_alignment_editions','catalog_players','catalog_import_versions']) await c.query(`DELETE FROM ${table} WHERE source_sha256=$1`, [variant]); await c.query('COMMIT'); } catch (e) { await c.query('ROLLBACK'); report.cleanupError = { message: e.message }; process.exitCode = 1; } finally { c.release(); } }
    report.after = await inventory(); report.cleanupPassed = report.after.accounts === report.before?.accounts && report.after.saves === report.before?.saves && report.after.copies === report.before?.copies && report.after.catalog_versions === report.before?.catalog_versions && report.after.official_players === report.before?.official_players;
    check(report.cleanupPassed, 'preexisting-aggregate-inventory-restored', report.after);
  } catch (e) { report.cleanupError = { message: e.message }; process.exitCode = 1; }
  report.workerOutput = workerOutput.slice(-6000);
  const redact = (value) => {
    if (Array.isArray(value)) return value.map(redact);
    if (value && typeof value === 'object') {
      const clean = {};
      for (const [key, item] of Object.entries(value)) {
        if (/cookie|authorization|password|session.?token/i.test(key)) { clean.cookieIssued = true; continue; }
        clean[key] = redact(item);
      }
      return clean;
    }
    return typeof value === 'string' ? value.replace(/futebas_session=[^;\s]+/g, 'futebas_session=[redacted]').replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '[qa-id]') : value;
  };
  await writeFile(new URL('./snapshot-http-worker.json', import.meta.url), `${JSON.stringify(redact(report), null, 2)}\n`);
  await app.close(); await pool.end();
}

import { createFinanceApplication } from '../../../../../backend/src/modules/finance/application/index.ts';
import { PostgresFinanceStore } from '../../../../../backend/src/modules/finance/infrastructure/postgres/postgres-finance-store.ts';
import { PostgresTransaction } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-transaction.ts';
import { PostgresUnitOfWork } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.ts';
import { nodeIdGenerator, nodePayloadHasher } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/node-runtime-services.ts';
import process from 'node:process';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { URL } from 'node:url';
import pg from 'pg';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';
import { buildServer } from '../../../../../backend/src/presentation/http/server.ts';
import { parseApiConfig } from '../../../../../backend/src/presentation/http/api-config.ts';

const official = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const expectedCluster = '7719575185206327136';
const clubId = 'c_000b22ada279b05f';
const evidenceUrl = new URL('./qa-c4-settled-negative.json', import.meta.url);
const report = { at: new Date().toISOString(), codeSha: '7a0ac5d3a8aafc89950292823267cfa58a662096 + local 0031 + 0032-0034', runtime: process.version, cluster: expectedCluster, port: 5433, checks: [] };
let accountId; let composition; let pool; let server; let sessionCookie;
const origin = process.env.AUTH_ALLOWED_ORIGIN || 'http://127.0.0.1:5173';
const fetchHttp = globalThis.fetch.bind(globalThis);
function check(ok, id, detail = {}) { report.checks.push({ id, passed: Boolean(ok), ...detail }); if (!ok) throw new Error(id); }
async function request(path, options = {}) {
  const response = await fetchHttp(`${report.apiBase}${path}`, { ...options,
    headers: { ...(options.headers ?? {}), ...(sessionCookie ? { cookie: sessionCookie } : {}), origin }
  });
  const raw = await response.text(); let body; try { body = JSON.parse(raw); } catch { body = raw; }
  return { status: response.status, body, headers: Object.fromEntries(response.headers) };
}
async function inventory() {
  return (await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT count(*)::int FROM catalog_import_versions) catalog_versions,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) official_matches,
    (SELECT count(*)::int FROM schema_migrations) migrations`, [official])).rows[0];
}
try {
  const runtimeUrl = new URL(process.env.TEST_DATABASE_URL ?? '');
  const runtimeSource = {
    protocol: runtimeUrl.protocol,
    host: runtimeUrl.hostname,
    user: decodeURIComponent(runtimeUrl.username),
    database: decodeURIComponent(runtimeUrl.pathname.slice(1))
  };
  check(['postgres:', 'postgresql:'].includes(runtimeSource.protocol) &&
    ['127.0.0.1', 'localhost'].includes(runtimeSource.host) &&
    runtimeSource.user === 'futebas_app' && runtimeSource.database === 'gestor_futebol_test',
  'runtime-source-is-local-test-role-and-database', runtimeSource);
  runtimeUrl.hostname = '127.0.0.1'; runtimeUrl.port = '5433'; runtimeUrl.pathname = '/gestor_futebol_test';
  const runtimeTarget = {
    host: runtimeUrl.hostname,
    port: Number(runtimeUrl.port),
    database: decodeURIComponent(runtimeUrl.pathname.slice(1)),
    user: decodeURIComponent(runtimeUrl.username)
  };
  check(runtimeTarget.host === '127.0.0.1' && runtimeTarget.port === 5433 &&
    runtimeTarget.database === 'gestor_futebol_test' && runtimeTarget.user === 'futebas_app',
  'runtime-target-is-qa5433', runtimeTarget);
  process.env.TEST_DATABASE_URL = runtimeUrl.toString();
  const baseUrl = new URL(process.env.TEST_MIGRATOR_DATABASE_URL ?? '');
  const migratorSource = {
    protocol: baseUrl.protocol,
    host: baseUrl.hostname,
    user: decodeURIComponent(baseUrl.username),
    database: decodeURIComponent(baseUrl.pathname.slice(1))
  };
  check(['postgres:', 'postgresql:'].includes(migratorSource.protocol) &&
    ['127.0.0.1', 'localhost'].includes(migratorSource.host) &&
    migratorSource.user === 'futebas_migrator' && migratorSource.database === 'gestor_futebol_test',
  'migrator-source-is-local-test-role-and-database', migratorSource);
  baseUrl.hostname = '127.0.0.1'; baseUrl.port = '5433'; baseUrl.pathname = '/gestor_futebol_test';
  const migratorTarget = {
    host: baseUrl.hostname,
    port: Number(baseUrl.port),
    database: decodeURIComponent(baseUrl.pathname.slice(1)),
    user: decodeURIComponent(baseUrl.username)
  };
  check(migratorTarget.host === '127.0.0.1' && migratorTarget.port === 5433 &&
    migratorTarget.database === 'gestor_futebol_test' && migratorTarget.user === 'futebas_migrator',
  'migrator-target-is-qa5433', migratorTarget);
  pool = new pg.Pool({ connectionString: baseUrl.toString(), max: 3 });
  composition = createBackendComposition('test');
  const identity = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  check(identity.db === 'gestor_futebol_test' && identity.role === 'futebas_migrator' && identity.owner === 'futebas_migrator' &&
    identity.port === 5433 && identity.cluster === expectedCluster && identity.marker === 'futebas:task-004:test', 'database-identity', identity);
  report.before = await inventory();
  check(report.before.accounts === 0 && report.before.saves === 0 && report.before.copies === 0 && report.before.official_players === 78405 &&
    report.before.official_matches === 8232 && report.before.migrations === 34, 'fresh-qa-official-catalog', report.before);
  const club = (await pool.query(`SELECT id FROM catalog_clubs WHERE source_sha256=$1 AND id=$2`, [official, clubId])).rows[0];
  check(Boolean(club), 'known-official-club-exists');
  const config = parseApiConfig({ ...process.env, API_HOST: '127.0.0.1', API_PORT: '3000', API_LOG_LEVEL: 'silent' });
  server = buildServer(config, composition.application, composition.authApplication, composition.savesApplication,
    composition.catalogApplication, composition.worldStateReader, composition.tacticsApplication,
    composition.financeApplication, composition.worldAdvance);
  report.apiBase = await server.listen({ host: '127.0.0.1', port: 0 });
  const login = `qa_c4_${randomUUID().replaceAll('-', '')}`;
  const password = `${randomBytes(24).toString('base64url')}H9!`;
  await composition.authApplication.createInitialAccount(login, password);
  accountId = (await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0].account_id;
  const auth = await request('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password }) });
  check(auth.status === 200, 'http-login');
  sessionCookie = auth.headers['set-cookie']?.split(';')[0];
  check(Boolean(sessionCookie), 'http-session-issued');
  const created = await request('/saves', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() },
    body: JSON.stringify({ managerName: 'QA 0031 Negative', catalogVersion: official, clubId, slotNumber: 1 }) });
  check(created.status === 201, 'save-created-via-http');
  const context = { accountId, saveId: created.body.save.id };
  report.scenario = { model: 'catalog_base_v2', seed: 'generated by product; not fixed', startDate: '2027-01-01' };
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if ((await composition.savesApplication.get(context))?.status === 'ready') { ready = true; break; }
    await composition.worldInitializationWorker.runStep({ saveId: context.saveId });
  }
  check(ready, 'official-save-ready');
  const metadata = (await pool.query(`SELECT sw.storage_model,sw.world_date::text world_date,sw.world_base_version,sw.rules_version,
    count(wp.occurrence_id)::int occurrences FROM save_worlds sw LEFT JOIN save_world_player_contract_overrides wp
    ON wp.account_id=sw.account_id AND wp.save_id=sw.save_id WHERE sw.account_id=$1 AND sw.save_id=$2
    GROUP BY sw.storage_model,sw.world_date,sw.world_base_version,sw.rules_version`, [accountId, context.saveId])).rows[0];
  report.scenario = { ...report.scenario, storageModel: metadata.storage_model, startDate: metadata.world_date,
    projectionVersion: metadata.world_base_version, rulesVersion: metadata.rules_version, occurrenceOverrides: metadata.occurrences };
  check(metadata.storage_model === 'catalog_base_v2' && metadata.world_date === '2027-01-01', 'prepared-model-and-annual-start', metadata);
  const input = { direction:'payable', clubId, counterpartyType:'organization', counterpartyId:null,
    counterpartyName:'QA', beneficiaryId:'qa-0031', beneficiaryName:'QA', category:'QA',
    sourceType:'qa-0031', sourceId:randomUUID(), installmentNumber:1, amountCents:'100',
    dueDate:'2027-01-01', currency:'BRL' };
  const createdObligation = await composition.financeApplication.createObligation(context, randomUUID(),
    BigInt((await composition.savesApplication.get(context)).revision), input);
  check(Boolean(createdObligation), 'valid-obligation-created');
  const origin = (await pool.query(`SELECT obligation_id,created_event_id FROM save_finance_obligations
    WHERE account_id=$1 AND save_id=$2 AND source_type='qa-0031'`,[accountId,context.saveId])).rows[0];
  check(Boolean(origin), 'valid-obligation-persisted');
  const state = async () => (await pool.query(`SELECT
    (SELECT state FROM save_finance_obligations WHERE obligation_id=$1) state,
    (SELECT payload::text FROM events WHERE account_id=$2 AND save_id=$3 AND event_id=$4) payload,
    (SELECT count(*)::int FROM event_outbox WHERE account_id=$2 AND save_id=$3 AND event_id=$4) outbox`,
    [origin.obligation_id,accountId,context.saveId,origin.created_event_id])).rows[0];
  const before = await state();
  check(before.state==='scheduled' && before.outbox===1, 'valid-recorded-origin');
  report.negative = [];
  for (const [name, mutation] of [
    ['missing-amount', {sql:`UPDATE events SET payload=payload-'amountCents' WHERE account_id=$1 AND save_id=$2 AND event_id=$3`}],
    ['null-amount', {sql:`UPDATE events SET payload=jsonb_set(payload,'{amountCents}','null'::jsonb) WHERE account_id=$1 AND save_id=$2 AND event_id=$3`}],
    ['wrong-source', {sql:`UPDATE events SET payload=jsonb_set(payload,'{sourceId}',to_jsonb('wrong'::text)) WHERE account_id=$1 AND save_id=$2 AND event_id=$3`}],
    ['wrong-club', {sql:`UPDATE events SET payload=jsonb_set(payload,'{clubId}',to_jsonb('wrong'::text)) WHERE account_id=$1 AND save_id=$2 AND event_id=$3`}],
    ['missing-outbox', {sql:`DELETE FROM event_outbox WHERE account_id=$1 AND save_id=$2 AND event_id=$3`}]
  ]) {
    const c=await pool.connect(); let code=null;
    try {
      await c.query('BEGIN');
      await c.query(mutation.sql,[accountId,context.saveId,origin.created_event_id]);
      await c.query(`UPDATE save_finance_obligations SET state='overdue'
        WHERE account_id=$1 AND save_id=$2 AND obligation_id=$3`,[accountId,context.saveId,origin.obligation_id]);
      await c.query('COMMIT');
    } catch(error) {code=error.code; await c.query('ROLLBACK');}
    finally {c.release();}
    const after=await state();
    const unchanged=JSON.stringify(after)===JSON.stringify(before);
    report.negative.push({name,sqlstate:code,unchanged});
    check(code==='23514' && unchanged, `negative-${name}`, {sqlstate:code,unchanged});
  }
  report.settlementNegatives = [];
  for (const [name, sql] of [
    ['missing-amount', `UPDATE events SET payload=payload-'amountCents' WHERE account_id=$1 AND save_id=$2 AND event_type='finance.obligation-settled'`],
    ['null-amount', `UPDATE events SET payload=jsonb_set(payload,'{amountCents}','null'::jsonb) WHERE account_id=$1 AND save_id=$2 AND event_type='finance.obligation-settled'`],
    ['missing-payer', `UPDATE events SET payload=payload-'payerClubId' WHERE account_id=$1 AND save_id=$2 AND event_type='finance.obligation-settled'`],
    ['null-payer', `UPDATE events SET payload=jsonb_set(payload,'{payerClubId}','null'::jsonb) WHERE account_id=$1 AND save_id=$2 AND event_type='finance.obligation-settled'`],
    ['missing-recipient', `UPDATE events SET payload=payload-'recipientClubId' WHERE account_id=$1 AND save_id=$2 AND event_type='finance.obligation-settled'`],
    ['wrong-payer', `UPDATE events SET payload=jsonb_set(payload,'{payerClubId}',to_jsonb('wrong'::text)) WHERE account_id=$1 AND save_id=$2 AND event_type='finance.obligation-settled'`],
    ['missing-outbox', `DELETE FROM event_outbox WHERE account_id=$1 AND save_id=$2 AND event_id IN
       (SELECT event_id FROM events WHERE account_id=$1 AND save_id=$2 AND event_type='finance.obligation-settled')`]
  ]) {
    const uow = new PostgresUnitOfWork(pool, client => {
      const store = new PostgresFinanceStore(client);
      const original = store.settleDueBatch.bind(store);
      store.settleDueBatch = async (...args) => { await original(...args);
        const changed = await client.query(sql,[accountId,context.saveId]);
        if (changed.rowCount !== 1) throw new Error(`injection-row-count-${name}-${changed.rowCount}`);
      };
      return Object.assign(new PostgresTransaction(client),{finance:store});
    });
    const application = createFinanceApplication(uow,{ids:nodeIdGenerator,payloadHasher:nodePayloadHasher});
    let code=null;
    try { await application.processDueStep(context,randomUUID(),BigInt((await composition.savesApplication.get(context)).revision)); }
    catch(error) { code=error.code ?? error.cause?.code ?? null; }
    const persisted = (await pool.query(`SELECT
      (SELECT state FROM save_finance_obligations WHERE obligation_id=$1) state,
      (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$2 AND save_id=$3) transactions,
      (SELECT count(*)::int FROM save_finance_entries WHERE account_id=$2 AND save_id=$3) entries,
      (SELECT count(*)::int FROM events WHERE account_id=$2 AND save_id=$3 AND event_type='finance.obligation-settled') settled_events`,
      [origin.obligation_id,accountId,context.saveId])).rows[0];
    report.settlementNegatives.push({name,sqlstate:code,persisted});
    check(code==='23514' && persisted.state==='scheduled' && persisted.transactions===0 &&
      persisted.entries===0 && persisted.settled_events===0,`settled-negative-${name}`,{sqlstate:code,persisted});
  }
  const valid = await composition.financeApplication.processDueStep(context,randomUUID(),
    BigInt((await composition.savesApplication.get(context)).revision));
  const finalState = (await pool.query(`SELECT o.state, e.payload ? 'recipientClubId' recipient_key,
    e.payload->>'recipientClubId' recipient_value,
    (SELECT count(*)::int FROM save_finance_entries WHERE account_id=$1 AND save_id=$2) entries
    FROM save_finance_obligations o JOIN events e ON e.account_id=o.account_id AND e.save_id=o.save_id
      AND e.event_id=o.settlement_event_id
    WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=$3`,[accountId,context.saveId,origin.obligation_id])).rows[0];
  report.validSettlement = {settled:valid.settled.length, finalState};
  check(finalState?.state==='settled' && finalState?.recipient_key===true &&
    finalState?.recipient_value===null && finalState?.entries===2,'valid-nullable-recipient',report.validSettlement);
  process.exitCode=0;
} finally {
  try {
    if (server) await server.close();
    if (composition) await composition.close();
    if (accountId && pool) await pool.query('DELETE FROM accounts WHERE id=$1', [accountId]);
    if (pool) { report.after = await inventory(); report.cleanupPassed = report.after.accounts === report.before?.accounts && report.after.saves === report.before?.saves && report.after.copies === report.before?.copies && report.after.catalog_versions === report.before?.catalog_versions && report.after.official_players === report.before?.official_players && report.after.official_matches === report.before?.official_matches; check(report.cleanupPassed, 'aggregate-inventory-restored', report.after); await pool.end(); }
  } catch (error) { report.cleanupError = { name: error?.name, message: error?.message }; process.exitCode = 1; }
  report.completedAt = new Date().toISOString();
  report.durationMs = Date.parse(report.completedAt) - Date.parse(report.at);
  const sanitize = value => {
    if (Array.isArray(value)) return value.map(sanitize);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitize(item)]));
    return typeof value === 'string' ? value.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[qa-id]') : value;
  };
  await writeFile(evidenceUrl, `${JSON.stringify(sanitize(report), null, 2)}\n`);
}

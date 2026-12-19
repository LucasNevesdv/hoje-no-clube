import process from 'node:process';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { URL } from 'node:url';
import pg from 'pg';
import { createBackendComposition } from '../../../../../../backend/src/shared/composition.ts';
import { buildServer } from '../../../../../../backend/src/presentation/http/server.ts';
import { parseApiConfig } from '../../../../../../backend/src/presentation/http/api-config.ts';
import { PostgresFinanceStore } from '../../../../../../backend/src/modules/finance/infrastructure/postgres/postgres-finance-store.ts';

const fixtureSha = '54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const expectedCluster = '7721002215889191840';
const selectedClub = 'fixture-club-northvale';
const counterpartyClub = 'fixture-club-eastfield';
const output = new URL('./due-payer-batch-postpatch.json', import.meta.url);
const report = { at: new Date().toISOString(), codeSha: 'working tree post-patch', runtime: process.version, checks: [] };
let pool; let composition; let server; let accountId; let sessionCookie;
const origin = process.env.AUTH_ALLOWED_ORIGIN || 'http://127.0.0.1:5173';
const fetchHttp = globalThis.fetch.bind(globalThis);
const started = Date.parse(report.at);
function check(ok, id, detail = {}) { report.checks.push({ id, passed: Boolean(ok), ...detail }); if (!ok) throw new Error(id); }
async function request(path, options = {}) {
  const response = await fetchHttp(`${report.apiBase}${path}`, { ...options,
    headers: { ...(options.headers ?? {}), ...(sessionCookie ? { cookie: sessionCookie } : {}), origin }
  });
  const raw = await response.text(); let body; try { body = JSON.parse(raw); } catch { body = raw; }
  return { status: response.status, body, headers: Object.fromEntries(response.headers) };
}
async function inventory() {
  const result = await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM catalog_import_versions) catalog_versions,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) fixture_players,
    (SELECT count(*)::int FROM catalog_world_player_base WHERE source_sha256=$1) fixture_projection_players,
    (SELECT count(*)::int FROM schema_migrations) migrations`, [fixtureSha]);
  return result.rows[0];
}
const oldCaseOracleSql = `SELECT o.obligation_id,
 CASE WHEN o.direction='payable' THEN o.club_id ELSE o.counterparty_id END AS payer_club_id,
 o.due_date::text AS due_date,o.club_id,o.beneficiary_id,o.beneficiary_name
FROM save_finance_obligations o
WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='scheduled' AND o.due_date<=$3
 AND CASE WHEN o.direction='payable' THEN o.club_id ELSE o.counterparty_id END=ANY($4::text[])
ORDER BY o.due_date,o.club_id COLLATE "C",o.beneficiary_sort_key COLLATE "C",o.beneficiary_id COLLATE "C",o.obligation_id
LIMIT 2147483647`;
const oldExternalOracleSql = `SELECT o.obligation_id,
 CASE WHEN o.direction='payable' THEN o.club_id WHEN o.counterparty_type='club' THEN o.counterparty_id ELSE NULL END AS payer_club_id,
 o.due_date::text AS due_date,o.club_id,o.beneficiary_id,o.beneficiary_name
FROM save_finance_obligations o
WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='scheduled' AND o.due_date<=$3
 AND o.direction='receivable' AND o.counterparty_type<>'club'
ORDER BY o.due_date,o.club_id COLLATE "C",o.beneficiary_sort_key COLLATE "C",o.beneficiary_id COLLATE "C",o.obligation_id
LIMIT $4`;
try {
  const runtimeUrl = new URL(process.env.TEST_DATABASE_URL ?? '');
  const runtimeSource = { protocol: runtimeUrl.protocol, host: runtimeUrl.hostname,
    user: decodeURIComponent(runtimeUrl.username), database: decodeURIComponent(runtimeUrl.pathname.slice(1)) };
  check(['postgres:', 'postgresql:'].includes(runtimeSource.protocol) && ['localhost', '127.0.0.1'].includes(runtimeSource.host) &&
    runtimeSource.user === 'futebas_app' && runtimeSource.database === 'gestor_futebol_test', 'runtime-source-safe', runtimeSource);
  runtimeUrl.hostname = '127.0.0.1'; runtimeUrl.port = '5438'; runtimeUrl.pathname = '/gestor_futebol_test';
  const runtimeTarget = { host: runtimeUrl.hostname, port: Number(runtimeUrl.port),
    user: decodeURIComponent(runtimeUrl.username), database: decodeURIComponent(runtimeUrl.pathname.slice(1)) };
  check(runtimeTarget.host === '127.0.0.1' && runtimeTarget.port === 5438 && runtimeTarget.user === 'futebas_app' &&
    runtimeTarget.database === 'gestor_futebol_test', 'runtime-target-qa5438', runtimeTarget);
  process.env.TEST_DATABASE_URL = runtimeUrl.toString();
  const migratorUrl = new URL(process.env.TEST_MIGRATOR_DATABASE_URL ?? '');
  const migratorSource = { protocol: migratorUrl.protocol, host: migratorUrl.hostname,
    user: decodeURIComponent(migratorUrl.username), database: decodeURIComponent(migratorUrl.pathname.slice(1)) };
  check(['postgres:', 'postgresql:'].includes(migratorSource.protocol) && ['localhost', '127.0.0.1'].includes(migratorSource.host) &&
    migratorSource.user === 'futebas_migrator' && migratorSource.database === 'gestor_futebol_test', 'migrator-source-safe', migratorSource);
  migratorUrl.hostname = '127.0.0.1'; migratorUrl.port = '5438'; migratorUrl.pathname = '/gestor_futebol_test';
  const migratorTarget = { host: migratorUrl.hostname, port: Number(migratorUrl.port),
    user: decodeURIComponent(migratorUrl.username), database: decodeURIComponent(migratorUrl.pathname.slice(1)) };
  check(migratorTarget.host === '127.0.0.1' && migratorTarget.port === 5438 && migratorTarget.user === 'futebas_migrator' &&
    migratorTarget.database === 'gestor_futebol_test', 'migrator-target-qa5438', migratorTarget);
  pool = new pg.Pool({ connectionString: migratorUrl.toString(), max: 3 });
  composition = createBackendComposition('test');
  const identity = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  check(identity.db === 'gestor_futebol_test' && identity.role === 'futebas_migrator' && identity.owner === 'futebas_migrator' &&
    identity.port === 5438 && identity.cluster === expectedCluster && identity.marker === 'futebas:task-004:test', 'database-identity', identity);
  report.before = await inventory();
  check(report.before.accounts === 0 && report.before.saves === 0 && report.before.copies === 0 &&
    report.before.fixture_players === 5 && report.before.fixture_projection_players >= 5 && report.before.migrations === 30,
  'empty-qa-and-prepared-small-fixture', report.before);
  const fixture = await pool.query(`SELECT count(*)::int clubs FROM catalog_clubs WHERE source_sha256=$1 AND id=ANY($2::text[])`,
    [fixtureSha, [selectedClub, counterpartyClub]]);
  check(fixture.rows[0]?.clubs === 2, 'fixture-clubs-present');
  const config = parseApiConfig({ ...process.env, API_HOST: '127.0.0.1', API_PORT: '3000', API_LOG_LEVEL: 'silent' });
  server = buildServer(config, composition.application, composition.authApplication, composition.savesApplication,
    composition.catalogApplication, composition.worldStateReader, composition.tacticsApplication,
    composition.financeApplication, composition.worldAdvance);
  report.apiBase = await server.listen({ host: '127.0.0.1', port: 0 });
  const login = `qa_due_batch_${randomUUID().replaceAll('-', '')}`;
  const password = `${randomBytes(24).toString('base64url')}Q8!`;
  await composition.authApplication.createInitialAccount(login, password);
  const auth = await request('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password }) });
  check(auth.status === 200, 'http-login');
  sessionCookie = auth.headers['set-cookie']?.split(';')[0];
  check(Boolean(sessionCookie), 'http-session-issued');
  accountId = (await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0].account_id;
  const createSave = async (managerName, slot, clubId) => request('/saves', { method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() },
    body: JSON.stringify({ managerName, catalogVersion: fixtureSha, clubId, slotNumber: slot }) });
  const sourceCreate = await createSave('QA payer source', 1, selectedClub);
  const controlCreate = await createSave('QA payer control', 2, counterpartyClub);
  check(sourceCreate.status === 201 && controlCreate.status === 201, 'source-control-created-via-http',
    { source: sourceCreate.status, control: controlCreate.status });
  const sourceId = sourceCreate.body.save.id; const controlId = controlCreate.body.save.id;
  await pool.query('UPDATE saves SET world_model=1 WHERE id=ANY($1::uuid[]) AND account_id=$2', [[sourceId, controlId], accountId]);
  const source = { accountId, saveId: sourceId }; const control = { accountId, saveId: controlId };
  const prepare = async context => {
    let ready = false;
    for (let i = 0; i < 300; i += 1) {
      if ((await composition.savesApplication.get(context))?.status === 'ready') { ready = true; break; }
      await composition.worldInitializationWorker.runStep({ saveId: context.saveId });
    }
    check(ready, 'snapshot-save-ready');
  };
  await prepare(source); await prepare(control);
  const models = (await pool.query(`SELECT save_id,storage_model,world_date::text FROM save_worlds
    WHERE account_id=$1 AND save_id=ANY($2::uuid[]) ORDER BY save_id`, [accountId, [sourceId, controlId]])).rows;
  check(models.length === 2 && models.every(row => row.storage_model === 'snapshot_v1' && row.world_date === '2027-01-01'),
    'both-saves-are-ready-snapshot-v1', { saves: models.length, model: models[0]?.storage_model, worldDate: models[0]?.world_date });
  const compositionRows = (await pool.query(`SELECT save_id,count(*)::int players FROM save_world_players
    WHERE account_id=$1 AND save_id=ANY($2::uuid[]) GROUP BY save_id ORDER BY save_id`, [accountId, [sourceId, controlId]])).rows;
  check(compositionRows.length === 2 && compositionRows.every(row => row.players > 0), 'both-snapshot-rosters-present');
  let view = await composition.savesApplication.get(source);
  const makeObligation = async (input, actor) => {
    const created = await composition.financeApplication.createObligation(source, randomUUID(), BigInt(view.revision), input, actor);
    view = await composition.savesApplication.get(source);
    return created.obligation;
  };
  const dueDate = '2027-01-31';
  const sourceObligations = [];
  for (const [index, beneficiaryName] of ['A - QA player', 'Z - QA player'].entries()) {
    sourceObligations.push(await makeObligation({ direction: 'payable', clubId: selectedClub,
      counterpartyType: 'person', counterpartyId: null, counterpartyName: `QA creditor ${index}`,
      beneficiaryId: `qa-beneficiary-${index}`, beneficiaryName, category: 'Folha', sourceType: 'qa.due-payer-batch',
      sourceId: randomUUID(), installmentNumber: 1, amountCents: String(12345 + index), dueDate, currency: 'BRL' }));
  }
  sourceObligations.push(await makeObligation({ direction: 'receivable', clubId: counterpartyClub,
    counterpartyType: 'club', counterpartyId: selectedClub, counterpartyName: 'Novale QA',
    beneficiaryId: 'qa-interclub-receipt', beneficiaryName: 'M - QA transfer', category: 'Transferência',
    sourceType: 'qa.due-payer-batch.interclub', sourceId: randomUUID(), installmentNumber: 1,
    amountCents: '45678', dueDate, currency: 'BRL' }, { type: 'system', id: 'qa-due-payer-batch' }));
  sourceObligations.push(await makeObligation({ direction: 'receivable', clubId: selectedClub,
    counterpartyType: 'organization', counterpartyId: null, counterpartyName: 'QA sponsor',
    beneficiaryId: 'qa-external-sponsor', beneficiaryName: 'QA Sponsor', category: 'Patrocínio',
    sourceType: 'qa.due-payer-batch.external', sourceId: randomUUID(), installmentNumber: 1,
    amountCents: '67890', dueDate, currency: 'BRL' }));
  const store = new PostgresFinanceStore(pool);
  const payerIds = [selectedClub];
  const actual = await store.readDuePayerBatch(source, dueDate, payerIds);
  const oracle = (await pool.query(oldCaseOracleSql,
    [accountId, sourceId, dueDate, payerIds])).rows;
  const actualComparable = actual.map(row => ({ id: row.obligationId, payer: row.payerClubId,
    dueDate: row.dueDate, club: row.clubId, beneficiary: row.beneficiaryName }));
  const oracleComparable = oracle.map(row => ({ id: row.obligation_id, payer: row.payer_club_id,
    dueDate: row.due_date, club: row.club_id, beneficiary: row.beneficiary_name }));
  const sourceIds = new Set(sourceObligations.map(row => row.obligationId));
  const labels = new Map([...sourceIds].sort().map((id, index) => [id, `obligation-${index + 1}`]));
  const equivalent = JSON.stringify(actualComparable) === JSON.stringify(oracleComparable);
  check(actual.length === 3 && oracle.length === 3 && equivalent && actual.every(row => sourceIds.has(row.obligationId)),
    'new-query-matches-old-case-oracle', { actualCount: actual.length, oracleCount: oracle.length,
      actualLabels: actual.map(row => labels.get(row.obligationId)), oracleLabels: oracle.map(row => labels.get(row.obligation_id)),
      actualPayers: actual.map(row => row.payerClubId), oraclePayers: oracle.map(row => row.payer_club_id) });
  const controlRows = await store.readDuePayerBatch(control, dueDate, payerIds);
  const controlOracle = (await pool.query(oldCaseOracleSql, [accountId, controlId, dueDate, payerIds])).rows;
  check(controlRows.length === 0 && controlOracle.length === 0, 'control-save-has-zero-matching-rows',
    { newQueryRows: controlRows.length, oldOracleRows: controlOracle.length });
  const externalActual = await store.readDueExternalBatch(source, dueDate, 100);
  const externalOracle = (await pool.query(oldExternalOracleSql, [accountId, sourceId, dueDate, 100])).rows;
  const externalActualComparable = externalActual.map(row => ({ id: row.obligationId, payer: row.payerClubId,
    dueDate: row.dueDate, club: row.clubId, beneficiary: row.beneficiaryName }));
  const externalOracleComparable = externalOracle.map(row => ({ id: row.obligation_id, payer: row.payer_club_id,
    dueDate: row.due_date, club: row.club_id, beneficiary: row.beneficiary_name }));
  const externalEquivalent = JSON.stringify(externalActualComparable) === JSON.stringify(externalOracleComparable);
  check(externalActual.length === 1 && externalOracle.length === 1 && externalEquivalent,
    'external-batch-matches-old-external-branch', { actualCount: externalActual.length, oracleCount: externalOracle.length,
      actualLabels: externalActual.map(row => labels.get(row.obligationId)), oracleLabels: externalOracle.map(row => labels.get(row.obligation_id)),
      actualPayers: externalActual.map(row => row.payerClubId), oraclePayers: externalOracle.map(row => row.payer_club_id) });
  const controlExternal = await store.readDueExternalBatch(control, dueDate, 100);
  const controlExternalOracle = (await pool.query(oldExternalOracleSql, [accountId, controlId, dueDate, 100])).rows;
  check(controlExternal.length === 0 && controlExternalOracle.length === 0, 'control-save-has-zero-external-rows',
    { newQueryRows: controlExternal.length, oldOracleRows: controlExternalOracle.length });
  report.result = { model: 'snapshot_v1', dueDate, payerClub: selectedClub, sourceRows: actual.length,
    sourceIdsInOrder: actual.map(row => labels.get(row.obligationId)),
    beneficiariesInOrder: actual.map(row => row.beneficiaryName),
    payerIdsInOrder: actual.map(row => row.payerClubId), oldOracleEquivalent: equivalent,
    controlRows: controlRows.length, controlOracleRows: controlOracle.length,
    externalRows: externalActual.length, externalOldOracleEquivalent: externalEquivalent,
    controlExternalRows: controlExternal.length, controlExternalOracleRows: controlExternalOracle.length };
} catch (error) {
  report.error = { name: error?.name, message: String(error?.message ?? 'unknown').replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '[qa-id]') };
  process.exitCode = 1;
} finally {
  try {
    if (server) await server.close();
    if (composition) await composition.close();
    if (accountId && pool) await pool.query('DELETE FROM accounts WHERE id=$1', [accountId]);
    if (pool) {
      report.after = await inventory();
      report.cleanupPassed = report.after.accounts === report.before?.accounts && report.after.saves === report.before?.saves &&
        report.after.copies === report.before?.copies && report.after.catalog_versions === report.before?.catalog_versions &&
        report.after.fixture_players === report.before?.fixture_players &&
        report.after.fixture_projection_players === report.before?.fixture_projection_players && report.after.migrations === report.before?.migrations;
      check(report.cleanupPassed, 'aggregate-inventory-restored', report.after);
      await pool.end();
    }
  } catch (error) { report.cleanupError = { name: error?.name, message: String(error?.message ?? 'unknown') }; process.exitCode = 1; }
  report.completedAt = new Date().toISOString();
  report.durationMs = Date.parse(report.completedAt) - started;
  const sanitize = value => {
    if (Array.isArray(value)) return value.map(sanitize);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitize(item)]));
    return typeof value === 'string' ? value.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[qa-id]') : value;
  };
  await writeFile(output, `${JSON.stringify(sanitize(report), null, 2)}\n`);
}

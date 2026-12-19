import process from 'node:process';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { URL } from 'node:url';
import pg from 'pg';
import { createBackendComposition } from '../../../../../../backend/src/shared/composition.ts';
import { buildServer } from '../../../../../../backend/src/presentation/http/server.ts';
import { parseApiConfig } from '../../../../../../backend/src/presentation/http/api-config.ts';

const official = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const expectedCluster = '7721002215889191840';
const clubId = 'c_000b22ada279b05f';
const evidenceUrl = new URL('./official-query-plans.json', import.meta.url);
const report = { at: new Date().toISOString(), codeSha: '435f7e21fe385b1b65f7b393ec7a8a0ad2456eba', runtime: process.version, cluster: expectedCluster, port: 5438, checks: [] };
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
const payerGroupsSql = `WITH due_groups AS MATERIALIZED (
 SELECT CASE WHEN direction='payable' THEN club_id ELSE counterparty_id END AS payer_club_id,
        sum(amount_cents)::numeric AS total_cents
   FROM save_finance_obligations
  WHERE account_id=$1 AND save_id=$2 AND state='scheduled' AND due_date<=$3
    AND NOT (direction='receivable' AND counterparty_type<>'club')
  GROUP BY 1
), cash_delta AS MATERIALIZED (
 SELECT e.club_id,sum(e.amount_cents)::numeric AS cents
   FROM save_finance_entries e JOIN due_groups g ON g.payer_club_id=e.club_id
  WHERE e.account_id=$1 AND e.save_id=$2 AND e.account_code='cash'
  GROUP BY e.club_id
)
SELECT g.payer_club_id,g.total_cents::text,
       (opening.opening_balance_cents::numeric+COALESCE(cash_delta.cents,0))::text AS balance_cents
  FROM due_groups g
  LEFT JOIN save_finance_openings opening ON opening.account_id=$1 AND opening.save_id=$2 AND opening.club_id=g.payer_club_id
  LEFT JOIN cash_delta ON cash_delta.club_id=g.payer_club_id
 ORDER BY g.payer_club_id COLLATE "C"`;
const dueScopedSql = `SELECT o.obligation_id,o.account_id,o.save_id,o.club_id,o.direction,o.direction AS perspective,
 CASE WHEN o.direction='payable' THEN o.club_id WHEN o.counterparty_type='club' THEN o.counterparty_id ELSE NULL END AS payer_club_id,
 o.counterparty_type,o.counterparty_id,o.counterparty_name,o.beneficiary_id,o.beneficiary_name,o.category,o.source_type,
 o.source_id,o.origin_fingerprint,o.installment_number,o.amount_cents::text,o.currency,o.due_date::text,o.state,
 o.created_game_date::text,o.created_event_id,o.settled_game_date::text,o.settlement_transaction_id,
 o.settlement_event_id,o.settled_by_type,o.settled_by_id
FROM save_finance_obligations o
WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='scheduled' AND o.due_date<=$3
 AND (($4='external' AND o.direction='receivable' AND o.counterparty_type<>'club')
   OR ($4='payers' AND CASE WHEN o.direction='payable' THEN o.club_id ELSE o.counterparty_id END=ANY($5::text[])))
ORDER BY o.due_date,o.club_id COLLATE "C",o.beneficiary_sort_key COLLATE "C",o.beneficiary_id COLLATE "C",o.obligation_id LIMIT $6`;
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
  runtimeUrl.hostname = '127.0.0.1'; runtimeUrl.port = '5438'; runtimeUrl.pathname = '/gestor_futebol_test';
  const runtimeTarget = {
    host: runtimeUrl.hostname,
    port: Number(runtimeUrl.port),
    database: decodeURIComponent(runtimeUrl.pathname.slice(1)),
    user: decodeURIComponent(runtimeUrl.username)
  };
  check(runtimeTarget.host === '127.0.0.1' && runtimeTarget.port === 5438 &&
    runtimeTarget.database === 'gestor_futebol_test' && runtimeTarget.user === 'futebas_app',
  'runtime-target-is-qa5438', runtimeTarget);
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
  baseUrl.hostname = '127.0.0.1'; baseUrl.port = '5438'; baseUrl.pathname = '/gestor_futebol_test';
  const migratorTarget = {
    host: baseUrl.hostname,
    port: Number(baseUrl.port),
    database: decodeURIComponent(baseUrl.pathname.slice(1)),
    user: decodeURIComponent(baseUrl.username)
  };
  check(migratorTarget.host === '127.0.0.1' && migratorTarget.port === 5438 &&
    migratorTarget.database === 'gestor_futebol_test' && migratorTarget.user === 'futebas_migrator',
  'migrator-target-is-qa5438', migratorTarget);
  pool = new pg.Pool({ connectionString: baseUrl.toString(), max: 3 });
  composition = createBackendComposition('test');
  const identity = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  check(identity.db === 'gestor_futebol_test' && identity.role === 'futebas_migrator' && identity.owner === 'futebas_migrator' &&
    identity.port === 5438 && identity.cluster === expectedCluster && identity.marker === 'futebas:task-004:test', 'database-identity', identity);
  report.before = await inventory();
  check(report.before.accounts === 0 && report.before.saves === 0 && report.before.copies === 0 && report.before.official_players === 78405 &&
    report.before.official_matches === 8232 && report.before.migrations === 30, 'fresh-qa-official-catalog', report.before);
  const club = (await pool.query(`SELECT id FROM catalog_clubs WHERE source_sha256=$1 AND id=$2`, [official, clubId])).rows[0];
  check(Boolean(club), 'known-official-club-exists');
  const config = parseApiConfig({ ...process.env, API_HOST: '127.0.0.1', API_PORT: '3000', API_LOG_LEVEL: 'silent' });
  server = buildServer(config, composition.application, composition.authApplication, composition.savesApplication,
    composition.catalogApplication, composition.worldStateReader, composition.tacticsApplication,
    composition.financeApplication, composition.worldAdvance);
  report.apiBase = await server.listen({ host: '127.0.0.1', port: 0 });
  const login = `qa_plans_${randomUUID().replaceAll('-', '')}`;
  const password = `${randomBytes(24).toString('base64url')}H9!`;
  await composition.authApplication.createInitialAccount(login, password);
  accountId = (await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0].account_id;
  const auth = await request('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password }) });
  check(auth.status === 200, 'http-login');
  sessionCookie = auth.headers['set-cookie']?.split(';')[0];
  check(Boolean(sessionCookie), 'http-session-issued');
  const created = await request('/saves', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() },
    body: JSON.stringify({ managerName: 'QA Official Query Plan', catalogVersion: official, clubId, slotNumber: 1 }) });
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
  const initial = await request(`/saves/${context.saveId}/world-time`);
  check(initial.status === 200 && initial.body.worldDate === '2027-01-01', 'http-world-date-before-advance');
  const advance = await request(`/saves/${context.saveId}/world-time/continue`, { method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() },
    body: JSON.stringify({ expectedRevision: initial.body.revision }) });
  check(advance.status === 202 && advance.body.job?.targetDate === '2027-01-31', 'http-request-to-jan31');
  let observedPending31 = false; let advanceSteps = 0;
  for (; advanceSteps < 1200; advanceSteps++) {
    const step = await composition.worldAdvance.runStep(context.saveId);
    const gate = (await pool.query(`SELECT processing_date::text,status,cursor_date::text
      FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2`, [accountId, context.saveId])).rows[0];
    if (gate?.processing_date === '2027-01-31') {
      observedPending31 = true;
      report.pendingState = { processingDate: gate.processing_date, cursorDate: gate.cursor_date, status: gate.status };
      break;
    }
    if (!step.claimed || step.status === 'completed' || step.status === 'manual_stop') break;
  }
  report.advanceWorkerSteps = advanceSteps + 1;
  check(observedPending31, 'world-worker-stopped-before-jan31-due-step', report.pendingState ?? {});
  let scheduleSteps = 0;
  for (; scheduleSteps < 1000; scheduleSteps++) {
    const work = await composition.financeRecurringWorker.runStep({ saveId: context.saveId, effectiveDate: '2027-01-31' });
    if (work.blocked?.length) throw new Error(`recurring-blocked:${work.blocked[0].reason}`);
    if (!work.claimed) break;
  }
  report.schedule = { runStepCalls: scheduleSteps, effectiveDate: '2027-01-31', expectedSalaries: 78348 };
  const scheduled = (await pool.query(`SELECT state,source_type,count(*)::int rows,sum(amount_cents)::text cents,
    min(due_date)::text first_due,max(due_date)::text last_due FROM save_finance_obligations
    WHERE account_id=$1 AND save_id=$2 GROUP BY state,source_type ORDER BY 1,2`, [accountId, context.saveId])).rows;
  report.schedule.materialized = scheduled;
  const scheduledCount = (await pool.query(`SELECT count(*)::int obligations,
    count(*) FILTER(WHERE source_type='salary.player' AND due_date='2027-01-31' AND state='scheduled')::int AS "januarySalaries",
    count(*) FILTER(WHERE state='settled')::int settled FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2`, [accountId, context.saveId])).rows[0];
  report.schedule.counts = scheduledCount;
  check(scheduledCount.januarySalaries === 78348 && scheduledCount.settled === 0, 'all-january-salaries-scheduled-and-unsettled', scheduledCount);
  const settled = (await pool.query(`SELECT count(*)::int n FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='settled'`, [accountId, context.saveId])).rows[0].n;
  check(settled === 0, 'no-due-settlement');
  report.ledger = (await pool.query(`SELECT count(*)::int rows,COALESCE(sum(amount_cents),0)::text cents,
    count(*) FILTER(WHERE account_code='cash')::int cash_rows
    FROM save_finance_entries WHERE account_id=$1 AND save_id=$2`, [accountId, context.saveId])).rows[0];
  report.ledger.representativeness = Number(report.ledger.rows) === 0
    ? 'empty: cash_delta plan measures an empty save ledger'
    : 'nonempty: cash_delta plan includes save ledger rows';
  check(Number(report.ledger.rows) === 0, 'ledger-empty-before-due-settlement', report.ledger);
  const plan = async (sql, params) => {
    const start = performance.now();
    const result = await pool.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, params);
    return { clientRoundTripMs: Number((performance.now() - start).toFixed(3)), plan: result.rows[0]['QUERY PLAN'][0] };
  };
  report.plans = {
    duePayerGroups: await plan(payerGroupsSql, [accountId, context.saveId, '2027-01-31']),
    dueScopedPayersKnownClub: await plan(dueScopedSql, [accountId, context.saveId, '2027-01-31', 'payers', [clubId], 2147483647])
  };
  report.explainAfter = await pool.query(`SELECT state,count(*)::int obligations,min(due_date)::text min_due,max(due_date)::text max_due,
    count(*) FILTER(WHERE settled_game_date IS NOT NULL)::int settled FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 GROUP BY state ORDER BY state`, [accountId, context.saveId]).then(x => x.rows);
} catch (error) {
  report.error = { name: error?.name, message: String(error?.message ?? 'unknown').replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '[qa-id]') };
  report.ledger ??= { status: 'NOT_TESTED', reason: 'run stopped before ledger verification' };
  report.plans ??= { status: 'NOT_TESTED', reason: 'run stopped before EXPLAIN' };
  process.exitCode = 1;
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

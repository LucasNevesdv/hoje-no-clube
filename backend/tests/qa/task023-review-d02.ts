/** Independent HTTP/PostgreSQL D02 probe. No reset; only creates its own account and fixtures. */
import { strict as assert } from 'node:assert';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createBackendComposition } from '../../src/shared/composition.js';
import { parseApiConfig } from '../../src/presentation/http/api-config.js';
import { buildServer } from '../../src/presentation/http/server.js';
import { probeSimulation } from './task023-review-simulation-probe.js';

assert.equal(process.env.QA_TASK023_WRITE_AUTH, 'isolated-5435');
for (const key of ['TEST_DATABASE_URL', 'TEST_MIGRATOR_DATABASE_URL']) {
  const url = new URL(process.env[key]!);
  assert.equal(url.hostname, '127.0.0.1'); assert.equal(url.port, '5435'); assert.equal(url.pathname, '/gestor_futebol_test');
}
const path = 'docs/entregas/evidencias/TASK-023/revisao-2026-12-16';
const proof = JSON.parse(await readFile(`${path}/qa-baseline.json`, 'utf8'));
const admin = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL });
const app = createBackendComposition('test');
const origin = 'http://127.0.0.1:5185';
const api = buildServer(parseApiConfig({ ...process.env, API_LOG_LEVEL: 'silent', AUTH_ALLOWED_ORIGIN: origin }),
  undefined, app.authApplication, app.savesApplication, undefined, undefined, undefined, app.financeApplication);
const report: { scenarios: unknown[]; simulation?: unknown[]; security?: unknown; invalidSimulation?: unknown; failure?: string } = { scenarios: [] };
try {
  const identity = (await admin.query(`SELECT inet_server_port() AS port,pg_get_userbyid(datdba) AS owner,
    shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  assert.equal(identity.port, 5435); assert.equal(identity.owner, 'futebas_migrator'); assert.equal(identity.marker, 'futebas:task-004:test');
  await app.verifyRuntimeDatabase();
  const login = 'qa023_d02_' + randomUUID().replaceAll('-', '');
  const password = randomUUID() + randomUUID();
  await app.authApplication.createInitialAccount(login, password);
  const accountId = (await admin.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0].account_id as string;
  const session = await api.inject({ method: 'POST', url: '/auth/login', headers: { origin }, payload: { login, password } });
  assert.equal(session.statusCode, 200);
  const cookie = session.headers['set-cookie']!.toString().split(';')[0]!;
  const clubId = 'alignment-0-0';
  const scenarios = [
    { cash: '10000', paid: ['Ana'], pending: ['Bruno', 'Carlos'], final: '4000' },
    { cash: '0', paid: [], pending: ['Ana', 'Bruno', 'Carlos'], final: '0' },
    { cash: '6000', paid: ['Ana'], pending: ['Bruno', 'Carlos'], final: '0' },
    { cash: '12000', paid: ['Ana', 'Bruno', 'Carlos'], pending: [], final: '0' },
  ];
  for (const [index, scenario] of scenarios.entries()) {
    const created = await app.savesApplication.create(accountId, randomUUID(), {
      managerName: 'Independent QA D02 ' + scenario.cash, catalogVersion: proof.preservedFixture.catalogVersion, clubId, slotNumber: index + 1,
    });
    const context = { accountId, saveId: created.save.id };
    for (let step = 0; step < 100; step += 1) {
      const result = await app.worldInitializationWorker.runStep({ saveId: context.saveId, batchSize: 500 });
      if (!result.claimed) break;
    }
    await admin.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
      VALUES($1,$2,$3,jsonb_build_object('balanceCents',$4::text))`, [accountId, context.saveId, clubId, scenario.cash]);
    const revision = async () => BigInt((await app.savesApplication.get(context))!.revision);
    for (const [name, amountCents, category] of [['Ana', '6000', 'salario_jogadores'], ['Bruno', '5000', 'salario_jogadores'],
      ['Carlos', '1000', 'salario_jogadores'], ['Outra categoria', '999999', 'qa.other']] as const) {
      await app.financeApplication.createObligation(context, randomUUID(), await revision(), {
        direction: 'payable', clubId, counterpartyType: 'person', counterpartyId: null, counterpartyName: name,
        beneficiaryId: 'qa-' + name, beneficiaryName: name, category, sourceType: 'qa.task023.d02', sourceId: randomUUID(),
        installmentNumber: 1, amountCents, dueDate: '2027-01-01', currency: 'BRL',
      });
    }
    // Whole-payer group is unaffordable; marking overdue must not pay a cheaper debt out of order.
    await app.financeApplication.processDue(context, randomUUID(), await revision());
    const key = randomUUID();
    const requestRevision = (await revision()).toString();
    const url = `/saves/${context.saveId}/finance/clubs/${clubId}/obligations/pay-category`;
    const request = { method: 'POST' as const, url, headers: { cookie, origin, 'idempotency-key': key },
      payload: { expectedRevision: requestRevision, category: 'salario_jogadores' } };
    const first = await api.inject(request);
    assert.equal(first.statusCode, 200, first.body);
    const payment = first.json().payment;
    assert.equal(payment.initialCashCents, scenario.cash); assert.equal(payment.finalCashCents, scenario.final);
    assert.deepEqual(payment.paid.map((row: { beneficiaryName: string }) => row.beneficiaryName), scenario.paid);
    assert.deepEqual(payment.pending.map((row: { beneficiaryName: string }) => row.beneficiaryName), scenario.pending);
    assert.equal(payment.firstUnpaid?.beneficiaryName ?? null, scenario.pending[0] ?? null);
    assert(payment.remainingCategories.includes('qa.other'));
    const counts = async () => (await admin.query(`SELECT
      (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
      (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events,
      (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) AS receipts`, [accountId, context.saveId])).rows[0];
    const afterCommit = await counts();
    // Ignore the first response, as if it was lost after COMMIT, and resend the identical attempt concurrently.
    const replayResponses = await Promise.all([api.inject(request), api.inject(request)]);
    for (const response of replayResponses) {
      assert.equal(response.statusCode, 200, response.body); assert.equal(response.json().payment.replayed, true);
      assert.deepEqual(response.json().payment.paid, payment.paid);
    }
    assert.deepEqual(await counts(), afterCommit);
    const stale = await api.inject({ ...request, headers: { ...request.headers, 'idempotency-key': randomUUID() },
      payload: { ...request.payload, expectedRevision: (BigInt(requestRevision) - 1n).toString() } });
    assert.equal(stale.statusCode, 409, stale.body);
    const loggedOut = await api.inject({ ...request, headers: { origin, 'idempotency-key': randomUUID() } });
    assert.equal(loggedOut.statusCode, 401, loggedOut.body);
    const persisted = await admin.query(`SELECT beneficiary_name,amount_cents::text,state FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 ORDER BY beneficiary_name`, [accountId, context.saveId]);
    for (const row of persisted.rows) {
      assert.equal(row.state === 'settled', scenario.paid.includes(row.beneficiary_name));
    }
    assert.equal((await app.financeApplication.reconcile(context, clubId))!.balanceCents, scenario.final);
    report.scenarios.push({ saveId: context.saveId, initialCashCents: scenario.cash, payment, persisted: persisted.rows,
      duplicateResponses: replayResponses.map(response => response.statusCode), staleRevisionStatus: stale.statusCode, noSessionStatus: loggedOut.statusCode });
    if (index === 0) {
      const foreign=proof.FIN02301.views[0].saveId as string;
      const foreignBefore=(await admin.query('SELECT revision::text FROM saves WHERE id=$1',[foreign])).rows[0];
      const foreignGet=await api.inject({method:'GET',url:`/saves/${foreign}/finance/clubs/${clubId}/overview`,headers:{cookie}});
      const foreignPay=await api.inject({...request,url:`/saves/${foreign}/finance/clubs/${clubId}/obligations/pay-category`,headers:{...request.headers,'idempotency-key':randomUUID()}});
      const foreignSimulation=await api.inject({method:'POST',url:`/saves/${foreign}/finance/clubs/${clubId}/simulate-impact`,headers:{cookie,origin},payload:{immediateCents:'0',installments:[],monthlySalaryCents:'0',salaryStartsOn:'2027-01-01',salaryEndsOn:'2028-01-01'}});
      for(const response of [foreignGet,foreignPay,foreignSimulation])assert.equal(response.statusCode,404,response.body);
      assert.deepEqual((await admin.query('SELECT revision::text FROM saves WHERE id=$1',[foreign])).rows[0],foreignBefore);
      report.security={otherAccountReadStatus:foreignGet.statusCode,otherAccountPayStatus:foreignPay.statusCode,otherAccountSimulationStatus:foreignSimulation.statusCode,foreignRevisionUnchanged:true};
      const invalid=[];
      for(const patch of [{monthlySalaryCents:'-1'},{monthlySalaryCents:'9223372036854775808'},{salaryStartsOn:'2027-02-30'},{installments:[{date:'2027-01-01',cents:'1.5'}]}]){
        const response=await api.inject({method:'POST',url:`/saves/${context.saveId}/finance/clubs/${clubId}/simulate-impact`,headers:{cookie,origin},payload:{immediateCents:'0',installments:[],monthlySalaryCents:'0',salaryStartsOn:'2027-01-01',salaryEndsOn:'2028-01-01',...patch}});
        assert.equal(response.statusCode,400,response.body);invalid.push({patch,status:response.statusCode});
      }
      report.invalidSimulation=invalid;
      report.simulation = await probeSimulation(api, admin, cookie, context, clubId);
    }
  }
} catch (error) {
  report.failure = error instanceof Error ? error.stack : String(error); throw error;
} finally {
  await writeFile(`${path}/qa-final-d02.json`, JSON.stringify(report, null, 2));
  await api.close(); await Promise.all([admin.end(), app.close()]);
}

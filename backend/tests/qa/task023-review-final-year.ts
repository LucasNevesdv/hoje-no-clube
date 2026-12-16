/** Execute only AFTER the unchanged 32mi regression, under an exclusive QA DB reservation. */
import { strict as assert } from 'node:assert';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createBackendComposition } from '../../src/shared/composition.js';
import { salaryForCompetence } from '../../src/modules/finance/domain/recurring-contracts.js';
import { salaryCases, salaryOracle } from './task023-review-oracle.js';

assert.equal(process.env.QA_TASK023_WRITE_AUTH, 'isolated-5435', 'Explicit coordinator reservation required');
for (const key of ['TEST_DATABASE_URL', 'TEST_MIGRATOR_DATABASE_URL']) {
  const url = new URL(process.env[key]!);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.port, '5435');
  assert.equal(url.pathname, '/gestor_futebol_test');
}
const path = 'docs/entregas/evidencias/TASK-023/revisao-2026-12-16';
const proof = JSON.parse(await readFile(`${path}/qa-baseline.json`, 'utf8'));
const admin = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL });
const app = createBackendComposition('test');
const clubId = 'alignment-0-0';
const report: { cases: unknown[]; years: unknown[]; failure?: string } = { cases: [], years: [] };
try {
  const identity = (await admin.query(`SELECT current_database() AS db, inet_server_port() AS port,
    pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  assert.equal(identity.port, 5435); assert.equal(identity.owner, 'futebas_migrator');
  assert.equal(identity.marker, 'futebas:task-004:test');
  await app.verifyRuntimeDatabase();
  for (const test of salaryCases) {
    const oracle = salaryOracle(test.monthlyCents, test.startsOn, test.endsOn, test.competence);
    assert.equal(oracle, test.expected, test.id);
    const actual = salaryForCompetence({ termId: test.id, kind: 'staff', subjectId: test.id,
      subjectName: 'Independent QA', clubId, ...test, monthlySalaryCents: test.monthlyCents }, test.competence)?.amountCents ?? '0';
    assert.equal(actual, oracle, test.id);
    report.cases.push({ id: test.id, oracleCents: oracle, payrollCents: actual });
  }
  for (const fixture of proof.FIN02301.views) {
    const context = { accountId: proof.preservedFixture.accountId as string, saveId: fixture.saveId as string };
    const found = (await admin.query(`SELECT account_id::text,world_date::text,catalog_version_sha256,manager_name
      FROM saves WHERE account_id=$1 AND id=$2`, [context.accountId, context.saveId])).rows[0];
    assert.equal(found.catalog_version_sha256, proof.preservedFixture.catalogVersion);
    assert.match(found.manager_name, /^Independent QA model /);
    assert.equal(found.world_date, '2027-01-01', 'Year proof must start before advancing fixture');
    const counts = async () => (await admin.query(`SELECT
      (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,
      (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
      (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events,
      (SELECT count(*)::int FROM event_outbox WHERE account_id=$1 AND save_id=$2) AS outbox,
      (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) AS receipts,
      (SELECT count(*)::int FROM save_finance_openings WHERE account_id=$1 AND save_id=$2) AS openings`, [context.accountId, context.saveId])).rows[0];
    const projection = async () => {
      const before = await counts();
      const view = await app.financeApplication.overview(context, clubId);
      assert.deepEqual(await counts(), before, 'Overview must remain read-only');
      const annual = view!.projections!.find(row => row.end === '2027-12-31')!;
      assert.equal(annual.contractedCents, '3200000000', `model${fixture.model} annual invariant`);
      return annual.contractedCents;
    };
    await projection();
    const months: unknown[] = [];
    for (let month = 1; month <= 12; month += 1) {
      const worldDate = new Date(Date.UTC(2027, month, 0)).toISOString().slice(0, 10);
      // Date control is confined to the two explicitly recorded disposable QA fixtures.
      await admin.query('UPDATE saves SET world_date=$3 WHERE account_id=$1 AND id=$2', [context.accountId, context.saveId, worldDate]);
      await admin.query('UPDATE save_worlds SET world_date=$3 WHERE account_id=$1 AND save_id=$2', [context.accountId, context.saveId, worldDate]);
      const beforeMaterialization = await projection();
      let exhausted = false;
      for (let step = 0; step < 100; step += 1) {
        const result = await app.financeRecurringWorker.runStep({ saveId: context.saveId });
        assert.deepEqual(result.blocked ?? [], [], 'Recurring worker must not hide errors');
        if (!result.claimed) { exhausted = true; break; }
      }
      assert.equal(exhausted, true, 'Recurring cursor must exhaust within fixture bounds');
      const afterMaterialization = await projection();
      const revision = BigInt((await app.savesApplication.get(context))!.revision);
      const key = randomUUID();
      const payment = await app.financeApplication.processDue(context, key, revision);
      const countAfterPayment = await counts();
      const replay = await app.financeApplication.processDue(context, key, revision);
      assert.equal(replay.replayed, true);
      assert.deepEqual(replay.settled, payment.settled);
      assert.deepEqual(await counts(), countAfterPayment, 'Same-key retry must not append financial effects');
      const reconciliation = await app.financeApplication.reconcile(context, clubId);
      assert.equal(reconciliation!.balanceCents, (2000000000n + 100000000n * BigInt(month)).toString());
      const afterSettlement = await projection();
      months.push({ worldDate, beforeMaterialization, afterMaterialization, afterSettlement,
        balanceCents: reconciliation!.balanceCents, settledCount: payment.settled.length });
    }
    const actual = await admin.query(`SELECT category,sum(amount_cents)::text AS cents,count(*)::int AS count
      FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND club_id=$3
        AND due_date BETWEEN '2027-01-01' AND '2027-12-31' GROUP BY category ORDER BY category`, [context.accountId, context.saveId, clubId]);
    const signed = await admin.query(`SELECT sum(CASE WHEN direction='receivable' THEN amount_cents ELSE -amount_cents END)::text AS cents,
      count(*) FILTER(WHERE settled_game_date IS NULL)::int AS unsettled FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND due_date BETWEEN '2027-01-01' AND '2027-12-31'`, [context.accountId, context.saveId, clubId]);
    assert.equal(signed.rows[0].cents, '1200000000'); assert.equal(signed.rows[0].unsettled, 0);
    report.years.push({ model: fixture.model, oracleAnnualCents: '3200000000', months, categoryObligations: actual.rows });
  }
} catch (error) {
  report.failure = error instanceof Error ? error.stack : String(error);
  throw error;
} finally {
  await writeFile(`${path}/qa-final-year.json`, JSON.stringify(report, null, 2));
  await Promise.all([admin.end(), app.close()]);
}

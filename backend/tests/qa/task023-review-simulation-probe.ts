import { strict as assert } from 'node:assert';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { salaryCases, salaryOracle } from './task023-review-oracle.js';

/** Uses only the caller's own disposable QA save and in-memory HTTP session. */
export async function probeSimulation(api: FastifyInstance, admin: pg.Pool, cookie: string,
  context: { accountId: string; saveId: string }, clubId: string): Promise<unknown[]> {
  const cases: unknown[] = [];
  const counts = async () => (await admin.query(`SELECT s.revision::text,
    (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,
    (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
    (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events,
    (SELECT count(*)::int FROM event_outbox WHERE account_id=$1 AND save_id=$2) AS outbox,
    (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) AS receipts,
    (SELECT count(*)::int FROM save_finance_openings WHERE account_id=$1 AND save_id=$2) AS openings,
    (SELECT count(*)::int FROM save_finance_salary_terms WHERE account_id=$1 AND save_id=$2) AS salary_terms
    FROM saves s WHERE s.account_id=$1 AND s.id=$2`, [context.accountId, context.saveId])).rows[0];
  for (const test of salaryCases) {
    const gameDate = test.startsOn > `${test.competence}-01` ? test.startsOn : `${test.competence}-01`;
    await admin.query('UPDATE saves SET world_date=$3 WHERE account_id=$1 AND id=$2', [context.accountId, context.saveId, gameDate]);
    await admin.query('UPDATE save_worlds SET world_date=$3 WHERE account_id=$1 AND save_id=$2', [context.accountId, context.saveId, gameDate]);
    const before = await counts();
    const input = { immediateCents: '0', installments: [], monthlySalaryCents: test.monthlyCents,
      salaryStartsOn: test.startsOn, salaryEndsOn: test.endsOn };
    const response = await api.inject({ method: 'POST', url: `/saves/${context.saveId}/finance/clubs/${clubId}/simulate-impact`,
      headers: { cookie, origin: 'http://127.0.0.1:5185' }, payload: input });
    assert.equal(response.statusCode, 200, response.body);
    const simulation = response.json().simulation as { gameDate: string; impacts: { end: string; deltaCents: string }[] };
    assert.equal(simulation.gameDate, gameDate);
    for (const impact of simulation.impacts) {
      let expected = 0n;
      const firstYear = Number(gameDate.slice(0, 4));
      for (let month = 1; month <= 12; month += 1) {
        const competence = `${firstYear}-${String(month).padStart(2, '0')}`;
        const due = new Date(Date.UTC(firstYear, month, 0)).toISOString().slice(0, 10);
        if (due >= gameDate && due <= impact.end) expected -= BigInt(salaryOracle(test.monthlyCents, test.startsOn, test.endsOn, competence));
      }
      assert.equal(impact.deltaCents, expected.toString(), `${test.id}:${impact.end}`);
    }
    assert.deepEqual(await counts(), before, 'Simulation cannot persist finance or revision effects');
    cases.push({ id: test.id, gameDate, input, simulation, immutableCounts: before });
  }
  // Both same-day installments belong in January; the February installment is only in the annual horizon.
  await admin.query("UPDATE saves SET world_date='2027-01-01' WHERE account_id=$1 AND id=$2", [context.accountId, context.saveId]);
  await admin.query("UPDATE save_worlds SET world_date='2027-01-01' WHERE account_id=$1 AND save_id=$2", [context.accountId, context.saveId]);
  const before = await counts();
  const response = await api.inject({ method: 'POST', url: `/saves/${context.saveId}/finance/clubs/${clubId}/simulate-impact`,
    headers: { cookie, origin: 'http://127.0.0.1:5185' }, payload: { immediateCents: '10', monthlySalaryCents: '0',
      salaryStartsOn: '2027-01-01', salaryEndsOn: '2028-01-01', installments: [
        { date: '2027-01-01', cents: '20' }, { date: '2027-01-01', cents: '30' }, { date: '2027-02-01', cents: '-90' }] } });
  assert.equal(response.statusCode, 200, response.body);
  const simulation = response.json().simulation as { impacts: { end: string; deltaCents: string }[] };
  assert.equal(simulation.impacts.find(row => row.end === '2027-01-31')!.deltaCents, '60');
  assert.equal(simulation.impacts.find(row => row.end === '2027-12-31')!.deltaCents, '-30');
  assert.deepEqual(await counts(), before);
  cases.push({ id: 'same-day-and-after-month-horizon', simulation, immutableCounts: before });
  return cases;
}

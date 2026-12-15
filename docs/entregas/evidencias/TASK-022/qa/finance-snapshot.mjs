// Read-only, independent ledger/obligation snapshot for a disposable QA save.
// Run only through qa-run.ps1 with QA22_SAVE_ID and QA22_DB_TARGET=test|dev.
import pg from 'pg';
import process from 'node:process';
import {URL} from 'node:url';

const target = process.env.QA22_DB_TARGET;
const saveId = process.env.QA22_SAVE_ID;
const selectedClubs = (process.env.QA22_CLUB_IDS ?? '').split(',').map(s => s.trim()).filter(Boolean);
if (!['test', 'dev'].includes(target) || !/^[0-9a-f-]{36}$/i.test(saveId ?? '')) {
  throw new Error('QA22_DB_TARGET=test|dev and QA22_SAVE_ID=UUID are required');
}
const dbName = target === 'test' ? 'gestor_futebol_test' : 'gestor_futebol_dev';
const marker = target === 'test' ? 'futebas:task-004:test' : 'futebas:task-004:development';
const url = target === 'test' ? process.env.TEST_MIGRATOR_DATABASE_URL : process.env.MIGRATOR_DATABASE_URL;
const parsed = new URL(url ?? '');
if (parsed.hostname !== '127.0.0.1' || parsed.port !== '5433' || parsed.pathname !== `/${dbName}`) {
  throw new Error('Refusing a non-QA PostgreSQL target');
}
const admin = new pg.Pool({connectionString: process.env.DATABASE_ADMIN_URL, max: 1});
const db = new pg.Pool({connectionString: url, max: 1});
const client = await db.connect();
try {
  const [{rows: [cluster]}, {rows: [identity]}] = await Promise.all([
    admin.query('SELECT system_identifier::text AS id FROM pg_control_system()'),
    admin.query("SELECT pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=$1", [dbName])
  ]);
  if (cluster?.id !== '7719575185206327136' || identity?.owner !== 'futebas_migrator' || identity?.marker !== marker) {
    throw new Error('QA cluster identity/marker mismatch');
  }
  await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const {rows: [save]} = await client.query('SELECT id, account_id, revision FROM saves WHERE id=$1', [saveId]);
  if (!save) throw new Error('Disposable QA save not found');
  const q = async (sql, params = []) => (await client.query(sql, [save.account_id, saveId, ...params])).rows;
  const counts = (await q(`SELECT
    (SELECT count(*)::int FROM save_finance_openings WHERE account_id=$1 AND save_id=$2) AS clubs,
    (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,
    (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
    (SELECT count(*)::int FROM save_finance_entries WHERE account_id=$1 AND save_id=$2) AS entries,
    (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events,
    (SELECT count(*)::int FROM event_outbox WHERE account_id=$1 AND save_id=$2) AS outbox`))[0];
  const states = await q(`SELECT source_type, direction, state, count(*)::int AS n,
      sum(amount_cents)::text AS cents, min(due_date)::text AS first_due, max(due_date)::text AS last_due
    FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
    GROUP BY source_type, direction, state ORDER BY source_type, direction, state`);
  const byMonth = await q(`SELECT to_char(due_date,'YYYY-MM') AS due_month, source_type, direction, state,
      count(*)::int AS n, sum(amount_cents)::text AS cents
    FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
    GROUP BY to_char(due_date,'YYYY-MM'), source_type, direction, state
    ORDER BY due_month, source_type, direction, state`);
  const clubs = await q(`SELECT o.club_id, o.opening_balance_cents::text AS opening_cents,
      coalesce(sum(e.amount_cents) FILTER (WHERE e.account_code='cash'),0)::text AS cash_delta_cents,
      (o.opening_balance_cents+coalesce(sum(e.amount_cents) FILTER (WHERE e.account_code='cash'),0))::text AS derived_cash_cents
    FROM save_finance_openings o LEFT JOIN save_finance_entries e
      ON e.account_id=o.account_id AND e.save_id=o.save_id AND e.club_id=o.club_id
    WHERE o.account_id=$1 AND o.save_id=$2 AND (cardinality($3::text[])=0 OR o.club_id=ANY($3::text[]))
    GROUP BY o.club_id,o.opening_balance_cents ORDER BY o.club_id`, [selectedClubs]);
  const unbalanced = await q(`SELECT transaction_id, sum(amount_cents)::text AS net
    FROM save_finance_entries WHERE account_id=$1 AND save_id=$2
    GROUP BY transaction_id HAVING sum(amount_cents)<>0 LIMIT 20`);
  const missingOutbox = await q(`SELECT e.event_id FROM events e LEFT JOIN event_outbox o
      ON o.account_id=e.account_id AND o.save_id=e.save_id AND o.event_id=e.event_id
    WHERE e.account_id=$1 AND e.save_id=$2 AND o.event_id IS NULL LIMIT 20`);
  const events = await q(`SELECT event_type, count(*)::int AS n, min(effective_game_date)::text AS first_date,
      max(effective_game_date)::text AS last_date FROM events
    WHERE account_id=$1 AND save_id=$2 GROUP BY event_type ORDER BY event_type`);
  const tables = (await client.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'save_finance_%progress%' OR schemaname='public' AND tablename='save_finance_salary_terms' ORDER BY tablename`)).rows.map(r => r.tablename);
  const extra = {};
  for (const table of tables) {
    const safe = table.replace(/[^a-z0-9_]/g, '');
    extra[safe] = (await q(`SELECT count(*)::int AS n FROM ${safe} WHERE account_id=$1 AND save_id=$2`))[0]?.n;
  }
  await client.query('COMMIT');
  const summary = {at: new Date().toISOString(), clusterId: cluster.id, db: dbName, marker,
    saveId, revision: save.revision, selectedClubs, counts, states, byMonth, clubs, events, extra,
    violations: {unbalanced, missingOutbox}};
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  if (unbalanced.length || missingOutbox.length) process.exitCode = 2;
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  throw error;
} finally {
  client.release();
  await Promise.all([db.end(), admin.end()]);
}

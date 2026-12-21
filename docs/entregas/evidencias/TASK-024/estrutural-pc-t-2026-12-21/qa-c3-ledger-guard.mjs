/* global URL, process */
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';

const official = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
for (const name of ['TEST_DATABASE_URL', 'TEST_MIGRATOR_DATABASE_URL']) {
  const url = new URL(process.env[name]);
  if (!['127.0.0.1', 'localhost'].includes(url.hostname) ||
      url.pathname !== '/gestor_futebol_test') throw new Error(`Unsafe ${name}`);
  url.hostname = '127.0.0.1';
  url.port = '5433';
  process.env[name] = url.toString();
}
const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 2 });
const report = { at: new Date().toISOString(), checks: [] };
let app;
let accountId;
function check(value, name, detail = {}) {
  report.checks.push({ name, passed: Boolean(value), ...detail });
  if (!value) throw new Error(name);
}
async function inventory() {
  return (await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations`)).rows[0];
}
async function reject(name, query, params, code) {
  const client = await pool.connect();
  let observed = null;
  try {
    await client.query('BEGIN');
    await client.query(query, params);
    await client.query('COMMIT');
  } catch (error) {
    observed = error.code;
    await client.query('ROLLBACK');
  } finally { client.release(); }
  check(observed === code, name, { sqlstate: observed, expected: code });
}
try {
  const id = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  report.identity = id;
  check(id.db === 'gestor_futebol_test' && id.role === 'futebas_migrator' &&
    id.port === 5433 && id.cluster === '7719575185206327136' &&
    id.owner === 'futebas_migrator' && id.marker === 'futebas:task-004:test', 'qa-identity');
  report.before = await inventory();
  check(report.before.accounts === 0 && report.before.saves === 0 &&
    report.before.copies === 0 && report.before.migrations === 33, 'qa-empty-and-schema32');
  app = createBackendComposition('test');
  const login = `qa_c3_${randomUUID().replaceAll('-', '')}`;
  await app.authApplication.createInitialAccount(login, randomBytes(24).toString('hex') + 'A!');
  accountId = (await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0].account_id;
  const clubs = (await pool.query('SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id COLLATE "C" LIMIT 2', [official])).rows.map(x => x.id);
  check(clubs.length === 2, 'catalog-clubs-exist');
  const created = await app.savesApplication.create(accountId, randomUUID(), {
    managerName: 'QA C0 Ledger', catalogVersion: official, clubId: clubs[0], slotNumber: 1
  });
  const context = { accountId, saveId: created.save.id };
  for (let i = 0; i < 80 && (await app.savesApplication.get(context))?.status !== 'ready'; i++) {
    await app.worldInitializationWorker.runStep({ saveId: context.saveId });
  }
  check((await app.savesApplication.get(context))?.status === 'ready', 'save-ready');
  const revision = BigInt((await app.savesApplication.get(context)).revision);
  await app.financeApplication.transfer(context, randomUUID(), revision, {
    fromClubId: clubs[0], toClubId: clubs[1], amountCents: '1', gameDate: '2027-01-01',
    sourceType: 'qa-c0', sourceId: randomUUID()
  });
  const tx = (await pool.query(`SELECT transaction_id,event_id,command_id FROM save_finance_transactions
    WHERE account_id=$1 AND save_id=$2 AND source_type='qa-c0'`, [accountId, context.saveId])).rows[0];
  check(Boolean(tx), 'transfer-persisted');
  const entry = (await pool.query(`SELECT * FROM save_finance_entries WHERE account_id=$1 AND save_id=$2
    AND transaction_id=$3 AND entry_number=2`, [accountId, context.saveId, tx.transaction_id])).rows[0];
  check(Boolean(entry), 'second-entry-persisted');
  const explainClient = await pool.connect();
  try {
    await explainClient.query('BEGIN');
    const receiptId = randomUUID();
    const eventId = randomUUID();
    await explainClient.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,
      command_type,schema_version,expected_revision,payload_hash,result)
      SELECT $1,account_id,save_id,$2,command_type,schema_version,expected_revision,payload_hash,result
      FROM command_receipts WHERE account_id=$3 AND save_id=$4 AND command_id=$5`,
    [receiptId, `qa-c3-ri-${receiptId}`, accountId, context.saveId, tx.command_id]);
    await explainClient.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,
      aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
      SELECT $1,account_id,save_id,$2,$2,aggregate_revision+1,0,event_type,schema_version,
        effective_game_date,payload FROM events WHERE account_id=$3 AND save_id=$4 AND event_id=$5`,
    [eventId, receiptId, accountId, context.saveId, tx.event_id]);
    const plan = await explainClient.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT 1 FROM ONLY command_receipts x WHERE account_id=$1 AND save_id=$2 AND command_id=$3
      FOR KEY SHARE OF x`, [accountId, context.saveId, receiptId]);
    const root = plan.rows[0]['QUERY PLAN'][0];
    report.riPlan = { node: root.Plan.Plans?.[0]?.['Node Type'],
      actualMs: root.Plan['Actual Total Time'], rows: root.Plan['Actual Rows'],
      sharedHits: root.Plan['Shared Hit Blocks'] };
    check(report.riPlan.rows === 1, 'ri-key-share-finds-receipt', report.riPlan);
    await explainClient.query('ROLLBACK');
  } finally {
    await explainClient.query('ROLLBACK');
    explainClient.release();
  }
  const key = [accountId, context.saveId, tx.transaction_id];
  await reject('delete-second-entry', `DELETE FROM save_finance_entries WHERE account_id=$1 AND save_id=$2 AND transaction_id=$3 AND entry_number=2`, key, '55000');
  await reject('update-entry-amount', `UPDATE save_finance_entries SET amount_cents=amount_cents+1 WHERE account_id=$1 AND save_id=$2 AND transaction_id=$3 AND entry_number=2`, key, '55000');
  await reject('update-header-amount', `UPDATE save_finance_transactions SET amount_cents=amount_cents+1 WHERE account_id=$1 AND save_id=$2 AND transaction_id=$3`, key, '55000');
  await reject('delete-header', `DELETE FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2 AND transaction_id=$3`, key, '55000');
  await reject('delete-origin-event-cascade', `DELETE FROM events WHERE account_id=$1 AND save_id=$2 AND event_id=$3`,
    [accountId, context.saveId, tx.event_id], '55000');
  await reject('delete-command-receipt-cascade', `DELETE FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_id=$3`,
    [accountId, context.saveId, tx.command_id], '55000');
  await reject('third-slot', `INSERT INTO save_finance_entries(account_id,save_id,transaction_id,source_sha256,entry_number,club_id,account_code,amount_cents,counterparty_club_id)
    VALUES ($1,$2,$3,$4,3,$5,$6,$7,$8)`, [accountId, context.saveId, tx.transaction_id, entry.source_sha256,
      entry.club_id, entry.account_code, entry.amount_cents, entry.counterparty_club_id], '23514');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    await client.query('SAVEPOINT c0_guard');
    let errorCode = null;
    try {
      await client.query(`DELETE FROM save_finance_entries WHERE account_id=$1 AND save_id=$2
        AND transaction_id=$3 AND entry_number=2`, key);
    } catch (error) { errorCode = error.code; }
    check(errorCode === '55000', 'guard-with-immediate-constraints-and-savepoint', { sqlstate: errorCode });
    await client.query('ROLLBACK TO SAVEPOINT c0_guard');
    await client.query('COMMIT');
  } finally { client.release(); }
  const state = (await pool.query(`SELECT count(*)::int rows,coalesce(sum(amount_cents),0)::text cents FROM save_finance_entries
    WHERE account_id=$1 AND save_id=$2 AND transaction_id=$3`, key)).rows[0];
  check(state.rows === 2 && state.cents === '0', 'ledger-still-balanced', state);
} finally {
  try {
    if (app) await app.close();
    if (accountId) await pool.query('DELETE FROM accounts WHERE id=$1', [accountId]);
    report.after = await inventory();
    check(report.after.accounts === report.before?.accounts && report.after.saves === report.before?.saves &&
      report.after.copies === report.before?.copies && report.after.migrations === 33, 'own-fixture-cleaned');
  } catch (error) {
    report.cleanupError = { message: error.message, code: error.code };
  }
  await pool.end();
  await writeFile(new URL('./qa-c3-ledger-guard.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  if (report.cleanupError) process.exitCode = 1;
}

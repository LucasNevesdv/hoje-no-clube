import pg from 'pg';
import process from 'node:process';

const accountId = '00972615-d5ee-452e-b863-c137032ad3ae';
const saveId = '52173bbd-32bd-52df-9afb-ff019a67d71a';
const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
try {
  const { rows: identity } = await pool.query(`SELECT a.id, c.login_normalized, s.manager_name
    FROM accounts a JOIN account_credentials c ON c.account_id=a.id
    JOIN saves s ON s.account_id=a.id WHERE a.id=$1 AND s.id=$2`, [accountId, saveId]);
  if (identity.length !== 1 || !identity[0].login_normalized.startsWith('task024_') ||
      !identity[0].manager_name.startsWith('TASK-024 ')) throw new Error('QA disposable save identity changed');
  const { rows: events } = await pool.query(`SELECT created_event_id FROM save_finance_obligations
    WHERE account_id=$1 AND save_id=$2 LIMIT 1`, [accountId, saveId]);
  const { rows: receipts } = await pool.query(`SELECT command_id FROM save_finance_transactions
    WHERE account_id=$1 AND save_id=$2 LIMIT 1`, [accountId, saveId]);
  const result = { accountId, saveId };
  for (const [name, sql, id] of [
    ['obligationCreatedEvent', `SELECT 1 FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND created_event_id=$3`, events[0]?.created_event_id],
    ['financeTransactionCommand', `SELECT 1 FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2 AND command_id=$3`, receipts[0]?.command_id],
    ['eventCommand', `SELECT 1 FROM events WHERE account_id=$1 AND save_id=$2 AND command_id=$3`, receipts[0]?.command_id],
  ]) {
    if (!id) { result[name] = 'no row'; continue; }
    const { rows } = await pool.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, [accountId, saveId, id]);
    result[name] = rows[0]['QUERY PLAN'][0];
  }
  process.stdout.write(JSON.stringify(result, null, 2));
} finally { await pool.end(); }

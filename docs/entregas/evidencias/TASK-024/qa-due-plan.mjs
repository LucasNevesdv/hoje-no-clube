import pg from 'pg';
import process from 'node:process';

const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
const admin = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 1 });
const client = await pool.connect();
try {
  await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const identity = await client.query(`SELECT s.account_id,s.id AS save_id,s.world_date::text,
    j.processing_date::text, c.login_normalized FROM saves s
    JOIN account_credentials c ON c.account_id=s.account_id
    JOIN save_world_advance_jobs j ON j.account_id=s.account_id AND j.save_id=s.id
    WHERE s.manager_name='TASK-024 crossed' AND j.status='running'`);
  if (identity.rows.length !== 1 || !identity.rows[0].login_normalized.startsWith('task024_'))
    throw new Error('QA crossed workload identity changed');
  const row = identity.rows[0];
  const count = await client.query(`SELECT count(*)::int AS due FROM save_finance_obligations
    WHERE account_id=$1 AND save_id=$2 AND state='scheduled' AND due_date<=$3`,
    [row.account_id,row.save_id,row.processing_date]);
  const plan = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT o.obligation_id,o.account_id,o.save_id,o.club_id,o.direction,o.counterparty_type,
      o.counterparty_id,o.category,o.amount_cents,o.due_date,o.state
    FROM save_finance_obligations o
    WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='scheduled' AND o.due_date<=$3
      AND (($4='external' AND o.direction='receivable' AND o.counterparty_type<>'club')
        OR ($4='payers' AND CASE WHEN o.direction='payable' THEN o.club_id
          ELSE o.counterparty_id END = ANY($5::text[])))
    ORDER BY o.due_date,o.club_id COLLATE "C",o.beneficiary_sort_key COLLATE "C",
      o.beneficiary_id COLLATE "C",o.obligation_id LIMIT $6`,
    [row.account_id,row.save_id,row.processing_date,'external',[],256]);
  const origin = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT event_id,event_type,effective_game_date::text,payload,aggregate_revision::text
    FROM events WHERE account_id=$1 AND save_id=$2
      AND event_type IN ('save.initialization-requested','save.initialization-completed')
    ORDER BY aggregate_revision,event_index`, [row.account_id,row.save_id]);
  const activity = await admin.query(`SELECT pid,state,wait_event_type,wait_event,
    extract(epoch from clock_timestamp()-query_start)::numeric(10,3) AS query_seconds,
    left(query,200) AS query FROM pg_stat_activity
    WHERE datname='gestor_futebol_test' AND pid<>pg_backend_pid() ORDER BY pid`);
  process.stdout.write(JSON.stringify({ at:new Date().toISOString(), identity:{saveId:row.save_id,worldDate:row.world_date,
    processingDate:row.processing_date}, due:count.rows[0].due, plan:plan.rows[0]['QUERY PLAN'][0],
    originPlan:origin.rows[0]['QUERY PLAN'][0], activity:activity.rows},null,2));
} finally {
  await client.query('ROLLBACK');
  client.release();
  await pool.end();
  await admin.end();
}

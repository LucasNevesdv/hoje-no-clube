import pg from 'pg';
import process from 'node:process';
const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
try {
  const { rows } = await pool.query(`SELECT j.id,j.cursor_date::text,j.processing_date::text,j.target_date::text,j.status,j.steps,
    (SELECT count(*)::int FROM save_finance_obligations o WHERE o.save_id=j.save_id) AS obligations,
    (SELECT count(*)::int FROM save_finance_transactions t WHERE t.save_id=j.save_id) AS transactions,
    (SELECT count(*)::int FROM save_finance_obligations o WHERE o.save_id=j.save_id AND o.state='scheduled' AND o.due_date<=j.processing_date) AS due_scheduled,
    (SELECT count(*)::int FROM save_finance_obligations o WHERE o.save_id=j.save_id AND o.state='overdue') AS overdue
    FROM save_world_advance_jobs j ORDER BY j.created_at DESC LIMIT 4`);
  process.stdout.write(`${JSON.stringify(rows)}\n`);
  const activity = await pool.query(`SELECT pid,application_name,state,wait_event_type,wait_event,clock_timestamp()-query_start AS duration,left(query,140) AS query
    FROM pg_stat_activity WHERE datname='gestor_futebol_test' AND pid<>pg_backend_pid()`);
  process.stdout.write(`${JSON.stringify(activity.rows)}\n`);
} finally { await pool.end(); }

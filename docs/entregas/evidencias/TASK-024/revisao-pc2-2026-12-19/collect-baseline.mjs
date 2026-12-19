import {setTimeout} from 'node:timers';
import pg from 'pg';
import process from 'node:process';
import { writeFile } from 'node:fs/promises';
const pool = new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const id = '403f3257-4282-5c3d-aeb4-497b1d3065d3';
try {
  const identity = (await pool.query("SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster")).rows[0];
  if(identity.db!=='gestor_futebol_test'||identity.port!==5435||identity.cluster!=='7719734598140723716') throw new Error('QA identity mismatch');
  for(let i=0;i<900;i++) {
    if(process.env.BASELINE_PARTIAL==='true') break;
    const job=(await pool.query('SELECT status FROM save_world_advance_jobs WHERE save_id=$1',[id])).rows[0];
    if(job?.status==='completed') break;
    if(i===899) throw new Error('Measurement not completed');
    await new Promise(r=>setTimeout(r,500));
  }
  const result={identity,saveId:id};
  for (const [key,sql] of Object.entries({
    job:'SELECT origin_date,target_date,cursor_date,processing_date,steps,status FROM save_world_advance_jobs WHERE save_id=$1',
    world:'SELECT storage_model,source_sha256,world_base_version,rules_version,encode(random_seed,\'hex\') seed,world_date FROM save_worlds WHERE save_id=$1',
    obligations:'SELECT category,source_type,state,count(*)::int rows,sum(amount_cents)::text cents,min(due_date)::text first_due,max(due_date)::text last_due FROM save_finance_obligations WHERE save_id=$1 GROUP BY category,source_type,state ORDER BY 1,2,3',
    transactions:'SELECT transaction_type,count(*)::int rows,sum(amount_cents)::text cents FROM save_finance_transactions WHERE save_id=$1 GROUP BY transaction_type ORDER BY 1',
    ledger:'SELECT count(*)::int rows,sum(amount_cents)::text total,count(DISTINCT club_id)::int clubs FROM save_finance_entries WHERE save_id=$1',
    balances:`SELECT o.club_id,o.opening_balance_cents::text opening,coalesce(sum(e.amount_cents),0)::text cash_delta,(o.opening_balance_cents+coalesce(sum(e.amount_cents),0))::text balance FROM save_finance_openings o LEFT JOIN save_finance_entries e ON e.account_id=o.account_id AND e.save_id=o.save_id AND e.club_id=o.club_id AND e.account_code='cash' WHERE o.save_id=$1 GROUP BY o.club_id,o.opening_balance_cents ORDER BY o.club_id`,
    imbalance:`SELECT count(*)::int invalid FROM (SELECT transaction_id FROM save_finance_entries WHERE save_id=$1 GROUP BY transaction_id HAVING sum(amount_cents)<>0) x`,
    duplicates:`SELECT count(*)::int invalid FROM (SELECT source_type,source_id,installment_number FROM save_finance_obligations WHERE save_id=$1 GROUP BY 1,2,3 HAVING count(*)>1) x`
  })) result[key]=(await pool.query(sql,[id])).rows;
  result.sql=(await pool.query("SELECT queryid::text,query,calls::text,total_exec_time,shared_blks_hit::text,shared_blks_read::text FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) ORDER BY total_exec_time DESC")).rows;
  const suffix=process.env.BASELINE_PARTIAL==='true'?'partial':'integrity';
  await writeFile(`docs/entregas/evidencias/TASK-024/revisao-pc2-2026-12-19/baseline/annual-${suffix}.json`,JSON.stringify(result,null,2));
  process.stdout.write('Baseline annual integrity collected\n');
} finally { await pool.end(); }

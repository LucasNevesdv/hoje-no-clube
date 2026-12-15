import pg from 'pg';
import {appendFileSync} from 'node:fs';
import process from 'node:process';
const pool=new pg.Pool({connectionString:process.env.DATABASE_ADMIN_URL,max:1,application_name:'futebas-qa-pool-observer'});
try {
  const rows=(await pool.query(`SELECT pid,backend_type,application_name,state,wait_event_type,wait_event,
    CASE WHEN query ILIKE 'DELETE FROM accounts%' THEN 'delete-account-cascade'
         WHEN query ILIKE 'SELECT%' THEN 'select'
         WHEN query ILIKE 'INSERT%' THEN 'insert'
         WHEN query ILIKE 'UPDATE%' THEN 'update' ELSE 'other' END AS query_class,
    pg_blocking_pids(pid) AS blocking_pids,
    CASE WHEN xact_start IS NULL THEN NULL ELSE round(1000*extract(epoch FROM clock_timestamp()-xact_start))::bigint END AS xact_age_ms,
    CASE WHEN query_start IS NULL THEN NULL ELSE round(1000*extract(epoch FROM clock_timestamp()-query_start))::bigint END AS query_age_ms
    FROM pg_stat_activity WHERE datname='gestor_futebol_test' AND pid<>pg_backend_pid()
    ORDER BY pid`)).rows;
  const record={at:new Date().toISOString(),experiment:'qa-gate-read-only',rows};
  appendFileSync('docs/entregas/evidencias/TASK-021/diagnostico-pool-pc1/pg-activity.ndjson',JSON.stringify(record)+'\n');
  process.stdout.write(JSON.stringify({at:record.at,sessions:rows.length,states:rows.reduce((m,r)=>(m[r.state]=(m[r.state]??0)+1,m),{})})+'\n');
}finally{await pool.end();}

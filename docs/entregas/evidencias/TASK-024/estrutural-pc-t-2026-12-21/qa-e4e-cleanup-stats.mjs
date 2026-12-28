/* global process, URL */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test'||
   u.username!=='futebas_migrator') throw Error('Unsafe target');
const db=new pg.Client({connectionString:u.toString()});
const result={at:new Date().toISOString()};
try {
  await db.connect();
  const id=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  const counts=(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations`)).rows[0];
  if(id.db!=='gestor_futebol_test'||id.role!=='futebas_migrator'||id.port!==5433||
     id.cluster!=='7719575185206327136'||id.owner!=='futebas_migrator'||
     id.marker!=='futebas:task-004:test'||counts.accounts!==0||counts.saves!==0||
     counts.copies!==0||counts.migrations!==45) throw Error('QA gate failed');
  result.identity=id;result.counts=counts;
  result.statements=(await db.query(`SELECT calls::text,total_exec_time,mean_exec_time,
    rows::text,shared_blks_hit::text,shared_blks_read::text,left(query,700) query
    FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database
      WHERE datname=current_database()) AND query ILIKE '%save_finance_ai_payroll_details%'
      AND (query ILIKE '%DELETE%' OR query ILIKE '%deleted_rows%')
    ORDER BY total_exec_time DESC LIMIT 20`)).rows;
  result.functions=(await db.query(`SELECT funcname,calls::text,total_time,self_time
    FROM pg_stat_user_functions WHERE funcname LIKE '%ai_payroll%'
    ORDER BY total_time DESC LIMIT 15`)).rows;
  result.deletes=(await db.query(`SELECT calls::text,total_exec_time,mean_exec_time,
    rows::text,left(query,500) query FROM pg_stat_statements
    WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database())
      AND query ILIKE 'DELETE%'
    ORDER BY total_exec_time DESC LIMIT 20`)).rows;
}finally{await db.end();await writeFile(
  'docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4e-cleanup-stats.json',
  JSON.stringify(result,null,2));}

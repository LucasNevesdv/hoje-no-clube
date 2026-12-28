/* global process */
import pg from 'pg';import { writeFile } from 'node:fs/promises';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw new Error('unsafe target');
const pool=new pg.Pool({connectionString:u.toString(),max:1});
try{
 const id=(await pool.query(`SELECT current_database() db,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster,
 shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 if(id.db!=='gestor_futebol_test'||id.port!==5433||id.cluster!=='7719575185206327136'||id.marker!=='futebas:task-004:test')throw new Error('identity');
 const fk=(await pool.query(`SELECT calls,total_exec_time,mean_exec_time,rows,query
 FROM pg_stat_statements WHERE query ILIKE '%ONLY "public"."command_receipts"%'
 ORDER BY total_exec_time DESC LIMIT 10`)).rows;
 const indexes=(await pool.query(`SELECT relname,indexrelname,idx_scan,idx_tup_read,idx_tup_fetch
 FROM pg_stat_user_indexes WHERE relname IN ('command_receipts','events','event_outbox') ORDER BY relname,indexrelname`)).rows;
 const counts=(await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT count(*)::int FROM finance_validation_queue) queue,(SELECT count(*)::int FROM finance_validation_arm) arm`)).rows[0];
 await writeFile(new URL('./qa-e3-fk-stat-snapshot.json',import.meta.url),JSON.stringify({at:new Date().toISOString(),id,counts,fk,indexes},null,2)+'\n');
}finally{await pool.end();}

/* global process, URL */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const label=process.argv[2];
if(!/^(pre|post)-(10k|20k|5k)$/.test(label??''))throw Error('Invalid label');
const url=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(url.hostname!=='127.0.0.1'||url.port!=='5433'||url.pathname!=='/gestor_futebol_test'||
  url.username!=='futebas_migrator')throw Error('Unsafe QA URL');
const db=new pg.Client({connectionString:url.toString()});
const report={at:new Date().toISOString(),label};
try{
 await db.connect();
 const id=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
   (SELECT system_identifier::text FROM pg_control_system()) cluster,
   pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
   FROM pg_database WHERE datname=current_database()`)).rows[0];
 const counts=(await db.query(`SELECT
   (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
   (SELECT count(*)::int FROM save_recovery_copies) copies,
   (SELECT count(*)::int FROM schema_migrations) migrations,
   (SELECT count(*)::int FROM catalog_players WHERE
    source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players,
   (SELECT count(*)::int FROM finance_validation_queue) queue,
   (SELECT count(*)::int FROM finance_validation_arm) arm`)).rows[0];
 const sessions=(await db.query(`SELECT count(*)::int n FROM pg_stat_activity
   WHERE datname=current_database() AND pid<>pg_backend_pid()`)).rows[0].n;
 report.id=id;report.counts=counts;report.sessions=sessions;
 if(id.db!=='gestor_futebol_test'||id.role!=='futebas_migrator'||id.port!==5433||
   id.cluster!=='7719575185206327136'||id.owner!=='futebas_migrator'||
   id.marker!=='futebas:task-004:test'||counts.accounts!==0||counts.saves!==0||
   counts.copies!==0||counts.migrations!==45||counts.players!==78405||
   counts.queue!==0||counts.arm!==0||sessions!==0)throw Error('QA pre/postflight failed');
}finally{
 await db.end();
 await writeFile(`docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4c-chunk-${label}.json`,
   JSON.stringify(report,null,2));
}

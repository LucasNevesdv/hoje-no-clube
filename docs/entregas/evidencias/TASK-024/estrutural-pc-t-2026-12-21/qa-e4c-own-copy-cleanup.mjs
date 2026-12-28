/* global process, URL */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const saveId='3a90c182-0608-5752-88da-c79346df8660';
const url=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(url.hostname!=='127.0.0.1'||url.port!=='5433'||url.pathname!=='/gestor_futebol_test'||
   url.username!=='futebas_migrator')throw Error('Unsafe target');
const db=new pg.Client({connectionString:url.toString()});
const report={at:new Date().toISOString(),saveId};
try{
  await db.connect();
  const id=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  const counts=(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations`)).rows[0];
  const copies=(await db.query(`SELECT id,destination,source_save_id,source_account_id,status,
    created_at::text FROM save_recovery_copies WHERE source_save_id=$1`,[saveId])).rows;
  report.preflight={id,counts,copies};
  if(id.db!=='gestor_futebol_test'||id.role!=='futebas_migrator'||id.port!==5433||
     id.cluster!=='7719575185206327136'||id.owner!=='futebas_migrator'||
     id.marker!=='futebas:task-004:test'||counts.accounts!==0||counts.saves!==0||
     counts.copies!==1||counts.migrations!==45||copies.length!==1||
     copies[0].source_save_id!==saveId||!copies[0].destination.startsWith('qa-revenue-')||
     copies[0].status!=='diagnostic')throw Error('Own-copy identity ambiguous');
  const removed=await db.query(`DELETE FROM save_recovery_copies WHERE id=$1 AND source_save_id=$2
    AND destination=$3 AND status='diagnostic' RETURNING id`,
    [copies[0].id,saveId,copies[0].destination]);
  if(removed.rowCount!==1)throw Error('Own-copy cleanup failed');
  report.postflight=(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations`)).rows[0];
  if(report.postflight.accounts!==0||report.postflight.saves!==0||
     report.postflight.copies!==0||report.postflight.migrations!==45)throw Error('Postflight failed');
}finally{
  await db.end();
  await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4c-own-copy-cleanup.json',
    JSON.stringify(report,null,2));
}

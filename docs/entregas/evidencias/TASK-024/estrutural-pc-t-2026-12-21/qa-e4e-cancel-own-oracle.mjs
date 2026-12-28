/* global process, URL */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test'||
  u.username!=='futebas_migrator') throw Error('Unsafe QA target');
const db=new pg.Client({connectionString:u.toString()});
const report={at:new Date().toISOString()};
try {
  await db.connect();
  const i=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  if(i.db!=='gestor_futebol_test'||i.role!=='futebas_migrator'||i.port!==5433||
    i.cluster!=='7719575185206327136'||i.owner!=='futebas_migrator'||
    i.marker!=='futebas:task-004:test') throw Error('Identity failed');
  const target=(await db.query(`SELECT pid,application_name,state,
    EXTRACT(epoch FROM clock_timestamp()-query_start) age_seconds,query
    FROM pg_stat_activity WHERE pid=8108 AND datname=current_database()`)).rows[0];
  if(!target||target.application_name!=='task024-e4-e4e-noidx'||
     target.state!=='active'||target.age_seconds<60||
     !target.query.startsWith('WITH expected AS')||
     !target.query.includes('catalog_players')) throw Error('Own oracle target mismatch');
  report.target={pid:target.pid,application_name:target.application_name,
    state:target.state,ageSeconds:target.age_seconds};
  report.canceled=(await db.query('SELECT pg_cancel_backend($1) canceled',[target.pid])).rows[0].canceled;
}finally{await db.end();await writeFile(
 'docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4e-cancel-own-oracle.json',
 JSON.stringify(report,null,2));}

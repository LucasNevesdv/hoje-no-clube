/* global process */
import pg from 'pg';import {writeFile} from 'node:fs/promises';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw Error('target');
const p=new pg.Pool({connectionString:u.toString(),max:1});try{
 const id=(await p.query(`SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
 shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 if(id.db!=='gestor_futebol_test'||id.port!==5433||id.cluster!=='7719575185206327136'||id.marker!=='futebas:task-004:test')throw Error('identity');
 const index=(await p.query(`SELECT indexname,indexdef FROM pg_indexes WHERE tablename='save_finance_ai_payroll_groups'
 AND indexname='save_finance_ai_payroll_groups_group_lookup_idx'`)).rows[0];
 const migration=(await p.query(`SELECT version,checksum FROM schema_migrations WHERE version='0042_ai_payroll_header_lookup'`)).rows[0];
 const counts=(await p.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT count(*)::int FROM finance_validation_queue) queue,
 (SELECT count(*)::int FROM finance_validation_arm) arm`)).rows[0];
 if(!index||!migration||Object.values(counts).some(v=>v!==0))throw Error('postflight/index/migration');
 await writeFile(new URL('./qa-e4b-m42-index-check.json',import.meta.url),JSON.stringify({id,index,migration,counts},null,2)+'\n');
}finally{await p.end();}

/* global URL, process, console */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const u=new URL(process.env.DATABASE_ADMIN_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/postgres'||u.username!=='postgres')throw new Error('target');
u.pathname='/gestor_futebol_test';
const pool=new pg.Pool({connectionString:u.toString(),max:1});
const names=['auto_explain.log_min_duration','auto_explain.log_nested_statements','auto_explain.log_analyze',
  'auto_explain.log_buffers','auto_explain.log_parameter_max_length'];
const client=await pool.connect();
try{
 await client.query('BEGIN');
 const id=(await client.query(`SELECT current_database() db,current_user role,inet_server_port() port,
   (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
   shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 const count=(await client.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
   (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
   (SELECT count(*)::int FROM schema_migrations) migrations,
   (SELECT count(*)::int FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players`)).rows[0];
 const active=(await client.query(`SELECT pid,datname,application_name FROM pg_stat_activity
   WHERE backend_type='client backend' AND pid<>pg_backend_pid()`)).rows;
 if(id.db!=='gestor_futebol_test'||id.role!=='postgres'||id.port!==5433||id.cluster!=='7719575185206327136'||
   id.owner!=='futebas_migrator'||id.marker!=='futebas:task-004:test'||count.accounts!==0||count.saves!==0||
   count.copies!==0||count.migrations!==35||count.players!==78405||active.length)throw new Error('preflight');
 await client.query("LOAD 'auto_explain'");
 const beforeSettings=(await client.query(`SELECT setconfig FROM pg_db_role_setting
   WHERE setdatabase=(SELECT oid FROM pg_database WHERE datname='gestor_futebol_test')
   AND setrole=(SELECT oid FROM pg_roles WHERE rolname='futebas_app')`)).rows;
 const beforePriv=(await client.query(`SELECT name,has_parameter_privilege('futebas_app',name,'SET') allowed
   FROM unnest($1::text[]) name`,[names])).rows;
 if(beforeSettings.length||beforePriv.some(r=>r.allowed))throw new Error('existing settings or grants');
 await client.query("ALTER ROLE futebas_app IN DATABASE gestor_futebol_test SET session_preload_libraries='auto_explain'");
 for(const name of names)await client.query(`GRANT SET ON PARAMETER "${name}" TO futebas_app`);
 const afterPriv=(await client.query(`SELECT name,has_parameter_privilege('futebas_app',name,'SET') allowed
   FROM unnest($1::text[]) name`,[names])).rows;
 if(afterPriv.some(r=>!r.allowed))throw new Error('grant verification');
 await client.query('COMMIT');
 const report={at:new Date().toISOString(),id,count,beforeSettings,beforePriv,afterPriv,
   scope:'QA 5433 role futebas_app in gestor_futebol_test; temporary, rollback script required'};
 await writeFile(new URL('./qa-e1-auto-explain-enabled.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({enabled:true,scope:report.scope}));
}catch(error){await client.query('ROLLBACK');throw error;}
finally{client.release();await pool.end();}

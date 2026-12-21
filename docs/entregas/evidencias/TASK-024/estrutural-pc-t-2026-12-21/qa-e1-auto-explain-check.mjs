/* global URL, process, console */
import pg from 'pg';
const u=new URL(process.env.TEST_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test'||u.username!=='futebas_app')throw new Error('target');
const p=new pg.Pool({connectionString:u.toString(),max:1});
const c=await p.connect();
try{
 const id=(await c.query(`SELECT current_database() db,current_user role,inet_server_port() port,
   (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
   shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 if(id.db!=='gestor_futebol_test'||id.role!=='futebas_app'||id.port!==5433||id.cluster!=='7719575185206327136'||
   id.owner!=='futebas_migrator'||id.marker!=='futebas:task-004:test')throw new Error('identity');
 await c.query('BEGIN');
 const before=(await c.query(`SELECT name,setting FROM pg_settings WHERE name LIKE 'auto_explain.%' ORDER BY name`)).rows;
 if(before.length<10)throw new Error('not preloaded');
 for(const command of ["SET LOCAL auto_explain.log_min_duration='0'","SET LOCAL auto_explain.log_nested_statements='on'",
   "SET LOCAL auto_explain.log_analyze='on'","SET LOCAL auto_explain.log_buffers='on'",
   "SET LOCAL auto_explain.log_parameter_max_length='0'"])await c.query(command);
 const after=(await c.query(`SELECT name,setting FROM pg_settings WHERE name IN
   ('auto_explain.log_min_duration','auto_explain.log_nested_statements','auto_explain.log_analyze',
    'auto_explain.log_buffers','auto_explain.log_parameter_max_length') ORDER BY name`)).rows;
 console.log(JSON.stringify({id,before:before.length,after}));
}finally{await c.query('ROLLBACK');c.release();await p.end();}

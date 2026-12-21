/* global URL, process, console */
import pg from 'pg';
const u=new URL(process.env.DATABASE_ADMIN_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/postgres'||u.username!=='postgres')throw new Error('target');
u.pathname='/gestor_futebol_test';
const p=new pg.Pool({connectionString:u.toString(),max:1});
try{
 const id=(await p.query(`SELECT current_database() db,current_user role,inet_server_port() port,
   (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
   shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 if(id.db!=='gestor_futebol_test'||id.role!=='postgres'||id.port!==5433||id.cluster!=='7719575185206327136'||
   id.owner!=='futebas_migrator'||id.marker!=='futebas:task-004:test')throw new Error('identity');
 const client=await p.connect();
 try{await client.query('BEGIN');await client.query("LOAD 'auto_explain'");
 const settings=(await client.query(`SELECT setconfig FROM pg_db_role_setting
   WHERE setdatabase=(SELECT oid FROM pg_database WHERE datname='gestor_futebol_test')
   AND setrole=(SELECT oid FROM pg_roles WHERE rolname='futebas_app')`)).rows;
 const names=['auto_explain.log_min_duration','auto_explain.log_nested_statements','auto_explain.log_analyze',
   'auto_explain.log_buffers','auto_explain.log_parameter_max_length'];
 const privileges=(await client.query(`SELECT name,has_parameter_privilege('futebas_app',name,'SET') allowed
   FROM unnest($1::text[]) name`,[names])).rows;
 console.log(JSON.stringify({id,settings,privileges}));
 }finally{await client.query('ROLLBACK');client.release();}
}finally{await p.end();}

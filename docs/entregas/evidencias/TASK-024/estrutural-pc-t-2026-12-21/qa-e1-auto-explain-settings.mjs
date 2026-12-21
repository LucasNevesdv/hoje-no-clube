/* global URL, process, console */
import pg from 'pg';
const u=new URL(process.env.DATABASE_ADMIN_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/postgres'||u.username!=='postgres')throw new Error('target');
u.pathname='/gestor_futebol_test';
const pool=new pg.Pool({connectionString:u.toString(),max:1});
try{
 const id=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
   (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
   shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 if(id.db!=='gestor_futebol_test'||id.role!=='postgres'||id.port!==5433||
   id.cluster!=='7719575185206327136'||id.owner!=='futebas_migrator'||id.marker!=='futebas:task-004:test')throw new Error('identity');
 const client=await pool.connect();
 try{await client.query('BEGIN');await client.query("LOAD 'auto_explain'");
   const rows=(await client.query(`SELECT name,context,setting FROM pg_settings WHERE name LIKE 'auto_explain.%' ORDER BY name`)).rows;
   console.log(JSON.stringify({id,rows}));
 }finally{await client.query('ROLLBACK');client.release();}
}finally{await pool.end();}

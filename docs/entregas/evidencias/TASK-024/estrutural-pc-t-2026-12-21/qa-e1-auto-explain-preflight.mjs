/* global URL, process, console */
import pg from 'pg';
const u=new URL(process.env.TEST_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test'||u.username!=='futebas_app')throw new Error('target');
const pool=new pg.Pool({connectionString:u.toString(),max:1});
try{
  const id=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  if(id.db!=='gestor_futebol_test'||id.role!=='futebas_app'||id.port!==5433||
     id.cluster!=='7719575185206327136'||id.owner!=='futebas_migrator'||id.marker!=='futebas:task-004:test')throw new Error('identity');
  let load;
  const client=await pool.connect();
  try{await client.query('BEGIN');await client.query("LOAD 'auto_explain'");load={allowed:true};}
  catch(error){load={allowed:false,sqlstate:error.code,message:error.message};}
  finally{await client.query('ROLLBACK');client.release();}
  console.log(JSON.stringify({id,load}));
}finally{await pool.end();}

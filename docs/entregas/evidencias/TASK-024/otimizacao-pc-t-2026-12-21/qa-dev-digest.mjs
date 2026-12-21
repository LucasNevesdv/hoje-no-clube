/* global process, console */
import pg from 'pg';
const pool=new pg.Pool({connectionString:process.env.MIGRATOR_DATABASE_URL,max:1});
try{
 const {rows:[identity]}=await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`);
 if(identity.db!=='gestor_futebol_dev'||identity.role!=='futebas_migrator'||identity.port!==5433||identity.cluster!=='7719575185206327136')throw Error('QA dev identity mismatch');
 const {rows:[state]}=await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
  (SELECT md5(coalesce(string_agg(row_to_json(s)::text,'|' ORDER BY s.id),'')) FROM saves s) saves_digest,
  (SELECT md5(coalesce(string_agg(row_to_json(w)::text,'|' ORDER BY w.save_id),'')) FROM save_worlds w) worlds_digest`);
 console.log(JSON.stringify({at:new Date().toISOString(),identity,state}));
}finally{await pool.end()}

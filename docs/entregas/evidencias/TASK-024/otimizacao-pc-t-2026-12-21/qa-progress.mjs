/* global process, console */
import pg from 'pg';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
try{
 const {rows:[id]}=await pool.query(`SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`);
 if(id.db!=='gestor_futebol_test'||id.port!==5433||id.cluster!=='7719575185206327136')throw Error('QA identity mismatch');
 const {rows}=await pool.query(`SELECT j.status,j.cursor_date::text,j.processing_date::text,j.steps,w.world_date::text world_date,
  (SELECT count(*)::int FROM save_finance_obligations o WHERE o.account_id=j.account_id AND o.save_id=j.save_id) obligations,
  (SELECT count(*)::int FROM save_finance_transactions t WHERE t.account_id=j.account_id AND t.save_id=j.save_id) transactions
  FROM save_world_advance_jobs j JOIN save_worlds w ON w.account_id=j.account_id AND w.save_id=j.save_id ORDER BY j.created_at DESC LIMIT 2`);
 console.log(JSON.stringify({at:new Date().toISOString(),jobs:rows}));
}finally{await pool.end()}

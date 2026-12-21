/* global process, console */
import pg from 'pg';
const pool = new pg.Pool({connectionString: process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
try {
  const {rows:[r]}=await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_size_pretty(pg_database_size(current_database())) database_size,
    pg_current_wal_lsn()::text wal_lsn,to_regclass('pg_stat_statements')::text pg_stat_statements`);
  if(r.db!=='gestor_futebol_test'||r.role!=='futebas_migrator'||r.port!==5433||r.cluster!=='7719575185206327136')throw Error('QA identity mismatch');
  const {rows:activity}=await pool.query(`SELECT state,count(*)::int n FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() GROUP BY state`);
  console.log(JSON.stringify({at:new Date().toISOString(),...r,activity}));
}finally{await pool.end()}

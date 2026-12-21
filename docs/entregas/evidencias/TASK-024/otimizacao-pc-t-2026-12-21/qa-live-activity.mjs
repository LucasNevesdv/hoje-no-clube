/* global process,console */
import pg from 'pg';
const p=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
try{const {rows}=await p.query(`SELECT state,wait_event_type,wait_event,round(extract(epoch from clock_timestamp()-query_start)::numeric,1) query_age_s,
  round(extract(epoch from clock_timestamp()-xact_start)::numeric,1) xact_age_s,
  left(regexp_replace(query,'\\s+',' ','g'),110) query_prefix
  FROM pg_stat_activity WHERE datname='gestor_futebol_test' AND pid<>pg_backend_pid()`);
 console.log(JSON.stringify(rows));}finally{await p.end()}

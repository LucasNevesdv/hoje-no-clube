/* global process, URL */
import pg from 'pg';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test'||
   u.username!=='futebas_migrator') throw Error('Unsafe target');
const c=new pg.Client({connectionString:u.toString(),application_name:'qa-e4e-activity'});
try {await c.connect();const r=await c.query(`SELECT pid,application_name,state,
  wait_event_type,wait_event,clock_timestamp()-xact_start xact_age,
  left(query,250) query FROM pg_stat_activity WHERE datname=current_database()
  AND pid<>pg_backend_pid() ORDER BY pid`);process.stdout.write(JSON.stringify(r.rows));}
finally{await c.end();}

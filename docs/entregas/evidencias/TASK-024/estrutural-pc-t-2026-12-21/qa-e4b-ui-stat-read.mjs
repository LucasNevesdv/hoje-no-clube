/* global process */
import pg from 'pg';
import {writeFile} from 'node:fs/promises';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw Error('unsafe-target');
const db=new pg.Client({connectionString:u.toString()});
try{
 await db.connect();
 const id=(await db.query(`SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 if(id.db!=='gestor_futebol_test'||id.port!==5433||id.cluster!=='7719575185206327136'||id.marker!=='futebas:task-004:test')throw Error('identity');
 const top=(await db.query(`SELECT calls,round(total_exec_time::numeric,3) total_ms,round(mean_exec_time::numeric,3) mean_ms,rows,left(query,600) query FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 30`)).rows;
 await writeFile(new URL('./qa-e4b-ui-stat-read.json',import.meta.url),JSON.stringify({at:new Date().toISOString(),id,top},null,2)+'\n');
}finally{await db.end();}

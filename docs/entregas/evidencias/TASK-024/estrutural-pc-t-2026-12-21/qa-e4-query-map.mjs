/* global URL, process */
import pg from 'pg';
import { readFile, writeFile } from 'node:fs/promises';
const folder=new URL('./e4-payload-annual-clean/',import.meta.url);
const snapshot=JSON.parse(await readFile(new URL('annual-sql.json',folder)));
const ids=snapshot.after.rows.slice(0,30).map(row=>row.queryid);
const u=new URL(process.env.DATABASE_ADMIN_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/postgres'||u.username!=='postgres')throw new Error('admin target');
u.pathname='/gestor_futebol_test';
const pool=new pg.Pool({connectionString:u.toString(),max:1});
try{
  const id=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  if(id.db!=='gestor_futebol_test'||id.role!=='postgres'||id.port!==5433||
    id.cluster!=='7719575185206327136'||id.owner!=='futebas_migrator'||id.marker!=='futebas:task-004:test')throw new Error('identity');
  const rows=(await pool.query(`SELECT queryid::text,query FROM pg_stat_statements
    WHERE dbid=(SELECT oid FROM pg_database WHERE datname='gestor_futebol_test')
      AND queryid::text=ANY($1::text[])`,[ids])).rows;
  const byId=new Map(rows.map(row=>[row.queryid,row.query]));
  const mapped=snapshot.after.rows.slice(0,30).map(row=>({...row,query:byId.get(row.queryid)??null}));
  await writeFile(new URL('query-map.json',folder),JSON.stringify({at:new Date().toISOString(),identity:id,
    note:'Query text looked up after the exclusive window; timings are the immediately captured snapshot.',mapped},null,2)+'\n');
}finally{await pool.end();}

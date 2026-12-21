import pg from 'pg';
const url=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(url.hostname!=='127.0.0.1'||url.port!=='5433'||url.pathname!=='/gestor_futebol_test') throw Error('Unsafe target');
const client=new pg.Client({connectionString:url.toString()});
try{
 await client.connect();
 const result=await client.query(`SELECT name,setting,context,source FROM pg_settings
  WHERE name LIKE 'pg_stat_statements.%' OR name IN ('track_functions','track_activities','track_counts') ORDER BY name`);
 console.log(JSON.stringify(result.rows));
}finally{await client.end();}

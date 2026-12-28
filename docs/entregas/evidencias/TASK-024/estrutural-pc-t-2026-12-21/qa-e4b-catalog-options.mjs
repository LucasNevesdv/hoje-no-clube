/* global process */
import pg from 'pg';import {writeFile} from 'node:fs/promises';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw Error('target');
const p=new pg.Pool({connectionString:u.toString(),max:1});try{
 const id=(await p.query(`SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
 shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 if(id.db!=='gestor_futebol_test'||id.port!==5433||id.cluster!=='7719575185206327136'||id.marker!=='futebas:task-004:test')throw Error('identity');
 const rows=(await p.query(`SELECT c.source_sha256,count(DISTINCT c.id)::int clubs,count(pl.id)::int players
 FROM catalog_clubs c LEFT JOIN catalog_players pl ON pl.source_sha256=c.source_sha256 AND pl.club_id=c.id
 GROUP BY c.source_sha256 HAVING count(DISTINCT c.id)<=20 ORDER BY clubs DESC,players DESC LIMIT 15`)).rows;
 await writeFile(new URL('./qa-e4b-catalog-options.json',import.meta.url),JSON.stringify({id,rows},null,2)+'\n');
}finally{await p.end();}

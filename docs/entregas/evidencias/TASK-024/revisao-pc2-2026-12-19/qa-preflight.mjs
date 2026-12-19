import console from 'node:console';
import {URL} from 'node:url';
import process from 'node:process';
import {writeFile} from 'node:fs/promises';
import {evidencePath} from './qa-artifacts.mjs';
import pg from 'pg';
const url=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(url.hostname!=='127.0.0.1'||url.port!=='5437'||url.pathname!=='/gestor_futebol_test')throw Error('Unsafe destination');
const db=new pg.Pool({connectionString:url.toString(),max:1});
try{const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
 shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
if(identity.cluster!=='7720998529297593604'||identity.role!=='futebas_migrator'||identity.owner!=='futebas_migrator'||identity.marker!=='futebas:task-004:test')throw Error('Identity mismatch');
const counts=(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT count(*)::int FROM catalog_players) players,
 (SELECT count(*)::int FROM catalog_world_player_base) prepared_players`)).rows[0];
const migrations=(await db.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;
const path=evidencePath('qa-preflight.json');await writeFile(path,JSON.stringify({at:new Date().toISOString(),identity,counts,migrations},null,2));
console.info(JSON.stringify({identity,counts,migrations:migrations.length,evidence:path}));
}finally{await db.end();}

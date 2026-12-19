import {URL} from 'node:url';
import process from 'node:process';
import pg from 'pg';
import {readdir,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

export async function verifyMigrationInventory(pool) {
  const directory=new URL('../../../../../backend/migrations/',import.meta.url);
  const names=(await readdir(directory)).filter(name=>/^\d{4}_[a-z0-9_-]+\.sql$/i.test(name)).sort();
  if(!names.length)throw Error('Versioned migration inventory empty');
  const expected=await Promise.all(names.map(async name=>({version:name.slice(0,-4),
    checksum:createHash('sha256').update(await readFile(new URL(name,directory))).digest('hex')})));
  const actual=(await pool.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;
  if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Applied migrations differ from versioned inventory; stop before fixture writes');
  return actual;
}

export const expectedPort = Number(process.env.QA_EXPECTED_PORT);
export const expectedCluster = process.env.QA_EXPECTED_CLUSTER_ID;
if (process.env.QA_EXECUTION_AUTHORIZED !== 'task024-pc2-isolated' || expectedPort !== 5437 || !/^\d+$/.test(expectedCluster ?? '')) {
  throw Error('QA execution not explicitly authorized for verified isolated PC2 cluster');
}
for (const name of ['TEST_DATABASE_URL', 'TEST_MIGRATOR_DATABASE_URL']) {
  const url = new URL(process.env[name] ?? '');
  if (!['127.0.0.1', 'localhost'].includes(url.hostname) || Number(url.port) !== expectedPort || url.pathname !== '/gestor_futebol_test') {
    throw Error(`Unsafe QA destination: ${name}`);
  }
}
const guardPool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
try {
  const { rows: [identity] } = await guardPool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (identity.cluster !== expectedCluster || identity.port !== expectedPort || identity.db !== 'gestor_futebol_test' ||
      identity.role !== 'futebas_migrator' || identity.owner !== 'futebas_migrator' || identity.marker !== 'futebas:task-004:test') {
    throw Error('QA database identity/owner/marker mismatch');
  }
  await verifyMigrationInventory(guardPool);
} finally { await guardPool.end(); }

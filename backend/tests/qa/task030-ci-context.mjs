import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { appendFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { URL } from 'node:url';
import pg from 'pg';

// This read-only helper is exclusive to the ordinary workflow's disposable Linux service.
// It cannot authorize the preserved Windows instance on PC T.
assert.equal(process.platform, 'linux');
assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
assert.equal(process.env.GITHUB_REPOSITORY?.toLowerCase(), 'lucasnevesdv/hoje-no-clube');
assert.ok(process.env.GITHUB_ENV && process.env.RUNNER_TEMP);
assert.ok(resolve(process.env.GITHUB_ENV).startsWith(resolve(process.env.RUNNER_TEMP) + sep));
for (const [name, role, database] of [
  ['DATABASE_ADMIN_URL', 'postgres', 'postgres'],
  ['MIGRATOR_DATABASE_URL', 'futebas_migrator', 'gestor_futebol_dev'],
  ['DATABASE_URL', 'futebas_app', 'gestor_futebol_dev'],
  ['TEST_MIGRATOR_DATABASE_URL', 'futebas_migrator', 'gestor_futebol_test'],
  ['TEST_DATABASE_URL', 'futebas_app', 'gestor_futebol_test']
]) {
  const url = new URL(process.env[name]);
  assert.equal(url.hostname, '127.0.0.1'); assert.equal(url.port, '5432');
  assert.equal(url.username, role); assert.equal(url.pathname, '/' + database);
}
const admin = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 1 });
try {
  const identity = (await admin.query("SELECT inet_server_port()::int AS port,system_identifier::text AS id FROM pg_control_system()")).rows[0];
  assert.equal(identity.port, 5432); assert.match(identity.id, /^\d+$/);
  const databases = (await admin.query("SELECT datname,pg_get_userbyid(datdba) AS owner,shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname IN ('gestor_futebol_dev','gestor_futebol_test') ORDER BY datname")).rows;
  assert.deepEqual(databases, [
    { datname: 'gestor_futebol_dev', owner: 'futebas_migrator', marker: 'futebas:task-004:development' },
    { datname: 'gestor_futebol_test', owner: 'futebas_migrator', marker: 'futebas:task-004:test' }
  ]);
  appendFileSync(process.env.GITHUB_ENV, `TASK030_QA_PORT=5432\nTASK030_QA_CLUSTER_ID=${identity.id}\nTASK030_EPHEMERAL_GITHUB_QA=1\n`);
  console.log('TASK-030 browser context verified against the disposable GitHub-hosted Linux PostgreSQL service.');
} finally { await admin.end(); }

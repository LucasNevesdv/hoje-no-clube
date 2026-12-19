/* global process, URL, performance */
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import pg from 'pg';

const expected = {
  host: '127.0.0.1', port: '5438', database: 'gestor_futebol_test',
  cluster: '7721002215889191840', role: 'futebas_migrator', owner: 'futebas_migrator',
  marker: 'futebas:task-004:test', catalog: 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'
};
const mode = process.env.WORLD_TIME_CALENDAR_TYPE;
if (!['annual', 'crossed'].includes(mode)) throw new Error('Benchmark mode must be annual or crossed');
const evidenceDir = resolve(process.env.WORLD_TIME_EVIDENCE_DIR ?? '');
if (!evidenceDir.includes('benchmark-patch-2026-12-19')) throw new Error('Unexpected evidence directory');

function pinUrl(key, role) {
  const value = process.env[key];
  if (!value) throw new Error(`${key} is missing`);
  const url = new URL(value);
  if (!['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error(`${key} is not local`);
  if (decodeURIComponent(url.username) !== role || decodeURIComponent(url.pathname.slice(1)) !== expected.database) {
    throw new Error(`${key} role/database mismatch`);
  }
  url.hostname = expected.host;
  url.port = expected.port;
  url.pathname = `/${expected.database}`;
  process.env[key] = url.toString();
}

pinUrl('TEST_DATABASE_URL', 'futebas_app');
pinUrl('TEST_MIGRATOR_DATABASE_URL', expected.role);
const runtime = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
const migrator = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
let identity;
try {
  const result = await migrator.query(`SELECT current_database() AS db, current_user AS role,
    inet_server_port() AS port, (SELECT system_identifier::text FROM pg_control_system()) AS cluster,
    pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker
    FROM pg_database WHERE datname=current_database()`);
  identity = result.rows[0];
  if (identity.db !== expected.database || identity.role !== expected.role || identity.port !== Number(expected.port) ||
      identity.cluster !== expected.cluster || identity.owner !== expected.owner || identity.marker !== expected.marker) {
    throw new Error('QA cluster identity/owner/marker mismatch; no test launched');
  }
  const appIdentity = (await runtime.query(`SELECT current_database() AS db, current_user AS role, inet_server_port() AS port`)).rows[0];
  if (appIdentity.db !== expected.database || appIdentity.role !== 'futebas_app' || appIdentity.port !== Number(expected.port)) {
    throw new Error('QA runtime connection identity mismatch; no test launched');
  }
  const counts = (await migrator.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
    (SELECT count(*)::int FROM catalog_clubs WHERE source_sha256=$1) official_clubs,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) official_matches,
    (SELECT count(*)::int FROM catalog_world_base_versions WHERE source_sha256=$1 AND projection_version=1) official_projections`, [expected.catalog])).rows[0];
  if (counts.accounts !== 0 || counts.saves !== 0 || counts.copies !== 0 || counts.migrations !== 30 ||
      counts.official_players !== 78405 || counts.official_clubs !== 3326 || counts.official_matches !== 8232 || counts.official_projections !== 1) {
    throw new Error('QA inventory/catalog preflight mismatch; no test launched');
  }
  await mkdir(evidenceDir, { recursive: true });
  const startedAt = new Date().toISOString();
  const started = performance.now();
  const child = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'test:world-time:official'], {
    cwd: process.cwd(), env: process.env, stdio: 'inherit', shell: process.platform === 'win32'
  });
  const report = {
    mode, startedAt, endedAt: new Date().toISOString(), elapsedMs: Math.round(performance.now() - started),
    exitStatus: child.status, signal: child.signal,
    identity: { db: identity.db, role: identity.role, port: identity.port, cluster: identity.cluster, owner: identity.owner, marker: identity.marker },
    runtime: { db: appIdentity.db, role: appIdentity.role, port: appIdentity.port },
    preflight: counts
  };
  await writeFile(resolve(evidenceDir, 'launcher-preflight-and-timing.json'), `${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = child.status ?? 1;
} finally {
  await Promise.all([runtime.end(), migrator.end()]);
}

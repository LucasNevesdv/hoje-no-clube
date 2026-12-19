import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import process from 'node:process';
import pg from 'pg';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.js';
import { PostgresSaveRecovery } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js';
import { expectedCluster, expectedPort } from './qa-guard.mjs';
import { evidencePath } from './qa-artifacts.mjs';

const fixture = '54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const db = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 2 });
const app = createBackendComposition('test');
const report = { at: new Date().toISOString(), checks: [] };
let accountId;
let copyDestination;
function check(ok, label, detail = {}) { report.checks.push({ label, passed: Boolean(ok), ...detail }); if (!ok) throw new Error(label); }
async function inventory() {
  return (await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) FROM saves t) saves_digest,
    (SELECT md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) FROM save_worlds t) worlds_digest`)).rows[0];
}
async function ready(saveId) {
  for (let i = 0; i < 80; i += 1) {
    if ((await app.savesApplication.get({ accountId, saveId }))?.status === 'ready') return true;
    await app.worldInitializationWorker.runStep({ saveId });
  }
  return false;
}
try {
  const identity = (await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  check(identity.db === 'gestor_futebol_test' && identity.role === 'futebas_migrator' && identity.owner === 'futebas_migrator' &&
    identity.port === expectedPort && identity.cluster === expectedCluster && identity.marker === 'futebas:task-004:test', 'isolated-qa-identity', identity);
  const before = report.before = await inventory();
  const fixtureState = (await db.query(`SELECT (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players`, [fixture])).rows[0];
  check(fixtureState.active === fixture && fixtureState.players === 5, 'fixture-active-and-prepared', fixtureState);
  const login = `qa_copy_corrupt_${randomUUID().replaceAll('-', '')}`;
  await app.authApplication.createInitialAccount(login, `${randomBytes(24).toString('base64url')}A7!`);
  accountId = (await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0].account_id;
  const saveA = (await app.savesApplication.create(accountId, randomUUID(), { managerName: 'QA Copy Source', catalogVersion: fixture,
    clubId: 'fixture-club-northvale', slotNumber: 1 })).save.id;
  const saveB = (await app.savesApplication.create(accountId, randomUUID(), { managerName: 'QA Other Save', catalogVersion: fixture,
    clubId: 'fixture-club-eastfield', slotNumber: 2 })).save.id;
  check(await ready(saveA) && await ready(saveB), 'both-own-saves-ready', { saveA, saveB });
  const recovery = new PostgresSaveRecovery(db);
  copyDestination = `qa-corrupt-${randomUUID()}`;
  const copied = await recovery.copy(saveA, copyDestination);
  check(copied.usable, 'source-copy-initially-usable', { destination: copyDestination, diagnostics: copied.diagnostics });
  const ownSaveDigests = await db.query(`SELECT id,md5(to_jsonb(s)::text) save_digest,
    (SELECT md5(to_jsonb(w)::text) FROM save_worlds w WHERE w.account_id=s.account_id AND w.save_id=s.id) world_digest
    FROM saves s WHERE account_id=$1 ORDER BY id`, [accountId]);
  await db.query(`UPDATE save_recovery_copies SET snapshot='{}'::jsonb,status='diagnostic',
    diagnostics=$4::jsonb WHERE source_account_id=$1 AND source_save_id=$2 AND destination=$3`,
    [accountId, saveA, copyDestination, JSON.stringify(['SNAPSHOT_STRUCTURE_INVALID: estrutura não reconhecida; original preservado.'])]);
  let rejected = false; let rejection = '';
  try { await recovery.loadCopy(copyDestination); } catch (error) { rejected = true; rejection = error.message; }
  const copyDiagnostic = (await db.query(`SELECT status,diagnostics FROM save_recovery_copies
    WHERE source_account_id=$1 AND source_save_id=$2 AND destination=$3`, [accountId, saveA, copyDestination])).rows[0];
  const diagnosticText = JSON.stringify(copyDiagnostic?.diagnostics ?? null);
  check(rejected && copyDiagnostic?.status === 'diagnostic' &&
    diagnosticText.includes('SNAPSHOT_STRUCTURE_INVALID'), 'corrupted-copy-rejected', { rejection, copyDiagnostic, diagnosticText });
  const afterSaveDigests = await db.query(`SELECT id,md5(to_jsonb(s)::text) save_digest,
    (SELECT md5(to_jsonb(w)::text) FROM save_worlds w WHERE w.account_id=s.account_id AND w.save_id=s.id) world_digest
    FROM saves s WHERE account_id=$1 ORDER BY id`, [accountId]);
  check(JSON.stringify(ownSaveDigests.rows) === JSON.stringify(afterSaveDigests.rows), 'source-and-other-save-unchanged', { saves: afterSaveDigests.rows });
  report.copy = { destination: copyDestination, sourceSaveId: saveA, otherSaveId: saveB, initiallyUsable: copied.usable,
    afterCorruptionRejected: rejected, rejection, ownSavesUnchanged: true };
} catch (error) {
  report.error = { name: error?.name, message: error?.message };
  process.exitCode = 1;
} finally {
  await app.close();
  try {
    if (accountId) {
      await db.query('DELETE FROM save_recovery_copies WHERE source_account_id=$1', [accountId]);
      await db.query('DELETE FROM accounts WHERE id=$1', [accountId]);
    }
    report.after = await inventory();
    report.cleanupPassed = JSON.stringify(report.after) === JSON.stringify(report.before);
    check(report.cleanupPassed, 'preexisting-inventory-preserved', { after: report.after });
  } catch (error) {
    report.cleanupError = { name: error?.name, message: error?.message };
    process.exitCode = 1;
  }
  await writeFile(evidencePath('qa-corrupted-recovery-copy.json'), `${JSON.stringify(report, null, 2)}\n`);
  await db.end();
}

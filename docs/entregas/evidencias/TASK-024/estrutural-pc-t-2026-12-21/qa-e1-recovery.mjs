/* global URL, process */
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';
import { PostgresSaveRecovery } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-save-recovery.ts';

const official = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
for (const name of ['TEST_DATABASE_URL', 'TEST_MIGRATOR_DATABASE_URL']) {
  const url = new URL(process.env[name]);
  if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.pathname !== '/gestor_futebol_test') throw new Error(`Unsafe ${name}`);
  url.hostname = '127.0.0.1'; url.port = '5433'; process.env[name] = url.toString();
}
const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 2 });
const report = { at: new Date().toISOString(), checks: [] };
let app, accountId;
const check = (value, name, detail = {}) => {
  report.checks.push({ name, passed: Boolean(value), ...detail });
  if (!value) throw new Error(name);
};
const inventory = async () => (await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
  (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
  (SELECT count(*)::int FROM schema_migrations) migrations`)).rows[0];
try {
  const id = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  check(id.db === 'gestor_futebol_test' && id.role === 'futebas_migrator' && id.port === 5433 &&
    id.cluster === '7719575185206327136' && id.owner === 'futebas_migrator' &&
    id.marker === 'futebas:task-004:test', 'qa-identity');
  report.before = await inventory();
  check(report.before.accounts === 0 && report.before.saves === 0 && report.before.copies === 0 &&
    report.before.migrations === 36, 'qa-empty-and-migration36');
  app = createBackendComposition('test');
  const login = `qa_c4_recovery_${randomUUID().replaceAll('-', '')}`;
  await app.authApplication.createInitialAccount(login, randomBytes(24).toString('hex') + 'A!');
  accountId = (await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0].account_id;
  const clubId = (await pool.query('SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id COLLATE "C" LIMIT 1', [official])).rows[0].id;
  const created = await app.savesApplication.create(accountId, randomUUID(), {
    managerName: 'QA C4 Recovery', catalogVersion: official, clubId, slotNumber: 1
  });
  const context = { accountId, saveId: created.save.id };
  for (let i = 0; i < 80 && (await app.savesApplication.get(context))?.status !== 'ready'; i++)
    await app.worldInitializationWorker.runStep({ saveId: context.saveId });
  check((await app.savesApplication.get(context))?.status === 'ready', 'save-ready');
  const revision = BigInt((await app.savesApplication.get(context)).revision);
  const obligation = await app.financeApplication.createObligation(context, randomUUID(), revision, {
    direction: 'payable', clubId, counterpartyType: 'organization', counterpartyId: null,
    counterpartyName: 'QA', beneficiaryId: 'qa-c4-recovery', beneficiaryName: 'QA', category: 'Folha',
    sourceType: 'qa-c4-recovery', sourceId: randomUUID(), installmentNumber: 1,
    amountCents: '100', dueDate: '2027-01-31', currency: 'BRL'
  });
  const obligationId = obligation.obligation.obligationId;
  const second = await app.financeApplication.createObligation(context, randomUUID(), BigInt(obligation.revision), {
    direction: 'payable', clubId, counterpartyType: 'organization', counterpartyId: null,
    counterpartyName: 'QA', beneficiaryId: 'qa-c4-recovery-2', beneficiaryName: 'QA', category: 'Folha',
    sourceType: 'qa-c4-recovery', sourceId: randomUUID(), installmentNumber: 1,
    amountCents: '101', dueDate: '2027-01-31', currency: 'BRL'
  });
  const secondId = second.obligation.obligationId;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE save_finance_obligations SET state=$1 WHERE account_id=$2 AND save_id=$3 AND obligation_id=$4',
      ['overdue', accountId, context.saveId, obligationId]);
    await client.query('SAVEPOINT c4_rollback');
    await client.query('UPDATE save_finance_obligations SET state=$1 WHERE account_id=$2 AND save_id=$3 AND obligation_id=$4',
      ['overdue', accountId, context.saveId, secondId]);
    await client.query('ROLLBACK TO SAVEPOINT c4_rollback');
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    check((await client.query('SELECT count(*)::int n FROM finance_validation_arm')).rows[0].n === 0,
      'immediate-drained-first-arm');
    await client.query('UPDATE save_finance_obligations SET state=$1 WHERE account_id=$2 AND save_id=$3 AND obligation_id=$4',
      ['overdue', accountId, context.saveId, secondId]);
    check((await client.query('SELECT count(*)::int n FROM finance_validation_arm')).rows[0].n === 0,
      'immediate-rearmed-and-drained');
    await client.query('COMMIT');
  } finally { await client.query('ROLLBACK'); client.release(); }
  check((await pool.query('SELECT state FROM save_finance_obligations WHERE obligation_id=$1', [obligationId])).rows[0].state === 'overdue',
    'savepoint-final-state');
  const recovery = new PostgresSaveRecovery(pool);
  for (const model of ['catalog_base_v2', 'snapshot_v1']) {
    if (model === 'snapshot_v1') {
      await pool.query("UPDATE save_worlds SET storage_model='snapshot_v1',world_base_version=NULL WHERE account_id=$1 AND save_id=$2", [accountId, context.saveId]);
    }
    const destination = `qa-c4-${model}-${randomUUID()}`;
    try {
      const result = await recovery.copy(context.saveId, destination);
      check(result.usable, `copy-${model}-usable`, { diagnostics: result.diagnostics });
      const snapshot = await recovery.loadCopy(destination);
      check(snapshot.tables.save_finance_obligations.length === 2, `copy-${model}-has-obligation`);
    } catch (error) {
      report.checks.push({ name: `copy-${model}-usable`, passed: false, sqlstate: error.code ?? null,
        message: error.message });
      report.unresolved = true;
    }
  }
} finally {
  try {
    if (app) await app.close();
    if (accountId) {
      await pool.query('DELETE FROM save_recovery_copies WHERE source_account_id=$1', [accountId]);
      await pool.query('DELETE FROM accounts WHERE id=$1', [accountId]);
    }
    report.after = await inventory();
    check(report.after.accounts === report.before?.accounts && report.after.saves === report.before?.saves &&
      report.after.copies === report.before?.copies && report.after.migrations === 36, 'own-fixture-cleaned');
  } catch (error) { report.cleanupError = { message: error.message, code: error.code }; }
  await pool.end();
  await writeFile(new URL('./qa-e1-recovery.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  if (report.cleanupError || report.unresolved) process.exitCode = 1;
}

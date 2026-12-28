/* global process, URL */
import pg from 'pg';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const mode=process.argv[2];
if(!['status','apply','restore','drop-index','restore-index'].includes(mode))
  throw Error('Expected status|apply|restore|drop-index|restore-index');
const file='docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/draft-0046_ai_payroll_detail_fk_candidate.sql';
const url=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(url.hostname!=='127.0.0.1'||url.port!=='5433'||
  url.pathname!=='/gestor_futebol_test'||url.username!=='futebas_migrator')
  throw Error('Unsafe QA target');
const db=new pg.Client({connectionString:url.toString(),application_name:'qa-e4e-fk-proxy'});
const report={at:new Date().toISOString(),mode};
const fkName='save_finance_ai_payroll_detai_account_id_save_id_group_obl_fkey';
const expectedFk='FOREIGN KEY (account_id, save_id, group_obligation_id) REFERENCES save_finance_ai_payroll_groups(account_id, save_id, group_obligation_id) ON DELETE CASCADE';
const expectedIndex='CREATE INDEX save_finance_ai_payroll_details_group_idx ON public.save_finance_ai_payroll_details USING btree (account_id, save_id, group_obligation_id)';
async function inspect() {
  const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  const counts=(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=
      'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players,
    (SELECT count(*)::int FROM finance_validation_queue) queue,
    (SELECT count(*)::int FROM finance_validation_arm) arm`)).rows[0];
  const fk=(await db.query(`SELECT pg_get_constraintdef(oid) definition
    FROM pg_constraint WHERE conrelid='save_finance_ai_payroll_details'::regclass
      AND conname=$1`,[fkName])).rows[0]?.definition??null;
  const objects=(await db.query(`SELECT
    (SELECT count(*)::int FROM pg_class WHERE relname='save_finance_ai_origin_guard') guard_table,
    (SELECT count(*)::int FROM pg_trigger WHERE tgname IN
      ('aa_ai_payroll_detail_rr_guard','aa_ai_payroll_individual_rr_guard',
       'ai_payroll_group_delete_details','ai_payroll_group_no_truncate')) guard_triggers,
    (SELECT count(*)::int FROM pg_proc WHERE proname IN
      ('touch_save_finance_ai_origin_guard','touch_ai_payroll_detail_statement',
       'touch_ai_payroll_individual_statement','delete_ai_payroll_details_after_group_cascade',
       'reject_ai_payroll_group_truncate')) guard_functions`)).rows[0];
  const detailIndex=(await db.query(`SELECT pg_get_indexdef(to_regclass(
    'save_finance_ai_payroll_details_group_idx')) definition`)).rows[0].definition;
  const sessions=(await db.query(`SELECT count(*)::int n FROM pg_stat_activity
    WHERE datname=current_database() AND pid<>pg_backend_pid()`)).rows[0].n;
  const migrationDigest=(await db.query(`SELECT md5(string_agg(version||':'||checksum,'|' ORDER BY version)) digest
    FROM schema_migrations`)).rows[0].digest;
  return {identity,counts,fk,objects,detailIndex,sessions,migrationDigest};
}
function gate(state) {
  const i=state.identity,c=state.counts;
  if(i.db!=='gestor_futebol_test'||i.role!=='futebas_migrator'||i.port!==5433||
    i.cluster!=='7719575185206327136'||i.owner!=='futebas_migrator'||
    i.marker!=='futebas:task-004:test'||c.accounts!==0||c.saves!==0||
    c.copies!==0||c.migrations!==45||c.players!==78405||c.queue!==0||
    c.arm!==0||state.sessions!==0) throw Error('QA identity/empty gate failed');
}
function baseline(s) {return s.fk===expectedFk&&s.detailIndex===expectedIndex&&s.objects.guard_table===0&&
  s.objects.guard_triggers===0&&s.objects.guard_functions===0;}
function candidate(s) {return s.fk===null&&s.objects.guard_table===1&&
  s.objects.guard_triggers===4&&s.objects.guard_functions===5;}
const rollbackSql=`
  SET LOCAL lock_timeout='5s';
  ALTER TABLE save_finance_ai_payroll_details
    ADD CONSTRAINT save_finance_ai_payroll_detai_account_id_save_id_group_obl_fkey
    FOREIGN KEY (account_id,save_id,group_obligation_id)
    REFERENCES save_finance_ai_payroll_groups(account_id,save_id,group_obligation_id)
    ON DELETE CASCADE;
  DROP TRIGGER ai_payroll_group_delete_details ON save_finance_ai_payroll_groups;
  DROP TRIGGER ai_payroll_group_no_truncate ON save_finance_ai_payroll_groups;
  DROP TRIGGER aa_ai_payroll_detail_rr_guard ON save_finance_ai_payroll_details;
  DROP TRIGGER aa_ai_payroll_individual_rr_guard ON save_finance_obligations;
  DROP FUNCTION delete_ai_payroll_details_after_group_cascade();
  DROP FUNCTION reject_ai_payroll_group_truncate();
  DROP FUNCTION touch_ai_payroll_individual_statement();
  DROP FUNCTION touch_ai_payroll_detail_statement();
  DROP FUNCTION touch_save_finance_ai_origin_guard(uuid,uuid);
  DROP TABLE save_finance_ai_origin_guard;
`;
let active=false;
try {
  await db.connect();
  report.preflight=await inspect();gate(report.preflight);
  const sql=await readFile(file,'utf8');
  report.draftSha256=createHash('sha256').update(sql).digest('hex');
  if(mode==='status') report.schema=baseline(report.preflight)?'baseline':
    candidate(report.preflight)?'candidate':'unexpected';
  if(mode==='apply') {
    if(!baseline(report.preflight)) throw Error('Refusing apply: not exact baseline');
    await db.query('BEGIN');active=true;
    await db.query(sql);
    await db.query('COMMIT');active=false;
  }
  if(mode==='restore') {
    if(!candidate(report.preflight)) throw Error('Refusing restore: not exact candidate');
    if(report.preflight.detailIndex!==expectedIndex)
      throw Error('Restore exact detail index before FK');
    await db.query('BEGIN');active=true;
    await db.query(rollbackSql);
    await db.query('COMMIT');active=false;
  }
  if(mode==='drop-index') {
    if(!candidate(report.preflight)||report.preflight.detailIndex!==expectedIndex)
      throw Error('Refusing index arm: FK candidate and index required');
    await db.query('BEGIN');active=true;
    await db.query("SET LOCAL lock_timeout='5s'");
    await db.query('DROP INDEX save_finance_ai_payroll_details_group_idx');
    await db.query('COMMIT');active=false;
  }
  if(mode==='restore-index') {
    if(!candidate(report.preflight)||report.preflight.detailIndex)
      throw Error('Refusing index restore: FK candidate without index required');
    await db.query('BEGIN');active=true;
    await db.query("SET LOCAL lock_timeout='5s'");
    await db.query(`CREATE INDEX save_finance_ai_payroll_details_group_idx
      ON save_finance_ai_payroll_details(account_id,save_id,group_obligation_id)`);
    await db.query('COMMIT');active=false;
  }
  report.postflight=await inspect();gate(report.postflight);
  if(report.preflight.migrationDigest!==report.postflight.migrationDigest)
    throw Error('Migration checksums changed');
  if(mode==='apply'&&!candidate(report.postflight)) throw Error('Candidate shape mismatch');
  if(mode==='restore'&&!baseline(report.postflight)) throw Error('Restored shape mismatch');
  if(mode==='drop-index'&&report.postflight.detailIndex)
    throw Error('Detail index not dropped');
  if(mode==='restore-index'&&report.postflight.detailIndex!==expectedIndex)
    throw Error('Detail index not restored');
} catch(e) {report.error={message:e.message,code:e.code};}
finally {
  if(active) await db.query('ROLLBACK').catch(()=>{});
  await db.end();
  await writeFile(`docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4e-fk-${mode}.json`,
    JSON.stringify(report,null,2));
}
if(report.error) throw Error(`QA E4e ${mode} failed; inspect evidence`);

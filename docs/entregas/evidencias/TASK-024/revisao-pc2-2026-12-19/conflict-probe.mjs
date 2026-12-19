import pg from 'pg';
import process from 'node:process';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
import {PostgresFinanceStore} from '../../../../../backend/src/modules/finance/infrastructure/postgres/postgres-finance-store.ts';
import {generateRecurringInputs} from '../../../../../backend/src/modules/finance/application/recurring-inputs.ts';
import {nodePayloadHasher} from '../../../../../backend/src/modules/save-context/infrastructure/postgres/node-runtime-services.ts';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
let owner;
const results=[];
try {
  assert.deepEqual((await db.query("SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster")).rows[0],{db:'gestor_futebol_test',port:5435,cluster:'7719734598140723716'});
  const catalog=(await db.query("SELECT b.source_sha256,c.id FROM catalog_world_base_versions b JOIN catalog_clubs c ON c.source_sha256=b.source_sha256 WHERE b.club_count=8 AND c.id='alignment-0-0' ORDER BY b.source_sha256 LIMIT 1")).rows[0];
  assert.ok(catalog);
  const login=`task024conflict${randomUUID().replaceAll('-','')}`;
  await app.authApplication.createInitialAccount(login,randomBytes(24).toString('hex'));
  owner=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
  for(const [slot,mode] of [[1,'current'],[2,'processing']]) {
    const created=await app.savesApplication.create(owner,randomUUID(),{managerName:'QA conflict',clubId:catalog.id,catalogVersion:catalog.source_sha256,slotNumber:slot});
    const context={accountId:owner,saveId:created.save.id};
    for(let i=0;i<80;i++) { if((await app.savesApplication.get(context))?.status==='ready')break; await app.worldInitializationWorker.runStep({saveId:context.saveId}); }
    assert.equal((await app.savesApplication.get(context))?.status,'ready');
    // Financial fault fixture: remove only this newly-created career's match barriers.
    await db.query('DELETE FROM save_world_matches WHERE account_id=$1 AND save_id=$2',[owner,context.saveId]);
    await db.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
      VALUES($1,$2,'conflict-staff','staff','conflict-staff','QA staff',$3,'2027-01-01','2027-02-01',100,'task024.test','conflict')`,[owner,context.saveId,catalog.id]);
    const store=new PostgresFinanceStore(db),career=await store.getCareer(context);
    const contracts=await store.readProjectionContracts(context,career,catalog.id,'2027-01-31');
    const staff=generateRecurringInputs(contracts,'2027-01','due',nodePayloadHasher).find(row=>row.sourceType==='salary.staff');
    assert.equal(staff.amountCents,'100');
    await app.financeApplication.createObligation(context,randomUUID(),BigInt((await app.savesApplication.get(context)).revision),{...staff,amountCents:'101'},{type:'system',id:'task024-probe'});
    if(process.env.CONFLICT_EXPECT==='diagnostic') {
      for (const [badFields,expectedCode] of [
        [{obligation_id:randomUUID(),source_id:'invalid-event-origin'},'23514'],
        [{obligation_id:randomUUID(),source_id:'invalid-owner-origin',account_id:randomUUID()},'23503']
      ]) {
        await db.query('BEGIN');let failure;
        try {
          await db.query(`INSERT INTO save_finance_obligations SELECT (jsonb_populate_record(NULL::save_finance_obligations,to_jsonb(o)||$2::jsonb)).*
            FROM save_finance_obligations o WHERE save_id=$1 AND source_type='salary.staff'`,[context.saveId,JSON.stringify(badFields)]);
          await db.query('SET CONSTRAINTS ALL IMMEDIATE');
        }catch(error){failure=error.code;}finally{await db.query('ROLLBACK');}
        assert.equal(failure,expectedCode);
      }
    }
    await app.financeRecurringWorker.runStep({saveId:context.saveId});
    const start=mode==='current'?'2027-01-31':'2027-01-30';
    await db.query('UPDATE saves SET world_date=$3 WHERE account_id=$1 AND id=$2',[owner,context.saveId,start]);
    await db.query('UPDATE save_worlds SET world_date=$3 WHERE account_id=$1 AND save_id=$2',[owner,context.saveId,start]);
    await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt((await app.savesApplication.get(context)).revision),mode==='current'?'2027-02-01':'2027-01-31');
    const snapshot=async()=>(await db.query(`SELECT
      (SELECT revision::text FROM saves WHERE id=$1) revision,
      (SELECT world_date::text FROM saves WHERE id=$1) date,
      (SELECT count(*)::int FROM events WHERE save_id=$1) events,
      (SELECT count(*)::int FROM command_receipts WHERE save_id=$1) receipts,
      (SELECT count(*)::int FROM save_finance_transactions WHERE save_id=$1) transactions,
      (SELECT count(*)::int FROM save_finance_entries WHERE save_id=$1) entries,
      (SELECT count(*)::int FROM save_finance_obligations WHERE save_id=$1) obligations,
      (SELECT amount_cents::text FROM save_finance_obligations WHERE save_id=$1 AND source_type='salary.staff') staff,
      (SELECT md5(coalesce(string_agg(row_to_json(s)::text,'|' ORDER BY s.id),'')) FROM saves s WHERE account_id<>$2) other_saves_digest`,[context.saveId,owner])).rows[0];
    let error,beforeFailure;
    for(let i=0;i<5;i++) { beforeFailure=await snapshot();try {await app.worldAdvance.runStep(context.saveId);} catch(e) {error=e.message;break;} }
    assert.ok(error);
    const afterFailure=await snapshot();assert.deepEqual(afterFailure,beforeFailure);assert.equal(afterFailure.staff,'101');
    const job=(await db.query('SELECT status,failure_code,cursor_date::text,processing_date::text FROM save_world_advance_jobs WHERE save_id=$1',[context.saveId])).rows[0];
    if(process.env.CONFLICT_EXPECT==='diagnostic') await db.query("UPDATE save_world_advance_jobs SET lease_until=clock_timestamp()-interval '1 minute' WHERE save_id=$1",[context.saveId]);
    const retry=await app.worldAdvance.runStep(context.saveId);
    assert.deepEqual(await snapshot(),afterFailure);
    results.push({mode,saveId:context.saveId,start,job,error,retry,beforeFailure,afterFailure,expiredLeaseProbe:process.env.CONFLICT_EXPECT==='diagnostic'});
    assert.equal(job.cursor_date,start);
    if(process.env.CONFLICT_EXPECT==='diagnostic') {assert.equal(job.status,'diagnostic');assert.equal(job.failure_code,'FINANCE_RECURRING_BLOCKED:FINANCE_OBLIGATION_ORIGIN_CONFLICT');assert.equal(retry.claimed,false);}
    else assert.equal(job.status,'recoverable');
  }
  await writeFile(`docs/entregas/evidencias/TASK-024/revisao-pc2-2026-12-19/conflict-${process.env.CONFLICT_EXPECT??'before'}.json`,JSON.stringify({results},null,2));
  process.stdout.write('Two SQL conflict paths verified\n');
} finally { if(owner)await db.query('DELETE FROM accounts WHERE id=$1',[owner]);await app.close();await db.end(); }

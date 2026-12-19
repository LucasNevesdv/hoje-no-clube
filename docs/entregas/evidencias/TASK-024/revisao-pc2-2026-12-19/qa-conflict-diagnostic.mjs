import console from 'node:console';
import './qa-guard.mjs';
import {evidencePath} from './qa-artifacts.mjs';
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
let owner;let control;const report={at:new Date().toISOString(),results:[]};
const results=report.results;
async function snapshot(saveId){return(await db.query(`SELECT s.revision::text,s.world_date::text,
 (SELECT count(*)::int FROM events WHERE save_id=s.id) events,
 (SELECT count(*)::int FROM command_receipts WHERE save_id=s.id) receipts,
 (SELECT count(*)::int FROM event_outbox WHERE save_id=s.id) outbox,
 (SELECT md5(COALESCE(string_agg(row_to_json(o)::text,',' ORDER BY obligation_id),'')) FROM save_finance_obligations o WHERE save_id=s.id) obligations,
 (SELECT md5(COALESCE(string_agg(row_to_json(t)::text,',' ORDER BY transaction_id),'')) FROM save_finance_transactions t WHERE save_id=s.id) transactions
 FROM saves s WHERE s.account_id=$1 AND s.id=$2`,[owner,saveId])).rows[0];}

try {
  assert.deepEqual((await db.query("SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster")).rows[0],{db:'gestor_futebol_test',port:5437,cluster:'7720998529297593604'});
  const catalog=(await db.query("SELECT b.source_sha256,c.id FROM catalog_world_base_versions b JOIN catalog_clubs c ON c.source_sha256=b.source_sha256 WHERE b.source_sha256='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c' AND c.id='fixture-club-northvale' ORDER BY b.source_sha256 LIMIT 1")).rows[0];
  assert.ok(catalog);
  const login=`task024conflict${randomUUID().replaceAll('-','')}`;
  await app.authApplication.createInitialAccount(login,randomBytes(24).toString('hex'));
  owner=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
  const controlCreated=await app.savesApplication.create(owner,randomUUID(),{managerName:'QA control',clubId:catalog.id,catalogVersion:catalog.source_sha256,slotNumber:3});
  control=controlCreated.save.id;for(let i=0;i<80;i++){if((await app.savesApplication.get({accountId:owner,saveId:control}))?.status==='ready')break;await app.worldInitializationWorker.runStep({saveId:control});}
  const controlBefore=await snapshot(control);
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
    await app.financeRecurringWorker.runStep({saveId:context.saveId});
    const start=mode==='current'?'2027-01-31':'2027-01-30';
    await db.query('UPDATE saves SET world_date=$3 WHERE account_id=$1 AND id=$2',[owner,context.saveId,start]);
    await db.query('UPDATE save_worlds SET world_date=$3 WHERE account_id=$1 AND save_id=$2',[owner,context.saveId,start]);
    await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt((await app.savesApplication.get(context)).revision),mode==='current'?'2027-02-01':'2027-01-31');
    let error,beforeFailure;
    for(let i=0;i<5;i++) { try {beforeFailure=await snapshot(context.saveId);await app.worldAdvance.runStep(context.saveId);} catch(e) {error=e.message;break;} }
    assert.ok(error);
    const afterFailure=await snapshot(context.saveId);assert.deepEqual(afterFailure,beforeFailure);
    const conflictRows=(await db.query("SELECT amount_cents::text,state,settlement_transaction_id FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='salary.staff'",[owner,context.saveId])).rows;
    assert.equal(conflictRows.length,1);assert.equal(conflictRows[0].amount_cents,'101');assert.equal(conflictRows[0].settlement_transaction_id,null);
    await db.query("UPDATE save_world_advance_jobs SET lease_until=clock_timestamp()-interval '1 second' WHERE account_id=$1 AND save_id=$2",[owner,context.saveId]);
    const job=(await db.query('SELECT status,failure_code,cursor_date::text,processing_date::text FROM save_world_advance_jobs WHERE save_id=$1',[context.saveId])).rows[0];
    const retry=await app.worldAdvance.runStep(context.saveId);
    results.push({mode,saveId:context.saveId,start,job,error,retry,beforeFailure,afterFailure,conflictRows});
    assert.deepEqual(await snapshot(context.saveId),afterFailure);assert.deepEqual(await snapshot(control),controlBefore);
    assert.equal(job.cursor_date,start);
    assert.equal(job.status,'diagnostic');assert.equal(job.failure_code,'FINANCE_RECURRING_BLOCKED:FINANCE_OBLIGATION_ORIGIN_CONFLICT');assert.equal(retry.claimed,false);
  }
  await writeFile(evidencePath('qa-conflict-diagnostic.json'),JSON.stringify(report,null,2));
  console.log('Two SQL conflict paths verified');
} catch(error){report.error={name:error.name,message:error.message};process.exitCode=1;} finally { await writeFile(evidencePath('qa-conflict-diagnostic.json'),JSON.stringify(report,null,2));if(owner)await db.query('DELETE FROM accounts WHERE id=$1',[owner]);await app.close();await db.end(); }

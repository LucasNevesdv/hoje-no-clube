/* global URL, process */
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';
const official = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
for (const name of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']) {
  const u = new URL(process.env[name]);
  if (!['127.0.0.1','localhost'].includes(u.hostname) || u.pathname !== '/gestor_futebol_test') throw new Error('unsafe target');
  u.hostname='127.0.0.1'; u.port='5433'; process.env[name]=u.toString();
}
const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 2 });
const report = { at: new Date().toISOString(), checks: [] };
let app, accountId;
function check(ok, name, detail={}) { report.checks.push({name, passed:Boolean(ok), ...detail}); if (!ok) throw new Error(name); }
const counts = async () => (await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
  (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
  (SELECT count(*)::int FROM schema_migrations) migrations,
  (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players`,[official])).rows[0];
try {
  const id = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  check(id.db==='gestor_futebol_test' && id.role==='futebas_migrator' && id.port===5433 &&
    id.cluster==='7719575185206327136' && id.owner==='futebas_migrator' &&
    id.marker==='futebas:task-004:test','qa-identity');
  report.before=await counts();
  check(report.before.accounts===0 && report.before.saves===0 && report.before.copies===0 &&
    report.before.migrations===35 && report.before.players===78405,'qa-empty-schema35-catalog');
  app=createBackendComposition('test');
  const login=`qa_c4_same_${randomUUID().replaceAll('-','')}`;
  await app.authApplication.createInitialAccount(login,randomBytes(24).toString('hex')+'A!');
  accountId=(await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
  const clubId=(await pool.query('SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id COLLATE "C" LIMIT 1',[official])).rows[0].id;
  const created=await app.savesApplication.create(accountId,randomUUID(),{
    managerName:'QA C4 Same Transaction',catalogVersion:official,clubId,slotNumber:1});
  const context={accountId,saveId:created.save.id};
  for(let i=0;i<80 && (await app.savesApplication.get(context))?.status!=='ready';i++)
    await app.worldInitializationWorker.runStep({saveId:context.saveId});
  check((await app.savesApplication.get(context))?.status==='ready','save-ready');
  const revision=BigInt((await app.savesApplication.get(context)).revision);
  const seed=await app.financeApplication.createObligation(context,randomUUID(),revision,{
    direction:'payable',clubId,counterpartyType:'organization',counterpartyId:null,
    counterpartyName:'QA',beneficiaryId:'qa-c4-same',beneficiaryName:'QA',category:'Folha',
    sourceType:'qa-c4-same',sourceId:randomUUID(),installmentNumber:1,
    amountCents:'100',dueDate:'2027-01-31',currency:'BRL'});
  const originalId=seed.obligation.obligationId;
  const newId=randomUUID(),eventId=randomUUID(),newSource=randomUUID();
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`INSERT INTO events SELECT (jsonb_populate_record(NULL::events,
      to_jsonb(e)||jsonb_build_object('event_id',$1::text,'aggregate_revision',
        ((SELECT max(aggregate_revision)+1 FROM events WHERE account_id=$2 AND save_id=$3)::text),
        'event_index',0,'payload',e.payload||jsonb_build_object('obligationId',$4::text,'sourceId',$5::text)))).*
      FROM events e JOIN save_finance_obligations o ON o.account_id=e.account_id AND o.save_id=e.save_id
        AND o.created_event_id=e.event_id WHERE o.account_id=$2 AND o.save_id=$3 AND o.obligation_id=$6`,
      [eventId,accountId,context.saveId,newId,newSource,originalId]);
    await client.query(`INSERT INTO event_outbox SELECT (jsonb_populate_record(NULL::event_outbox,
      to_jsonb(b)||jsonb_build_object('event_id',$1::text))).*
      FROM event_outbox b JOIN save_finance_obligations o ON o.account_id=b.account_id AND o.save_id=b.save_id
       AND o.created_event_id=b.event_id WHERE o.account_id=$2 AND o.save_id=$3 AND o.obligation_id=$4`,
      [eventId,accountId,context.saveId,originalId]);
    await client.query(`INSERT INTO save_finance_obligations SELECT (jsonb_populate_record(NULL::save_finance_obligations,
      to_jsonb(o)||jsonb_build_object('obligation_id',$1::text,'created_event_id',$2::text,
        'source_id',$3::text,'origin_fingerprint',repeat('a',64)))).*
      FROM save_finance_obligations o WHERE o.account_id=$4 AND o.save_id=$5 AND o.obligation_id=$6`,
      [newId,eventId,newSource,accountId,context.saveId,originalId]);
    await client.query(`INSERT INTO save_finance_obligations SELECT * FROM save_finance_obligations
      WHERE obligation_id=$1 ON CONFLICT DO NOTHING`,[newId]);
    await client.query(`UPDATE save_finance_obligations SET state='overdue'
      WHERE account_id=$1 AND save_id=$2 AND obligation_id=$3`,[accountId,context.saveId,newId]);
    await client.query(`UPDATE saves SET revision=(SELECT max(aggregate_revision) FROM events
      WHERE account_id=$1 AND save_id=$2) WHERE account_id=$1 AND id=$2`,[accountId,context.saveId]);
    await client.query('COMMIT');
    check(true,'insert-update-same-obligation-and-on-conflict-committed');
  } catch(error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
  const stored=(await pool.query(`SELECT state FROM save_finance_obligations WHERE obligation_id=$1`,[newId])).rows;
  check(stored.length===1 && stored[0].state==='overdue','one-final-obligation', {stored});
  check((await pool.query('SELECT count(*)::int n FROM finance_validation_queue')).rows[0].n===0 &&
    (await pool.query('SELECT count(*)::int n FROM finance_validation_arm')).rows[0].n===0,
    'validation-control-drained');
  const secondSave=await app.savesApplication.create(accountId,randomUUID(),{
    managerName:'QA C4 Concurrent Save',catalogVersion:official,clubId,slotNumber:2});
  const secondContext={accountId,saveId:secondSave.save.id};
  for(let i=0;i<80 && (await app.savesApplication.get(secondContext))?.status!=='ready';i++)
    await app.worldInitializationWorker.runStep({saveId:secondContext.saveId});
  check((await app.savesApplication.get(secondContext))?.status==='ready','second-save-ready');
  const createInSave=async(ctx,index)=>app.financeApplication.createObligation(ctx,randomUUID(),
    BigInt((await app.savesApplication.get(ctx)).revision),{
      direction:'payable',clubId,counterpartyType:'organization',counterpartyId:null,
      counterpartyName:'QA',beneficiaryId:`qa-c4-concurrent-${index}`,beneficiaryName:'QA',category:'Folha',
      sourceType:'qa-c4-concurrent',sourceId:randomUUID(),installmentNumber:1,
      amountCents:String(100+index),dueDate:'2027-01-31',currency:'BRL'});
  await Promise.all([createInSave(context,1),createInSave(secondContext,2)]);
  const concurrent=(await pool.query(`SELECT save_id,count(*)::int n FROM save_finance_obligations
    WHERE account_id=$1 AND source_type='qa-c4-concurrent' GROUP BY save_id`,[accountId])).rows;
  check(concurrent.length===2 && concurrent.every(r=>r.n===1),'concurrent-saves-isolated',{concurrent});
} finally {
  try {
    if(app) await app.close();
    if(accountId) await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);
    report.after=await counts();
    check(report.after.accounts===0 && report.after.saves===0 && report.after.copies===0 &&
      report.after.migrations===35 && report.after.players===78405,'own-fixture-cleaned');
  } catch(error) { report.cleanupError={message:error.message,code:error.code}; }
  await pool.end();
  await writeFile(new URL('./qa-c4-same-transaction.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
  if(report.cleanupError) process.exitCode=1;
}

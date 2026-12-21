/* global process, URL */
import pg from 'pg';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';

// Disposable QA experiment only. No product schema is changed.
const evidence = 'docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4d-compact-guard-proxy.json';
const appUrl = new URL(process.env.TEST_DATABASE_URL);
const adminUrl = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
for (const [url, role] of [[appUrl, 'futebas_app'], [adminUrl, 'futebas_migrator']]) {
  if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
      url.pathname !== '/gestor_futebol_test' || url.username !== role) throw Error('Unsafe QA URL');
}
const admin = new pg.Pool({ connectionString:adminUrl.toString(),
  application_name:'qa-e4d-proxy', max:3 });
const report = { at:new Date().toISOString(), expected:{groups:3325,members:78328}, steps:[] };
const record = (name, details={}) => report.steps.push({name,...details});
const sha = value => createHash('sha256').update(value).digest('hex');
const uuidFor = n => {
  const h=createHash('md5').update(`qa-e4d-${n}`).digest('hex');
  return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
};
const idSql = `SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster,
 pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
 FROM pg_database WHERE datname=current_database()`;
const countSql = `SELECT
 (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT count(*)::int FROM schema_migrations) migrations,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=
 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players,
 (SELECT count(*)::int FROM finance_validation_queue) queue,
 (SELECT count(*)::int FROM finance_validation_arm) arm`;
async function inspect() {
  const [identity, counts, objects, sessions] = await Promise.all([
    admin.query(idSql), admin.query(countSql),
    admin.query(`SELECT count(*)::int n FROM pg_class WHERE relname LIKE 'qa_e4d_%'`),
    admin.query(`SELECT count(*)::int n FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND application_name NOT LIKE 'qa-e4d%'`)
  ]);
  return {identity:identity.rows[0],counts:counts.rows[0],objects:objects.rows[0].n,
    otherSessions:sessions.rows[0].n};
}
function requireClean(state) {
  const i=state.identity,c=state.counts;
  if (i.db!=='gestor_futebol_test'||i.role!=='futebas_migrator'||i.port!==5433||
      i.cluster!=='7719575185206327136'||i.owner!=='futebas_migrator'||
      i.marker!=='futebas:task-004:test'||c.accounts!==0||c.saves!==0||
      c.copies!==0||c.migrations!==45||c.players!==78405||c.queue!==0||
      c.arm!==0||state.objects!==0||state.otherSessions!==0) throw Error('QA gate failed');
}
const setupSql = `
 CREATE TABLE qa_e4d_save_guard(account_id uuid NOT NULL,save_id uuid NOT NULL,
   version bigint NOT NULL DEFAULT 0,PRIMARY KEY(account_id,save_id));
 CREATE TABLE qa_e4d_compact_groups(
   account_id uuid NOT NULL,save_id uuid NOT NULL,group_id uuid NOT NULL,
   club_id text NOT NULL,category text NOT NULL,competence date NOT NULL,
   due_date date NOT NULL,expected_count integer NOT NULL CHECK(expected_count>0),
   expected_amount bigint NOT NULL CHECK(expected_amount>0),
   members jsonb NOT NULL,origin_keys text[] NOT NULL DEFAULT '{}',
   PRIMARY KEY(account_id,save_id,group_id),
   UNIQUE(account_id,save_id,club_id,category,competence));
 CREATE INDEX qa_e4d_compact_origin_gin ON qa_e4d_compact_groups USING gin(origin_keys);
 CREATE FUNCTION qa_e4d_stamp() RETURNS trigger LANGUAGE plpgsql
   SET search_path=public,pg_temp AS $body$
 DECLARE k text[]; n integer; s numeric;
 BEGIN
   IF jsonb_typeof(NEW.members) IS DISTINCT FROM 'array' THEN
     RAISE EXCEPTION 'members must be array' USING ERRCODE='23514'; END IF;
   SELECT array_agg(x.source_type || ':' || x.source_id || ':' || x.installment::text
                    ORDER BY x.source_type,x.source_id,x.installment),
          count(*)::int,sum(x.amount::numeric)
     INTO k,n,s
     FROM jsonb_to_recordset(NEW.members) AS x(source_type text,source_id text,
       installment integer,club_id text,category text,due_date date,
       amount text,beneficiary_id text,beneficiary_name text,origin_fingerprint text);
   IF n IS DISTINCT FROM NEW.expected_count OR s IS DISTINCT FROM NEW.expected_amount::numeric
      OR n IS DISTINCT FROM (SELECT count(DISTINCT u)::int FROM unnest(k) AS u)
      OR EXISTS(SELECT 1 FROM jsonb_to_recordset(NEW.members) AS x(
         source_type text,source_id text,installment integer,club_id text,
         category text,due_date date,amount text,beneficiary_id text,
         beneficiary_name text,origin_fingerprint text)
       WHERE x.source_type IS DISTINCT FROM 'salary.player'
         OR x.source_id IS NULL OR x.source_id=''
         OR x.installment IS DISTINCT FROM 1
         OR x.club_id IS DISTINCT FROM NEW.club_id
         OR x.category IS DISTINCT FROM NEW.category
         OR x.due_date IS DISTINCT FROM NEW.due_date
         OR x.amount !~ '^[1-9][0-9]*$' OR length(x.amount)>19
         OR x.beneficiary_id IS DISTINCT FROM x.source_id
         OR x.beneficiary_name IS NULL OR x.beneficiary_name=''
         OR x.origin_fingerprint !~ '^[0-9a-f]{64}$')
   THEN RAISE EXCEPTION 'invalid compact members' USING ERRCODE='23514'; END IF;
   NEW.origin_keys:=k;
   RETURN NEW;
 END;$body$;
 CREATE TRIGGER qa_e4d_stamp_before BEFORE INSERT ON qa_e4d_compact_groups
   FOR EACH ROW EXECUTE FUNCTION qa_e4d_stamp();
 CREATE FUNCTION qa_e4d_check_insert() RETURNS trigger LANGUAGE plpgsql
   SET search_path=public,pg_temp AS $body$
 DECLARE z record;
 BEGIN
   -- This real UPDATE, unlike FOR UPDATE alone, rejects stale RR snapshots.
   FOR z IN SELECT DISTINCT account_id,save_id FROM changed_rows ORDER BY account_id,save_id LOOP
     UPDATE qa_e4d_save_guard SET version=version
       WHERE account_id=z.account_id AND save_id=z.save_id;
     IF NOT FOUND THEN RAISE EXCEPTION 'missing proxy save guard' USING ERRCODE='23503'; END IF;
   END LOOP;
   IF EXISTS(WITH keys AS MATERIALIZED(
       SELECT c.account_id,c.save_id,c.group_id,u.key
         FROM changed_rows c CROSS JOIN LATERAL unnest(c.origin_keys) u(key))
     SELECT 1 FROM keys GROUP BY account_id,save_id,key HAVING count(*)>1) THEN
       RAISE EXCEPTION 'duplicate origin in new batch' USING ERRCODE='23505'; END IF;
   IF EXISTS(WITH batch AS MATERIALIZED(
       SELECT account_id,save_id,array_agg(DISTINCT key) keys
       FROM changed_rows CROSS JOIN LATERAL unnest(origin_keys) AS u(key)
       GROUP BY account_id,save_id)
     SELECT 1 FROM batch b JOIN qa_e4d_compact_groups existing_group
       ON existing_group.account_id=b.account_id AND existing_group.save_id=b.save_id
       AND existing_group.origin_keys && b.keys
     WHERE NOT EXISTS(SELECT 1 FROM changed_rows c WHERE c.account_id=existing_group.account_id
       AND c.save_id=existing_group.save_id AND c.group_id=existing_group.group_id)) THEN
       RAISE EXCEPTION 'duplicate origin in earlier batch' USING ERRCODE='23505'; END IF;
   IF EXISTS(SELECT 1 FROM changed_rows c CROSS JOIN LATERAL unnest(c.origin_keys) u(key)
       JOIN save_finance_obligations o ON o.account_id=c.account_id AND o.save_id=c.save_id
        AND u.key=o.source_type||':'||o.source_id||':'||o.installment_number::text)
     OR EXISTS(SELECT 1 FROM changed_rows c CROSS JOIN LATERAL unnest(c.origin_keys) u(key)
       JOIN save_finance_ai_payroll_details d ON d.account_id=c.account_id AND d.save_id=c.save_id
        AND u.key=d.source_type||':'||d.source_id||':'||d.installment_number::text) THEN
       RAISE EXCEPTION 'cross-form origin collision' USING ERRCODE='23505'; END IF;
   RETURN NULL;
 END;$body$;
 CREATE TRIGGER qa_e4d_guard_after AFTER INSERT ON qa_e4d_compact_groups
   REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION qa_e4d_check_insert();
 CREATE FUNCTION qa_e4d_immutable() RETURNS trigger LANGUAGE plpgsql
   SET search_path=public,pg_temp AS $body$ BEGIN
   RAISE EXCEPTION 'compact rows immutable' USING ERRCODE='55000'; END;$body$;
 CREATE TRIGGER qa_e4d_no_mutation BEFORE UPDATE OR DELETE ON qa_e4d_compact_groups
   FOR EACH ROW EXECUTE FUNCTION qa_e4d_immutable();
`;
const insertSql = `INSERT INTO qa_e4d_compact_groups(account_id,save_id,group_id,
 club_id,category,competence,due_date,expected_count,expected_amount,members,origin_keys)
 SELECT $1,$2,r.group_id::uuid,r.club_id,r.category,r.competence::date,r.due_date::date,
 r.expected_count,r.expected_amount::bigint,r.members,ARRAY['caller-forged-key']::text[]
 FROM jsonb_to_recordset($3::jsonb) AS r(group_id text,club_id text,category text,
 competence text,due_date text,expected_count integer,expected_amount text,members jsonb)`;
const lsn = async c => (await c.query('SELECT pg_current_wal_insert_lsn() lsn')).rows[0].lsn;
async function expectCode(c,name,code,fn) {
  await c.query('SAVEPOINT qa_case');
  try { await fn(); throw Error(`${name}: unexpectedly accepted`); }
  catch(e) { if(e.code!==code) throw e; record(name,{sqlstate:e.code}); }
  finally { await c.query('ROLLBACK TO SAVEPOINT qa_case'); await c.query('RELEASE SAVEPOINT qa_case'); }
}
let composition, accountId, saveId, setup=false;
try {
  report.preflight=await inspect(); requireClean(report.preflight);
  const catalog=(await admin.query(`SELECT source_sha256 FROM catalog_clubs
    WHERE id='fixture-club-northvale' LIMIT 1`)).rows[0];
  if(!catalog) throw Error('Fixture catalog absent');
  composition=createBackendComposition('test');
  const login=`qa_e4d_${randomUUID().replaceAll('-','')}`;
  await composition.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
  accountId=(await admin.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0]?.account_id;
  const created=await composition.savesApplication.create(accountId,randomUUID(),{
    managerName:'QA E4d',catalogVersion:catalog.source_sha256,
    clubId:'fixture-club-northvale',slotNumber:1});
  saveId=created.save.id;
  for(let step=0;step<80;step++) {
    if((await composition.savesApplication.get({accountId,saveId}))?.status==='ready') break;
    await composition.worldInitializationWorker.runStep({saveId});
  }
  if((await composition.savesApplication.get({accountId,saveId}))?.status!=='ready') throw Error('Save not ready');
  const db=await admin.connect();
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL lock_timeout='5s'");
    await db.query("SET LOCAL statement_timeout='30s'");
    await db.query(setupSql);
    await db.query('INSERT INTO qa_e4d_save_guard(account_id,save_id) VALUES($1,$2)',[accountId,saveId]);
    await db.query('COMMIT');setup=true;
  } catch(e) {await db.query('ROLLBACK').catch(()=>{});throw e;}
  finally {db.release();}
  const groups=[];
  for(let g=0;g<3325;g++) {
    const count=g<1853?24:23;
    const competence=new Date(Date.UTC(2027,g,1)).toISOString().slice(0,10);
    const dueDate=new Date(Date.UTC(2027,g+1,0)).toISOString().slice(0,10);
    const members=Array.from({length:count},(_,n)=>{
      const sourceId=`salary-${g}-${n}`;
      return {source_type:'salary.player',source_id:sourceId,installment:1,
        club_id:'fixture-club-eastfield',category:'salario_jogadores',due_date:dueDate,
        amount:'1',beneficiary_id:sourceId,beneficiary_name:sourceId,
        origin_fingerprint:sha(sourceId)};
    });
    groups.push({group_id:uuidFor(g),club_id:'fixture-club-eastfield',
      category:'salario_jogadores',competence,due_date:dueDate,
      expected_count:count,expected_amount:String(count),members});
  }
  const c=await admin.connect();
  let active=false;
  try {
    await c.query('BEGIN');active=true;
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query("SET LOCAL statement_timeout='30s'");
    const before=await lsn(c);
    const started=performance.now();
    for(let start=0;start<groups.length;start+=500) {
      const batch=groups.slice(start,start+500);
      const now=performance.now();
      const r=await c.query(insertSql,[accountId,saveId,JSON.stringify(batch)]);
      if(r.rowCount!==batch.length) throw Error('Insert count mismatch');
      record('batch',{start,groups:batch.length,wallMs:performance.now()-now});
    }
    report.insertMs=performance.now()-started;
    const priorCommit=performance.now();
    await c.query('COMMIT');active=false;
    report.commitMs=performance.now()-priorCommit;
    const after=await lsn(c);
    report.walBytes=Number((await c.query('SELECT pg_wal_lsn_diff($1::pg_lsn,$2::pg_lsn)::text n',[after,before])).rows[0].n);
    report.persisted=(await c.query(`SELECT count(*)::int groups,
      sum(expected_count)::int members,sum(expected_amount)::text cents,
      count(DISTINCT group_id)::int unique_groups FROM qa_e4d_compact_groups
      WHERE account_id=$1 AND save_id=$2`,[accountId,saveId])).rows[0];
    if(report.persisted.groups!==3325||report.persisted.members!==78328||
      report.persisted.cents!=='78328') throw Error('Persisted reconciliation failed');
    const forged=(await c.query('SELECT origin_keys[1] key FROM qa_e4d_compact_groups WHERE group_id=$1',[groups[0].group_id])).rows[0].key;
    if(forged!=='salary.player:salary-0-0:1') throw Error('DB did not derive keys');
    record('db-derived-key',{verified:true});
    await c.query('BEGIN');active=true;
    await c.query("SET LOCAL statement_timeout='10s'");
    await expectCode(c,'late-duplicate-after-set-constraints','23505',async()=>{
      await c.query('SET CONSTRAINTS ALL IMMEDIATE');
      const duplicate=JSON.parse(JSON.stringify(groups[0]));
      duplicate.group_id=randomUUID();duplicate.competence='2999-01-01';duplicate.due_date='2999-01-31';
      duplicate.members=duplicate.members.map(m=>({...m,due_date:'2999-01-31'}));
      await c.query(insertSql,[accountId,saveId,JSON.stringify([duplicate])]);
    });
    await expectCode(c,'immutable-update','55000',()=>c.query(
      'UPDATE qa_e4d_compact_groups SET expected_amount=expected_amount WHERE group_id=$1',[groups[0].group_id]));
    await c.query('ROLLBACK');active=false;
  } finally {if(active) await c.query('ROLLBACK').catch(()=>{});c.release();}
} catch(e) {report.error={message:e.message,code:e.code};}
finally {
  if(setup) {
    const c=await admin.connect();
    try {
      await c.query('BEGIN');
      await c.query("SET LOCAL lock_timeout='5s'");
      await c.query('DROP TABLE IF EXISTS qa_e4d_compact_groups');
      await c.query('DROP TABLE IF EXISTS qa_e4d_save_guard');
      await c.query('DROP FUNCTION IF EXISTS qa_e4d_stamp()');
      await c.query('DROP FUNCTION IF EXISTS qa_e4d_check_insert()');
      await c.query('DROP FUNCTION IF EXISTS qa_e4d_immutable()');
      await c.query('COMMIT');
    } catch(e) {await c.query('ROLLBACK').catch(()=>{});report.cleanupError=e.message;}
    finally {c.release();}
  }
  if(accountId) {
    try {await admin.query('DELETE FROM accounts WHERE id=$1',[accountId]);}
    catch(e) {report.accountCleanupError=e.message;}
  }
  await composition?.close();
  report.postflight=await inspect();
  await admin.end();
  await writeFile(evidence,JSON.stringify(report,null,2));
}
if(report.error||report.cleanupError||report.accountCleanupError) throw Error('E4d proxy failed; inspect evidence');

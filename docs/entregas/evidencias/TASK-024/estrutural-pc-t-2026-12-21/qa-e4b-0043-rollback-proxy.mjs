/* global process, URL */
import pg from 'pg';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';

const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_migrator')
  throw new Error('Unsafe QA target');
const pool = new pg.Pool({ connectionString: url.toString(), max: 2 });
const report = { at: new Date().toISOString(), cases: [] };
const sha256 = value => createHash('sha256').update(value).digest('hex');
const idFor = g => {
  const hex = createHash('md5').update(String(g)).digest('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
};
const dueFor = g => new Date(Date.UTC(2027,g+1,0)).toISOString().slice(0,10);
let composition, accountId, client, inTransaction = false;
try {
  const id = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  const before = (await pool.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players
      WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players`)).rows[0];
  report.preflight = { id, before };
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' || id.port !== 5433 ||
      id.cluster !== '7719575185206327136' || id.owner !== 'futebas_migrator' ||
      id.marker !== 'futebas:task-004:test' || before.accounts !== 0 || before.saves !== 0 ||
      before.copies !== 0 || before.migrations !== 42 || before.players !== 78405)
    throw new Error('QA preflight');
  report.sessionsBefore = (await pool.query(`SELECT count(*)::int n FROM pg_stat_activity
    WHERE datname=current_database() AND pid<>pg_backend_pid()`)).rows[0].n;
  if (report.sessionsBefore !== 0) throw new Error('QA sessions active');
  report.m42Hash = sha256(await readFile('backend/migrations/0042_ai_payroll_header_lookup.sql'));
  if (report.m42Hash !== '9b022783ed6037dae3495183031759846cafc85ac7c89a499e27dff2bd538507')
    throw new Error('m42 bytes changed');
  const fixture = (await pool.query(`SELECT source_sha256 FROM catalog_clubs
    WHERE id='fixture-club-northvale' ORDER BY source_sha256 LIMIT 1`)).rows[0];
  if (!fixture) throw new Error('Fixture catalog missing');
  composition = createBackendComposition('test');
  const login = `qa_e4b_proxy_${randomUUID().replaceAll('-', '')}`;
  await composition.authApplication.createInitialAccount(login, `${randomBytes(24).toString('base64url')}A7!`);
  accountId = (await pool.query(`SELECT account_id FROM account_credentials WHERE login_normalized=$1`,
    [login])).rows[0]?.account_id;
  if (!accountId) throw new Error('Fixture account missing');
  const created = await composition.savesApplication.create(accountId,randomUUID(),{
    managerName:'QA E4b proxy',catalogVersion:fixture.source_sha256,
    clubId:'fixture-club-northvale',slotNumber:1 });
  const context = { accountId, saveId:created.save.id };
  for (let step=0;step<80;step++) {
    if ((await composition.savesApplication.get(context))?.status==='ready') break;
    await composition.worldInitializationWorker.runStep({saveId:context.saveId});
  }
  if ((await composition.savesApplication.get(context))?.status!=='ready')
    throw new Error('Fixture save not ready');
  client = await pool.connect();
  await client.query('BEGIN'); inTransaction=true;
  await client.query("SET LOCAL statement_timeout='30s'");
  await client.query("SET LOCAL lock_timeout='5s'");
  const migration = await readFile('backend/migrations/0043_compact_ai_payroll_members.sql','utf8');
  report.m43DraftHash = sha256(migration);
  await client.query(migration);
  const groups=[];
  for(let g=0;g<3325;g++) {
    const groupId=idFor(g), dueDate=dueFor(g);
    const members=[];
    for(let n=0;n<(g<1853?24:23);n++) {
      const sourceId=`salary-${g}-${n}`;
      members.push({sourceType:'salary.player',sourceId,installmentNumber:1,
        beneficiaryId:sourceId,beneficiaryName:sourceId,amountCents:'1',
        originFingerprint:sha256(sourceId)});
    }
    groups.push({groupObligationId:groupId,clubId:'fixture-club-eastfield',
      category:'salario_jogadores',competence:new Date(Date.UTC(2027,g,1)).toISOString().slice(0,10),
      dueDate,memberCount:members.length,amountCents:String(members.length),members,
      originKeys:['malicious-caller-value']});
  }
  const totalMembers=groups.reduce((sum,group)=>sum+group.members.length,0);
  if(totalMembers!==78328)throw new Error('Proxy member count');
  const started=performance.now();
  for(let start=0;start<groups.length;start+=500) {
    const batch=groups.slice(start,start+500);
    const begin=performance.now();
    const result=await client.query(`INSERT INTO save_finance_ai_payroll_groups(account_id,save_id,
      group_obligation_id,source_sha256,club_id,category,competence,due_date,
      expected_count,expected_amount_cents,members,origin_keys)
      SELECT $1,$2,r."groupObligationId"::uuid,$3,r."clubId",r.category,
        r.competence::date,r."dueDate"::date,r."memberCount",r."amountCents"::bigint,
        r.members,r."originKeys"::text[]
      FROM jsonb_to_recordset($4::jsonb) AS r("groupObligationId" text,"clubId" text,
        category text,competence text,"dueDate" text,"memberCount" integer,
        "amountCents" text,members jsonb,"originKeys" text[])`,
      [accountId,context.saveId,fixture.source_sha256,JSON.stringify(batch)]);
    if(result.rowCount!==batch.length)throw new Error('Proxy insert count');
    report.cases.push({batch:start/500,rows:batch.length,insertMs:performance.now()-begin});
  }
  report.totalInsertMs=performance.now()-started;
  const persisted=(await client.query(`SELECT count(*)::int groups,
    sum(cardinality(origin_keys))::int members,
    count(*) FILTER (WHERE origin_keys @> ARRAY['malicious-caller-value'])::int bad_keys
    FROM save_finance_ai_payroll_groups WHERE account_id=$1 AND save_id=$2`,
    [accountId,context.saveId])).rows[0];
  report.persisted=persisted;
  if(persisted.groups!==3325||persisted.members!==78328||persisted.bad_keys!==0)
    throw new Error('DB-derived origin keys mismatch');
  const first=(await client.query(`SELECT group_obligation_id,origin_keys
    FROM save_finance_ai_payroll_groups WHERE account_id=$1 AND save_id=$2
    ORDER BY competence LIMIT 1`,[accountId,context.saveId])).rows[0];
  await client.query('SET LOCAL enable_seqscan=off');
  const overlap=(await client.query(`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON)
    SELECT 1 FROM save_finance_ai_payroll_groups g
     WHERE g.origin_keys && $3::text[] AND g.account_id=$1 AND g.save_id=$2
       AND g.group_obligation_id<>$4::uuid`,
    [accountId,context.saveId,first.origin_keys,first.group_obligation_id])).rows[0]['QUERY PLAN'][0];
  report.overlapPlan=overlap;
  await client.query('ROLLBACK'); inTransaction=false;
} finally {
  if (inTransaction) await client.query('ROLLBACK').catch(()=>{});
  client?.release();
  if (accountId) await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  await composition?.close();
  report.postflight=(await pool.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players WHERE
      source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players`)).rows[0];
  report.schemaRolledBack=(await pool.query(`SELECT
    NOT EXISTS(SELECT 1 FROM information_schema.columns
      WHERE table_name='save_finance_ai_payroll_groups' AND column_name='members') AS no_members,
    NOT EXISTS(SELECT 1 FROM schema_migrations WHERE version='0043_compact_ai_payroll_members') AS no_m43`)).rows[0];
  await pool.end();
  await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4b-0043-rollback-proxy.json',
    JSON.stringify(report,null,2));
}

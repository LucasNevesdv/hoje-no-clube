/* global process, URL */
import pg from 'pg';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';

const runtimeUrl = new URL(process.env.TEST_DATABASE_URL);
const migratorUrl = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
for (const [url, role] of [[runtimeUrl,'futebas_app'],[migratorUrl,'futebas_migrator']]) {
  if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
      url.pathname !== '/gestor_futebol_test' || url.username !== role)
    throw new Error('Unsafe QA target');
}
const admin = new pg.Pool({ connectionString:migratorUrl.toString(), max:2 });
const runtime = new pg.Pool({ connectionString:runtimeUrl.toString(), max:1 });
const report = { at:new Date().toISOString(), rows:78328, headers:3325, arms:[] };
const sha256 = value => createHash('sha256').update(value).digest('hex');
const idFor = g => {
  const hex = createHash('md5').update(String(g)).digest('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
};
const dueFor = g => new Date(Date.UTC(2027,g+1,0)).toISOString().slice(0,10);
const headerSql = `INSERT INTO save_finance_ai_payroll_groups(account_id,save_id,
  group_obligation_id,source_sha256,club_id,category,competence,due_date,
  expected_count,expected_amount_cents)
 SELECT $1,$2,md5(g::text)::uuid,$3,'fixture-club-eastfield','salario_jogadores',
  (date '2027-01-01'+(g||' month')::interval)::date,
  (date '2027-01-01'+((g+1)||' month')::interval-interval '1 day')::date,
  CASE WHEN g<1853 THEN 24 ELSE 23 END,
  CASE WHEN g<1853 THEN 24 ELSE 23 END
 FROM generate_series(0,3324) AS g`;
const inspect = async () => {
  const id = (await admin.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  const counts = (await admin.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players WHERE
      source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players`)).rows[0];
  return { id, counts };
};
const wal = async client => (await client.query('SELECT pg_current_wal_insert_lsn() AS lsn')).rows[0].lsn;
const walDelta = async (client, before, after) => Number((await client.query(
  'SELECT pg_wal_lsn_diff($1::pg_lsn,$2::pg_lsn)::text AS bytes',[after,before])).rows[0].bytes);
let composition, accountId;
try {
  report.preflight = await inspect();
  const {id,counts} = report.preflight;
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' ||
      id.port !== 5433 || id.cluster !== '7719575185206327136' ||
      id.owner !== 'futebas_migrator' || id.marker !== 'futebas:task-004:test' ||
      counts.accounts !== 0 || counts.saves !== 0 || counts.copies !== 0 ||
      counts.migrations !== 42 || counts.players !== 78405)
    throw new Error('QA preflight failed');
  const fixture = (await admin.query(`SELECT source_sha256 FROM catalog_clubs
    WHERE id='fixture-club-northvale' ORDER BY source_sha256 LIMIT 1`)).rows[0];
  if (!fixture) throw new Error('Fixture catalog missing');
  composition = createBackendComposition('test');
  const login = `qa_e4b_copy_${randomUUID().replaceAll('-', '')}`;
  await composition.authApplication.createInitialAccount(login, `${randomBytes(24).toString('base64url')}A7!`);
  accountId = (await admin.query(`SELECT account_id FROM account_credentials WHERE login_normalized=$1`,
    [login])).rows[0]?.account_id;
  if (!accountId) throw new Error('Fixture account missing');
  const created = await composition.savesApplication.create(accountId,randomUUID(),{
    managerName:'QA E4b copy',catalogVersion:fixture.source_sha256,
    clubId:'fixture-club-northvale',slotNumber:1 });
  const saveId = created.save.id;
  for (let step=0;step<80;step++) {
    if ((await composition.savesApplication.get({accountId,saveId}))?.status==='ready') break;
    await composition.worldInitializationWorker.runStep({saveId});
  }
  if ((await composition.savesApplication.get({accountId,saveId}))?.status!=='ready')
    throw new Error('Fixture save not ready');
  const rows = [];
  const groups = new Map();
  for (let g=0;g<3325;g++) for (let n=0;n<(g<1853?24:23);n++) {
    const sourceId = `salary-${g}-${n}`;
    const row = {groupObligationId:idFor(g),sourceType:'salary.player',sourceId,
      installmentNumber:1,clubId:'fixture-club-eastfield',category:'salario_jogadores',
      dueDate:dueFor(g),beneficiaryId:sourceId,beneficiaryName:sourceId,
      amountCents:'1',originFingerprint:sha256(sourceId)};
    rows.push(row);
    const group = groups.get(row.groupObligationId) ?? { groupObligationId:row.groupObligationId,
      clubId:row.clubId,category:row.category,competence:new Date(Date.UTC(2027,g,1)).toISOString().slice(0,10),
      dueDate:row.dueDate,members:[],originKeys:[] };
    group.members.push(row);
    group.originKeys.push(`${row.sourceType}:${row.sourceId}:${row.installmentNumber}`);
    groups.set(row.groupObligationId,group);
  }
  if (rows.length !== 78328) throw new Error('Row count mismatch');
  const client = await runtime.connect();
  let open = false;
  try {
    await client.query('BEGIN'); open = true;
    await client.query("SET LOCAL statement_timeout='90s'");
    await client.query(headerSql,[accountId,saveId,fixture.source_sha256]);
    const walBefore = await wal(client);
    const started = performance.now();
    for (let start=0;start<rows.length;start+=5000) {
      const batch=rows.slice(start,start+5000);
      const result=await client.query(`INSERT INTO save_finance_ai_payroll_details(account_id,save_id,group_obligation_id,
        source_type,source_id,installment_number,club_id,category,due_date,beneficiary_id,
        beneficiary_name,amount_cents,origin_fingerprint)
        SELECT $1,$2,r."groupObligationId"::uuid,r."sourceType",r."sourceId",r."installmentNumber",
          r."clubId",r.category,r."dueDate"::date,r."beneficiaryId",r."beneficiaryName",
          r."amountCents"::bigint,r."originFingerprint"
        FROM jsonb_to_recordset($3::jsonb) AS r("groupObligationId" text,"sourceType" text,
          "sourceId" text,"installmentNumber" integer,"clubId" text,category text,"dueDate" text,
          "beneficiaryId" text,"beneficiaryName" text,"amountCents" text,"originFingerprint" text)`,
        [accountId,saveId,JSON.stringify(batch)]);
      if (result.rowCount !== batch.length) throw new Error('JSONB count mismatch');
    }
    const detailWallMs = performance.now()-started;
    const walAfter = await wal(client);
    report.arms.push({kind:'physical-detail-jsonb-5000',detailWallMs,
      walBytes:await walDelta(client,walBefore,walAfter),rows:rows.length});
    await client.query('ROLLBACK'); open=false;
  } finally {
    if (open) await client.query('ROLLBACK').catch(()=>{});
    client.release();
  }
  for (const withRegistry of [true]) {
    const compactClient = await admin.connect();
    let compactOpen = false;
    try {
      await compactClient.query('BEGIN'); compactOpen = true;
      await compactClient.query("SET LOCAL statement_timeout='10s'");
      await compactClient.query(`CREATE TABLE qa_e4b_compact_proxy (
        account_id uuid NOT NULL,save_id uuid NOT NULL,group_obligation_id uuid NOT NULL,
        club_id text NOT NULL,category text NOT NULL,competence date NOT NULL,due_date date NOT NULL,
        member_count integer NOT NULL,amount_cents bigint NOT NULL,members jsonb NOT NULL,
        PRIMARY KEY (account_id,save_id,group_obligation_id),
        UNIQUE (account_id,save_id,club_id,category,competence))`);
      await compactClient.query(`CREATE INDEX qa_e4b_compact_lookup
        ON qa_e4b_compact_proxy(group_obligation_id,account_id,save_id)`);
      if (withRegistry) await compactClient.query(`CREATE TABLE qa_e4b_origin_registry (
        account_id uuid NOT NULL,save_id uuid NOT NULL,group_obligation_id uuid NOT NULL,
        source_type text NOT NULL,source_id text NOT NULL,installment_number integer NOT NULL,
        PRIMARY KEY (account_id,save_id,source_type,source_id,installment_number),
        FOREIGN KEY (account_id,save_id,group_obligation_id)
          REFERENCES qa_e4b_compact_proxy(account_id,save_id,group_obligation_id))`);
      const before = await wal(compactClient);
      const started = performance.now();
      const groupRows = [...groups.values()].map(group => ({
        groupObligationId:group.groupObligationId,clubId:group.clubId,
        category:group.category,competence:group.competence,dueDate:group.dueDate,
        members:group.members,memberCount:group.members.length,
        amountCents:String(group.members.length)}));
      for (let start=0;start<groupRows.length;start+=500) {
        const batch=groupRows.slice(start,start+500);
        const result=await compactClient.query(`INSERT INTO qa_e4b_compact_proxy(account_id,save_id,
          group_obligation_id,club_id,category,competence,due_date,member_count,
          amount_cents,members)
          SELECT $1,$2,r."groupObligationId"::uuid,r."clubId",r.category,
            r.competence::date,r."dueDate"::date,r."memberCount",r."amountCents"::bigint,
            r.members
          FROM jsonb_to_recordset($3::jsonb) AS r("groupObligationId" text,"clubId" text,
            category text,competence text,"dueDate" text,"memberCount" integer,
            "amountCents" text,members jsonb)`,
          [accountId,saveId,JSON.stringify(batch)]);
        if (result.rowCount !== batch.length) throw new Error('Compact row count mismatch');
      }
      const groupsWallMs = performance.now()-started;
      const registryStarted = performance.now();
      for (let start=0;start<rows.length;start+=5000) {
        const batch=rows.slice(start,start+5000);
        const result=await compactClient.query(`INSERT INTO qa_e4b_origin_registry(account_id,save_id,
          group_obligation_id,source_type,source_id,installment_number)
          SELECT $1,$2,r."groupObligationId"::uuid,r."sourceType",r."sourceId",r."installmentNumber"
          FROM jsonb_to_recordset($3::jsonb) AS r("groupObligationId" text,"sourceType" text,
            "sourceId" text,"installmentNumber" integer)`,[accountId,saveId,JSON.stringify(batch)]);
        if(result.rowCount!==batch.length)throw new Error('Registry count mismatch');
      }
      const registryWallMs=performance.now()-registryStarted;
      const after = await wal(compactClient);
      report.arms.push({kind:'compact-jsonb-plus-origin-registry',
        groupsWallMs,registryWallMs,totalWallMs:groupsWallMs+registryWallMs,
        walBytes:await walDelta(compactClient,before,after),
        rows:groupRows.length,members:rows.length});
      await compactClient.query('ROLLBACK'); compactOpen = false;
    } finally {
      if (compactOpen) await compactClient.query('ROLLBACK').catch(()=>{});
      compactClient.release();
    }
  }
} finally {
  if (accountId) await admin.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  await composition?.close();
  report.postflight = await inspect();
  await runtime.end();
  await admin.end();
  await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4b-narrow-registry-proxy.json',
    JSON.stringify(report,null,2));
}

/* global process, URL */
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';

const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_migrator')
  throw new Error('Unsafe QA target');
const pool = new pg.Pool({ connectionString:url.toString(), max:2 });
const report = { at:new Date().toISOString(), cases:[] };
let composition, accountId, client, inTransaction=false;
try {
  const id = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  const before = (await pool.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players WHERE
      source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players`)).rows[0];
  report.preflight={id,before};
  if (id.db!=='gestor_futebol_test'||id.role!=='futebas_migrator'||id.port!==5433||
      id.cluster!=='7719575185206327136'||id.owner!=='futebas_migrator'||
      id.marker!=='futebas:task-004:test'||before.accounts!==0||before.saves!==0||
      before.copies!==0||before.migrations!==44||before.players!==78405)
    throw Error('QA preflight failed');
  const fixture=(await pool.query(`SELECT source_sha256 FROM catalog_clubs
    WHERE id='fixture-club-northvale' ORDER BY source_sha256 LIMIT 1`)).rows[0];
  composition=createBackendComposition('test');
  const login=`qa_rev_fk_${randomUUID().replaceAll('-','')}`;
  await composition.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
  accountId=(await pool.query(`SELECT account_id FROM account_credentials WHERE login_normalized=$1`,[login])).rows[0]?.account_id;
  const created=await composition.savesApplication.create(accountId,randomUUID(),{
    managerName:'QA revenue FK plan',catalogVersion:fixture.source_sha256,
    clubId:'fixture-club-northvale',slotNumber:1 });
  const context={accountId,saveId:created.save.id};
  for(let i=0;i<80&&(await composition.savesApplication.get(context))?.status!=='ready';i++)
    await composition.worldInitializationWorker.runStep({saveId:context.saveId});
  if((await composition.savesApplication.get(context))?.status!=='ready')throw Error('save not ready');
  client=await pool.connect();
  const insertHeaders=`INSERT INTO save_finance_ai_revenue_groups(account_id,save_id,
      group_obligation_id,source_sha256,club_id,competence,due_date,expected_count,expected_amount_cents)
    SELECT $1,$2,md5(g::text)::uuid,$3,'fixture-club-eastfield',
      (date '2027-01-01'+(g||' month')::interval)::date,
      (date '2027-01-01'+((g+1)||' month')::interval-interval '1 day')::date,1,1
    FROM generate_series(0,3324) AS g`;
  const riSql=`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON)
    SELECT 1 FROM ONLY public.save_finance_ai_revenue_groups x
    WHERE x.account_id=$1 AND x.save_id=$2 AND x.group_obligation_id=$3
    FOR KEY SHARE OF x`;
  const guardSql=`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON)
    WITH changed_rows AS MATERIALIZED (
      SELECT account_id,save_id,group_obligation_id,club_id,due_date
      FROM save_finance_ai_revenue_groups WHERE account_id=$1 AND save_id=$2
    ) SELECT EXISTS(SELECT 1 FROM changed_rows d
      LEFT JOIN save_finance_ai_revenue_groups g ON g.account_id=d.account_id
        AND g.save_id=d.save_id AND g.group_obligation_id=d.group_obligation_id
      WHERE g.group_obligation_id IS NULL OR g.created_xid<>pg_current_xact_id()
        OR g.club_id IS DISTINCT FROM d.club_id OR g.due_date IS DISTINCT FROM d.due_date)`;
  const lateralGuardSql=`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON)
    WITH changed_rows AS MATERIALIZED (
      SELECT account_id,save_id,group_obligation_id,club_id,due_date
      FROM save_finance_ai_revenue_groups WHERE account_id=$1 AND save_id=$2
    ) SELECT EXISTS(SELECT 1 FROM changed_rows d
      LEFT JOIN LATERAL (
        SELECT group_obligation_id,created_xid,club_id,due_date
        FROM save_finance_ai_revenue_groups g
        WHERE g.account_id=d.account_id AND g.save_id=d.save_id
          AND g.group_obligation_id=d.group_obligation_id
        LIMIT 1
      ) g ON true
      WHERE g.group_obligation_id IS NULL OR g.created_xid<>pg_current_xact_id()
        OR g.club_id IS DISTINCT FROM d.club_id OR g.due_date IS DISTINCT FROM d.due_date)`;
  for(const phase of ['baseline','candidate']){
    await client.query('BEGIN');inTransaction=true;
    await client.query("SET LOCAL statement_timeout='20s'");
    if(phase==='candidate')await client.query(`CREATE INDEX qa_revenue_group_lookup_proxy
      ON save_finance_ai_revenue_groups(group_obligation_id,account_id,save_id)`);
    await client.query(insertHeaders,[accountId,context.saveId,fixture.source_sha256]);
    const firstId=(await client.query(`SELECT group_obligation_id FROM save_finance_ai_revenue_groups
      WHERE account_id=$1 AND save_id=$2 ORDER BY competence LIMIT 1`,[accountId,context.saveId])).rows[0]?.group_obligation_id;
    for(const setting of ['on','off']){
      await client.query(`SET LOCAL enable_seqscan=${setting}`);
      report.cases.push({phase,setting,
        ri:(await client.query(riSql,[accountId,context.saveId,firstId])).rows[0]['QUERY PLAN'][0],
        guard:(await client.query(guardSql,[accountId,context.saveId])).rows[0]['QUERY PLAN'][0],
        lateralGuard:(await client.query(lateralGuardSql,[accountId,context.saveId])).rows[0]['QUERY PLAN'][0]});
    }
    await client.query('ROLLBACK');inTransaction=false;
  }
} finally {
  if(inTransaction)await client.query('ROLLBACK').catch(()=>{});
  client?.release();
  if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);
  await composition?.close();
  report.postflight=(await pool.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations`)).rows[0];
  await pool.end();
  await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4c-revenue-fk-plan.json',
    JSON.stringify(report,null,2));
}

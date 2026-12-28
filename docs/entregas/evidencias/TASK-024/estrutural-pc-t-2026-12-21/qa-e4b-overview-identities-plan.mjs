/* global process, URL */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';

const [accountId,saveId,clubId] = process.argv.slice(2);
if (![accountId,saveId].every(value=>/^[0-9a-f-]{36}$/i.test(value)) || !clubId)
  throw new Error('Fixture identifiers missing');
const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_migrator')
  throw new Error('Unsafe QA target');
const client = new pg.Client({connectionString:url.toString()});
const report={at:new Date().toISOString(),clubId,plans:[]};
try {
  await client.connect();
  const identity=(await client.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  if(identity.db!=='gestor_futebol_test'||identity.role!=='futebas_migrator'||
     identity.port!==5433||identity.cluster!=='7719575185206327136'||
     identity.owner!=='futebas_migrator'||identity.marker!=='futebas:task-004:test')
    throw new Error('QA identity');
  report.identity=identity;
  report.counts=(await client.query(`SELECT
    (SELECT count(*)::int FROM save_finance_ai_payroll_groups WHERE account_id=$1 AND save_id=$2) groups_all,
    (SELECT count(*)::int FROM save_finance_ai_payroll_groups WHERE account_id=$1 AND save_id=$2 AND club_id=$3) groups_club,
    (SELECT count(*)::int FROM save_finance_ai_payroll_details WHERE account_id=$1 AND save_id=$2) details_all,
    (SELECT count(*)::int FROM save_finance_ai_payroll_details d JOIN save_finance_ai_payroll_groups g
      USING(account_id,save_id,group_obligation_id)
      WHERE d.account_id=$1 AND d.save_id=$2 AND g.club_id=$3) details_club`,
    [accountId,saveId,clubId])).rows[0];
  const cases=[
    ['current-identities',`SELECT source_type AS "sourceType",source_id AS "sourceId",
        installment_number AS "installmentNumber",amount_cents::text AS cents,
        due_date::text AS date,direction,state FROM save_finance_obligations
       WHERE account_id=$1 AND save_id=$2 AND club_id=$3
       UNION ALL
       SELECT d.source_type AS "sourceType",d.source_id AS "sourceId",
         d.installment_number AS "installmentNumber",d.amount_cents::text AS cents,
         d.due_date::text AS date,'payable' AS direction,o.state
       FROM save_finance_ai_payroll_details d
       JOIN save_finance_ai_payroll_groups g ON g.account_id=d.account_id AND g.save_id=d.save_id
         AND g.group_obligation_id=d.group_obligation_id
       JOIN save_finance_obligations o ON o.account_id=g.account_id AND o.save_id=g.save_id
         AND o.obligation_id=g.group_obligation_id
       WHERE d.account_id=$1 AND d.save_id=$2 AND g.club_id=$3`],
    ['group-first-materialized',`WITH target_groups AS MATERIALIZED (
       SELECT g.account_id,g.save_id,g.group_obligation_id,o.state
       FROM save_finance_ai_payroll_groups g JOIN save_finance_obligations o
         ON o.account_id=g.account_id AND o.save_id=g.save_id AND o.obligation_id=g.group_obligation_id
       WHERE g.account_id=$1 AND g.save_id=$2 AND g.club_id=$3
     ) SELECT d.source_type AS "sourceType",d.source_id AS "sourceId",
         d.installment_number AS "installmentNumber",d.amount_cents::text AS cents,
         d.due_date::text AS date,'payable' AS direction,g.state
       FROM target_groups g JOIN save_finance_ai_payroll_details d
         ON d.account_id=g.account_id AND d.save_id=g.save_id
         AND d.group_obligation_id=g.group_obligation_id`]
  ];
  for(const [name,sql] of cases) {
    await client.query('BEGIN READ ONLY');
    await client.query("SET LOCAL statement_timeout='8s'");
    try {
      const plan=(await client.query(`EXPLAIN (ANALYZE,BUFFERS,SETTINGS,FORMAT JSON) ${sql}`,
        [accountId,saveId,clubId])).rows[0]['QUERY PLAN'][0];
      report.plans.push({name,plan});
    } catch(error) {
      report.plans.push({name,error:{code:error.code,message:error.message}});
    } finally {await client.query('ROLLBACK');}
  }
} finally {
  await client.end();
  await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4b-overview-identities-plan.json',
    JSON.stringify(report,null,2));
}

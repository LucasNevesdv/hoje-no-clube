/* global process, console */
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
const target = ['save_finance_obligations','save_finance_transactions','save_finance_entries','events','event_outbox',
  'save_finance_ai_payroll_groups','save_finance_ai_payroll_details','save_finance_ai_revenue_groups',
  'save_finance_ai_revenue_details','save_finance_obligation_alerts'];
try {
  const { rows: [identity] } = await pool.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (identity.db !== 'gestor_futebol_test' || identity.role !== 'futebas_migrator' || identity.port !== 5433 ||
      identity.cluster !== '7719575185206327136' || identity.owner !== 'futebas_migrator' ||
      identity.marker !== 'futebas:task-004:test') throw new Error('QA maintenance target mismatch');
  const { rows: [baseline] } = await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies`);
  if (baseline.accounts !== 0 || baseline.saves !== 0 || baseline.copies !== 0)
    throw new Error('QA cleanup invariant failed; reindex was not run');
  const sizes = async () => (await pool.query(`SELECT relname,pg_indexes_size(relid)::text index_bytes
    FROM pg_stat_user_tables WHERE schemaname='public' AND relname=ANY($1::text[]) ORDER BY relname`,[target])).rows;
  const before = await sizes();
  for (const name of target) await pool.query(`REINDEX TABLE public.${name}`);
  const after = await sizes();
  console.log(JSON.stringify({at:new Date().toISOString(),identity,baseline,before,after},null,2));
} finally { await pool.end(); }

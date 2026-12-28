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
    throw new Error('QA cleanup invariant failed; vacuum was not run');
  const before = await pool.query(`SELECT relname,n_dead_tup FROM pg_stat_user_tables
    WHERE schemaname='public' AND relname=ANY($1::text[]) ORDER BY relname`,[target]);
  await pool.query(`VACUUM (ANALYZE) ${target.map(name => `public.${name}`).join(',')}`);
  const after = await pool.query(`SELECT relname,n_live_tup,n_dead_tup FROM pg_stat_user_tables
    WHERE schemaname='public' AND relname=ANY($1::text[]) ORDER BY relname`,[target]);
  console.log(JSON.stringify({ at:new Date().toISOString(),identity,baseline,before:before.rows,after:after.rows },null,2));
} finally { await pool.end(); }

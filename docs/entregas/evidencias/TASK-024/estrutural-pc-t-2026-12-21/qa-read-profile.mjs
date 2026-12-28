/* global process, console */
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
try {
  const { rows: [identity] } = await pool.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (identity.db !== 'gestor_futebol_test' || identity.role !== 'futebas_migrator' || identity.port !== 5433 ||
      identity.cluster !== '7719575185206327136' || identity.owner !== 'futebas_migrator' ||
      identity.marker !== 'futebas:task-004:test') throw new Error('QA profile target mismatch');
  const { rows: [baseline] } = await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches,
    (SELECT count(*)::int FROM schema_migrations) migrations`,['d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987']);
  const { rows: tables } = await pool.query(`SELECT relname,n_live_tup,n_dead_tup,
      pg_relation_size(relid)::text heap_bytes,pg_indexes_size(relid)::text index_bytes
    FROM pg_stat_user_tables WHERE schemaname='public' AND relname=ANY($1::text[]) ORDER BY relname`, [[
      'save_finance_obligations','save_finance_transactions','save_finance_entries','events','event_outbox',
      'save_finance_ai_payroll_groups','save_finance_ai_payroll_details','save_finance_ai_revenue_groups',
      'save_finance_ai_revenue_details']]);
  const { rows: indexes } = await pool.query(`SELECT indexrelname,idx_scan::text,idx_tup_read::text,idx_tup_fetch::text
    FROM pg_stat_user_indexes WHERE schemaname='public' AND indexrelname=ANY($1::text[]) ORDER BY indexrelname`, [[
      'save_finance_entries_cash_balance_idx','save_finance_ai_payroll_details_group_idx',
      'save_finance_ai_revenue_details_group_idx']]);
  const { rows: checkpoints } = await pool.query('SELECT * FROM pg_stat_checkpointer');
  const { rows: functions } = await pool.query(`SELECT schemaname,funcname,calls::text,total_time,self_time
    FROM pg_stat_user_functions WHERE schemaname='public' ORDER BY total_time DESC LIMIT 30`);
  console.log(JSON.stringify({ at:new Date().toISOString(),identity,baseline,tables,indexes,checkpoints,functions },null,2));
} finally { await pool.end(); }

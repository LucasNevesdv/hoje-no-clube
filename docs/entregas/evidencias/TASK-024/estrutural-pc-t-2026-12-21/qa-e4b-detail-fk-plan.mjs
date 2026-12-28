/* global process */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
    url.pathname !== '/gestor_futebol_test' || url.username !== 'futebas_migrator')
  throw new Error('Unsafe QA target');
const client = new pg.Client({ connectionString: url.toString() });
const report = { at: new Date().toISOString() };
try {
  await client.connect();
  report.identity = (await client.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  report.preflight = (await client.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players
      WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players,
    (SELECT count(*)::int FROM finance_validation_queue) queue,
    (SELECT count(*)::int FROM finance_validation_arm) arm`)).rows[0];
  report.active = (await client.query(`SELECT pid,application_name FROM pg_stat_activity
    WHERE backend_type='client backend' AND pid<>pg_backend_pid()`)).rows;
  const id = report.identity, counts = report.preflight;
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' ||
      id.port !== 5433 || id.cluster !== '7719575185206327136' ||
      id.owner !== 'futebas_migrator' || id.marker !== 'futebas:task-004:test' ||
      counts.accounts !== 0 || counts.saves !== 0 || counts.copies !== 0 ||
      counts.migrations !== 41 || counts.players !== 78405 ||
      counts.queue !== 0 || counts.arm !== 0 || report.active.length !== 0)
    throw new Error('QA preflight');
  report.riQueries = (await client.query(`SELECT query,calls,total_exec_time,mean_exec_time,rows
    FROM pg_stat_statements
    WHERE query ILIKE '%save_finance_ai_payroll_groups%'
    ORDER BY total_exec_time DESC LIMIT 20`)).rows;
  report.relation = (await client.query(`SELECT c.relname,pg_relation_size(c.oid)::bigint table_bytes,
    pg_indexes_size(c.oid)::bigint index_bytes,s.n_live_tup,s.n_dead_tup,s.last_analyze,s.last_autoanalyze
    FROM pg_class c LEFT JOIN pg_stat_user_tables s ON s.relid=c.oid
    WHERE c.relname IN ('save_finance_ai_payroll_groups','save_finance_ai_payroll_details')
    ORDER BY c.relname`)).rows;
  const sql = `EXPLAIN (FORMAT JSON, COSTS, BUFFERS)
    SELECT 1 FROM ONLY public.save_finance_ai_payroll_groups x
    WHERE x.account_id='00000000-0000-0000-0000-000000000001'::uuid
      AND x.save_id='00000000-0000-0000-0000-000000000002'::uuid
      AND x.group_obligation_id='00000000-0000-0000-0000-000000000003'::uuid
    FOR KEY SHARE OF x`;
  await client.query('BEGIN READ ONLY');
  report.defaultPlan = (await client.query(sql)).rows[0]['QUERY PLAN'][0];
  await client.query('SET LOCAL enable_seqscan = off');
  report.indexPlan = (await client.query(sql)).rows[0]['QUERY PLAN'][0];
  await client.query('ROLLBACK');
  report.postflight = (await client.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies`)).rows[0];
  await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4b-detail-fk-plan.json',
    JSON.stringify(report,null,2));
} finally { await client.end().catch(() => {}); }

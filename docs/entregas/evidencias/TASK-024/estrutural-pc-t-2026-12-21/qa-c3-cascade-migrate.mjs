/* global URL, process, console */
import pg from 'pg';
import { runMigrations } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.ts';
const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (url.pathname !== '/gestor_futebol_test') throw new Error('database');
url.hostname = '127.0.0.1'; url.port = '5433';
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const id = (await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  const n = (await pool.query(`SELECT (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players,
    (SELECT count(*)::int FROM accounts a JOIN account_credentials c ON c.account_id=a.id
      WHERE c.login_normalized !~ '^task02[01]_(df6c3bc699e444bf882ee55da7b15cf0|other_51b13517a3c14c9c8b2f8e13ab4c5a5e|5461f3ec1a08404299fd2c20d6d5b82b|edge_2488cbc3dc164e20ad3d0ed58e05db47|rollover_8350e47b379349a89bf1b8a831e74796)$') foreign_accounts`)).rows[0];
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' || id.port !== 5433 ||
      id.cluster !== '7719575185206327136' || id.owner !== 'futebas_migrator' ||
      id.marker !== 'futebas:task-004:test' || n.migrations !== 34 || n.accounts !== 5 ||
      n.copies !== 0 || n.players !== 78405 || n.foreign_accounts !== 0) throw new Error('QA preflight mismatch');
  const result = await runMigrations(pool, 'test', 'C:/Pj/FUTEBAS/backend/migrations');
  console.log(JSON.stringify({ before: n, applied: result.applied,
    after: (await pool.query('SELECT count(*)::int n FROM schema_migrations')).rows[0].n }));
} finally { await pool.end(); }

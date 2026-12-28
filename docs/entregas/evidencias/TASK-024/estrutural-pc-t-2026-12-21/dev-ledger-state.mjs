/* global process, console */
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
try {
  const { rows: [id] } = await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`);
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_migrator' || id.port !== 5433 ||
    id.cluster !== '7719575185206327136' || id.owner !== 'futebas_migrator' ||
    id.marker !== 'futebas:task-004:test') throw new Error('QA test identity mismatch');
  const { rows: [counts] } = await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches`,
    ['d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987']);
  const { rows: triggers } = await pool.query(`SELECT tgname,tgenabled,tgdeferrable,tginitdeferred
    FROM pg_trigger WHERE tgrelid='save_finance_entries'::regclass AND NOT tgisinternal ORDER BY tgname`);
  const { rows: constraints } = await pool.query(`SELECT conname,convalidated,pg_get_constraintdef(oid) definition
    FROM pg_constraint WHERE conrelid='save_finance_entries'::regclass AND conname='save_finance_entries_two_postings'`);
  console.log(JSON.stringify({ at: new Date().toISOString(), identity: id, counts, triggers, constraints }));
} finally { await pool.end(); }

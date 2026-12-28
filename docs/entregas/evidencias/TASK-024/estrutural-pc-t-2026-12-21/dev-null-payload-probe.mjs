/* global process, console */
import pg from 'pg';

const pools = [
  new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 }),
  new pg.Pool({ connectionString: process.env.MIGRATOR_DATABASE_URL, max: 1 })
];
try {
  const result = [];
  for (const [index, pool] of pools.entries()) {
    const db = index === 0 ? 'gestor_futebol_test' : 'gestor_futebol_dev';
    const marker = index === 0 ? 'futebas:task-004:test' : 'futebas:task-004:development';
    const { rows: [id] } = await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
      (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
      shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`);
    if (id.db !== db || id.role !== 'futebas_migrator' || id.port !== 5433 ||
      id.cluster !== '7719575185206327136' || id.owner !== 'futebas_migrator' || id.marker !== marker) {
      throw new Error('QA identity mismatch');
    }
    const { rows: [counts] } = await pool.query(`SELECT
      (SELECT count(*)::int FROM schema_migrations) migrations,
      (SELECT count(*)::int FROM events WHERE event_type='finance.obligation-recorded') recorded_events,
      (SELECT count(*)::int FROM events WHERE event_type='finance.obligation-recorded' AND payload ? 'amountCents') recorded_with_amount,
      (SELECT count(*)::int FROM events WHERE event_type='finance.obligation-settled') settled_events,
      (SELECT count(*)::int FROM events WHERE event_type='finance.obligation-settled' AND payload ? 'amountCents') settled_with_amount`);
    if (counts.migrations !== 30) throw new Error('Expected baseline migrations');
    result.push({ db, counts });
  }
  const { rows: [logic] } = await pools[0].query(`SELECT
    ('{"sourceId":"x"}'::jsonb->>'amountCents' <> '100') AS missing_field_mismatch,
    CASE WHEN ('{"sourceId":"x"}'::jsonb->>'amountCents' <> '100') THEN 'reject' ELSE 'accept' END AS current_if_branch,
    ('{"sourceId":"x"}'::jsonb->>'amountCents' IS DISTINCT FROM '100') AS null_safe_mismatch`);
  console.log(JSON.stringify({ at: new Date().toISOString(), result, logic }));
} finally { await Promise.all(pools.map(pool => pool.end())); }

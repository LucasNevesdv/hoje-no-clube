/* global URL, process, console */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const u = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (u.hostname !== '127.0.0.1' || u.port !== '5433' || u.pathname !== '/gestor_futebol_test' ||
    u.username !== 'futebas_migrator') throw new Error('Unsafe QA target');
const pool = new pg.Pool({ connectionString: u.toString(), max: 1 });
try {
  const { rows: [id] } = await pool.query(`SELECT inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (id.port !== 5433 || id.cluster !== '7719575185206327136' ||
      id.owner !== 'futebas_migrator' || id.marker !== 'futebas:task-004:test')
    throw new Error('QA identity mismatch');
  const { rows: [sample] } = await pool.query(`SELECT account_id,save_id,command_id
    FROM command_receipts LIMIT 1`);
  const sql = `EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT 1 FROM ONLY command_receipts
    WHERE account_id=$1 AND save_id=$2 AND command_id=$3 FOR KEY SHARE`;
  const params = sample ? [sample.account_id, sample.save_id, sample.command_id] :
    [randomUUID(), randomUUID(), randomUUID()];
  const defaultPlan = (await pool.query(sql, params)).rows[0]['QUERY PLAN'];
  await pool.query('BEGIN');
  let forcedPlan;
  try {
    await pool.query('SET LOCAL enable_seqscan=off');
    forcedPlan = (await pool.query(sql, params)).rows[0]['QUERY PLAN'];
  } finally { await pool.query('ROLLBACK'); }
  const report = { at: new Date().toISOString(), identity: id, sampleFound: Boolean(sample),
    defaultPlan, forcedPlan };
  await writeFile(new URL('./qa-e4-fk-plan.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally { await pool.end(); }

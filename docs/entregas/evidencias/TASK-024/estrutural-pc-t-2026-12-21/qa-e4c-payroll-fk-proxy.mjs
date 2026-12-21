import pg from 'pg';
import { performance } from 'node:perf_hooks';
import { writeFile } from 'node:fs/promises';

if (process.env.WORLD_TIME_EXPECTED_PORT !== '5433' ||
    process.env.WORLD_TIME_EXPECTED_CLUSTER !== '7719575185206327136') {
  throw new Error('QA identity environment missing');
}
const client = new pg.Client({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL });
await client.connect();
const result = { at: new Date().toISOString(), cluster: process.env.WORLD_TIME_EXPECTED_CLUSTER,
  database: null, marker: null, port: null, before: null, samples: [] };
try {
  const identity = await client.query(`SELECT current_database() database, inet_server_port() port,
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) marker`);
  Object.assign(result, identity.rows[0]);
  if (result.port !== 5433 || result.database !== 'gestor_futebol_test' ||
      result.marker !== 'futebas:task-004:test') throw new Error('QA cluster/database/marker mismatch');
  const before = await client.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies`);
  result.before = before.rows[0];
  if (Object.values(result.before).some(Number)) throw new Error('QA not empty; aborting proxy');
  await client.query('BEGIN');
  await client.query(`CREATE TEMP TABLE fk_parent(account_id uuid,save_id uuid,group_obligation_id uuid,
    PRIMARY KEY(account_id,save_id,group_obligation_id)) ON COMMIT DROP`);
  await client.query(`INSERT INTO fk_parent SELECT '00000000-0000-0000-0000-000000000001'::uuid,
    '00000000-0000-0000-0000-000000000002'::uuid,
    ('00000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid FROM generate_series(1,3325) i`);
  const create = async (name, withFk, withAccountGroupIndex = true) => {
    await client.query(`CREATE TEMP TABLE ${name} (account_id uuid NOT NULL,save_id uuid NOT NULL,
      group_obligation_id uuid NOT NULL,source_type text NOT NULL,source_id text NOT NULL,
      installment_number integer NOT NULL,amount_cents bigint NOT NULL,
      PRIMARY KEY(account_id,save_id,source_type,source_id,installment_number)
      ${withFk ? ',FOREIGN KEY(account_id,save_id,group_obligation_id) REFERENCES fk_parent(account_id,save_id,group_obligation_id)' : ''}
    ) ON COMMIT DROP`);
    if (withAccountGroupIndex) await client.query(`CREATE INDEX ${name}_group_idx ON ${name}(account_id,save_id,group_obligation_id)`);
    await client.query(`CREATE INDEX ${name}_lookup_idx ON ${name}(group_obligation_id,account_id,save_id)`);
  };
  await create('fk_child_a', true);
  await create('fk_child_b', false);
  await create('fk_child_c', true, false);
  for (const [name,withFk] of [['fk_child_a',true],['fk_child_c',true],['fk_child_b',false],
    ['fk_child_b',false],['fk_child_c',true],['fk_child_a',true]]) {
    await client.query(`TRUNCATE ${name}`);
    const started = performance.now();
    const inserted = await client.query(`INSERT INTO ${name}
      SELECT '00000000-0000-0000-0000-000000000001'::uuid,
        '00000000-0000-0000-0000-000000000002'::uuid,
        ('00000000-0000-0000-0000-'||lpad(((i-1)%3325+1)::text,12,'0'))::uuid,
        'salary.player','player-'||i,1,10000 FROM generate_series(1,78328) i`);
    result.samples.push({ withFk, rows: inserted.rowCount, elapsedMs: performance.now()-started });
  }
  await client.query('ROLLBACK');
  const after = await client.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies`);
  result.after = after.rows[0];
  await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4c-payroll-fk-proxy.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
} finally {
  await client.end();
}

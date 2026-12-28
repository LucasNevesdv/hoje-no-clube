/* global URL, process, console */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const url = new URL(process.env.DATABASE_ADMIN_URL);
if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
    url.pathname !== '/postgres' || url.username !== 'postgres')
  throw new Error('Unsafe QA admin target');
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const { rows: [id] } = await pool.query(`SELECT inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    (SELECT shobj_description(oid,'pg_database') FROM pg_database
      WHERE datname='gestor_futebol_test') marker`);
  if (id.port !== 5433 || id.cluster !== '7719575185206327136' ||
      id.marker !== 'futebas:task-004:test') throw new Error('QA cluster mismatch');
  const { rows: candidates } = await pool.query(`SELECT pid,datname,usename,application_name,
    state,query,now()-xact_start xact_age FROM pg_stat_activity
    WHERE datname='gestor_futebol_test' AND application_name=$1 AND query='COMMIT'`,
    ['task024-e2-annual-0038']);
  const backend = candidates[0];
  if (candidates.length !== 1 || !backend || backend.datname !== 'gestor_futebol_test' ||
      backend.usename !== 'futebas_app' || backend.application_name !== 'task024-e2-annual-0038' ||
      backend.state !== 'active' || backend.query !== 'COMMIT')
    throw new Error('Stuck QA COMMIT backend changed; refusing cancellation');
  const { rows: [cancel] } = await pool.query('SELECT pg_cancel_backend($1) canceled', [backend.pid]);
  const report = { at: new Date().toISOString(), id, backend, cancel };
  await writeFile(new URL('./qa-e2-cancel-stuck-commit.json', import.meta.url),
    JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally { await pool.end(); }

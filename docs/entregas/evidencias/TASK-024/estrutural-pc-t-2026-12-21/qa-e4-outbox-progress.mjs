/* global URL, process, console */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';
const u = new URL(process.env.DATABASE_ADMIN_URL);
if (u.hostname !== '127.0.0.1' || u.port !== '5433' || u.pathname !== '/postgres' ||
    u.username !== 'postgres') throw new Error('Unsafe QA observer');
u.pathname = '/gestor_futebol_test';
const pool = new pg.Pool({ connectionString: u.toString(), max: 1 });
try {
  const { rows: [id] } = await pool.query(`SELECT inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (id.port !== 5433 || id.cluster !== '7719575185206327136' ||
      id.owner !== 'futebas_migrator' || id.marker !== 'futebas:task-004:test')
    throw new Error('QA identity mismatch');
  const { rows } = await pool.query(`SELECT calls,rows,total_exec_time,mean_exec_time,query
    FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database())
      AND query LIKE 'INSERT INTO event_outbox%' ORDER BY total_exec_time DESC`);
  const report = { at: new Date().toISOString(), identity: id, rows };
  await writeFile(new URL('./qa-e4-outbox-progress.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally { await pool.end(); }

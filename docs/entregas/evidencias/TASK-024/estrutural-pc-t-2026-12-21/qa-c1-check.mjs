/* global URL, process, console */
import pg from 'pg';
import { PostgresUnitOfWork } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.ts';
import { PostgresTransaction } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-transaction.ts';

const url = new URL(process.env.TEST_DATABASE_URL);
url.hostname = '127.0.0.1';
url.port = '5433';
url.pathname = '/gestor_futebol_test';
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const { rows: [id] } = await pool.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`);
  if (id.db !== 'gestor_futebol_test' || id.role !== 'futebas_app' || id.port !== 5433 ||
      id.cluster !== '7719575185206327136') throw new Error('QA identity mismatch');
  const normal = new PostgresUnitOfWork(pool);
  const worker = new PostgresUnitOfWork(pool, client => new PostgresTransaction(client), 32);
  const read = unit => unit.execute(async tx => (await tx.query('SHOW work_mem')).rows[0].work_mem);
  const result = { identity: id, normal: await read(normal), worker: await read(worker),
    normalAfterWorker: await read(normal) };
  if (result.normal !== '4MB' || result.worker !== '32MB' || result.normalAfterWorker !== '4MB') {
    throw new Error('work_mem scope mismatch ' + JSON.stringify(result));
  }
  console.log(JSON.stringify(result));
} finally { await pool.end(); }

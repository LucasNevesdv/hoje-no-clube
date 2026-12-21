/* global URL, process, console */
import pg from 'pg';
import { writeFile } from 'node:fs/promises';

const target = new URL(process.env.DATABASE_ADMIN_URL);
if (target.hostname !== '127.0.0.1' || target.port !== '5433' ||
    target.pathname !== '/postgres' || target.username !== 'postgres') {
  throw new Error('Unsafe QA admin target');
}
target.pathname = '/gestor_futebol_test';
const pool = new pg.Pool({ connectionString: target.toString(), max: 1 });
const names = [
  'auto_explain.log_min_duration', 'auto_explain.log_nested_statements',
  'auto_explain.log_analyze', 'auto_explain.log_buffers',
  'auto_explain.log_parameter_max_length'
];
const client = await pool.connect();
try {
  await client.query('BEGIN');
  const { rows: [id] } = await client.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  const { rows: [counts] } = await client.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies`);
  const { rows: active } = await client.query(`SELECT pid,datname,application_name
    FROM pg_stat_activity WHERE backend_type='client backend' AND pid<>pg_backend_pid()`);
  if (id.db !== 'gestor_futebol_test' || id.role !== 'postgres' || id.port !== 5433 ||
      id.cluster !== '7719575185206327136' || id.owner !== 'futebas_migrator' ||
      id.marker !== 'futebas:task-004:test' || counts.accounts !== 0 || counts.saves !== 0 ||
      counts.copies !== 0 || active.length !== 0) {
    throw new Error('QA restore preflight failed');
  }
  const { rows: settingsBefore } = await client.query(`SELECT setconfig FROM pg_db_role_setting
    WHERE setdatabase=(SELECT oid FROM pg_database WHERE datname='gestor_futebol_test')
      AND setrole=(SELECT oid FROM pg_roles WHERE rolname='futebas_app')`);
  const { rows: privilegesBefore } = await client.query(`SELECT name,
    has_parameter_privilege('futebas_app',name,'SET') allowed FROM unnest($1::text[]) name`, [names]);
  if (settingsBefore.length !== 1 ||
      !settingsBefore[0].setconfig.includes('session_preload_libraries=auto_explain') ||
      privilegesBefore.some((row) => !row.allowed)) {
    throw new Error('Temporary QA auto_explain setup differs from expected state');
  }
  await client.query('ALTER ROLE futebas_app IN DATABASE gestor_futebol_test RESET session_preload_libraries');
  for (const name of names) {
    await client.query(`REVOKE SET ON PARAMETER "${name}" FROM futebas_app`);
  }
  const { rows: settingsAfter } = await client.query(`SELECT setconfig FROM pg_db_role_setting
    WHERE setdatabase=(SELECT oid FROM pg_database WHERE datname='gestor_futebol_test')
      AND setrole=(SELECT oid FROM pg_roles WHERE rolname='futebas_app')`);
  const { rows: privilegesAfter } = await client.query(`SELECT name,
    has_parameter_privilege('futebas_app',name,'SET') allowed FROM unnest($1::text[]) name`, [names]);
  if (settingsAfter.length !== 0 || privilegesAfter.some((row) => row.allowed)) {
    throw new Error('Temporary QA auto_explain setup was not fully restored');
  }
  await client.query('COMMIT');
  const report = { at: new Date().toISOString(), id, counts,
    settingsBefore, privilegesBefore, settingsAfter, privilegesAfter, restored: true };
  await writeFile(new URL('./qa-e1-auto-explain-restored.json', import.meta.url),
    JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ restored: true, scope: 'isolated QA 5433' }));
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}

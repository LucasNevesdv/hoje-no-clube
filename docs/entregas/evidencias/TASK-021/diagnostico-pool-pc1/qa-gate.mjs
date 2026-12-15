import pg from 'pg';
import process from 'node:process';

const admin = new pg.Pool({connectionString:process.env.DATABASE_ADMIN_URL,max:1});
const test = new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
try {
  const cluster = (await admin.query('SELECT system_identifier::text AS id FROM pg_control_system()')).rows[0];
  const identity = (await admin.query("SELECT pg_get_userbyid(datdba) AS owner, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname='gestor_futebol_test'")).rows[0];
  const location = (await test.query('SELECT inet_server_addr()::text AS host,inet_server_port() AS port,current_database() AS db,current_user AS role')).rows[0];
  const counts = (await test.query('SELECT (SELECT count(*)::int FROM schema_migrations) AS migrations,(SELECT count(*)::int FROM accounts) AS accounts,(SELECT count(*)::int FROM saves) AS saves,(SELECT count(*)::int FROM save_recovery_copies) AS copies,(SELECT count(*)::int FROM auth_sessions) AS sessions,(SELECT count(*)::int FROM catalog_import_versions WHERE is_active) AS active_catalogs')).rows[0];
  const activity = (await admin.query("SELECT state,wait_event_type,count(*)::int AS count FROM pg_stat_activity WHERE datname='gestor_futebol_test' GROUP BY state,wait_event_type ORDER BY state,wait_event_type")).rows;
  const dates = (await test.query('SELECT (SELECT min(created_at) FROM accounts) AS first_account_at,(SELECT min(created_at) FROM saves) AS first_save_at,(SELECT min(created_at) FROM auth_sessions) AS first_session_at')).rows[0];
  const saveStates = (await test.query('SELECT world_model,lifecycle_state,count(*)::int AS count FROM saves GROUP BY world_model,lifecycle_state')).rows;
  const safe = cluster?.id==='7719575185206327136' && identity?.owner==='futebas_migrator' && identity?.marker==='futebas:task-004:test' && location?.host?.startsWith('127.0.0.1') && location?.port===5433 && location?.db==='gestor_futebol_test' && location?.role==='futebas_migrator' && counts?.migrations===24 && counts?.accounts===0 && counts?.saves===0 && counts?.copies===0;
  process.stdout.write(JSON.stringify({at:new Date().toISOString(),clusterId:cluster?.id,identity,location,counts,dates,saveStates,activity,safe})+'\n');
  if(!safe) process.exitCode=2;
} finally {await Promise.all([admin.end(),test.end()]);}

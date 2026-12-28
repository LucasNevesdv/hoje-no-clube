/* global process, URL */
import pg from 'pg';
const url=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(url.hostname!=='127.0.0.1'||url.port!=='5433'||
   url.pathname!=='/gestor_futebol_test'||url.username!=='futebas_migrator')
  throw Error('Unsafe QA URL');
const db=new pg.Client({connectionString:url.toString()});
try {
  await db.connect();
  const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  const counts=(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations`)).rows[0];
  if(identity.db!=='gestor_futebol_test'||identity.role!=='futebas_migrator'||
    identity.port!==5433||identity.cluster!=='7719575185206327136'||
    identity.owner!=='futebas_migrator'||identity.marker!=='futebas:task-004:test'||
    counts.accounts!==0||counts.saves!==0||counts.copies!==0||counts.migrations!==45)
    throw Error('QA read gate failed');
  const fk=(await db.query(`SELECT conname,pg_get_constraintdef(oid) definition
    FROM pg_constraint WHERE conrelid='save_finance_ai_payroll_details'::regclass
      AND contype='f' ORDER BY conname`)).rows;
  const triggers=(await db.query(`SELECT tgname,pg_get_triggerdef(oid) definition
    FROM pg_trigger WHERE tgrelid IN ('save_finance_ai_payroll_details'::regclass,
      'save_finance_ai_payroll_groups'::regclass) AND NOT tgisinternal
    ORDER BY tgname`)).rows;
  process.stdout.write(JSON.stringify({identity,counts,fk,triggers},null,2));
} finally {await db.end();}

/* global URL, process, console */
import pg from 'pg';
const urls = ['TEST_MIGRATOR_DATABASE_URL','MIGRATOR_DATABASE_URL'];
const expected = [
  ['gestor_futebol_test','futebas:task-004:test',0,0,0,35],
  ['gestor_futebol_dev','futebas:task-004:development',1,1,0,30]
];
const reports = [];
for (let i=0;i<urls.length;i++) {
  const url = new URL(process.env[urls[i]]);
  if (url.hostname !== '127.0.0.1' || url.port !== '5433' ||
      url.pathname !== `/${expected[i][0]}`) throw new Error('URL target mismatch');
  const pool = new pg.Pool({ connectionString:url.toString(),max:1 });
  try {
    const id=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
      (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
      shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
    const counts=(await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
      (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
      (SELECT count(*)::int FROM schema_migrations) migrations,
      (SELECT count(*)::int FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players,
      (SELECT count(*)::int FROM catalog_clubs WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') clubs`)).rows[0];
    if (id.db !== expected[i][0] || id.role !== 'futebas_migrator' || id.port !== 5433 ||
        id.cluster !== '7719575185206327136' || id.owner !== 'futebas_migrator' || id.marker !== expected[i][1] ||
        counts.accounts !== expected[i][2] || counts.saves !== expected[i][3] ||
        counts.copies !== expected[i][4] || counts.migrations !== expected[i][5] ||
        counts.players !== 78405 || counts.clubs !== 3326) throw new Error('QA identity/inventory mismatch');
    reports.push({id,counts});
  } finally { await pool.end(); }
}
const adminUrl=new URL(process.env.DATABASE_ADMIN_URL);
if (adminUrl.hostname !== '127.0.0.1' || adminUrl.port !== '5433' ||
    adminUrl.pathname !== '/postgres' || adminUrl.username !== 'postgres') throw new Error('admin target');
const admin=new pg.Pool({connectionString:adminUrl.toString(),max:1});
try {
  const clients=(await admin.query(`SELECT pid,datname,application_name,state FROM pg_stat_activity
    WHERE backend_type='client backend' AND pid<>pg_backend_pid() ORDER BY pid`)).rows;
  if (clients.length) throw new Error('QA cluster has another client: '+JSON.stringify(clients));
  console.log(JSON.stringify({at:new Date().toISOString(),reports,clients}));
} finally {await admin.end();}

import pg from 'pg';
const db = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
try {
  const identity = (await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker,(SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM schema_migrations) migrations
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  const catalog=(await db.query(`SELECT source_sha256,count(*) players FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987' GROUP BY 1`)).rows;
  console.log(JSON.stringify({identity,catalog}));
} finally { await db.end(); }
/* global process, console */

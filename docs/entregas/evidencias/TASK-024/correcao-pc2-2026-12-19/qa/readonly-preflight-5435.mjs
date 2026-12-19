import pg from 'pg';
const db = new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
try {
 await db.query('BEGIN READ ONLY');
 const identity=(await db.query(`SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
 (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) is_super,pg_get_userbyid(datdba) owner,
 (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies
 FROM pg_database WHERE datname=current_database()`)).rows[0];
 const marker=(await db.query(`SELECT shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0]?.marker;
 const catalog=(await db.query(`SELECT count(DISTINCT source_sha256)::int versions,count(*) FILTER(WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987')::int official_players FROM catalog_players`)).rows[0];
 const byWorld=(await db.query(`SELECT w.storage_model model,w.source_sha256,count(*)::int saves FROM save_worlds w GROUP BY 1,2 ORDER BY 1,2`)).rows;
 const finance=(await db.query(`SELECT count(*)::int obligations,count(*) FILTER(WHERE state='scheduled')::int scheduled,
 count(*) FILTER(WHERE state='scheduled' AND due_date<=CURRENT_DATE)::int due_by_machine_date FROM save_finance_obligations`)).rows[0];
 const dueCareer=(await db.query(`SELECT count(*)::int scheduled_due FROM save_finance_obligations o JOIN save_worlds w USING(account_id,save_id)
 WHERE o.state='scheduled' AND o.due_date<=w.world_date`)).rows[0];
 const entries=(await db.query(`SELECT count(*)::int entries,count(DISTINCT (account_id,save_id))::int saves_with_entries FROM save_finance_entries`)).rows[0];
 const sizes=(await db.query(`SELECT count(*)::int saves,max(obligations)::int max_obligations,max(entries)::int max_entries,
 percentile_disc(0.5) within group(order by obligations)::int median_obligations FROM (
 SELECT s.account_id,s.id,count(DISTINCT o.obligation_id)::int obligations,count(DISTINCT e.transaction_id)::int entries
 FROM saves s LEFT JOIN save_finance_obligations o ON o.account_id=s.account_id AND o.save_id=s.id LEFT JOIN save_finance_entries e ON e.account_id=s.account_id AND e.save_id=s.id
 GROUP BY s.account_id,s.id) q`)).rows[0];
 await db.query('ROLLBACK');
 console.log(JSON.stringify({identity:{db:identity.db,port:identity.port,cluster:identity.cluster,roleIsMigrator:identity.owner==='futebas_migrator',markerMatches:marker==='futebas:task-004:test',superuser:identity.is_super,accounts:identity.accounts,saves:identity.saves,copies:identity.copies},catalog,byWorld,finance,dueCareer,entries,sizes}));
} finally { await db.end(); }

/* global process, console */

import pg from 'pg'; const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1}); try { await db.query('BEGIN READ ONLY'); const r=await db.query(`SELECT s.catalog_version_sha256, s.world_model, count(DISTINCT s.id)::int saves,
max(COALESCE(oc.n,0))::int max_obligations,max(COALESCE(ec.n,0))::int max_entries,
max(COALESCE(dc.n,0))::int max_scheduled_due FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
LEFT JOIN LATERAL(SELECT count(*) n FROM save_finance_obligations o WHERE o.account_id=s.account_id AND o.save_id=s.id) oc ON true
LEFT JOIN LATERAL(SELECT count(*) n FROM save_finance_entries e WHERE e.account_id=s.account_id AND e.save_id=s.id) ec ON true
LEFT JOIN LATERAL(SELECT count(*) n FROM save_finance_obligations o WHERE o.account_id=s.account_id AND o.save_id=s.id AND o.state='scheduled' AND o.due_date<=w.world_date) dc ON true
GROUP BY 1,2 ORDER BY 1,2`); await db.query('ROLLBACK'); console.log(JSON.stringify(r.rows)); } finally {await db.end();}
/* global process, console */

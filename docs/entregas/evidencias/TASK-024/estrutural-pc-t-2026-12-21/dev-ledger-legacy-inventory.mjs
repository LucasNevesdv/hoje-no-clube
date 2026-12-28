/* global process, console */
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.MIGRATOR_DATABASE_URL, max: 1 });
try {
  const { rows: [id] } = await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`);
  if (id.db !== 'gestor_futebol_dev' || id.role !== 'futebas_migrator' || id.port !== 5433 ||
    id.cluster !== '7719575185206327136' || id.owner !== 'futebas_migrator' ||
    id.marker !== 'futebas:task-004:development') throw new Error('Protected QA dev identity mismatch');
  const { rows: [entries] } = await pool.query(`SELECT count(*)::int rows,
    count(*) FILTER (WHERE entry_number=1)::int slot1,
    count(*) FILTER (WHERE entry_number=2)::int slot2,
    count(*) FILTER (WHERE entry_number NOT IN (1,2))::int other_slots
    FROM save_finance_entries`);
  const { rows: transactionTypes } = await pool.query(`WITH legs AS (
      SELECT t.transaction_id,t.account_id,t.save_id,t.transaction_type,t.original_transaction_id,
        count(e.entry_number)::int legs,min(e.entry_number) min_slot,max(e.entry_number) max_slot,
        COALESCE(sum(e.amount_cents),0)::numeric cents
      FROM save_finance_transactions t LEFT JOIN save_finance_entries e
        ON e.account_id=t.account_id AND e.save_id=t.save_id AND e.transaction_id=t.transaction_id
      GROUP BY t.transaction_id,t.account_id,t.save_id,t.transaction_type,t.original_transaction_id
    ) SELECT transaction_type,count(*)::int transactions,min(legs) min_legs,max(legs) max_legs,
      count(*) FILTER (WHERE legs<>2 OR min_slot<>1 OR max_slot<>2)::int invalid_slots,
      count(*) FILTER (WHERE cents<>0)::int unbalanced,
      count(*) FILTER (WHERE original_transaction_id IS NOT NULL)::int reversals
      FROM legs GROUP BY transaction_type ORDER BY transaction_type`);
  console.log(JSON.stringify({ at: new Date().toISOString(), identity: id, entries, transactionTypes }));
} finally { await pool.end(); }

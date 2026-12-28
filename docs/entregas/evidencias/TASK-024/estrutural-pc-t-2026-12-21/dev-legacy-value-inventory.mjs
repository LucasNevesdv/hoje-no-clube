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
  const { rows: recorded } = await pool.query(`SELECT COALESCE(w.storage_model,'missing') model,count(*)::int rows,
    count(*) FILTER (WHERE e.payload->>'obligationId' IS DISTINCT FROM o.obligation_id::text)::int obligation_id_mismatch,
    count(*) FILTER (WHERE e.payload->>'sourceType' IS DISTINCT FROM o.source_type)::int source_type_mismatch,
    count(*) FILTER (WHERE e.payload->>'sourceId' IS DISTINCT FROM o.source_id)::int source_id_mismatch,
    count(*) FILTER (WHERE e.payload->>'installmentNumber' IS DISTINCT FROM o.installment_number::text)::int installment_mismatch,
    count(*) FILTER (WHERE e.payload->>'amountCents' IS DISTINCT FROM o.amount_cents::text)::int amount_mismatch,
    count(*) FILTER (WHERE e.payload->>'clubId' IS DISTINCT FROM o.club_id)::int club_mismatch
    FROM save_finance_obligations o
    JOIN events e ON e.account_id=o.account_id AND e.save_id=o.save_id AND e.event_id=o.created_event_id
    LEFT JOIN save_worlds w ON w.account_id=o.account_id AND w.save_id=o.save_id
    GROUP BY 1 ORDER BY 1`);
  const { rows: settled } = await pool.query(`SELECT COALESCE(w.storage_model,'missing') model,count(*)::int rows,
    count(*) FILTER (WHERE e.payload->>'obligationId' IS DISTINCT FROM o.obligation_id::text)::int obligation_id_mismatch,
    count(*) FILTER (WHERE e.payload->>'transactionId' IS DISTINCT FROM o.settlement_transaction_id::text)::int transaction_id_mismatch,
    count(*) FILTER (WHERE e.payload->>'amountCents' IS DISTINCT FROM o.amount_cents::text)::int amount_mismatch,
    count(*) FILTER (WHERE e.payload->>'direction' IS DISTINCT FROM o.direction)::int direction_mismatch,
    count(*) FILTER (WHERE e.payload->>'settledGameDate' IS DISTINCT FROM o.settled_game_date::text)::int date_mismatch,
    count(*) FILTER (WHERE NOT (e.payload ? 'payerClubId') OR e.payload->>'payerClubId' IS DISTINCT FROM
      CASE WHEN o.direction='payable' THEN o.club_id ELSE o.counterparty_id END)::int payer_mismatch,
    count(*) FILTER (WHERE NOT (e.payload ? 'recipientClubId') OR e.payload->>'recipientClubId' IS DISTINCT FROM
      CASE WHEN o.direction='payable' THEN o.counterparty_id ELSE o.club_id END)::int recipient_mismatch
    FROM save_finance_obligations o
    JOIN events e ON e.account_id=o.account_id AND e.save_id=o.save_id AND e.event_id=o.settlement_event_id
    LEFT JOIN save_worlds w ON w.account_id=o.account_id AND w.save_id=o.save_id
    WHERE o.state='settled' GROUP BY 1 ORDER BY 1`);
  console.log(JSON.stringify({ at: new Date().toISOString(), identity: id, recorded, settled }));
} finally { await pool.end(); }

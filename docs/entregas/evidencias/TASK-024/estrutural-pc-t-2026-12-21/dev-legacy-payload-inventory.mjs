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
  const { rows: counts } = await pool.query(`SELECT event_type,count(*)::int events,
    count(*) FILTER (WHERE NOT payload ? 'obligationId')::int missing_obligation_id,
    count(*) FILTER (WHERE NOT payload ? 'sourceType')::int missing_source_type,
    count(*) FILTER (WHERE NOT payload ? 'sourceId')::int missing_source_id,
    count(*) FILTER (WHERE NOT payload ? 'installmentNumber')::int missing_installment_number,
    count(*) FILTER (WHERE NOT payload ? 'amountCents')::int missing_amount_cents,
    count(*) FILTER (WHERE NOT payload ? 'transactionId')::int missing_transaction_id,
    count(*) FILTER (WHERE NOT payload ? 'direction')::int missing_direction,
    count(*) FILTER (WHERE NOT payload ? 'settledGameDate')::int missing_settled_game_date,
    count(*) FILTER (WHERE NOT payload ? 'payerClubId')::int missing_payer_club_id,
    count(*) FILTER (WHERE NOT payload ? 'recipientClubId')::int missing_recipient_club_id,
    count(*) FILTER (WHERE NOT payload ? 'clubId')::int missing_club_id,
    count(*) FILTER (WHERE NOT payload ? 'sourceSha256')::int missing_source_sha256
    FROM events WHERE event_type IN ('finance.obligation-recorded','finance.obligation-settled')
    GROUP BY event_type ORDER BY event_type`);
  console.log(JSON.stringify({ at: new Date().toISOString(), identity: id, counts }));
} finally { await pool.end(); }

/* global URL, process, console */
import pg from 'pg';
import { readFile, writeFile } from 'node:fs/promises';

const target = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if (target.hostname !== '127.0.0.1' || target.port !== '5433' ||
    target.pathname !== '/gestor_futebol_test' || target.username !== 'futebas_migrator')
  throw new Error('Expected isolated QA test database');
const pool = new pg.Pool({ connectionString: target.toString(), max: 1 });
try {
  const { rows: [identity] } = await pool.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
    FROM pg_database WHERE datname=current_database()`);
  if (identity.db !== 'gestor_futebol_test' || identity.role !== 'futebas_migrator' ||
      identity.port !== 5433 || identity.cluster !== '7719575185206327136' ||
      identity.owner !== 'futebas_migrator' || identity.marker !== 'futebas:task-004:test')
    throw new Error('QA identity mismatch');
  const annual = JSON.parse(await readFile(new URL('./e3-annual-clean-c5/annual-start.json', import.meta.url)));
  const official = annual.metadata.source_sha256;
  const { rows: [volume] } = await pool.query(`WITH player_salaries AS (
    SELECT club_id,((financial_data->>'salario_mensal')::numeric*100)::bigint cents
    FROM catalog_players WHERE source_sha256=$1 AND club_id IS NOT NULL
  ), per_club AS (
    SELECT club_id,count(*)::int salaries,sum(cents)::text total_cents
    FROM player_salaries GROUP BY club_id
  ) SELECT count(*)::int paying_clubs,sum(salaries)::int individual_rows,
    sum(salaries) FILTER (WHERE club_id=$2)::int player_club_rows,
    count(*) FILTER (WHERE club_id<>$2)::int ai_clubs,
    sum(salaries) FILTER (WHERE club_id<>$2)::int ai_individual_rows,
    sum(salaries) FILTER (WHERE club_id=$2)::int retained_player_rows,
    sum(salaries) FILTER (WHERE club_id=$2)::int retained_player_payments,
    min(salaries)::int min_salaries_per_club,max(salaries)::int max_salaries_per_club,
    sum(total_cents::numeric)::text total_cents,
    sum(total_cents::numeric) FILTER (WHERE club_id<>$2)::text ai_total_cents
    FROM per_club`, [official, annual.clubId]);
  const result = { at: new Date().toISOString(), identity, official, controlledClubId: annual.clubId,
    volume, hypotheticalPaymentsAfterAiAggregation: volume.ai_clubs + volume.retained_player_payments + 9_978,
    note: 'Read-only catalog volume; hypothetical count assumes 9978 unchanged TV/sponsor payments. No product change applied.' };
  await writeFile(new URL('./qa-e4-aggregation-volume.json', import.meta.url), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
} finally { await pool.end(); }

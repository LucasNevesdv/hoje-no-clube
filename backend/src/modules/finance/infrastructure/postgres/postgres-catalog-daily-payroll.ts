import type { SaveContext } from '../../../save-context/domain/model.js';
import type { PostgresQueryExecutor } from '../../../save-context/infrastructure/postgres/postgres-transaction.js';
import { resolveContractDates, type CareerOrigin } from '../../../tactics/domain/contract-dates.js';
import { MINIMUM_OTHER_CLUB_CONTRACT_YEARS } from '../../../world-initialization/domain/initial-contracts.js';
import { DAILY_RECURRING_CLUB_BATCH, type CatalogDailyPayroll } from '../../application/daily-recurring-plan.js';
import type { FinanceCareer } from '../../application/ports.js';
import type { IndividualSalaryOrigins, RecurringClub } from '../../application/recurring-inputs.js';
import { compareFinanceUtf8 } from '../../domain/daily-due-plan.js';
import { monthBounds } from '../../domain/recurring-contracts.js';

export function minimumInitialAiSalaryEnd(origin: CareerOrigin): string | null {
  return resolveContractDates(null, {
    yearsRemaining: MINIMUM_OTHER_CLUB_CONTRACT_YEARS, assignmentKind: 'other-club-draw'
  }, origin).endsOn;
}

/** Summarize pristine catalog contracts for exactly one due competence under the save lock. */
export async function readCatalogDailyPayroll(db: PostgresQueryExecutor, context: SaveContext, career: FinanceCareer,
  origin: CareerOrigin, clubs: RecurringClub[], competence: string, controlledClub: string,
  individualOrigins: IndividualSalaryOrigins): Promise<CatalogDailyPayroll | undefined> {
  if (career.worldModel !== 2) return;
  const month = monthBounds(competence.slice(0, 7));
  const minimumEnd = minimumInitialAiSalaryEnd(origin);
  if (!minimumEnd || origin.date >= month.end || month.end > minimumEnd) return;
  const firstDay = origin.date > month.start ? origin.date : month.start;
  const activeDays = (Date.parse(month.end) - Date.parse(firstDay)) / 86_400_000;
  const playerOrigins = [...(individualOrigins.get('player') ?? [])];
  const initialClub = career.initialClubId ?? career.selectedClubId;
  const rows = await db.query<{ club_id: string; supported: boolean; amount_cents: string | null; member_count: number }>(
    `WITH changed_players AS (
       SELECT occurrence_id FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND club_override_present
       UNION SELECT occurrence_id FROM save_world_player_contract_overrides WHERE account_id=$1 AND save_id=$2
       UNION SELECT subject_id FROM save_finance_salary_terms WHERE account_id=$1 AND save_id=$2 AND kind='player'
       UNION SELECT subject_id FROM save_finance_salary_cuts WHERE account_id=$1 AND save_id=$2 AND kind='player'
     ), exceptions AS (
       SELECT unnest($5::text[]) AS club_id
       UNION SELECT b.original_club_id FROM changed_players changed JOIN catalog_world_player_base b
         ON b.source_sha256=$3 AND b.projection_version=$4 AND b.occurrence_id=changed.occurrence_id
       UNION SELECT club_id FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND club_override_present
       UNION SELECT club_id FROM save_finance_salary_terms WHERE account_id=$1 AND save_id=$2
     ), projected AS MATERIALIZED (
       SELECT p.club_id,p.monthly_cents,p.member_count,p.first_occurrence
       FROM catalog_monthly_payroll_projection p LEFT JOIN catalog_payroll_projection_epochs e USING(source_sha256)
       WHERE $7::numeric=$8::numeric AND cardinality($9::text[])=0
         AND p.source_sha256=$3 AND p.projection_version=$4 AND p.epoch=COALESCE(e.epoch,0)
     ), coverage AS (
       -- The projection has at most one row per current catalog club by FK and PK.
       SELECT (SELECT count(*) FROM projected) =
         (SELECT count(*) FROM catalog_clubs WHERE source_sha256=$3) AS complete
     ), installments AS (
       SELECT b.original_club_id AS club_id,b.occurrence_id,
         CASE WHEN $7::numeric=$8::numeric THEN p.monthly_cents::numeric
              ELSE div(p.monthly_cents::numeric * $7::numeric + div($8::numeric,2),$8::numeric) END AS cents
       FROM catalog_world_player_base b LEFT JOIN catalog_initial_player_salary p
         ON p.source_sha256=b.source_sha256 AND p.occurrence_id=b.occurrence_id
       WHERE b.source_sha256=$3 AND b.projection_version=$4 AND b.original_club_id IS NOT NULL
         AND NOT (SELECT complete FROM coverage)
         AND NOT EXISTS (SELECT 1 FROM exceptions e WHERE e.club_id=b.original_club_id)
     ), summaries AS (
       SELECT club_id,sum(cents)::text AS amount_cents,(count(*) FILTER (WHERE cents>0))::int AS member_count,
         min(occurrence_id) FILTER (WHERE cents>0) AS first_occurrence,
         sum(cents) <= 9223372036854775807::numeric AND bool_and(cents IS NOT NULL
           AND CASE WHEN cardinality($9::text[]) > 0 AND cents>0 THEN
             NOT (encode(sha256(convert_to(array_to_json(ARRAY['initial:'||occurrence_id,club_id,$6::text])::text,'UTF8')), 'hex')=ANY($9))
           ELSE TRUE END) AS supported
       FROM installments GROUP BY club_id
     )
     SELECT p.club_id,p.monthly_cents IS NOT NULL AS supported,p.monthly_cents::text AS amount_cents,p.member_count,p.first_occurrence
     FROM projected p WHERE (SELECT complete FROM coverage)
       AND NOT EXISTS (SELECT 1 FROM exceptions e WHERE e.club_id=p.club_id)
     UNION ALL SELECT club_id,COALESCE(supported,false),amount_cents,member_count,first_occurrence FROM summaries
     UNION ALL SELECT club_id,false,NULL,0,NULL FROM exceptions WHERE club_id IS NOT NULL
     ORDER BY first_occurrence NULLS LAST`,
    [context.accountId, context.saveId, career.catalogVersion, career.worldBaseVersion,
      [initialClub, controlledClub], competence.slice(0,7), activeDays, month.days, playerOrigins]);

  const excluded = new Set<string>();
  const summaries = new Map<string, { amountCents: string; memberCount: number; occurrenceOrder: number }>();
  for (const [occurrenceOrder, row] of rows.rows.entries()) {
    if (!row.supported) excluded.add(row.club_id);
    else if (row.member_count > 0 && row.amount_cents !== null)
      summaries.set(row.club_id, { amountCents: row.amount_cents, memberCount: row.member_count, occurrenceOrder });
  }
  // Keep an entire cursor batch on its existing path if its normal SQL order
  // would have to interleave summarized players and individual terms.
  const orderedClubs = clubs.map(club => {
    if (!club.id || club.id.length > 200 || club.id.trim() !== club.id) excluded.add(club.id);
    return club.id;
  }).sort(compareFinanceUtf8);
  const groupedClubs = new Set<string>();
  for (let first = 0; first < orderedClubs.length; first += DAILY_RECURRING_CLUB_BATCH) {
    const batch = orderedClubs.slice(first, first + DAILY_RECURRING_CLUB_BATCH);
    if (batch.some(club => excluded.has(club))) continue;
    for (const club of batch) groupedClubs.add(club);
  }
  return { competence, groupedClubs, summaries };
}

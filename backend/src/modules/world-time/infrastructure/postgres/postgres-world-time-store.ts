import { worldAdvanceChannel } from "./world-advance-notifications.js";
import type { Pool, QueryResultRow } from "pg";
import type { SaveContext } from "../../../save-context/domain/model.js";
import type { PostgresQueryExecutor } from "../../../save-context/infrastructure/postgres/postgres-transaction.js";
import { PostgresWorldStateReader } from "../../../world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import { resolveCareerOrigin } from "../../../tactics/domain/contract-dates.js";
import type { EffectiveSalaryTerm } from "../../../finance/domain/recurring-contracts.js";
import type { WorldAdvanceJobQueue, WorldAdvanceJobRecord, WorldAdvanceSaveRecord,
  WorldAdvanceStatus, WorldTimeStore, WorldAdvanceStoredAlert, WorldAdvanceAlert,
  WorldAdvanceRosterContract } from "../../application/ports.js";

const jobColumns = `id,account_id,save_id,origin_date::text,target_date::text,cursor_date::text,
  processing_date::text,status,stop_match_id,failure_code,steps`;

export class PostgresWorldTimeStore implements WorldTimeStore {
  constructor(private readonly executor: PostgresQueryExecutor) {}

  async readSave(context: SaveContext): Promise<WorldAdvanceSaveRecord | null> {
    const result = await this.executor.query<WorldAdvanceSaveRecord>(`SELECT revision::text,world_date::text,lifecycle_state,current_club_id AS club_id
      FROM saves WHERE account_id=$1 AND id=$2`, [context.accountId, context.saveId]);
    return result.rows[0] ?? null;
  }

  async hasOnlyRecurringBatchEventsBetween(context: SaveContext, afterRevision: bigint, throughRevision: bigint): Promise<boolean> {
    if (afterRevision < 0n || throughRevision <= afterRevision) return false;
    const result = await this.executor.query<{ safe: boolean }>(`WITH revisions AS (
      SELECT e.aggregate_revision, e.event_index, e.event_type, e.command_id, r.command_type
      FROM events e
      LEFT JOIN command_receipts r ON r.account_id=e.account_id AND r.save_id=e.save_id AND r.command_id=e.command_id
      WHERE e.account_id=$1 AND e.save_id=$2
        AND e.aggregate_revision>$3::bigint AND e.aggregate_revision<=$4::bigint
    ), per_revision AS (
      SELECT aggregate_revision, count(*) AS event_count,
        count(DISTINCT event_index) AS distinct_indexes, min(event_index) AS min_index, max(event_index) AS max_index,
        count(*) FILTER (WHERE event_type='finance.recurring-batch-recorded' AND event_index=0) AS batch_markers,
        count(*) FILTER (WHERE NOT (
          (event_type='finance.recurring-batch-recorded' AND event_index=0) OR
          (event_type='finance.obligation-recorded' AND event_index>0)
        )) AS invalid_events,
        count(DISTINCT command_id) AS command_count,
        count(*) FILTER (WHERE command_type='finance.recurring-batch') AS valid_receipts,
        count(*) FILTER (WHERE command_type IS DISTINCT FROM 'finance.recurring-batch') AS invalid_receipts
      FROM revisions GROUP BY aggregate_revision
    )
    SELECT count(*)=$4::bigint-$3::bigint
      AND coalesce(min(aggregate_revision)=$3::bigint+1,FALSE)
      AND coalesce(max(aggregate_revision)=$4::bigint,FALSE)
      AND coalesce(bool_and(event_count=distinct_indexes AND min_index=0 AND max_index=event_count-1
        AND batch_markers=1 AND invalid_events=0 AND command_count=1 AND valid_receipts=event_count
        AND invalid_receipts=0),FALSE) AS safe
    FROM per_revision`, [context.accountId, context.saveId, afterRevision.toString(), throughRevision.toString()]);
    return result.rows[0]?.safe === true;
  }

  async readNextMatch(context: SaveContext, clubId: string, from: string) {
    const result = await this.readCalendarMatch<{ match_id: string; match_date: string }>("world-calendar-next-v1", `SELECT match_id,match_date::text FROM save_world_calendar_matches
      WHERE account_id=$1 AND save_id=$2 AND state='scheduled' AND (home_club_id=$3 OR away_club_id=$3)
      AND match_date >= $4::date ORDER BY match_date,match_id LIMIT 1`, [context.accountId,context.saveId,clubId,from]);
    return result.rows[0] ?? null;
  }

  private readCalendarMatch<Row extends QueryResultRow>(name: string, text: string, values: readonly unknown[]) {
    // The statement plan is reusable per PostgreSQL connection. Each execution
    // still reads the latest dates and overrides visible to its transaction.
    return this.executor.queryPrepared ? this.executor.queryPrepared<Row>(name, text, values) : this.executor.query<Row>(text, values);
  }

  async readNextDueDate(context: SaveContext, after: string) {
    const result = await this.executor.query<{ due_date: string | null }>(`SELECT min(due_date)::text AS due_date FROM save_finance_obligations
      WHERE account_id=$1 AND save_id=$2 AND state='scheduled' AND due_date>$3::date`, [context.accountId,context.saveId,after]);
    return result.rows[0]?.due_date ?? null;
  }

  async readRevenueProjection(context: SaveContext, clubId: string) {
    const events = await this.executor.query<Record<string, unknown>>(`SELECT event_id,event_type,effective_game_date::text,payload,aggregate_revision::text
      FROM events WHERE account_id=$1 AND save_id=$2 AND event_type IN ('save.initialization-requested','save.initialization-completed')
      ORDER BY aggregate_revision,event_index`,[context.accountId,context.saveId]);
    const receipts = await this.executor.query<Record<string, unknown>>(`SELECT command_id,command_type,expected_revision::text,result
      FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type IN ('save.create','save.initialization-completed')
      ORDER BY expected_revision,recorded_at`,[context.accountId,context.saveId]);
    const origin = resolveCareerOrigin(context.saveId,events.rows,receipts.rows);
    if (!origin) return null;
    const result = await this.executor.query<{ id: string; name: string; financial_data: Record<string, unknown> }>(`SELECT c.id,c.name,c.financial_data
      FROM saves s JOIN catalog_clubs c ON c.source_sha256=s.catalog_version_sha256 AND c.id=$3
      WHERE s.account_id=$1 AND s.id=$2`,[context.accountId,context.saveId,clubId]);
    return result.rows[0] ? { origin: origin.date, club: result.rows[0] } : null;
  }

  async readRosterContracts(context: SaveContext, clubId: string): Promise<WorldAdvanceRosterContract[]> {
    const roster = await new PostgresWorldStateReader(this.executor).getRoster(context, clubId);
    return roster.players.map(player => {
      const duration = player.contract?.remaining;
      return { occurrenceId: player.occurrenceId, monthlySalaryCents: player.contract?.monthlySalaryCents ?? "0",
        startsOn: duration?.state !== "unknown" ? duration?.startsOn ?? null : null,
        endsOn: duration?.state !== "unknown" ? duration?.endsOn ?? null : null };
    });
  }

  async readSalaryTerms(context: SaveContext, clubId: string, worldDate: string): Promise<EffectiveSalaryTerm[]> {
    const result = await this.executor.query<{ term_id: string; kind: "player" | "staff"; subject_id: string;
      subject_name: string; club_id: string; starts_on: string; ends_on: string; monthly_salary_cents: string }>(`SELECT
      t.term_id,t.kind,t.subject_id,t.subject_name,t.club_id,t.starts_on::text,
      COALESCE(first_cut.effective_on,t.ends_on)::text AS ends_on,t.monthly_salary_cents::text
      FROM save_finance_salary_terms t LEFT JOIN LATERAL (
        SELECT min(c.effective_on) AS effective_on FROM save_finance_salary_cuts c
        WHERE c.account_id=t.account_id AND c.save_id=t.save_id AND c.kind=t.kind AND c.subject_id=t.subject_id
          AND c.effective_on>t.starts_on AND c.effective_on<t.ends_on
      ) first_cut ON true
      WHERE t.account_id=$1 AND t.save_id=$2 AND t.club_id=$3 AND t.monthly_salary_cents>0
        AND t.ends_on>date_trunc('month',$4::date)::date
        AND COALESCE(first_cut.effective_on,t.ends_on)>date_trunc('month',$4::date)::date
      ORDER BY t.starts_on,t.term_id`,[context.accountId,context.saveId,clubId,worldDate]);
    return result.rows.map(row => ({ termId: row.term_id, kind: row.kind, subjectId: row.subject_id,
      subjectName: row.subject_name, clubId: row.club_id, startsOn: row.starts_on, endsOn: row.ends_on,
      monthlySalaryCents: row.monthly_salary_cents }));
  }

  async readLatestJob(context: SaveContext) {
    const result = await this.executor.query<WorldAdvanceJobRecord>(`SELECT ${jobColumns}
      FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1`,
    [context.accountId,context.saveId]);
    return result.rows[0] ?? null;
  }

  async readJob(id: string) {
    const result = await this.executor.query<WorldAdvanceJobRecord>(`SELECT ${jobColumns} FROM save_world_advance_jobs WHERE id=$1`,[id]);
    return result.rows[0] ?? null;
  }

  async readContractAlertReceiptDate(context: SaveContext, commandId: string): Promise<string | null> {
    const result = await this.executor.query<{date:string}>(
      `SELECT effective_game_date::text AS date FROM events
       WHERE account_id=$1 AND save_id=$2 AND command_id=$3::uuid
         AND event_type='world.contract-alerts-recorded' LIMIT 1`,
      [context.accountId,context.saveId,commandId]);
    return result.rows[0]?.date ?? null;
  }

  async lockClaimedJob(id: string, owner: string): Promise<boolean> {
    const result = await this.executor.query<{ id: string }>(
      `SELECT id FROM save_world_advance_jobs WHERE id=$1 AND lease_owner=$2
         AND status='running' FOR UPDATE`, [id, owner]);
    return result.rows.length === 1;
  }

  async hasActiveJob(context: SaveContext) {
    const result = await this.executor.query(`SELECT 1 FROM save_world_advance_jobs WHERE account_id=$1 AND save_id=$2
      AND status IN ('accepted','running','recoverable','diagnostic') LIMIT 1`,[context.accountId,context.saveId]);
    return result.rows.length > 0;
  }

  async isClubInCareer(context: SaveContext, clubId: string): Promise<boolean> {
    const result = await this.executor.query(`SELECT 1 FROM saves s JOIN catalog_clubs c
      ON c.source_sha256=s.catalog_version_sha256 AND c.id=$3
      WHERE s.account_id=$1 AND s.id=$2 AND s.lifecycle_state='ready'`,
    [context.accountId,context.saveId,clubId]);
    return result.rows.length === 1;
  }

  async transitionControlledClub(context: SaveContext, fromClubId: string, toClubId: string,
    expectedRevision: bigint, commandId: string): Promise<{ revision: bigint; epoch: bigint } | null> {
    const result = await this.executor.query<{ revision: string; control_epoch: string; world_date: string }>(
      `UPDATE saves SET current_club_id=$3,control_epoch=control_epoch+1,
        revision=revision+1,updated_at=clock_timestamp()
       WHERE account_id=$1 AND id=$2 AND current_club_id=$4 AND revision=$5 AND lifecycle_state='ready'
       RETURNING revision::text,control_epoch::text,world_date::text`,
      [context.accountId,context.saveId,toClubId,fromClubId,expectedRevision.toString()]);
    const row = result.rows[0];
    if (!row) return null;
    await this.executor.query(`INSERT INTO save_controlled_club_history
      (account_id,save_id,epoch,club_id,command_id,effective_game_date)
      VALUES ($1,$2,$3,$4,$5,$6::date)`,
      [context.accountId,context.saveId,row.control_epoch,toClubId,commandId,row.world_date]);
    return { revision: BigInt(row.revision), epoch: BigInt(row.control_epoch) };
  }

  async retryRecoverableJob(context: SaveContext, id: string) {
    const result = await this.executor.query<WorldAdvanceJobRecord>(`UPDATE save_world_advance_jobs
      SET status='accepted',lease_owner=NULL,lease_until=NULL,failure_code=NULL,updated_at=clock_timestamp()
      WHERE id=$1 AND account_id=$2 AND save_id=$3 AND status='recoverable'
      RETURNING id,account_id,save_id,origin_date::text,target_date::text,cursor_date::text,processing_date::text,
        status,stop_match_id,failure_code,steps`, [id, context.accountId, context.saveId]);
    if (result.rows[0]) return result.rows[0];
    const existing = await this.executor.query<WorldAdvanceJobRecord>(`SELECT id,account_id,save_id,origin_date::text,target_date::text,
      cursor_date::text,processing_date::text,status,stop_match_id,failure_code,steps FROM save_world_advance_jobs
      WHERE id=$1 AND account_id=$2 AND save_id=$3`, [id, context.accountId, context.saveId]);
    return existing.rows[0] ?? null;
  }

  async readActiveAlerts(context: SaveContext, occurrenceIds: string[]): Promise<WorldAdvanceAlert[]> {
    if (!occurrenceIds.length) return [];
    const result = await this.executor.query<{ occurrence_id: string; name: string; term_key: string; threshold_date: string; ends_on: string }>(`SELECT a.occurrence_id,p.name,a.term_key,
      a.threshold_date::text,a.ends_on::text FROM save_contract_expiry_alerts a JOIN saves s ON s.account_id=a.account_id AND s.id=a.save_id
      JOIN catalog_players p ON p.source_sha256=s.catalog_version_sha256 AND p.id=a.occurrence_id
      WHERE a.account_id=$1 AND a.save_id=$2 AND a.active AND a.ends_on>s.world_date
        AND a.occurrence_id=ANY($3::text[])
      ORDER BY a.ends_on,a.occurrence_id`,[context.accountId,context.saveId,occurrenceIds]);
    return result.rows.map(row => ({ occurrenceId: row.occurrence_id, name: row.name, termKey: row.term_key,
      thresholdDate: row.threshold_date, endsOn: row.ends_on }));
  }

  async insertJob(context: SaveContext, jobId: string, key: string, revision: string, from: string, target: string) {
    await this.executor.query(`INSERT INTO save_world_advance_jobs
      (id,account_id,save_id,request_key,requested_revision,origin_date,target_date,cursor_date,status)
      VALUES($1,$2,$3,$4,$5,$6,$7,$6,'accepted') RETURNING pg_notify('${worldAdvanceChannel}', '')`,
    [jobId,context.accountId,context.saveId,key,revision,from,target]);
  }

  async findMatchBarrier(context: SaveContext, clubId: string, onOrBefore: string) {
    const result = await this.readCalendarMatch<{ match_id: string }>("world-calendar-barrier-v1", `SELECT match_id FROM save_world_calendar_matches WHERE account_id=$1 AND save_id=$2
      AND state='scheduled' AND (home_club_id=$3 OR away_club_id=$3) AND match_date<=$4::date
      ORDER BY match_date,match_id LIMIT 1`,[context.accountId,context.saveId,clubId,onOrBefore]);
    return result.rows[0] ?? null;
  }

  async hasCurrentDayDueWork(context: SaveContext, date: string) {
    const result = await this.executor.query<{ due: boolean }>(`SELECT
      EXISTS(SELECT 1 FROM save_finance_obligations o WHERE o.account_id=$1 AND o.save_id=$2
        AND o.state='scheduled' AND o.due_date<=$3::date) AS due`,[context.accountId,context.saveId,date]);
    return result.rows[0]?.due ?? false;
  }

  async hasCurrentDayFinanceWork(context: SaveContext, date: string): Promise<boolean> {
    const result = await this.executor.query<{ work: boolean }>(
      `SELECT
         EXISTS(SELECT 1 FROM save_finance_obligations o
           WHERE o.account_id=s.account_id AND o.save_id=s.id
             AND o.state='scheduled' AND o.due_date<=$3::date)
         OR EXISTS(SELECT 1 FROM save_finance_ai_payroll_residuals p
           WHERE p.account_id=s.account_id AND p.save_id=s.id AND p.due_date<$3::date
             AND p.amount_cents>0)
         OR EXISTS(SELECT 1 FROM save_finance_obligation_alerts a
           WHERE a.account_id=s.account_id AND a.save_id=s.id
             AND a.state='open' AND a.game_date<$3::date)
         OR (origin.start_date IS NOT NULL
           AND date_trunc('month',origin.start_date)::date<=months.current_month
           AND $3::date >= CASE
             WHEN date_trunc('month',origin.start_date)::date=months.current_month
               OR extract(day FROM origin.start_date)=1 THEN months.current_end
             ELSE (months.current_month +
               (least(extract(day FROM origin.start_date)::int,
                 extract(day FROM months.current_end)::int)-2)*interval '1 day')::date
             END
           AND (schedule.account_id IS NULL OR NOT schedule.completed
             OR schedule.competence<months.current_month))
         OR (origin.start_date IS NOT NULL
           AND date_trunc('month',origin.start_date)::date<=months.due_month
           AND (due.account_id IS NULL OR NOT due.completed OR due.competence<months.due_month)) AS work
       FROM saves s
       LEFT JOIN save_finance_recurring_schedule_progress schedule
         ON schedule.account_id=s.account_id AND schedule.save_id=s.id
       LEFT JOIN save_finance_recurring_progress due
         ON due.account_id=s.account_id AND due.save_id=s.id
       LEFT JOIN LATERAL (
         SELECT COALESCE(
           (SELECT COALESCE((e.payload->>'worldDate')::date,e.effective_game_date)
              FROM events e WHERE e.account_id=s.account_id AND e.save_id=s.id
                AND e.event_type IN ('save.initialization-requested','save.initialization-completed')
              ORDER BY e.aggregate_revision,e.event_index LIMIT 1),
           (SELECT (r.result->>'worldDate')::date FROM command_receipts r
              WHERE r.account_id=s.account_id AND r.save_id=s.id
                AND r.command_type IN ('save.create','save.initialization-completed')
                AND r.result ? 'worldDate'
              ORDER BY r.expected_revision,r.recorded_at LIMIT 1)) AS start_date
       ) origin ON true
       CROSS JOIN LATERAL (
         SELECT date_trunc('month',$3::date)::date current_month,
           (date_trunc('month',$3::date)+interval '1 month - 1 day')::date current_end,
           CASE WHEN $3::date >= (date_trunc('month',$3::date)+interval '1 month - 1 day')::date
             THEN date_trunc('month',$3::date)::date
             ELSE (date_trunc('month',$3::date)-interval '1 month')::date END due_month
       ) months
       WHERE s.account_id=$1 AND s.id=$2 AND s.lifecycle_state='ready'`,
      [context.accountId, context.saveId, date]);
    if (!result.rows[0]) throw new Error('WORLD_FINANCE_SAVE_MISSING');
    return result.rows[0].work;
  }

  async releaseUnstarted(jobId: string, owner: string) {
    const result = await this.executor.query(`UPDATE save_world_advance_jobs SET status='accepted',lease_owner=NULL,
      lease_until=NULL,updated_at=clock_timestamp() WHERE id=$1 AND lease_owner=$2 AND processing_date IS NULL`,
    [jobId,owner]);
    return result.rowCount === 1;
  }

  async markManualStop(jobId: string, owner: string, matchId: string) {
    const result = await this.executor.query(`UPDATE save_world_advance_jobs SET status='manual_stop',stop_match_id=$3,lease_owner=NULL,lease_until=NULL,
      updated_at=clock_timestamp() WHERE id=$1 AND lease_owner=$2 AND processing_date IS NULL`,[jobId,owner,matchId]);
    return result.rowCount === 1;
  }

  async startProcessing(job: WorldAdvanceJobRecord, owner: string, next: string) {
    const result = await this.executor.query(`UPDATE save_world_advance_jobs SET processing_date=$3::date,status='accepted',lease_owner=NULL,lease_until=NULL,
      updated_at=clock_timestamp() WHERE id=$1 AND lease_owner=$2 AND processing_date IS NULL AND cursor_date=$4::date`,
    [job.id,owner,next,job.cursor_date]);
    return result.rowCount === 1;
  }

  async startProcessingInLease(job: WorldAdvanceJobRecord, owner: string, next: string) {
    const result = await this.executor.query(
      `UPDATE save_world_advance_jobs SET processing_date=$3::date,updated_at=clock_timestamp()
         WHERE id=$1 AND lease_owner=$2 AND status='running' AND processing_date IS NULL
           AND cursor_date=$4::date`, [job.id, owner, next, job.cursor_date]);
    return result.rowCount === 1;
  }

  async advanceWorldDate(context: SaveContext, from: string, to: string) {
    const world = await this.executor.query(`UPDATE save_worlds SET world_date=$3::date
      WHERE account_id=$1 AND save_id=$2 AND world_date=$4::date AND status='ready'`,[context.accountId,context.saveId,to,from]);
    if (world.rowCount !== 1) return false;
    await this.executor.query(`UPDATE saves SET world_date=$3::date WHERE account_id=$1 AND id=$2`,[context.accountId,context.saveId,to]);
    await this.executor.query(`UPDATE save_world_division_states SET world_date=$3::date,
      temporal_state=CASE WHEN temporal_state='upcoming' AND season_start_date<=$3::date THEN 'in_progress' ELSE temporal_state END
      WHERE account_id=$1 AND save_id=$2`,[context.accountId,context.saveId,to]);
    return true;
  }

  async readStoredAlerts(context: SaveContext): Promise<WorldAdvanceStoredAlert[]> {
    const result = await this.executor.query<WorldAdvanceStoredAlert>(`SELECT occurrence_id,term_key,threshold_date::text,ends_on::text,created_game_date::text
      FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2 AND active`,[context.accountId,context.saveId]);
    return result.rows;
  }

  async deactivateAlert(context: SaveContext, occurrenceId: string, termKey: string) {
    const result = await this.executor.query(`UPDATE save_contract_expiry_alerts SET active=false
      WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3 AND term_key=$4 AND active`,
    [context.accountId,context.saveId,occurrenceId,termKey]);
    return result.rowCount === 1;
  }

  async insertAlert(context: SaveContext, occurrenceId: string, termKey: string, threshold: string, endsOn: string, date: string) {
    const result = await this.executor.query(`INSERT INTO save_contract_expiry_alerts
      (account_id,save_id,occurrence_id,term_key,threshold_date,ends_on,created_game_date)
      VALUES($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT(account_id,save_id,occurrence_id,term_key) DO UPDATE
      SET active=true,threshold_date=EXCLUDED.threshold_date,ends_on=EXCLUDED.ends_on,
        created_game_date=EXCLUDED.created_game_date
      WHERE NOT save_contract_expiry_alerts.active`,
    [context.accountId,context.saveId,occurrenceId,termKey,threshold,endsOn,date]);
    return result.rowCount === 1;
  }

  async findMatchOnDate(context: SaveContext, clubId: string, date: string) {
    const result = await this.readCalendarMatch<{ match_id: string }>("world-calendar-day-v1", `SELECT match_id FROM save_world_calendar_matches WHERE account_id=$1 AND save_id=$2
      AND state='scheduled' AND match_date=$3::date AND (home_club_id=$4 OR away_club_id=$4) ORDER BY match_id LIMIT 1`,
    [context.accountId,context.saveId,date,clubId]);
    return result.rows[0] ?? null;
  }

  async finishDay(job: WorldAdvanceJobRecord, owner: string, date: string, status: WorldAdvanceStatus, matchId: string | null) {
    const result = await this.executor.query(`UPDATE save_world_advance_jobs SET cursor_date=$3::date,processing_date=NULL,status=$4,stop_match_id=$5,
      steps=steps+1,lease_owner=NULL,lease_until=NULL,failure_code=NULL,updated_at=clock_timestamp()
      WHERE id=$1 AND lease_owner=$2 AND cursor_date=$6::date AND processing_date=$3::date`,
    [job.id,owner,date,status,matchId,job.cursor_date]);
    return result.rowCount === 1;
  }
}

export class PostgresWorldAdvanceJobQueue implements WorldAdvanceJobQueue {
  constructor(private readonly pool: Pool) {}
  async claim(saveId: string | null, owner: string) {
    const result = await this.pool.query<WorldAdvanceJobRecord>(`WITH candidate AS (
      SELECT id FROM save_world_advance_jobs WHERE status IN ('accepted','recoverable','running')
        AND (lease_until IS NULL OR lease_until < clock_timestamp()) AND ($1::uuid IS NULL OR save_id=$1)
      ORDER BY updated_at,id FOR UPDATE SKIP LOCKED LIMIT 1)
      UPDATE save_world_advance_jobs j SET status='running',lease_owner=$2,lease_until=clock_timestamp()+interval '5 minutes',updated_at=clock_timestamp()
      FROM candidate WHERE j.id=candidate.id RETURNING j.id,j.account_id,j.save_id,j.origin_date::text,j.target_date::text,
        j.cursor_date::text,j.processing_date::text,j.status,j.stop_match_id,j.failure_code,j.steps`,[saveId,owner]);
    return result.rows[0] ?? null;
  }
  async release(jobId: string, owner: string) {
    const result = await this.pool.query(`UPDATE save_world_advance_jobs SET status='accepted',lease_owner=NULL,lease_until=NULL,updated_at=clock_timestamp()
      WHERE id=$1 AND lease_owner=$2 AND status='running'`,[jobId,owner]);
    return result.rowCount === 1;
  }
  async fail(jobId: string, owner: string, status: "diagnostic" | "recoverable", code: string) {
    await this.pool.query(`UPDATE save_world_advance_jobs SET status=$3,failure_code=$4,lease_owner=NULL,
      lease_until=CASE WHEN $3='recoverable' THEN clock_timestamp()+interval '30 seconds' ELSE NULL END,updated_at=clock_timestamp()
      WHERE id=$1 AND lease_owner=$2`,[jobId,owner,status,code]);
  }
}

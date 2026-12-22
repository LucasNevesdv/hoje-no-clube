import type { SaveContext } from '../../../save-context/domain/model.js';
import type { PayloadHasher } from '../../../save-context/application/ports.js';
import type { PostgresQueryExecutor } from '../../../save-context/infrastructure/postgres/postgres-transaction.js';
import { resolveCareerOrigin } from '../../../tactics/domain/contract-dates.js';
import type { FinanceCareer, FinanceStore } from '../../application/ports.js';
import type { ExistingReceipt } from '../../application/daily-finance-plan.js';
import { planDailyRecurringBatches, recurringDueStageEligible,
  type RecurringProgress } from '../../application/daily-recurring-plan.js';
import type { MaterializedRecurringInput, RecurringClub, RecurringContracts } from '../../application/recurring-inputs.js';
import type { FinanceObligation, FinanceObligationAlert } from '../../domain/obligations.js';

const parts = <T>(rows: readonly T[], size = 5000): T[][] => {
  const result: T[][] = [];
  for (let start = 0; start < rows.length; start += size) result.push(rows.slice(start, start + size));
  return result;
};

export interface LoadedDailyFinance {
  readStages: Record<string, number>;
  originContracts: RecurringContracts;
  recurringCandidate: ReturnType<typeof planDailyRecurringBatches>;
  existingAiGroupKeys: Set<string>;
  existingAiRevenueGroupKeys: Set<string>;
  recurringProgress: { schedule: RecurringProgress | null; due: RecurringProgress | null };
  materialized: MaterializedRecurringInput[];
  scheduledDue: FinanceObligation[];
  overdue: FinanceObligation[];
  openAlerts: FinanceObligationAlert[];
  balances: Map<string, bigint>;
  existingReceipts: Map<string, ExistingReceipt>;
}

/** All finance inputs are read while the caller holds the save row lock. */
export class PostgresDailyFinanceLoader {
  constructor(private readonly db: PostgresQueryExecutor, private readonly finance: FinanceStore,
    private readonly hasher: PayloadHasher) {}

  async load(context: SaveContext, career: FinanceCareer, gameDate: string): Promise<LoadedDailyFinance> {
    const readStages: Record<string, number> = {};
    const measure = async <T>(name: string, work: () => Promise<T> | T): Promise<T> => {
      const started = performance.now();
      try { return await work(); }
      finally { readStages[name] = performance.now() - started; }
    };
    const dateCareer = { ...career, worldDate: gameDate };
    const originEvents = await measure('originEventsMs', () => this.db.query<Record<string, unknown>>(
      `SELECT event_id,event_type,effective_game_date::text,payload,aggregate_revision::text
         FROM events WHERE account_id=$1 AND save_id=$2
           AND event_type IN ('save.initialization-requested','save.initialization-completed')
         ORDER BY aggregate_revision,event_index`, [context.accountId, context.saveId]));
    const originReceipts = await measure('originReceiptsMs', () => this.db.query<Record<string, unknown>>(
      `SELECT command_id,command_type,expected_revision::text,result
         FROM command_receipts WHERE account_id=$1 AND save_id=$2
           AND command_type IN ('save.create','save.initialization-completed')
         ORDER BY expected_revision,recorded_at`, [context.accountId, context.saveId]));
    const origin = resolveCareerOrigin(context.saveId, originEvents.rows, originReceipts.rows);
    if (!origin) throw new Error('FINANCE_RECURRING_CAREER_ORIGIN_MISSING');
    const progressRows = await measure('progressMs', () => this.db.query<{ stage: string; competence: string; cursor_club_id: string | null; completed: boolean }>(
      `SELECT 'schedule' AS stage,competence::text,cursor_club_id,completed
         FROM save_finance_recurring_schedule_progress WHERE account_id=$1 AND save_id=$2
       UNION ALL
       SELECT 'due' AS stage,competence::text,cursor_club_id,completed
         FROM save_finance_recurring_progress WHERE account_id=$1 AND save_id=$2`,
      [context.accountId, context.saveId]));
    const recurringProgress: LoadedDailyFinance['recurringProgress'] = { schedule: null, due: null };
    for (const row of progressRows.rows) {
      if (row.stage !== 'schedule' && row.stage !== 'due') throw new Error('FINANCE_RECURRING_PROGRESS_STAGE_INVALID');
      recurringProgress[row.stage] = { competence: row.competence,
        cursorClubId: row.cursor_club_id, completed: row.completed };
    }
    const includeSalaryTerms = recurringDueStageEligible(origin.date, gameDate, recurringProgress.due);
    const clubs = await measure('catalogClubsMs', () => this.db.query<RecurringClub & Record<string, unknown>>(
      `SELECT id,name,financial_data FROM catalog_clubs WHERE source_sha256=$1
         ORDER BY id COLLATE "C"`, [career.catalogVersion]));
    const firstCompetence = origin.date.slice(0, 7), lastCompetence = gameDate.slice(0, 7);
    const reportContracts = process.env.FUTEBAS_PERF_PROFILE_FILE
      ? (name: string, elapsedMs: number) => { readStages[`contracts.${name}Ms`] = elapsedMs; }
      : undefined;
    const originContracts = await measure('recurringContractsMs', () => this.finance.loadRecurringContracts(
      context, dateCareer, origin, clubs.rows, firstCompetence, lastCompetence,
      includeSalaryTerms, reportContracts));
    const reportCandidate = process.env.FUTEBAS_PERF_PROFILE_FILE
      ? (name: string, elapsedMs: number) => { readStages[`candidate.${name}Ms`] = elapsedMs; }
      : undefined;
    const candidate = await measure('recurringCandidateMs', () => planDailyRecurringBatches(
      originContracts, gameDate, recurringProgress, [], career.catalogVersion, this.hasher,
      reportCandidate));
    const existingAiGroupKeys = new Set(await measure('aiGroupKeysMs', () =>
      this.finance.readAiPayrollGroupKeys(context,
        [...new Set(candidate.batches.filter(batch => batch.stage === 'due').map(batch => batch.competence))])));
    const existingAiRevenueGroupKeys = new Set(await measure('aiRevenueGroupKeysMs', () =>
      this.finance.readAiRevenueGroupKeys(context,
        [...new Set(candidate.batches.filter(batch => batch.stage === 'schedule').map(batch => batch.competence))])));
    const allInputs = candidate.batches.flatMap(batch => batch.inputs);
    let originsToCheck = allInputs;
    if (allInputs.some(input => input.sourceType === 'salary.player' || input.sourceType === 'salary.staff')) {
      // A save with no salary obligation or AI detail cannot have a previously
      // materialized salary origin. This only skips the first salary lookup;
      // retries and legacy/older competencies retain the full identity check.
      const salaryOrigins = await measure('salaryOriginPresenceMs', () => this.db.query<{ present: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
             AND source_type IN ('salary.player','salary.staff','salary.ai-payroll-group')
           UNION ALL
           SELECT 1 FROM save_finance_ai_payroll_details WHERE account_id=$1 AND save_id=$2
         ) AS present`, [context.accountId,context.saveId]));
      if (!salaryOrigins.rows[0]?.present) originsToCheck = allInputs.filter(input =>
        input.sourceType !== 'salary.player' && input.sourceType !== 'salary.staff');
    }
    const materialized: MaterializedRecurringInput[] = [];
    await measure('materializedOriginsMs', async () => {
      for (const batch of parts(originsToCheck)) materialized.push(
        ...await this.finance.findRecurringObligationsByOrigins(context, batch));
    });

    const receiptKeys = candidate.batches.map(batch => batch.key);
    const receipts = await measure('existingReceiptsMs', () => this.db.query<{
      idempotency_key: string; command_type: string; schema_version: number;
      expected_revision: string; payload_hash: string; result: ExistingReceipt['result'];
    }>(
      `SELECT idempotency_key,command_type,schema_version,expected_revision::text,payload_hash,result
         FROM command_receipts WHERE account_id=$1 AND save_id=$2
           AND (idempotency_key=ANY($3::text[]) OR idempotency_key LIKE $4)`,
      [context.accountId, context.saveId, receiptKeys, `finance-due:${gameDate}:%`]));
    const existingReceipts = new Map(receipts.rows.map(row => [row.idempotency_key, {
      key: row.idempotency_key, commandType: row.command_type, schemaVersion: row.schema_version,
      expectedRevision: row.expected_revision, payloadHash: row.payload_hash, result: row.result
    }]));
    const balances = await measure('balancesMs', () => this.loadBalances(context, career, clubs.rows.map(club => club.id)));
    const openRows = await measure('openAlertsMs', () => this.db.query<{
      club_id: string; game_date: string; due_cents: string; cash_cents: string;
      shortfall_cents: string; state: 'open';
    }>(
      `SELECT club_id,game_date::text,due_cents::text,cash_cents::text,shortfall_cents::text,state
         FROM save_finance_obligation_alerts WHERE account_id=$1 AND save_id=$2
           AND state='open' AND game_date<=$3::date
         ORDER BY club_id COLLATE "C",game_date`,
      [context.accountId, context.saveId, gameDate]));
    const openAlerts: FinanceObligationAlert[] = openRows.rows.map(row => ({
      clubId: row.club_id, gameDate: row.game_date, dueCents: row.due_cents,
      cashCents: row.cash_cents, shortfallCents: row.shortfall_cents, state: row.state
    }));
    const scheduledDue = await measure('dueObligationsMs', () => this.finance.readDueObligations(context, gameDate));
    const overdue = await measure('overduePayablesMs', () => this.finance.readOverduePayablesForDay(context, gameDate));
    return { originContracts, recurringCandidate: candidate, existingAiGroupKeys, existingAiRevenueGroupKeys,
      recurringProgress, materialized, scheduledDue, overdue,
      openAlerts, balances, existingReceipts, readStages };
  }

  private async loadBalances(context: SaveContext, career: FinanceCareer, clubIds: string[]): Promise<Map<string, bigint>> {
    // Once every club has a financial opening, the opening is the authoritative
    // base for cash. Older and partially initialized saves use the original
    // catalog/snapshot fallback below.
    const openings = await this.db.query<{ club_id: string; cents: string }>(
      `WITH cash AS MATERIALIZED (
         SELECT club_id,sum(amount_cents)::numeric AS cents FROM save_finance_entries
          WHERE account_id=$1 AND save_id=$2 AND account_code='cash' GROUP BY club_id
       )
       SELECT o.club_id,(o.opening_balance_cents::numeric+COALESCE(cash.cents,0))::text AS cents
         FROM save_finance_openings o LEFT JOIN cash ON cash.club_id=o.club_id
        WHERE o.account_id=$1 AND o.save_id=$2`, [context.accountId,context.saveId]);
    const expected = new Set(clubIds);
    if (expected.size > 0 && openings.rows.length === expected.size &&
        openings.rows.every(row => expected.delete(row.club_id))) {
      const balances = new Map(openings.rows.map(row => [row.club_id,BigInt(row.cents)]));
      if (career.selectedClubId && !balances.has(career.selectedClubId))
        throw new Error('FINANCE_DAILY_SELECTED_CLUB_MISSING');
      return balances;
    }
    const result = await this.db.query<{ club_id: string; cents: string | null }>(
      `WITH cash AS MATERIALIZED (
         SELECT club_id,sum(amount_cents)::numeric AS cents
           FROM save_finance_entries
          WHERE account_id=$1 AND save_id=$2 AND account_code='cash'
          GROUP BY club_id
       )
       SELECT c.id AS club_id,
         (COALESCE(o.opening_balance_cents,
           CASE WHEN s.world_model=1 THEN snapshot_club.balance_cents
                WHEN club_override.field_overrides ? 'balanceCents'
                  THEN (club_override.field_overrides->>'balanceCents')::bigint
                ELSE base_club.balance_cents END)::numeric + COALESCE(cash.cents,0))::text AS cents
         FROM saves s JOIN catalog_clubs c ON c.source_sha256=s.catalog_version_sha256
         LEFT JOIN save_finance_openings o ON o.account_id=s.account_id AND o.save_id=s.id
           AND o.club_id=c.id
         LEFT JOIN save_world_clubs snapshot_club ON snapshot_club.account_id=s.account_id
           AND snapshot_club.save_id=s.id AND snapshot_club.club_id=c.id AND s.world_model=1
         LEFT JOIN catalog_world_club_base base_club ON base_club.source_sha256=s.catalog_version_sha256
           AND base_club.projection_version=s.world_base_version AND base_club.club_id=c.id
           AND s.world_model=2
         LEFT JOIN save_world_club_overrides club_override ON club_override.account_id=s.account_id
           AND club_override.save_id=s.id AND club_override.club_id=c.id AND s.world_model=2
         LEFT JOIN cash ON cash.club_id=c.id
        WHERE s.account_id=$1 AND s.id=$2`, [context.accountId, context.saveId]);
    const balances = new Map<string, bigint>();
    for (const row of result.rows) {
      if (row.cents === null) throw new Error('FINANCE_DAILY_OPENING_MISSING');
      balances.set(row.club_id, BigInt(row.cents));
    }
    if (!balances.size) throw new Error('FINANCE_DAILY_CATALOG_MISSING');
    if (career.selectedClubId && !balances.has(career.selectedClubId))
      throw new Error('FINANCE_DAILY_SELECTED_CLUB_MISSING');
    return balances;
  }
}

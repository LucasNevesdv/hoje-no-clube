import type { SaveContext } from '../../../save-context/domain/model.js';
import type { PayloadHasher } from '../../../save-context/application/ports.js';
import type { PostgresQueryExecutor } from '../../../save-context/infrastructure/postgres/postgres-transaction.js';
import { nodePayloadHasher } from '../../../save-context/infrastructure/postgres/node-runtime-services.js';
import { resolveCareerOrigin } from '../../../tactics/domain/contract-dates.js';
import type { FinanceCareer, FinanceStore } from '../../application/ports.js';
import type { ExistingReceipt } from '../../application/daily-finance-plan.js';
import { controlledClubAtDue, planDailyRecurringBatches, recurringDueStageEligible,
  type RecurringProgress, type PreparedAiPayrollGroup } from '../../application/daily-recurring-plan.js';
import { revenueOriginKey, type IndividualRevenueOrigins, type IndividualSalaryOrigins,
  type MaterializedRecurringInput, type RecurringClub, type RecurringContracts } from '../../application/recurring-inputs.js';
import type { FinanceObligation, FinanceObligationAlert } from '../../domain/obligations.js';
import { normalizeFinanceObligationInput } from '../../domain/obligations.js';
import { addCalendarMonths, catalogRevenueDueDate, monthBounds } from '../../domain/recurring-contracts.js';
import { readCatalogDailyPayroll } from './postgres-catalog-daily-payroll.js';

const MAX_INDEXED_INDIVIDUAL_ORIGINS = 2048;

export interface DailyFinanceOpening {
  cents: string;
  source: 'snapshot_v1' | 'catalog_base_v2' | 'legacy_catalog_override';
}

const parts = <T>(rows: readonly T[], size = 5000): T[][] => {
  const result: T[][] = [];
  for (let start = 0; start < rows.length; start += size) result.push(rows.slice(start, start + size));
  return result;
};

export interface LoadedDailyFinance {
  readStages: Record<string, number>;
  originContracts: RecurringContracts;
  recurringCandidate: ReturnType<typeof planDailyRecurringBatches>;
  preparedAiPayroll: ReadonlyMap<string, PreparedAiPayrollGroup>;
  preparedAiPayrollCompetence: string | null;
  existingAiGroupKeys: Set<string>;
  existingAiRevenueGroupKeys: Set<string>;
  recurringProgress: { schedule: RecurringProgress | null; due: RecurringProgress | null };
  materialized: MaterializedRecurringInput[];
  scheduledDue: FinanceObligation[];
  overdue: FinanceObligation[];
  openAlerts: FinanceObligationAlert[];
  balances: Map<string, bigint>;
  pendingOpenings: ReadonlyMap<string, DailyFinanceOpening>;
  existingReceipts: Map<string, ExistingReceipt>;
  controlHistory: Array<{clubId:string;effectiveGameDate:string}>;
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
    const controlHistory=await measure('controlHistoryMs',async()=>
      (await this.db.query<{club_id:string;effective_game_date:string}>(
        `SELECT club_id,effective_game_date::text FROM save_controlled_club_history
          WHERE account_id=$1 AND save_id=$2 ORDER BY effective_game_date,epoch`,
        [context.accountId,context.saveId])).rows.map(row=>({
          clubId:row.club_id,effectiveGameDate:row.effective_game_date
        })));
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
    const dueCompetence = `${gameDate.slice(0,7)}-01`;
    const nextDueCompetence = recurringProgress.due?.completed ?
      addCalendarMonths(recurringProgress.due.competence,1) :
      recurringProgress.due?.competence ?? `${origin.date.slice(0,7)}-01`;
    const preparedAiPayroll = new Map<string, PreparedAiPayrollGroup>();
    const preparedByClub = new Map<string, PreparedAiPayrollGroup[]>();
    let preparedAiPayrollCompetence: string | null = null;
    if (includeSalaryTerms && nextDueCompetence === dueCompetence) {
      const manifest = await measure('aiPayrollPreparationManifestMs', () => this.db.query<{
        input_epoch: string; control_epoch: string; completed: boolean; posted: boolean;
        salary_input_epoch: string; current_control_epoch: string; prepared_group_count: number;
      }>(`SELECT p.input_epoch::text,p.control_epoch::text,p.completed,p.posted,
             s.salary_input_epoch::text,s.control_epoch::text AS current_control_epoch,
             p.prepared_group_count FROM saves s LEFT JOIN save_finance_ai_payroll_preparations p
               ON p.account_id=s.account_id AND p.save_id=s.id AND p.competence=$3::date
            WHERE s.account_id=$1 AND s.id=$2`,
        [context.accountId,context.saveId,dueCompetence]));
      const row = manifest.rows[0];
      if (row?.completed && !row.posted && row.input_epoch === row.salary_input_epoch &&
          row.control_epoch === row.current_control_epoch) {
        const groups = await measure('aiPayrollPreparationHeadersMs', () => this.db.query<{
          group_obligation_id: string; club_id: string; category: string; due_date: string;
          expected_count: number; expected_amount_cents: string;
        }>(`SELECT group_obligation_id::text,club_id,category,due_date::text,
                expected_count,expected_amount_cents::text
               FROM save_finance_ai_payroll_groups
              WHERE account_id=$1 AND save_id=$2 AND competence=$3::date AND posting_state='pending'
              ORDER BY club_id COLLATE "C",category`,
          [context.accountId,context.saveId,dueCompetence]));
        if (groups.rows.length !== row.prepared_group_count)
          throw new Error('FINANCE_AI_PREPARATION_GROUP_COUNT_MISMATCH');
        for (const group of groups.rows) {
          const sourceId = this.hasher.hash(['ai-payroll',group.club_id,group.category,dueCompetence]);
          const name = group.category === 'salario_jogadores' ? 'Folha salarial de jogadores' :
            'Folha salarial de funcionários';
          const prepared: PreparedAiPayrollGroup = { obligationId: group.group_obligation_id,
            memberCount: group.expected_count,
            input: normalizeFinanceObligationInput({ direction: 'payable', clubId: group.club_id,
              counterpartyType: 'organization', counterpartyId: null, counterpartyName: name,
              beneficiaryId: sourceId, beneficiaryName: name, category: group.category,
              sourceType: 'salary.ai-payroll-group', sourceId, installmentNumber: 1,
              amountCents: group.expected_amount_cents, dueDate: group.due_date, currency: 'BRL' }) };
          preparedAiPayroll.set(sourceId,prepared);
          preparedByClub.set(group.club_id,[...(preparedByClub.get(group.club_id) ?? []),prepared]);
        }
        preparedAiPayrollCompetence = dueCompetence;
      } else if (row?.input_epoch != null && !row.posted) {
        // An incomplete/stale projection is disposable. The old synchronous path
        // remains available and must not collide with its provisional origins.
        await measure('aiPayrollPreparationResetMs', () => this.db.query(
          'SELECT reset_pending_ai_payroll($1,$2,$3::date)',
          [context.accountId,context.saveId,dueCompetence]));
      }
    }
    const clubs: RecurringClub[] = await measure('catalogClubsMs', async () => {
      const result = await this.db.query<{ id: string; name: string; tv: unknown; sponsors: unknown }>(
        `SELECT id,name,financial_data->'televisao' AS tv,financial_data->'patrocinios_iniciais' AS sponsors
           FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id COLLATE "C"`, [career.catalogVersion]);
      return result.rows.map(row => ({ id: row.id, name: row.name,
        financial_data: { televisao: row.tv, patrocinios_iniciais: row.sponsors } }));
    });
    const firstCompetence = origin.date.slice(0, 7), lastCompetence = gameDate.slice(0, 7);
    const reportContracts = process.env.FUTEBAS_PERF_PROFILE_FILE
      ? (name: string, elapsedMs: number) => { readStages[`contracts.${name}Ms`] = elapsedMs; }
      : undefined;
    const individualOrigins = includeSalaryTerms && !preparedAiPayrollCompetence
      ? await measure('salaryOriginIndexMs', () => this.readIndividualSalaryOrigins(context)) : null;
    const nextSchedule = recurringProgress.schedule?.completed ? addCalendarMonths(recurringProgress.schedule.competence,1) :
      recurringProgress.schedule?.competence ?? `${firstCompetence}-01`;
    const revenueOrigins = !preparedAiPayrollCompetence && this.hasher === nodePayloadHasher &&
      catalogRevenueDueDate(origin.date, nextSchedule.slice(0,7)) <= gameDate
      ? await measure('revenueOriginIndexMs', () => this.readIndividualRevenueOrigins(context)) : null;
    const controlledClub = (date: string) => controlledClubAtDue(controlHistory, date, career.initialClubId ?? career.selectedClubId);
    // SQL computes the same canonical origin of a regular catalog player as the Node hasher.
    // Resume a partial cursor or multiple due competencies with the general contract reader.
    const catalogPayroll = individualOrigins && this.hasher === nodePayloadHasher && nextDueCompetence === dueCompetence &&
        (!recurringProgress.due?.cursorClubId || recurringProgress.due.completed)
      ? await measure('catalogSalarySummaryMs', () => readCatalogDailyPayroll(this.db, context, dateCareer, origin,
        clubs, dueCompetence, controlledClub(monthBounds(lastCompetence).dueDate), individualOrigins))
      : undefined;
    const originContracts = await measure('recurringContractsMs', () => this.finance.loadRecurringContracts(
      context, dateCareer, origin, preparedAiPayrollCompetence ?
        clubs.filter(club => club.id === career.selectedClubId) : catalogPayroll ?
          clubs.filter(club => !catalogPayroll.groupedClubs.has(club.id)) : clubs, firstCompetence, lastCompetence,
      includeSalaryTerms, reportContracts, preparedAiPayrollCompetence ? undefined :
        { exceptionClubsOnly: Boolean(catalogPayroll?.groupedClubs.size) }));
    if (preparedAiPayrollCompetence || catalogPayroll) originContracts.clubs = clubs;
    const reportCandidate = process.env.FUTEBAS_PERF_PROFILE_FILE
      ? (name: string, elapsedMs: number) => { readStages[`candidate.${name}Ms`] = elapsedMs; }
      : undefined;
    const candidate = await measure('recurringCandidateMs', () => planDailyRecurringBatches(
      originContracts, gameDate, recurringProgress, [], career.catalogVersion, this.hasher,
      reportCandidate, preparedAiPayrollCompetence ? preparedByClub : undefined, individualOrigins || revenueOrigins ? {
        individualOrigins: individualOrigins ?? undefined, controlledClub, catalogPayroll, revenueOrigins: revenueOrigins ?? undefined
      } : undefined));
    const existingAiGroupKeys = new Set(await measure('aiGroupKeysMs', () =>
      this.finance.readAiPayrollGroupKeys(context,
        [...new Set(candidate.batches.filter(batch => batch.stage === 'due').map(batch => batch.competence))])));
    const existingAiRevenueGroupKeys = new Set(await measure('aiRevenueGroupKeysMs', () =>
      this.finance.readAiRevenueGroupKeys(context,
        [...new Set(candidate.batches.filter(batch => batch.stage === 'schedule').map(batch => batch.competence))])));
    const allInputs = candidate.batches.flatMap(batch => batch.inputs);
    let originsToCheck = allInputs.filter(input => {
      if (input.sourceType === 'revenue.ai-catalog-group') return false;
      if (revenueOrigins?.size === 0 && (input.sourceType === 'tv.initial-catalog' || input.sourceType === 'sponsor.initial-catalog'))
        return false;
      return Boolean(preparedAiPayrollCompetence) || input.sourceType !== 'salary.ai-payroll-group';
    });
    if (individualOrigins?.size === 0) {
      originsToCheck = originsToCheck.filter(input => input.sourceType !== 'salary.player' && input.sourceType !== 'salary.staff');
    } else if (preparedAiPayrollCompetence && allInputs.some(input => input.sourceType === 'salary.player' || input.sourceType === 'salary.staff')) {
      // A save with no salary obligation or AI detail cannot have a previously
      // materialized salary origin. This only skips the first salary lookup;
      // retries and legacy/older competencies retain the full identity check.
      const salaryOrigins = await measure('salaryOriginPresenceMs', () => this.db.query<{ present: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
             AND source_type IN ('salary.player','salary.staff','salary.ai-payroll-group')
           UNION ALL
           SELECT 1 FROM save_finance_ai_payroll_details d
             JOIN save_finance_ai_payroll_groups g ON g.account_id=d.account_id
               AND g.save_id=d.save_id AND g.group_obligation_id=d.group_obligation_id
            WHERE d.account_id=$1 AND d.save_id=$2 AND g.posting_state='posted'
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
    const { balances, pendingOpenings } = await measure('balancesMs', () =>
      this.loadBalances(context, career, clubs.map(club => club.id)));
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
    const compactOutstanding = await measure('aiCompactOutstandingMs', () =>
      this.finance.readCompactOverdue(context,gameDate));
    for (const row of compactOutstanding) {
      // Debt inherited at takeover is exposed to D02 for category choice.
      // Other AI clubs continue autonomous payment when funded.
      if (row.clubId !== career.selectedClubId) scheduledDue.push({ ...row,state:'scheduled' });
      overdue.push(row);
    }
    return { originContracts, recurringCandidate: candidate, preparedAiPayroll,
      preparedAiPayrollCompetence, existingAiGroupKeys, existingAiRevenueGroupKeys,
      recurringProgress, materialized, scheduledDue, overdue,
      openAlerts, balances, pendingOpenings, existingReceipts, controlHistory, readStages };
  }

  private async readIndividualSalaryOrigins(context: SaveContext): Promise<IndividualSalaryOrigins | null> {
    // Match the persisted identity itself. Due date, club and other economic fields can
    // disagree on a conflicting origin and must not be used to rule out that conflict.
    const result = await this.db.query<{ kind: 'player' | 'staff'; source_id: string }>(
      `SELECT substring(o.source_type from 8) AS kind,o.source_id
         FROM save_finance_obligations o WHERE o.account_id=$1 AND o.save_id=$2
           AND o.source_type IN ('salary.player','salary.staff') AND o.installment_number=1
       UNION ALL
       SELECT substring(d.source_type from 8) AS kind,d.source_id
         FROM save_finance_ai_payroll_details d
         JOIN save_finance_ai_payroll_groups g ON g.account_id=d.account_id AND g.save_id=d.save_id
           AND g.group_obligation_id=d.group_obligation_id AND g.posting_state='posted'
        WHERE d.account_id=$1 AND d.save_id=$2
          AND d.source_type IN ('salary.player','salary.staff') AND d.installment_number=1
       LIMIT $3`, [context.accountId, context.saveId, MAX_INDEXED_INDIVIDUAL_ORIGINS + 1]);
    if (result.rows.length > MAX_INDEXED_INDIVIDUAL_ORIGINS) return null;
    const indexed = new Map<'player' | 'staff', Set<string>>();
    for (const row of result.rows) {
      let ids = indexed.get(row.kind);
      if (!ids) indexed.set(row.kind, ids = new Set());
      ids.add(row.source_id);
    }
    return indexed;
  }

  private async readIndividualRevenueOrigins(context: SaveContext): Promise<IndividualRevenueOrigins | null> {
    type Source = 'tv.initial-catalog' | 'sponsor.initial-catalog';
    const result = await this.db.query<{ source_type: Source; source_id: string; installment_number: number }>(
      `SELECT source_type,source_id,installment_number FROM save_finance_obligations
        WHERE account_id=$1 AND save_id=$2 AND source_type IN ('tv.initial-catalog','sponsor.initial-catalog')
       UNION ALL
       SELECT source_type,source_id,installment_number FROM save_finance_ai_revenue_details
        WHERE account_id=$1 AND save_id=$2 AND source_type IN ('tv.initial-catalog','sponsor.initial-catalog')
       LIMIT $3`, [context.accountId, context.saveId, MAX_INDEXED_INDIVIDUAL_ORIGINS + 1]);
    if (result.rows.length > MAX_INDEXED_INDIVIDUAL_ORIGINS) return null;
    const indexed = new Map<Source, Set<string>>();
    for (const row of result.rows) {
      let keys = indexed.get(row.source_type);
      if (!keys) indexed.set(row.source_type, keys = new Set());
      keys.add(revenueOriginKey(row.source_id, row.installment_number));
    }
    return indexed;
  }

  private async loadBalances(context: SaveContext, career: FinanceCareer, clubIds: string[]) {
    const result = await this.db.query<{ club_id: string; cents: string | null;
      opening_cents: string | null; opening_source: DailyFinanceOpening['source'] | null }>(
      `WITH openings AS (
         SELECT club_id,opening_balance_cents FROM save_finance_openings
         WHERE account_id=$1 AND save_id=$2
       ), coverage AS (
         -- The caller can request a subset. Use just the openings only when
         -- they cover exactly the same nonempty set of clubs.
         SELECT cardinality($3::text[])>0 AND NOT EXISTS (
           SELECT 1 FROM openings o FULL JOIN unnest($3::text[]) requested(club_id) USING (club_id)
           WHERE o.club_id IS NULL OR requested.club_id IS NULL
         ) AS complete
       ), bases AS (
         SELECT club_id,opening_balance_cents AS cents,NULL::text AS opening_source
         FROM openings WHERE (SELECT complete FROM coverage)
         UNION ALL
         SELECT c.id,COALESCE(o.opening_balance_cents,
           CASE WHEN s.world_model=1 THEN snapshot_club.balance_cents
                WHEN club_override.field_overrides ? 'balanceCents'
                  THEN (club_override.field_overrides->>'balanceCents')::bigint
                ELSE base_club.balance_cents END),
           CASE WHEN o.club_id IS NOT NULL THEN NULL
                WHEN s.world_model=1 AND snapshot_club.club_id IS NOT NULL THEN 'snapshot_v1'
                WHEN base_club.club_id IS NOT NULL AND club_override.field_overrides ? 'balanceCents' THEN 'legacy_catalog_override'
                WHEN base_club.club_id IS NOT NULL THEN 'catalog_base_v2' END
         FROM saves s JOIN catalog_clubs c ON c.source_sha256=s.catalog_version_sha256
         LEFT JOIN openings o ON o.club_id=c.id
         LEFT JOIN save_world_clubs snapshot_club ON snapshot_club.account_id=s.account_id
           AND snapshot_club.save_id=s.id AND snapshot_club.club_id=c.id AND s.world_model=1
         LEFT JOIN catalog_world_club_base base_club ON base_club.source_sha256=s.catalog_version_sha256
           AND base_club.projection_version=s.world_base_version AND base_club.club_id=c.id AND s.world_model=2
         LEFT JOIN save_world_club_overrides club_override ON club_override.account_id=s.account_id
           AND club_override.save_id=s.id AND club_override.club_id=c.id AND s.world_model=2
         WHERE s.account_id=$1 AND s.id=$2 AND NOT (SELECT complete FROM coverage)
       ), movements AS (
         SELECT club_id,sum(amount_cents) AS cents FROM save_finance_entries
         WHERE account_id=$1 AND save_id=$2 AND account_code='cash' GROUP BY club_id
         UNION ALL
         SELECT club_id,sum(cash_delta_cents) FROM save_finance_ai_daily_postings
         WHERE account_id=$1 AND save_id=$2 GROUP BY club_id
         UNION ALL
         SELECT club_id,-sum(amount_cents) FROM save_finance_ai_late_settlements
         WHERE account_id=$1 AND save_id=$2 GROUP BY club_id
       ), deltas AS (
         SELECT club_id,sum(cents) AS cents FROM movements GROUP BY club_id
       )
       SELECT b.club_id,(b.cents+COALESCE(d.cents,0))::text AS cents,
         CASE WHEN b.opening_source IS NOT NULL THEN b.cents::text END AS opening_cents,b.opening_source
       FROM bases b LEFT JOIN deltas d USING (club_id)`, [context.accountId,context.saveId,clubIds]);
    const balances = new Map<string, bigint>();
    const pendingOpenings = new Map<string, DailyFinanceOpening>();
    for (const row of result.rows) {
      if (row.cents === null) throw new Error('FINANCE_DAILY_OPENING_MISSING');
      balances.set(row.club_id, BigInt(row.cents));
      if (row.opening_source && row.opening_cents !== null)
        pendingOpenings.set(row.club_id, { cents: row.opening_cents, source: row.opening_source });
    }
    if (!balances.size) throw new Error('FINANCE_DAILY_CATALOG_MISSING');
    if (career.selectedClubId && !balances.has(career.selectedClubId))
      throw new Error('FINANCE_DAILY_SELECTED_CLUB_MISSING');
    return { balances, pendingOpenings };
  }
}

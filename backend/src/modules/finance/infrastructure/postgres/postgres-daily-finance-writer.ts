import type { SaveContext } from '../../../save-context/domain/model.js';
import type { PostgresQueryExecutor } from '../../../save-context/infrastructure/postgres/postgres-transaction.js';
import type { FinanceCareer } from '../../application/ports.js';
import type { DailyFinancePlan, PlannedAlert } from '../../application/daily-finance-plan.js';
import type { AiDailyPosting, AiLateSettlement } from '../../application/compact-ai-finance-plan.js';
import { monthBounds } from '../../domain/recurring-contracts.js';
import type { DailyFinanceOpening } from './postgres-daily-finance-loader.js';

const chunks = <T>(rows: readonly T[], size = 5000): T[][] => {
  const parts: T[][] = [];
  for (let start = 0; start < rows.length; start += size) parts.push(rows.slice(start, start + size));
  return parts;
};
const csvRow = (values: readonly (string | number | null)[]): string =>
  values.map(value => value === null ? '' : `"${String(value).replaceAll('"', '""')}"`)
    .join(',') + '\n';

// JSON in a receipt rarely needs CSV quoting when the quote and delimiter
// are ASCII control characters. JSON.stringify already escapes them.
const receiptCsvDelimiter = '\x1f';
const receiptCsvQuote = '\x1e';
const receiptCsvRow = (values: readonly (string | number | null)[]): string =>
  values.map(value => {
    if (value === null) return '';
    const text = String(value);
    // Reject unpaired surrogates before the driver replaces them in UTF-8.
    if (/[\uD800-\uDFFF]/u.test(text)) throw new Error('FINANCE_DAILY_RECEIPT_INVALID_UNICODE');
    if (text && !text.includes(receiptCsvDelimiter) && !text.includes(receiptCsvQuote) &&
        !text.includes('\r') && !text.includes('\n')) return text;
    return receiptCsvQuote + text.replaceAll(receiptCsvQuote, receiptCsvQuote.repeat(2)) + receiptCsvQuote;
  }).join(receiptCsvDelimiter) + '\n';

/** Persists one planned civil date in the caller's transaction, in FK order. */
export class PostgresDailyFinanceWriter {
  private queryMs = 0;
  private diagnosticQueryCount = 0;
  private diagnosticSerializedJsonUtf8Bytes = 0;
  constructor(private readonly db: PostgresQueryExecutor, private readonly collectDiagnostics = false,
    private readonly measureDeferredConstraints = false) {}

  private async measuredQuery(text: string, values?: readonly unknown[]) {
    const started = performance.now();
    if (this.collectDiagnostics) this.diagnosticQueryCount += 1;
    try { return await this.db.query(text, values); }
    finally { this.queryMs += performance.now() - started; }
  }

  private async measuredCopy(sql: string, lines: string): Promise<number> {
    if (!this.db.copyFromLines) throw new Error('FINANCE_DAILY_COPY_NOT_AVAILABLE');
    const started = performance.now();
    if (this.collectDiagnostics) this.diagnosticQueryCount += 1;
    try { return await this.db.copyFromLines(sql, lines); }
    finally { this.queryMs += performance.now() - started; }
  }

  async write(context: SaveContext, career: FinanceCareer, plan: DailyFinancePlan,
    pendingOpenings: ReadonlyMap<string, DailyFinanceOpening>,
    aiDailyPostings: readonly AiDailyPosting[] = [],
    aiLateSettlements: readonly AiLateSettlement[] = []): Promise<Record<string, number>> {
    this.diagnosticQueryCount = 0;
    this.diagnosticSerializedJsonUtf8Bytes = 0;
    const stages: Record<string, number> = {};
    const diagnosticCounts: Record<string, number> | null = this.collectDiagnostics ? {} : null;
    const recordRows = (name: string, rows: number, chunkSize?: number) => {
      if (!diagnosticCounts) return;
      diagnosticCounts[`diagnostics.${name}.rows`] = rows;
      if (chunkSize !== undefined) diagnosticCounts[`diagnostics.${name}.chunks`] = Math.ceil(rows / chunkSize);
    };
    let stageStarted = performance.now();
    let queryAtMark = this.queryMs;
    let serializedSinceMark = 0;
    const serialize = (value: unknown): string => {
      const started = performance.now();
      const json = JSON.stringify(value);
      serializedSinceMark += performance.now() - started;
      if (this.collectDiagnostics) this.diagnosticSerializedJsonUtf8Bytes += Buffer.byteLength(json, 'utf8');
      return json;
    };
    const mark = (name: string) => {
      const elapsed = performance.now() - stageStarted;
      stages[name] = elapsed;
      stages[`${name}SerializationMs`] = serializedSinceMark;
      stages[`${name}SqlMs`] = this.queryMs - queryAtMark;
      stages[`${name}OtherMs`] = elapsed - serializedSinceMark - stages[`${name}SqlMs`]!;
      stageStarted = performance.now();
      serializedSinceMark = 0;
      queryAtMark = this.queryMs;
    };
    const createdIds = new Set(plan.obligations.map(row => row.obligationId));
    const settledOnCreation = new Map(plan.settlements.filter(row => createdIds.has(row.obligationId))
      .map(row => [row.obligationId, row]));
    const overdueOnCreation = new Set(plan.overdue.filter(row => createdIds.has(row.obligationId))
      .map(row => row.obligationId));
    const existingSettlements = plan.settlements.filter(row => !createdIds.has(row.obligationId));
    const existingOverdue = plan.overdue.filter(row => !createdIds.has(row.obligationId));
    for (const id of overdueOnCreation) if (settledOnCreation.has(id))
      throw new Error('FINANCE_DAILY_OBLIGATION_FINAL_STATE_CONFLICT');
    const openingClubs = new Set<string>();
    for (const row of plan.obligations) openingClubs.add(row.input.clubId);
    for (const row of aiDailyPostings) openingClubs.add(row.clubId);
    for (const row of aiLateSettlements) openingClubs.add(row.clubId);
    for (const row of plan.settlements) {
      openingClubs.add(row.clubId);
      if (row.payerClubId) openingClubs.add(row.payerClubId);
      if (row.recipientClubId) openingClubs.add(row.recipientClubId);
    }
    for (const row of plan.overdue) openingClubs.add(row.clubId);
    for (const row of plan.alerts) openingClubs.add(row.clubId);
    recordRows('openingCandidates', openingClubs.size, 5000);
    const openingRows = [...openingClubs].flatMap(clubId => {
      const opening = pendingOpenings.get(clubId);
      return opening ? [{ clubId, ...opening }] : [];
    });
    recordRows('openingWrites', openingRows.length, 5000);
    const openingRowsInserted = await this.ensureOpenings(context, career, openingRows);
    recordRows('openingRowsInserted', openingRowsInserted);
    mark('openingsMs');
    recordRows('receipts', plan.receipts.length, 5000);
    for (const batch of chunks(plan.receipts)) {
      const started = performance.now();
      const lines = batch.map(row => receiptCsvRow([row.commandId,context.accountId,context.saveId,row.key,row.commandType,
        1,row.expectedRevision,row.payloadHash,row.result === null ? null : JSON.stringify(row.result)])).join('');
      serializedSinceMark += performance.now() - started;
      if (diagnosticCounts) diagnosticCounts['diagnostics.receipts.csvUtf8Bytes'] =
        (diagnosticCounts['diagnostics.receipts.csvUtf8Bytes'] ?? 0) + Buffer.byteLength(lines, 'utf8');
      const count = await this.measuredCopy(
        "COPY command_receipts(command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result) FROM STDIN WITH (FORMAT csv, DELIMITER E'\\x1f', QUOTE E'\\x1e')",
        lines);
      if (count !== batch.length) throw new Error('FINANCE_DAILY_RECEIPT_WRITE_CONFLICT');
    }
    mark('receiptsMs');
    // These newly inserted receipt keys may be absent from planner statistics.
    // Keep the established indexed FK probes for the event and outbox batches.
    const priorSeqScan = plan.events.length
      ? (await this.measuredQuery("SELECT current_setting('enable_seqscan') AS setting")).rows[0]?.setting
      : null;
    if (priorSeqScan !== null) {
      if (priorSeqScan !== 'on' && priorSeqScan !== 'off') throw new Error('FINANCE_DAILY_SEQSCAN_SETTING_INVALID');
      await this.measuredQuery('SET LOCAL enable_seqscan = off');
    }
    recordRows('events', plan.events.length, 5000);
    for (const batch of chunks(plan.events)) {
      const lines = batch.map(row => csvRow([row.eventId,context.accountId,context.saveId,
        row.commandId,row.commandId,row.revision,row.eventIndex,row.eventType,row.schemaVersion ?? 1,row.gameDate,
        JSON.stringify(row.payload)])).join('');
      const count = await this.measuredCopy(
        'COPY events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload) FROM STDIN WITH (FORMAT csv)',
        lines);
      if (count !== batch.length) throw new Error('FINANCE_DAILY_EVENT_WRITE_CONFLICT');
    }
    mark('eventsMs');
    recordRows('outbox', plan.events.length, 5000);
    for (const batch of chunks(plan.events)) {
      const rows = batch.map(row => `${row.eventId},${context.accountId},${context.saveId}\n`).join('');
      const count = await this.measuredCopy(
        'COPY event_outbox(event_id,account_id,save_id) FROM STDIN WITH (FORMAT csv)', rows);
      if (count !== batch.length) throw new Error('FINANCE_DAILY_OUTBOX_WRITE_CONFLICT');
    }
    if (priorSeqScan !== null) await this.measuredQuery(`SET LOCAL enable_seqscan = ${priorSeqScan}`);
    mark('outboxMs');
    recordRows('aiDailyPostings', aiDailyPostings.length, 5000);
    for (const batch of chunks(aiDailyPostings)) {
      const result = await this.measuredQuery(
        `INSERT INTO save_finance_ai_daily_postings(account_id,save_id,source_sha256,
           club_id,competence,due_date,posted_game_date,event_id,tv_cents,sponsor_cents,
           player_salary_cents,staff_salary_cents,player_paid_override_cents,
           staff_paid_override_cents,tv_count,sponsor_count,player_salary_count,staff_salary_count)
         SELECT $1,$2,$3,r."clubId",r.competence::date,r."dueDate"::date,r."postedGameDate"::date,
           r."eventId"::uuid,r."tvCents"::bigint,r."sponsorCents"::bigint,
           r."playerSalaryCents"::bigint,r."staffSalaryCents"::bigint,
           r."playerPaidOverrideCents"::bigint,r."staffPaidOverrideCents"::bigint,
           r."tvCount",r."sponsorCount",r."playerSalaryCount",r."staffSalaryCount"
         FROM json_to_recordset($4::json) AS r("clubId" text,competence text,
           "dueDate" text,"postedGameDate" text,"eventId" text,"tvCents" text,"sponsorCents" text,
           "playerSalaryCents" text,"staffSalaryCents" text,
           "playerPaidOverrideCents" text,"staffPaidOverrideCents" text,
           "tvCount" integer,"sponsorCount" integer,"playerSalaryCount" integer,
           "staffSalaryCount" integer)`,
        [context.accountId,context.saveId,career.catalogVersion,serialize(batch)]);
      if (result.rowCount !== batch.length) throw new Error('FINANCE_AI_DAILY_POSTING_WRITE_CONFLICT');
    }
    mark('aiDailyPostingsMs');
    recordRows('aiLateSettlements',aiLateSettlements.length,5000);
    for (const batch of chunks(aiLateSettlements)) {
      const result = await this.measuredQuery(
        `INSERT INTO save_finance_ai_late_settlements(account_id,save_id,club_id,
          competence,due_date,category,payment_date,event_id,amount_cents)
         SELECT $1,$2,r."clubId",r.competence::date,r."dueDate"::date,
           r.category,r."paymentDate"::date,r."eventId"::uuid,r."amountCents"::bigint
         FROM jsonb_to_recordset($3::jsonb) AS r("clubId" text,competence text,
           "dueDate" text,category text,"paymentDate" text,"eventId" text,"amountCents" text)`,
        [context.accountId,context.saveId,serialize(batch)]);
      if (result.rowCount !== batch.length) throw new Error('FINANCE_AI_LATE_SETTLEMENT_WRITE_CONFLICT');
    }
    mark('aiLateSettlementsMs');
    recordRows('transactions', plan.settlements.length, 5000);
    for (const batch of chunks(plan.settlements)) {
      const lines = batch.map(row => csvRow([row.transactionId,context.accountId,context.saveId,
        career.catalogVersion,row.direction === 'payable' ? 'obligation_payment' : 'obligation_receipt',
        row.gameDate,row.amountCents,'finance.obligation-settlement',row.obligationId,
        row.sourceFingerprint,null,row.commandId,row.eventId])).join('');
      const count = await this.measuredCopy(
        'COPY save_finance_transactions(transaction_id,account_id,save_id,source_sha256,transaction_type,game_date,amount_cents,source_type,source_id,source_fingerprint,original_transaction_id,command_id,event_id) FROM STDIN WITH (FORMAT csv)',
        lines);
      if (count !== batch.length) throw new Error('FINANCE_DAILY_TRANSACTION_WRITE_CONFLICT');
    }
    mark('transactionsMs');
    recordRows('entries', plan.settlements.length * 2, 5000);
    for (const batch of chunks(plan.settlements, 2500)) {
      const lines = batch.flatMap(row => {
        const payer = row.payerClubId, recipient = row.recipientClubId;
        const firstClub = payer ?? recipient, secondClub = recipient ?? payer;
        if (!firstClub || !secondClub) throw new Error('FINANCE_DAILY_ENTRY_CLUB_MISSING');
        const amount = BigInt(row.amountCents);
        return [
          csvRow([context.accountId,context.saveId,row.transactionId,career.catalogVersion,1,
            firstClub,'cash',(payer ? -amount : amount).toString(),
            row.counterpartyType === 'club' ? recipient : null]),
          csvRow([context.accountId,context.saveId,row.transactionId,career.catalogVersion,2,
            secondClub,payer && recipient ? 'cash' :
              row.direction === 'payable' ? 'operational_expense' : 'operational_revenue',
            (payer && recipient ? amount : row.direction === 'payable' ? amount : -amount).toString(),
            row.counterpartyType === 'club' ? payer : null])
        ];
      }).join('');
      const count = await this.measuredCopy(
        'COPY save_finance_entries(account_id,save_id,transaction_id,source_sha256,entry_number,club_id,account_code,amount_cents,counterparty_club_id) FROM STDIN WITH (FORMAT csv)',
        lines);
      if (count !== 2 * batch.length) throw new Error('FINANCE_DAILY_ENTRY_WRITE_CONFLICT');
    }
    mark('entriesMs');
    if (plan.aiPayrollGroups.some(group => group.clubId === career.selectedClubId))
      throw new Error('FINANCE_DAILY_CONTROLLED_CLUB_PAYROLL_GROUP_INVALID');
    recordRows('payrollGroups', plan.aiPayrollGroups.length, 5000);
    for (const batch of chunks(plan.aiPayrollGroups)) {
      const result = await this.measuredQuery(
        `INSERT INTO save_finance_ai_payroll_groups(account_id,save_id,group_obligation_id,
           source_sha256,club_id,category,competence,due_date,expected_count,expected_amount_cents,details_mode)
         SELECT $1,$2,r."groupObligationId"::uuid,$3,r."clubId",r.category,
           r.competence::date,r."dueDate"::date,r."memberCount",r."amountCents"::bigint,r."detailsMode"
         FROM jsonb_to_recordset($4::jsonb) AS r("groupObligationId" text,"clubId" text,
           category text,competence text,"dueDate" text,"memberCount" integer,"amountCents" text,"detailsMode" text)`,
        [context.accountId, context.saveId, career.catalogVersion,
          serialize(batch.map(group => ({ ...group, detailsMode: 'aggregate' })))]);
      if (result.rowCount !== batch.length) throw new Error('FINANCE_DAILY_AI_GROUP_WRITE_CONFLICT');
    }
    mark('aiGroupHeadersMs');
    const aiDetails: Array<Record<string, unknown>> = [];
    recordRows('payrollDetails', aiDetails.length, 10000);
    for (const batch of chunks(aiDetails, 10000)) {
      const result = await this.measuredQuery(
        `INSERT INTO save_finance_ai_payroll_details(account_id,save_id,group_obligation_id,
           source_type,source_id,installment_number,club_id,category,due_date,
           beneficiary_id,beneficiary_name,amount_cents,origin_fingerprint)
         SELECT $1,$2,r."groupObligationId"::uuid,r."sourceType",r."sourceId",r."installmentNumber",
           r."clubId",r.category,r."dueDate"::date,r."beneficiaryId",r."beneficiaryName",
           r."amountCents"::bigint,r."originFingerprint"
         FROM jsonb_to_recordset($3::jsonb) AS r("groupObligationId" text,"sourceType" text,
           "sourceId" text,"installmentNumber" integer,"clubId" text,category text,
           "dueDate" text,"beneficiaryId" text,"beneficiaryName" text,
           "amountCents" text,"originFingerprint" text)`,
        [context.accountId, context.saveId, serialize(batch)]);
      if (result.rowCount !== batch.length) throw new Error('FINANCE_DAILY_AI_DETAIL_WRITE_CONFLICT');
    }
    mark('aiGroupDetailsMs');
    recordRows('revenueGroups', plan.aiRevenueGroups.length, 5000);
    for (const batch of chunks(plan.aiRevenueGroups)) {
      const result = await this.measuredQuery(
        `INSERT INTO save_finance_ai_revenue_groups(account_id,save_id,group_obligation_id,
           source_sha256,club_id,competence,due_date,expected_count,expected_amount_cents,details_mode)
         SELECT $1,$2,r."groupObligationId"::uuid,$3,r."clubId",
           r.competence::date,r."dueDate"::date,r."memberCount",r."amountCents"::bigint,'aggregate'
         FROM jsonb_to_recordset($4::jsonb) AS r("groupObligationId" text,"clubId" text,
           competence text,"dueDate" text,"memberCount" integer,"amountCents" text)`,
        [context.accountId, context.saveId, career.catalogVersion,
          serialize(batch)]);
      if (result.rowCount !== batch.length) throw new Error('FINANCE_DAILY_AI_REVENUE_GROUP_WRITE_CONFLICT');
    }
    mark('aiRevenueGroupHeadersMs');
    const aiRevenueDetails: Array<Record<string, unknown>> = [];
    recordRows('revenueDetails', aiRevenueDetails.length, 5000);
    for (const batch of chunks(aiRevenueDetails)) {
      const result = await this.measuredQuery(
        `INSERT INTO save_finance_ai_revenue_details(account_id,save_id,group_obligation_id,
           source_type,source_id,installment_number,club_id,category,due_date,
           counterparty_name,amount_cents,origin_fingerprint)
         SELECT $1,$2,r."groupObligationId"::uuid,r."sourceType",r."sourceId",
           r."installmentNumber",r."clubId",r.category,r."dueDate"::date,
           r."counterpartyName",r."amountCents"::bigint,r."originFingerprint"
         FROM jsonb_to_recordset($3::jsonb) AS r("groupObligationId" text,"sourceType" text,
           "sourceId" text,"installmentNumber" integer,"clubId" text,category text,
           "dueDate" text,"counterpartyName" text,"amountCents" text,"originFingerprint" text)`,
        [context.accountId, context.saveId, serialize(batch)]);
      if (result.rowCount !== batch.length) throw new Error('FINANCE_DAILY_AI_REVENUE_DETAIL_WRITE_CONFLICT');
    }
    mark('aiRevenueGroupDetailsMs');
    recordRows('obligations', plan.obligations.length, 5000);
    for (const batch of chunks(plan.obligations)) {
      const result = await this.measuredQuery(
        `INSERT INTO save_finance_obligations(obligation_id,account_id,save_id,source_sha256,
           club_id,direction,counterparty_type,counterparty_id,counterparty_name,
           beneficiary_id,beneficiary_name,beneficiary_sort_key,category,source_type,source_id,
           installment_number,amount_cents,due_date,origin_fingerprint,created_game_date,
           created_by_type,created_by_id,created_event_id,state,settled_game_date,
           settled_by_type,settled_by_id,settlement_transaction_id,settlement_event_id,settled_at)
         SELECT r."obligationId"::uuid,$1,$2,$3,r."clubId",r.direction,r."counterpartyType",
           r."counterpartyId",r."counterpartyName",r."beneficiaryId",r."beneficiaryName",
           r."beneficiarySortKey",r.category,r."sourceType",r."sourceId",
           r."installmentNumber",r."amountCents"::bigint,r."dueDate"::date,
           r."originFingerprint",r."createdGameDate"::date,'system','worker:finance-recurring',
           r."eventId"::uuid,r.state,r."settledGameDate"::date,r."settledByType",
           r."settledById",r."settlementTransactionId"::uuid,
           r."settlementEventId"::uuid,
           CASE WHEN r.state='settled' THEN clock_timestamp() ELSE NULL END
         FROM jsonb_to_recordset($4::jsonb) AS r("obligationId" text,"eventId" text,
           "clubId" text,direction text,"counterpartyType" text,"counterpartyId" text,
           "counterpartyName" text,"beneficiaryId" text,"beneficiaryName" text,
           "beneficiarySortKey" text,category text,"sourceType" text,"sourceId" text,
           "installmentNumber" integer,"amountCents" text,"dueDate" text,
           "originFingerprint" text,"createdGameDate" text,state text,
           "settledGameDate" text,"settledByType" text,"settledById" text,
           "settlementTransactionId" text,"settlementEventId" text)`,
        [context.accountId, context.saveId, career.catalogVersion, serialize(batch.map(row => ({
          ...row.input, obligationId: row.obligationId, eventId: row.eventId,
          beneficiarySortKey: row.beneficiarySortKey, originFingerprint: row.originFingerprint,
          createdGameDate: row.createdGameDate,
          state: settledOnCreation.has(row.obligationId) ? 'settled' :
            overdueOnCreation.has(row.obligationId) ? 'overdue' : 'scheduled',
          settledGameDate: settledOnCreation.get(row.obligationId)?.gameDate ?? null,
          settledByType: settledOnCreation.has(row.obligationId) ? 'system' : null,
          settledById: settledOnCreation.has(row.obligationId) ? 'worker:finance-obligations' : null,
          settlementTransactionId: settledOnCreation.get(row.obligationId)?.transactionId ?? null,
          settlementEventId: settledOnCreation.get(row.obligationId)?.eventId ?? null
        })))]);
      if (result.rowCount !== batch.length) throw new Error('FINANCE_DAILY_OBLIGATION_WRITE_CONFLICT');
    }
    mark('obligationInsertsMs');
    if (plan.preparedAiPayrollCompetence) {
      const posted = await this.measuredQuery(
        `SELECT post_pending_ai_payroll($1,$2,$3::date,$4::date) AS count`,
        [context.accountId,context.saveId,plan.preparedAiPayrollCompetence,
          monthBounds(plan.preparedAiPayrollCompetence.slice(0,7)).dueDate]);
      if (posted.rows.length !== 1) throw new Error('FINANCE_AI_PREPARATION_POST_FAILED');
    }
    mark('aiPayrollPostingMs');
    recordRows('settlementUpdates', existingSettlements.length, 5000);
    for (const batch of chunks(existingSettlements)) {
      const result = await this.measuredQuery(
        `UPDATE save_finance_obligations o SET state='settled',settled_game_date=r."gameDate"::date,
           settled_by_type='system',settled_by_id='worker:finance-obligations',
           settlement_transaction_id=r."transactionId"::uuid,settlement_event_id=r."eventId"::uuid,
           settled_at=clock_timestamp()
         FROM jsonb_to_recordset($3::jsonb) AS r("obligationId" text,"transactionId" text,
           "eventId" text,"gameDate" text)
         WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=r."obligationId"::uuid
           AND o.state='scheduled'`,
        [context.accountId, context.saveId, serialize(batch)]);
      if (result.rowCount !== batch.length) throw new Error('FINANCE_DAILY_SETTLEMENT_STATE_CONFLICT');
    }
    mark('existingSettlementUpdatesMs');
    recordRows('overdueUpdates', existingOverdue.length, 5000);
    for (const batch of chunks(existingOverdue)) {
      const result = await this.measuredQuery(
        `UPDATE save_finance_obligations o SET state='overdue'
         FROM jsonb_to_recordset($3::jsonb) AS r("obligationId" text)
         WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=r."obligationId"::uuid
           AND o.state='scheduled'`,
        [context.accountId, context.saveId, serialize(batch)]);
      if (result.rowCount !== batch.length) throw new Error('FINANCE_DAILY_OVERDUE_STATE_CONFLICT');
    }
    mark('existingOverdueUpdatesMs');
    await this.writeAlerts(context, plan.alerts, serialize, diagnosticCounts);
    mark('alertsMs');
    const byStage = new Map(plan.progress.map(row => [row.stage, row]));
    for (const row of byStage.values()) {
      const table = row.stage === 'schedule' ? 'save_finance_recurring_schedule_progress' : 'save_finance_recurring_progress';
      await this.measuredQuery(
        `INSERT INTO ${table}(account_id,save_id,competence,cursor_club_id,completed)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (account_id,save_id) DO UPDATE
         SET competence=EXCLUDED.competence,cursor_club_id=EXCLUDED.cursor_club_id,
             completed=EXCLUDED.completed,updated_at=clock_timestamp()`,
        [context.accountId, context.saveId, row.competence, row.cursorClubId, row.completed]);
    }
    if (plan.finalRevision !== career.revision.toString()) {
      const result = await this.measuredQuery(
        `UPDATE saves SET revision=$3::bigint,updated_at=clock_timestamp()
         WHERE account_id=$1 AND id=$2 AND revision=$4::bigint`,
        [context.accountId, context.saveId, plan.finalRevision, career.revision.toString()]);
      if (result.rowCount !== 1) throw new Error('FINANCE_DAILY_REVISION_CONFLICT');
    }
    mark('progressAndRevisionMs');
    if (this.measureDeferredConstraints) {
      let validationStarted = performance.now();
      await this.measuredQuery('SET CONSTRAINTS finance_validation_at_commit IMMEDIATE');
      stages['diagnostics.financeValidationConstraintMs'] = performance.now() - validationStarted;
      validationStarted = performance.now();
      await this.measuredQuery('SET CONSTRAINTS ai_group_validation_at_commit IMMEDIATE');
      stages['diagnostics.aiGroupValidationConstraintMs'] = performance.now() - validationStarted;
    }
    if (diagnosticCounts) {
      diagnosticCounts['diagnostics.writerQueries'] = this.diagnosticQueryCount;
      diagnosticCounts['diagnostics.serializedJsonUtf8Bytes'] = this.diagnosticSerializedJsonUtf8Bytes;
      for (const [key, value] of Object.entries(diagnosticCounts)) stages[key] = value;
    }
    return stages;
  }

  private async ensureOpenings(context: SaveContext, career: FinanceCareer,
    openings: Array<DailyFinanceOpening & { clubId: string }>): Promise<number> {
    if (!openings.length) return 0;
    const sourceReference = (balanceSource: string) => JSON.stringify({ worldModel: career.worldModel,
      catalogVersion: career.catalogVersion, worldBaseVersion: career.worldBaseVersion, worldDate: career.worldDate,
      balanceSource });
    const references = [sourceReference('save_world_clubs.balance_cents'),
      sourceReference('save_world_club_overrides.balanceCents'), sourceReference('catalog_world_club_base.balance_cents')];
    let inserted = 0;
    for (const batch of chunks(openings)) {
      const result = await this.measuredQuery(
        `INSERT INTO save_finance_openings(account_id,save_id,source_sha256,club_id,
           opening_balance_cents,opening_source,source_reference)
         SELECT $1,$2,$3,p.club_id,p.cents,p.source,
           CASE p.source WHEN 'snapshot_v1' THEN $4::jsonb
             WHEN 'legacy_catalog_override' THEN $5::jsonb ELSE $6::jsonb END
         FROM unnest($7::text[],$8::bigint[],$9::text[]) AS p(club_id,cents,source)
         ON CONFLICT (account_id,save_id,club_id) DO NOTHING`,
        [context.accountId, context.saveId, career.catalogVersion, ...references,
          batch.map(row => row.clubId), batch.map(row => row.cents), batch.map(row => row.source)]);
      if (result.rowCount === null) throw new Error('FINANCE_DAILY_OPENING_WRITE_FAILED');
      inserted += result.rowCount;
    }
    return inserted;
  }

  private async writeAlerts(context: SaveContext, actions: PlannedAlert[], serialize: (value: unknown) => string,
    diagnosticCounts: Record<string, number> | null): Promise<void> {
    // Multiple steps can update one day's alert. Only the final row is needed;
    // every intermediate event has already been appended in event order.
    const finalByKey = new Map<string, PlannedAlert>();
    const clears = new Map<string, PlannedAlert>();
    for (const action of actions) {
      if (action.write === 'upsert') finalByKey.set(`${action.clubId}|${action.alert!.gameDate}`, action);
      else clears.set(`${action.clubId}|${action.write}`, action);
    }
    if (diagnosticCounts) {
      diagnosticCounts['diagnostics.alertActions.rows'] = finalByKey.size + clears.size;
      diagnosticCounts['diagnostics.alertActions.upsertChunks'] = Math.ceil(finalByKey.size / 5000);
      diagnosticCounts['diagnostics.alertActions.clearQueries'] = clears.size;
    }
    for (const batch of chunks([...finalByKey.values()])) {
      const result = await this.measuredQuery(
        `INSERT INTO save_finance_obligation_alerts(account_id,save_id,club_id,game_date,
           due_cents,cash_cents,shortfall_cents,state,event_id)
         SELECT $1,$2,r."clubId",r."gameDate"::date,r."dueCents"::bigint,
           r."cashCents"::bigint,r."shortfallCents"::bigint,'open',r."eventId"::uuid
         FROM jsonb_to_recordset($3::jsonb) AS r("clubId" text,"gameDate" text,
           "dueCents" text,"cashCents" text,"shortfallCents" text,"eventId" text)
         ON CONFLICT (account_id,save_id,club_id,game_date) DO UPDATE SET
           due_cents=EXCLUDED.due_cents,cash_cents=EXCLUDED.cash_cents,
           shortfall_cents=EXCLUDED.shortfall_cents,state=EXCLUDED.state,
           event_id=EXCLUDED.event_id,updated_at=clock_timestamp()`,
        [context.accountId, context.saveId, serialize(batch.map(row => ({
          ...row.alert, eventId: row.eventId
        })))]);
      if (result.rowCount !== batch.length) throw new Error('FINANCE_DAILY_ALERT_WRITE_CONFLICT');
    }
    for (const action of clears.values()) {
      await this.measuredQuery(
        `UPDATE save_finance_obligation_alerts SET due_cents=0,shortfall_cents=0,
           state='cleared',event_id=$5::uuid,updated_at=clock_timestamp()
         WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND state='open'
           AND game_date ${action.write === 'clear-before' ? '<' : '<='} $4::date`,
        [context.accountId, context.saveId, action.clubId, action.payload.gameDate, action.eventId]);
    }
  }
}

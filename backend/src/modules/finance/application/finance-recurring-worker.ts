import type { UnitOfWork, IdGenerator, PayloadHasher } from "../../save-context/application/ports.js";
import { executeIdempotentCommand } from "../../save-context/application/use-cases/execute-idempotent-command.js";
import type { SaveContext, JsonValue } from "../../save-context/domain/model.js";
import { calendarDate, resolveCareerOrigin } from "../../tactics/domain/contract-dates.js";
import type { FinanceTransaction } from "./transaction.js";
import type { FinanceCareer } from "./ports.js";
import { FinanceObligationOriginConflictError, financeBeneficiarySortKey, type CreateFinanceObligationInput } from "../domain/obligations.js";
import { addCalendarMonths, catalogRevenueDueDate, monthBounds } from "../domain/recurring-contracts.js";
import { generateRecurringInputs, groupAiPayrollInputs, groupAiRevenueInputs, unmaterializedRecurringInputs,
  type AiPayrollGroup, type AiRevenueGroup } from "./recurring-inputs.js";

interface QueryRows {
  query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
type RecurringTransaction = FinanceTransaction & QueryRows;
interface Services { ids: IdGenerator; payloadHasher: PayloadHasher }
interface ClubRow { [key: string]: unknown; id: string; name: string; financial_data: Record<string, unknown> }
interface ProgressRow { [key: string]: unknown; competence: string; cursor_club_id: string | null; completed: boolean }
type Progress = Pick<ProgressRow, "competence" | "completed">;
interface Candidate extends Record<string, unknown> {
  account_id: string; id: string; world_date: string;
  first_event_date: string | null; effective_date: string | null;
  schedule: Progress | null; due: Progress | null;
}

function nextRecurringStage(origin: string, schedule?: Progress | null, due?: Progress | null) {
  const first = origin.slice(0, 7) + "-01";
  const next = (row?: Progress | null) => row?.completed ? addCalendarMonths(row.competence, 1) : row?.competence ?? first;
  const nextSchedule = next(schedule), nextDue = next(due);
  const stage = nextSchedule <= nextDue ? "schedule" : "due";
  const competence = stage === "schedule" ? nextSchedule : nextDue;
  const month = competence.slice(0, 7);
  const maturesOn = stage === "schedule" ? catalogRevenueDueDate(origin, month) : monthBounds(month).dueDate;
  return { stage, competence, maturesOn } as const;
}

/** One transaction processes at most 16 clubs and advances a durable cursor. */
export function createFinanceRecurringWorker(unitOfWork: UnitOfWork<RecurringTransaction>, services: Services) {
  const failedUntil = new Map<string, number>();
  return {
    async isReadyForDue(saveId: string, effectiveDate?: string): Promise<boolean> {
      return unitOfWork.execute(async (tx) => {
        const result = await tx.query<{ ready: boolean }>(
          `SELECT CASE
             WHEN COALESCE(p.completed AND p.competence>=due_month.month_start,false) THEN true
             WHEN origin.start_date IS NULL THEN false
             WHEN date_trunc('month',origin.start_date)::date > due_month.month_start THEN true
             ELSE false END AS ready
             FROM saves s
             LEFT JOIN save_finance_recurring_progress p ON p.account_id=s.account_id AND p.save_id=s.id
             LEFT JOIN LATERAL (
               SELECT COALESCE(
                 (SELECT COALESCE((e.payload->>'worldDate')::date,e.effective_game_date) FROM events e
                   WHERE e.account_id=s.account_id AND e.save_id=s.id
                     AND e.event_type IN ('save.initialization-requested','save.initialization-completed')
                   ORDER BY e.aggregate_revision,e.event_index LIMIT 1),
                 (SELECT (r.result->>'worldDate')::date FROM command_receipts r
                   WHERE r.account_id=s.account_id AND r.save_id=s.id
                     AND r.command_type IN ('save.create','save.initialization-completed')
                     AND r.result ? 'worldDate'
                   ORDER BY r.expected_revision,r.recorded_at LIMIT 1)
               ) AS start_date
             ) origin ON true
             CROSS JOIN LATERAL (
               SELECT CASE WHEN COALESCE($2::date,s.world_date) >= (date_trunc('month',COALESCE($2::date,s.world_date))+interval '1 month - 1 day')::date
                 THEN date_trunc('month',COALESCE($2::date,s.world_date))::date
                 ELSE (date_trunc('month',COALESCE($2::date,s.world_date))-interval '1 month')::date END AS month_start
             ) due_month
            WHERE s.id=$1 AND s.lifecycle_state='ready'`, [saveId, effectiveDate ?? null]);
        return result.rows[0]?.ready ?? false;
      }, { readOnly: true });
    },
    async runStep(options: { saveId?: string; effectiveDate?: string } = {}): Promise<{
      claimed: boolean; saveId?: string; obligations?: number; blocked?: Array<{ saveId: string; reason: string }>;
    }> {
      if (options.effectiveDate) {
        if (!options.saveId) throw new Error("Uma data de processamento exige saveId.");
        const row = await unitOfWork.execute(async tx => tx.query<{ account_id: string }>(
          "SELECT account_id FROM saves WHERE id=$1 AND lifecycle_state='ready'", [options.saveId!]), { readOnly: true });
        if (!row.rows[0]) return { claimed: false };
        try {
          const result = await unitOfWork.execute(tx => processOne(tx,
            { accountId: row.rows[0]!.account_id, saveId: options.saveId! }, services, options.effectiveDate));
          return { ...result, saveId: options.saveId };
        } catch (error) {
          return { claimed: false, blocked: [{ saveId: options.saveId, reason: error instanceof FinanceObligationOriginConflictError ? error.code : error instanceof Error ? error.message : "UNKNOWN_ERROR" }] };
        }
      }
      const blocked: Array<{ saveId: string; reason: string }> = [];
      let cursorDate: string | null = null;
      let cursorId: string | null = null;
      while (true) {
        const candidates = await unitOfWork.execute(async (tx) => {
          const result = await tx.query<Candidate>(
          `SELECT s.account_id,s.id,s.world_date::text AS world_date,
               first_event.world_date AS first_event_date,first_event.effective_game_date::text AS effective_date,
               CASE WHEN schedule.save_id IS NOT NULL THEN json_build_object('competence',schedule.competence,'completed',schedule.completed) END AS schedule,
               CASE WHEN due.save_id IS NOT NULL THEN json_build_object('competence',due.competence,'completed',due.completed) END AS due
             FROM saves s
             LEFT JOIN save_finance_recurring_schedule_progress schedule
               ON schedule.account_id=s.account_id AND schedule.save_id=s.id
             LEFT JOIN save_finance_recurring_progress due
               ON due.account_id=s.account_id AND due.save_id=s.id
             LEFT JOIN LATERAL (
               SELECT e.payload->>'worldDate' AS world_date,e.effective_game_date FROM events e
               WHERE e.account_id=s.account_id AND e.save_id=s.id
                 AND e.event_type IN ('save.initialization-requested','save.initialization-completed')
               ORDER BY e.aggregate_revision,e.event_index LIMIT 1
             ) first_event ON true
             LEFT JOIN LATERAL (
               SELECT COALESCE(
                 CASE WHEN pg_input_is_valid(first_event.world_date,'date') THEN first_event.world_date::date END,
                 first_event.effective_game_date,
                 (SELECT (r.result->>'worldDate')::date FROM command_receipts r
                   WHERE r.account_id=s.account_id AND r.save_id=s.id
                     AND r.command_type IN ('save.create','save.initialization-completed')
                     AND r.result ? 'worldDate' AND pg_input_is_valid(r.result->>'worldDate','date')
                   ORDER BY r.expected_revision,r.recorded_at LIMIT 1)
               ) AS start_date
             ) origin ON true
            WHERE s.lifecycle_state='ready' AND s.world_date IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM save_world_advance_jobs j WHERE j.account_id=s.account_id AND j.save_id=s.id AND j.status IN ('accepted','running','recoverable','diagnostic'))
              AND ($1::uuid IS NULL OR s.id=$1)
              AND ($2::date IS NULL OR (s.world_date,s.id)>($2::date,$3::uuid))
              AND origin.start_date IS NOT NULL
              AND (
                (date_trunc('month',origin.start_date)::date <= date_trunc('month',s.world_date)::date
                 AND (schedule.account_id IS NULL OR NOT schedule.completed OR
                      schedule.competence<date_trunc('month',s.world_date)::date))
                OR
                (date_trunc('month',origin.start_date)::date <=
                   CASE WHEN s.world_date >= (date_trunc('month',s.world_date)+interval '1 month - 1 day')::date
                     THEN date_trunc('month',s.world_date)::date
                     ELSE (date_trunc('month',s.world_date)-interval '1 month')::date END
                 AND (due.account_id IS NULL OR NOT due.completed OR due.competence<
                   CASE WHEN s.world_date >= (date_trunc('month',s.world_date)+interval '1 month - 1 day')::date
                     THEN date_trunc('month',s.world_date)::date
                     ELSE (date_trunc('month',s.world_date)-interval '1 month')::date END))
              )
            ORDER BY s.world_date,s.id LIMIT 20`, [options.saveId ?? null, cursorDate, cursorId]);
          return result.rows;
        }, { readOnly: true });
        for (const candidate of candidates) {
          cursorDate = candidate.world_date;
          cursorId = candidate.id;
          if ((failedUntil.get(candidate.id) ?? 0) > Date.now()) continue;
          // Only a dated first initialization event proves the same origin without
          // reading the rest of the history. Legacy receipts go through processOne.
          const context: SaveContext = { accountId: candidate.account_id, saveId: candidate.id };
          try {
            const origin = calendarDate(candidate.first_event_date) ?? calendarDate(candidate.effective_date);
            if (origin) {
              const first = origin.slice(0, 7) + "-01";
              if ((!candidate.schedule || candidate.schedule.competence >= first) &&
                  (!candidate.due || candidate.due.competence >= first) &&
                  nextRecurringStage(origin, candidate.schedule, candidate.due).maturesOn > candidate.world_date) continue;
            }
            const result = await unitOfWork.execute(async (tx) => processOne(tx, context, services));
            failedUntil.delete(candidate.id);
            if (result.claimed) return { ...result, saveId: candidate.id, blocked };
          } catch (error) {
            failedUntil.set(candidate.id, Date.now() + 30_000);
            blocked.push({ saveId: candidate.id, reason: error instanceof FinanceObligationOriginConflictError ? error.code : error instanceof Error ? error.message : "UNKNOWN_ERROR" });
          }
        }
        if (candidates.length < 20) break;
      }
      return { claimed: false, blocked };
    }
  };
}

async function processOne(tx: RecurringTransaction, context: SaveContext, services: Services, effectiveDate?: string): Promise<{ claimed: boolean; obligations?: number }> {
  // Standalone finance work never waits behind a calendar commit for this save.
  if (!effectiveDate) {
    const lock = await tx.query<{ id: string }>(
      `SELECT id FROM saves WHERE account_id=$1 AND id=$2 FOR UPDATE SKIP LOCKED`,
      [context.accountId, context.saveId]);
    if (!lock.rows.length) return { claimed: false };
  }
  // This lock serializes two workers and all commands changing the save revision.
  await tx.saves.lockAndFind(context);
  if (effectiveDate) {
    const authorized = await tx.query<{ present: boolean }>(`SELECT EXISTS(SELECT 1 FROM save_world_advance_jobs
      WHERE account_id=$1 AND save_id=$2 AND processing_date=$3::date AND status IN ('accepted','running','recoverable')) AS present`,
      [context.accountId, context.saveId, effectiveDate]);
    if (!authorized.rows[0]?.present) throw new Error("FINANCE_EFFECTIVE_DATE_NOT_AUTHORIZED");
  } else if (await tx.finance.isWorldAdvanceProcessing(context)) {
    return { claimed: false };
  }
  const currentCareer = await tx.finance.getCareer(context, true);
  const career = currentCareer && effectiveDate ? { ...currentCareer, worldDate: effectiveDate } : currentCareer;
  if (!career || career.state !== "ready") return { claimed: false };
  const originRows = await tx.query<Record<string, unknown>>(
    `SELECT event_id,event_type,effective_game_date::text,payload,aggregate_revision::text
       FROM events WHERE account_id=$1 AND save_id=$2 AND event_type IN ('save.initialization-requested','save.initialization-completed')
       ORDER BY aggregate_revision,event_index`, [context.accountId, context.saveId]);
  const receiptRows = await tx.query<Record<string, unknown>>(
    `SELECT command_id,command_type,expected_revision::text,result FROM command_receipts
      WHERE account_id=$1 AND save_id=$2 AND command_type IN ('save.create','save.initialization-completed')
      ORDER BY expected_revision,recorded_at`, [context.accountId, context.saveId]);
  const origin = resolveCareerOrigin(context.saveId, originRows.rows, receiptRows.rows);
  if (!origin) throw new Error("FINANCE_RECURRING_CAREER_ORIGIN_MISSING");
  const dueProgress = await tx.query<ProgressRow>(
    `SELECT competence::text,cursor_club_id,completed FROM save_finance_recurring_progress
      WHERE account_id=$1 AND save_id=$2 FOR UPDATE`, [context.accountId, context.saveId]);
  const scheduleProgress = await tx.query<ProgressRow>(
    `SELECT competence::text,cursor_club_id,completed FROM save_finance_recurring_schedule_progress
      WHERE account_id=$1 AND save_id=$2 FOR UPDATE`, [context.accountId, context.saveId]);
  const { stage, competence, maturesOn } = nextRecurringStage(origin.date, scheduleProgress.rows[0], dueProgress.rows[0]);
  const prior = stage === "schedule" ? scheduleProgress.rows[0] : dueProgress.rows[0];
  if (maturesOn > career.worldDate) return { claimed: false };
  const clubs = await tx.query<ClubRow>(
    `SELECT id,name,financial_data FROM catalog_clubs WHERE source_sha256=$1 AND ($2::text IS NULL OR id COLLATE "C">$2 COLLATE "C")
      ORDER BY id COLLATE "C" LIMIT 16`, [career.catalogVersion, prior?.completed ? null : prior?.cursor_club_id ?? null]);
  const contracts = stage === "due" && clubs.rows.length
    ? await tx.finance.loadRecurringContracts(context, career, origin, clubs.rows, competence.slice(0, 7), competence.slice(0, 7))
    : { origin: origin.date, clubs: clubs.rows, terms: [] };
  const generated = generateRecurringInputs(contracts, competence.slice(0, 7), stage,
    services.payloadHasher);
  // All finance writers hold this save lock. Check indexed economic identities once per batch,
  // including settled rows, before emitting any new revision, receipt, event or opening.
  const inputs = unmaterializedRecurringInputs(generated,
    await tx.finance.findRecurringObligationsByOrigins(context,generated),career.catalogVersion);
  const existingGroupKeys = new Set(await tx.finance.readAiPayrollGroupKeys(context,
    stage === 'due' ? [competence] : []));
  const existingRevenueGroupKeys = new Set(await tx.finance.readAiRevenueGroupKeys(context,
    stage === 'schedule' ? [competence] : []));
  const dueDate=generated[0]?.dueDate ?? maturesOn;
  if (generated.some(row=>row.dueDate!==dueDate))
    throw new Error('FINANCE_RECURRING_MIXED_DUE_DATES');
  const control=await tx.query<{club_id:string}>(
    `SELECT club_id FROM save_controlled_club_history
      WHERE account_id=$1 AND save_id=$2 AND effective_game_date<=$3::date
      ORDER BY effective_game_date DESC,epoch DESC LIMIT 1`,
    [context.accountId,context.saveId,dueDate]);
  const controlledAtDue=control.rows[0]?.club_id ?? career.initialClubId ?? career.selectedClubId;
  const revenueGrouped = groupAiRevenueInputs(inputs,controlledAtDue,competence,services.payloadHasher,
    generated,existingRevenueGroupKeys);
  const grouped = groupAiPayrollInputs(revenueGrouped.inputs,controlledAtDue,competence,services.payloadHasher,
    generated,existingGroupKeys);
  const writeInputs = grouped.inputs;
  const completed = clubs.rows.length < 16;
  // A completed cursor carries no resume information. Keeping it null also means a
  // recovery copy need not invent an external reference for an exhausted batch.
  const cursor = completed ? null : clubs.rows.at(-1)?.id ?? prior?.cursor_club_id ?? null;
  const key = `finance-recurring:${stage}:${competence}:${services.payloadHasher.hash({ cursor: cursor ?? "end" }).slice(0, 16)}`;
  // A cursor-only batch is operational progress, not a change to the career's
  // financial aggregate. Persist it atomically without advancing the save
  // revision so empty catalog ranges do not create false conflicts in other
  // career screens.
  if (writeInputs.length === 0) {
    await persistRecurringProgress(tx, context, stage, competence, cursor, completed);
    return { claimed: true, obligations: 0 };
  }
  await executeIdempotentCommand(tx, context, {
    idempotencyKey: key, commandType: "finance.recurring-batch", schemaVersion: 1,
    expectedRevision: career.revision, payload: { stage, competence, cursor, count: writeInputs.length }
  }, async ({ transaction, commandId }) => {
    const revision = await transaction.saves.advanceRevision(context, career.revision);
    await transaction.events.append(context, {
      eventType: "finance.recurring-batch-recorded", schemaVersion: 1, correlationId: commandId,
      causationId: commandId, aggregateRevision: revision, eventIndex: 0,
      effectiveGameDate: career.worldDate, payload: { stage, competence, cursor, count: writeInputs.length, completed }
    });
    const openingClubIds = [...new Set(writeInputs.map(input => input.clubId))];
    for (const clubId of openingClubIds) {
      await transaction.finance.ensureOpening(context, career, clubId);
    }
    if (writeInputs.length) await insertBatch(transaction, context, career, commandId, revision,
      writeInputs, grouped.groups, revenueGrouped.groups, services);
    await persistRecurringProgress(transaction, context, stage, competence, cursor, completed);
    return { revision: revision.toString(), count: writeInputs.length } as JsonValue;
  }, services.ids, services.payloadHasher);
  return { claimed: true, obligations: writeInputs.length };
}

async function persistRecurringProgress(tx: QueryRows, context: SaveContext,
  stage: "schedule" | "due", competence: string, cursor: string | null, completed: boolean): Promise<void> {
  const progressTable = stage === "schedule" ? "save_finance_recurring_schedule_progress" : "save_finance_recurring_progress";
  await tx.query(
    `INSERT INTO ${progressTable}(account_id,save_id,competence,cursor_club_id,completed)
     VALUES ($1,$2,$3,$4,$5) ON CONFLICT (account_id,save_id) DO UPDATE
     SET competence=EXCLUDED.competence,cursor_club_id=EXCLUDED.cursor_club_id,
         completed=EXCLUDED.completed,updated_at=clock_timestamp()`,
    [context.accountId, context.saveId, competence, cursor, completed]);
}

async function insertBatch(tx: RecurringTransaction, context: SaveContext, career: FinanceCareer,
  commandId: string, revision: bigint, inputs: CreateFinanceObligationInput[],
  aiGroups: AiPayrollGroup[], revenueGroups: AiRevenueGroup[], services: Services): Promise<void> {
  const rows = inputs.map((input, index) => ({ ...input, obligationId: services.ids.next(),
    eventId: services.ids.next(), eventIndex: index + 1,
    beneficiarySortKey: financeBeneficiarySortKey(input.beneficiaryName),
    originFingerprint: services.payloadHasher.hash(input as unknown as JsonValue) }));
  const data = JSON.stringify(rows);
  await tx.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,
      event_index,event_type,schema_version,effective_game_date,payload)
    SELECT r."eventId"::uuid,$1,$2,$3,$3,$4,r."eventIndex",'finance.obligation-recorded',1,$5,
      jsonb_build_object('obligationId',r."obligationId",'direction',r.direction,'clubId',r."clubId",
       'counterpartyType',r."counterpartyType",'counterpartyId',r."counterpartyId",
       'beneficiaryId',r."beneficiaryId",'beneficiaryName',r."beneficiaryName",'category',r.category,
       'sourceType',r."sourceType",'sourceId',r."sourceId",'installmentNumber',r."installmentNumber",
       'amountCents',r."amountCents",'currency','BRL','dueDate',r."dueDate")
    FROM jsonb_to_recordset($6::jsonb) AS r("eventId" text,"obligationId" text,"eventIndex" integer,
      direction text,"clubId" text,"counterpartyType" text,"counterpartyId" text,
      "beneficiaryId" text,"beneficiaryName" text,category text,"sourceType" text,"sourceId" text,
      "installmentNumber" integer,"amountCents" text,"dueDate" text)`,
  [context.accountId, context.saveId, commandId, revision.toString(), career.worldDate, data]);
  await tx.query(`INSERT INTO event_outbox(event_id,account_id,save_id)
    SELECT r."eventId"::uuid,$1,$2 FROM jsonb_to_recordset($3::jsonb) AS r("eventId" text)`,
    [context.accountId, context.saveId, data]);
  const obligationBySource = new Map(rows.map(row => [row.sourceId,row.obligationId]));
  const groupRows = aiGroups.map(group => ({ groupObligationId: obligationBySource.get(group.input.sourceId),
    clubId: group.input.clubId, category: group.input.category, competence: group.competence,
    dueDate: group.input.dueDate, memberCount: group.members.length, amountCents: group.input.amountCents,
    detailsMode: 'aggregate' }));
  if (groupRows.some(row => !row.groupObligationId)) throw new Error('FINANCE_AI_PAYROLL_GROUP_ID_MISSING');
  if (groupRows.length) await tx.query(
    `INSERT INTO save_finance_ai_payroll_groups(account_id,save_id,group_obligation_id,
       source_sha256,club_id,category,competence,due_date,expected_count,expected_amount_cents,details_mode)
     SELECT $1,$2,r."groupObligationId"::uuid,$3,r."clubId",r.category,
       r.competence::date,r."dueDate"::date,r."memberCount",r."amountCents"::bigint,r."detailsMode"
     FROM jsonb_to_recordset($4::jsonb) AS r("groupObligationId" text,"clubId" text,
       category text,competence text,"dueDate" text,"memberCount" integer,"amountCents" text,"detailsMode" text)`,
    [context.accountId,context.saveId,career.catalogVersion,JSON.stringify(groupRows)]);
  const detailRows: Array<Record<string, unknown>> = [];
  if (detailRows.length) await tx.query(
    `INSERT INTO save_finance_ai_payroll_details(account_id,save_id,group_obligation_id,
       source_type,source_id,installment_number,club_id,category,due_date,
       beneficiary_id,beneficiary_name,amount_cents,origin_fingerprint)
     SELECT $1,$2,r."groupObligationId"::uuid,r."sourceType",r."sourceId",
       r."installmentNumber",r."clubId",r.category,r."dueDate"::date,
       r."beneficiaryId",r."beneficiaryName",r."amountCents"::bigint,r."originFingerprint"
     FROM jsonb_to_recordset($3::jsonb) AS r("groupObligationId" text,"sourceType" text,
       "sourceId" text,"installmentNumber" integer,"clubId" text,category text,
       "dueDate" text,"beneficiaryId" text,"beneficiaryName" text,
       "amountCents" text,"originFingerprint" text)`,
    [context.accountId,context.saveId,JSON.stringify(detailRows)]);
  const revenueGroupRows = revenueGroups.map(group => ({ groupObligationId: obligationBySource.get(group.input.sourceId),
    clubId: group.input.clubId, competence: group.competence,
    dueDate: group.input.dueDate, memberCount: group.members.length, amountCents: group.input.amountCents }));
  if (revenueGroupRows.some(row => !row.groupObligationId)) throw new Error('FINANCE_AI_REVENUE_GROUP_ID_MISSING');
  if (revenueGroupRows.length) await tx.query(
    `INSERT INTO save_finance_ai_revenue_groups(account_id,save_id,group_obligation_id,
       source_sha256,club_id,competence,due_date,expected_count,expected_amount_cents,details_mode)
     SELECT $1,$2,r."groupObligationId"::uuid,$3,r."clubId",
       r.competence::date,r."dueDate"::date,r."memberCount",r."amountCents"::bigint,'aggregate'
     FROM jsonb_to_recordset($4::jsonb) AS r("groupObligationId" text,"clubId" text,
       competence text,"dueDate" text,"memberCount" integer,"amountCents" text)`,
    [context.accountId,context.saveId,career.catalogVersion,JSON.stringify(revenueGroupRows)]);
  const revenueDetails: Array<Record<string, unknown>> = [];
  if (revenueDetails.length) await tx.query(
    `INSERT INTO save_finance_ai_revenue_details(account_id,save_id,group_obligation_id,
       source_type,source_id,installment_number,club_id,category,due_date,
       counterparty_name,amount_cents,origin_fingerprint)
     SELECT $1,$2,r."groupObligationId"::uuid,r."sourceType",r."sourceId",
       r."installmentNumber",r."clubId",r.category,r."dueDate"::date,
       r."counterpartyName",r."amountCents"::bigint,r."originFingerprint"
     FROM jsonb_to_recordset($3::jsonb) AS r("groupObligationId" text,"sourceType" text,
       "sourceId" text,"installmentNumber" integer,"clubId" text,category text,
       "dueDate" text,"counterpartyName" text,"amountCents" text,"originFingerprint" text)`,
    [context.accountId,context.saveId,JSON.stringify(revenueDetails)]);
  await tx.query(`INSERT INTO save_finance_obligations(obligation_id,account_id,save_id,source_sha256,
      club_id,direction,counterparty_type,counterparty_id,counterparty_name,beneficiary_id,beneficiary_name,
      beneficiary_sort_key,category,source_type,source_id,installment_number,amount_cents,due_date,
      origin_fingerprint,created_game_date,created_by_type,created_by_id,created_event_id)
    SELECT r."obligationId"::uuid,$1,$2,$3,r."clubId",r.direction,r."counterpartyType",r."counterpartyId",
      r."counterpartyName",r."beneficiaryId",r."beneficiaryName",r."beneficiarySortKey",r.category,
      r."sourceType",r."sourceId",r."installmentNumber",r."amountCents"::bigint,r."dueDate"::date,
      r."originFingerprint",$4,'system','worker:finance-recurring',r."eventId"::uuid
    FROM jsonb_to_recordset($5::jsonb) AS r("obligationId" text,"eventId" text,"clubId" text,
      direction text,"counterpartyType" text,"counterpartyId" text,"counterpartyName" text,
      "beneficiaryId" text,"beneficiaryName" text,"beneficiarySortKey" text,category text,
      "sourceType" text,"sourceId" text,"installmentNumber" integer,"amountCents" text,
      "dueDate" text,"originFingerprint" text)`,
    [context.accountId, context.saveId, career.catalogVersion, career.worldDate, data]);
}

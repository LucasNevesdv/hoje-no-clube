import type { UnitOfWork, IdGenerator, PayloadHasher } from "../../save-context/application/ports.js";
import { executeIdempotentCommand } from "../../save-context/application/use-cases/execute-idempotent-command.js";
import type { SaveContext, JsonValue } from "../../save-context/domain/model.js";
import { assignChosenClubContracts, drawOtherClubContractYears } from "../../world-initialization/domain/initial-contracts.js";
import { resolveContractDates, resolveCareerOrigin } from "../../tactics/domain/contract-dates.js";
import type { FinanceTransaction } from "./transaction.js";
import type { FinanceCareer } from "./ports.js";
import { financeBeneficiarySortKey, normalizeFinanceObligationInput, type CreateFinanceObligationInput } from "../domain/obligations.js";
import { addCalendarMonths, catalogMoneyCents, initialRevenueForCompetence, monthBounds,
  salaryForCompetence, type EffectiveSalaryTerm } from "../domain/recurring-contracts.js";

interface QueryRows {
  query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
type RecurringTransaction = FinanceTransaction & QueryRows;
interface Services { ids: IdGenerator; payloadHasher: PayloadHasher }
interface PlayerRow {
  [key: string]: unknown;
  occurrence_id: string; club_id: string; name: string; contract_data: unknown;
  years_remaining: number | null; monthly_salary_cents: string | null; assignment_kind: string | null;
  initial_salary: string | null; override_state: string | null;
}
interface ClubRow { [key: string]: unknown; id: string; name: string; financial_data: Record<string, unknown> }
interface ProgressRow { [key: string]: unknown; competence: string; cursor_club_id: string | null; completed: boolean }

/** One transaction processes at most 16 clubs and advances a durable cursor. */
export function createFinanceRecurringWorker(unitOfWork: UnitOfWork<RecurringTransaction>, services: Services) {
  const failedUntil = new Map<string, number>();
  return {
    async isReadyForDue(saveId: string): Promise<boolean> {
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
               SELECT CASE WHEN s.world_date >= (date_trunc('month',s.world_date)+interval '1 month - 1 day')::date
                 THEN date_trunc('month',s.world_date)::date
                 ELSE (date_trunc('month',s.world_date)-interval '1 month')::date END AS month_start
             ) due_month
            WHERE s.id=$1 AND s.lifecycle_state='ready'`, [saveId]);
        return result.rows[0]?.ready ?? false;
      }, { readOnly: true });
    },
    async runStep(options: { saveId?: string } = {}): Promise<{
      claimed: boolean; saveId?: string; obligations?: number; blocked?: Array<{ saveId: string; reason: string }>;
    }> {
      const blocked: Array<{ saveId: string; reason: string }> = [];
      let cursorDate: string | null = null;
      let cursorId: string | null = null;
      while (true) {
        const candidates = await unitOfWork.execute(async (tx) => {
          const result = await tx.query<{ account_id: string; id: string; world_date: string }>(
          `SELECT s.account_id,s.id,s.world_date::text AS world_date FROM saves s
             LEFT JOIN save_finance_recurring_schedule_progress schedule
               ON schedule.account_id=s.account_id AND schedule.save_id=s.id
             LEFT JOIN save_finance_recurring_progress due
               ON due.account_id=s.account_id AND due.save_id=s.id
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
            WHERE s.lifecycle_state='ready' AND s.world_date IS NOT NULL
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
          const context: SaveContext = { accountId: candidate.account_id, saveId: candidate.id };
          try {
            const result = await unitOfWork.execute(async (tx) => processOne(tx, context, services));
            failedUntil.delete(candidate.id);
            if (result.claimed) return { ...result, saveId: candidate.id, blocked };
          } catch (error) {
            failedUntil.set(candidate.id, Date.now() + 30_000);
            blocked.push({ saveId: candidate.id, reason: error instanceof Error ? error.message : "UNKNOWN_ERROR" });
          }
        }
        if (candidates.length < 20) break;
      }
      return { claimed: false, blocked };
    }
  };
}

async function processOne(tx: RecurringTransaction, context: SaveContext, services: Services): Promise<{ claimed: boolean; obligations?: number }> {
  // This lock serializes two workers and all commands changing the save revision.
  await tx.saves.lockAndFind(context);
  const career = await tx.finance.getCareer(context, true);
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
  const initialCompetence = `${origin.date.slice(0, 7)}-01`;
  const next = (prior: ProgressRow | undefined) => prior?.completed
    ? addCalendarMonths(prior.competence, 1) : prior?.competence ?? initialCompetence;
  const nextSchedule = next(scheduleProgress.rows[0]);
  const nextDue = next(dueProgress.rows[0]);
  const stage: "schedule" | "due" = nextSchedule <= nextDue ? "schedule" : "due";
  const prior = stage === "schedule" ? scheduleProgress.rows[0] : dueProgress.rows[0];
  const competence = stage === "schedule" ? nextSchedule : nextDue;
  const bounds = monthBounds(competence.slice(0, 7));
  if ((stage === "schedule" ? bounds.start : bounds.dueDate) > career.worldDate) return { claimed: false };
  const clubs = await tx.query<ClubRow>(
    `SELECT id,name,financial_data FROM catalog_clubs WHERE source_sha256=$1 AND ($2::text IS NULL OR id COLLATE "C">$2 COLLATE "C")
      ORDER BY id COLLATE "C" LIMIT 16`, [career.catalogVersion, prior?.completed ? null : prior?.cursor_club_id ?? null]);
  const inputs = clubs.rows.length ? await recurringInputs(tx, context, career, origin, clubs.rows, competence.slice(0, 7), stage,
    services.payloadHasher) : [];
  const cursor = clubs.rows.at(-1)?.id ?? prior?.cursor_club_id ?? null;
  const completed = clubs.rows.length < 16;
  const key = `finance-recurring:${stage}:${competence}:${services.payloadHasher.hash({ cursor: cursor ?? "end" }).slice(0, 16)}`;
  await executeIdempotentCommand(tx, context, {
    idempotencyKey: key, commandType: "finance.recurring-batch", schemaVersion: 1,
    expectedRevision: career.revision, payload: { stage, competence, cursor, count: inputs.length }
  }, async ({ transaction, commandId }) => {
    const revision = await transaction.saves.advanceRevision(context, career.revision);
    await transaction.events.append(context, {
      eventType: "finance.recurring-batch-recorded", schemaVersion: 1, correlationId: commandId,
      causationId: commandId, aggregateRevision: revision, eventIndex: 0,
      effectiveGameDate: career.worldDate, payload: { stage, competence, cursor, count: inputs.length, completed }
    });
    for (const clubId of [...new Set(inputs.map(input => input.clubId))]) {
      await transaction.finance.ensureOpening(context, career, clubId);
    }
    if (inputs.length) await insertBatch(transaction, context, career, commandId, revision, inputs, services);
    const progressTable = stage === "schedule" ? "save_finance_recurring_schedule_progress" : "save_finance_recurring_progress";
    await transaction.query(
      `INSERT INTO ${progressTable}(account_id,save_id,competence,cursor_club_id,completed)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (account_id,save_id) DO UPDATE
       SET competence=EXCLUDED.competence,cursor_club_id=EXCLUDED.cursor_club_id,
           completed=EXCLUDED.completed,updated_at=clock_timestamp()`,
      [context.accountId, context.saveId, competence, cursor, completed]);
    return { revision: revision.toString(), count: inputs.length } as JsonValue;
  }, services.ids, services.payloadHasher);
  return { claimed: true, obligations: inputs.length };
}

async function recurringInputs(tx: RecurringTransaction, context: SaveContext, career: FinanceCareer,
  origin: NonNullable<ReturnType<typeof resolveCareerOrigin>>, clubs: ClubRow[], competence: string,
  stage: "schedule" | "due", hasher: PayloadHasher): Promise<CreateFinanceObligationInput[]> {
  const inputs: CreateFinanceObligationInput[] = [];
  if (stage === "schedule") {
    for (const club of clubs) addCatalogRevenue(inputs, club, origin.date, competence, hasher);
    return inputs.map(normalizeFinanceObligationInput);
  }
  const clubIds = clubs.map(club => club.id);
  const players = career.worldModel === 1
    ? await tx.query<PlayerRow>(
      `SELECT c.occurrence_id,c.club_id,p.name,p.contract_data,c.years_remaining,
              c.monthly_salary_cents::text,c.assignment_kind,NULL::text AS initial_salary,NULL::text AS override_state
         FROM save_world_player_contracts c JOIN catalog_players p
           ON p.source_sha256=$3 AND p.id=c.occurrence_id
        WHERE c.account_id=$1 AND c.save_id=$2 AND c.club_id=ANY($4::text[])
        ORDER BY c.occurrence_id`, [context.accountId, context.saveId, career.catalogVersion, clubIds])
    : await tx.query<PlayerRow>(
      `SELECT b.occurrence_id,b.original_club_id AS club_id,p.name,p.contract_data,
              NULL::smallint AS years_remaining,NULL::text AS monthly_salary_cents,NULL::text AS assignment_kind,
              p.financial_data->>'salario_mensal' AS initial_salary,o.state AS override_state
         FROM catalog_world_player_base b JOIN catalog_players p
           ON p.source_sha256=b.source_sha256 AND p.id=b.occurrence_id
         LEFT JOIN save_world_player_contract_overrides o
           ON o.account_id=$1 AND o.save_id=$2 AND o.occurrence_id=b.occurrence_id
        WHERE b.source_sha256=$3 AND b.projection_version=$4 AND b.original_club_id=ANY($5::text[])
        ORDER BY b.occurrence_id`, [context.accountId, context.saveId, career.catalogVersion, career.worldBaseVersion, clubIds]);
  const seedResult = await tx.query<{ seed: string }>(
    `SELECT encode(random_seed,'hex') AS seed FROM save_worlds WHERE account_id=$1 AND save_id=$2`,
    [context.accountId, context.saveId]);
  const seed = seedResult.rows[0]?.seed;
  if (!seed) throw new Error("FINANCE_RECURRING_WORLD_SEED_MISSING");
  const chosen = new Map(assignChosenClubContracts(seed, career.selectedClubId,
    players.rows.filter(player => player.club_id === career.selectedClubId).map(player => player.occurrence_id))
    .map(assignment => [assignment.occurrenceId, assignment]));
  const termRows = await tx.query<{ term_id: string; kind: "player" | "staff"; subject_id: string;
    subject_name: string; club_id: string; starts_on: string; ends_on: string; monthly_salary_cents: string }>(
    `SELECT term_id,kind,subject_id,subject_name,club_id,starts_on::text,ends_on::text,monthly_salary_cents::text
       FROM save_finance_salary_terms WHERE account_id=$1 AND save_id=$2
         AND club_id=ANY($3::text[]) AND starts_on<$4::date AND ends_on>$5::date`,
    [context.accountId, context.saveId, clubIds, monthBounds(competence).end, monthBounds(competence).start]);
  const affectedIds = players.rows.map(player => player.occurrence_id);
  const cuts = await tx.query<{ subject_id: string; effective_on: string; has_term: boolean; has_cut: boolean }>(
    `SELECT subject_id,min(effective_on)::text AS effective_on,
       bool_or(source_kind='term') AS has_term,bool_or(source_kind='cut') AS has_cut FROM (
       SELECT subject_id,starts_on AS effective_on,'term'::text AS source_kind FROM save_finance_salary_terms
        WHERE account_id=$1 AND save_id=$2 AND kind='player' AND subject_id=ANY($3::text[])
       UNION ALL SELECT subject_id,effective_on,'cut'::text AS source_kind FROM save_finance_salary_cuts
        WHERE account_id=$1 AND save_id=$2 AND kind='player' AND subject_id=ANY($3::text[])
      ) x GROUP BY subject_id`, [context.accountId, context.saveId, affectedIds]);
  const firstCut = new Map(cuts.rows.map(row => [row.subject_id, row]));
  for (const player of players.rows) {
    const transition = firstCut.get(player.occurrence_id);
    if (player.override_state === "active" && !transition?.has_term ||
        player.override_state === "released" && !transition?.has_cut) {
      throw new Error("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
    }
    const years = player.years_remaining ?? (player.club_id === career.selectedClubId
      ? chosen.get(player.occurrence_id)?.yearsRemaining
      : drawOtherClubContractYears(seed, player.club_id, player.occurrence_id));
    if (!years) throw new Error("FINANCE_RECURRING_INITIAL_CONTRACT_MISSING");
    const dates = resolveContractDates(player.contract_data, { yearsRemaining: years,
      assignmentKind: player.assignment_kind ?? "other-club-draw" }, origin);
    if (!dates.startsOn || !dates.endsOn) throw new Error("FINANCE_RECURRING_CONTRACT_DATES_MISSING");
    const cut = transition?.effective_on;
    const end = cut && cut < dates.endsOn ? cut : dates.endsOn;
    const start = dates.startsOn < origin.date ? origin.date : dates.startsOn;
    if (end <= start) continue;
    const salary = player.monthly_salary_cents ?? catalogMoneyCents(player.initial_salary);
    addSalary(inputs, { termId: `initial:${player.occurrence_id}`, kind: "player", subjectId: player.occurrence_id,
      subjectName: player.name, clubId: player.club_id, startsOn: start, endsOn: end,
      monthlySalaryCents: salary }, competence, hasher);
  }
  for (const row of termRows.rows) {
    addSalary(inputs, { termId: row.term_id, kind: row.kind, subjectId: row.subject_id,
      subjectName: row.subject_name, clubId: row.club_id, startsOn: row.starts_on,
      endsOn: row.ends_on, monthlySalaryCents: row.monthly_salary_cents }, competence, hasher);
  }
  return inputs.map(normalizeFinanceObligationInput);
}

function addSalary(inputs: CreateFinanceObligationInput[], term: EffectiveSalaryTerm, competence: string,
  hasher: PayloadHasher): void {
  const installment = salaryForCompetence(term, competence);
  if (!installment) return;
  inputs.push({ direction: "payable", clubId: term.clubId, counterpartyType: "person", counterpartyId: null,
    counterpartyName: term.subjectName, beneficiaryId: term.subjectId, beneficiaryName: term.subjectName,
    category: term.kind === "player" ? "salario_jogadores" : "salario_funcionarios",
    sourceType: `salary.${term.kind}`, sourceId: stableOrigin(hasher, term.termId, term.clubId, competence),
    installmentNumber: 1, amountCents: installment.amountCents, dueDate: installment.dueDate, currency: "BRL" });
}

function addCatalogRevenue(inputs: CreateFinanceObligationInput[], club: ClubRow, origin: string, competence: string,
  hasher: PayloadHasher): void {
  const tv = club.financial_data.televisao as Record<string, unknown> | undefined;
  if (tv) {
    const installment = initialRevenueForCompetence({ startsOn: origin, durationMonths: 12,
      payment: paymentKind(tv.pagamento), annualCents: catalogMoneyCents(tv.valor_anual),
      monthlyCents: tv.valor_mensal === undefined ? undefined : catalogMoneyCents(tv.valor_mensal) }, competence);
    if (installment) inputs.push({ direction: "receivable", clubId: club.id, counterpartyType: "organization",
      counterpartyId: null, counterpartyName: "Direitos de transmissão", beneficiaryId: club.id,
      beneficiaryName: club.name, category: "direitos_tv", sourceType: "tv.initial-catalog",
      sourceId: stableOrigin(hasher, "tv", club.id, String(Math.floor((installment.installmentNumber - 1) / 12))),
      installmentNumber: installment.installmentNumber % 12 || 12,
      amountCents: installment.amountCents, dueDate: installment.dueDate, currency: "BRL" });
  }
  const sponsorships = club.financial_data.patrocinios_iniciais;
  if (!Array.isArray(sponsorships)) return;
  for (const sponsor of sponsorships as Array<Record<string, unknown>>) {
    if (sponsor.categoria !== "master" && sponsor.categoria !== "comum") continue;
    const duration = Number(sponsor.duracao_anos);
    if (!Number.isInteger(duration) || duration < 1 || duration > 100) throw new Error("FINANCE_SPONSOR_DURATION_INVALID");
    const installment = initialRevenueForCompetence({ startsOn: origin, durationMonths: duration * 12,
      payment: paymentKind(sponsor.pagamento), annualCents: catalogMoneyCents(sponsor.valor_anual),
      monthlyCents: sponsor.valor_mensal === undefined ? undefined : catalogMoneyCents(sponsor.valor_mensal) }, competence);
    if (!installment) continue;
    inputs.push({ direction: "receivable", clubId: club.id, counterpartyType: "organization", counterpartyId: null,
      counterpartyName: String(sponsor.empresa), beneficiaryId: club.id, beneficiaryName: club.name,
      category: "patrocinio", sourceType: "sponsor.initial-catalog",
      sourceId: stableOrigin(hasher, `sponsor:${sponsor.categoria}:${sponsor.empresa}`, club.id, origin),
      installmentNumber: installment.installmentNumber, amountCents: installment.amountCents,
      dueDate: installment.dueDate, currency: "BRL" });
  }
}

function paymentKind(value: unknown): "mensal" | "anual" {
  if (value !== "mensal" && value !== "anual") throw new Error("FINANCE_CONTRACT_PAYMENT_INVALID");
  return value;
}
function stableOrigin(hasher: PayloadHasher, ...parts: string[]): string { return hasher.hash(parts); }

async function insertBatch(tx: RecurringTransaction, context: SaveContext, career: FinanceCareer,
  commandId: string, revision: bigint, inputs: CreateFinanceObligationInput[], services: Services): Promise<void> {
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

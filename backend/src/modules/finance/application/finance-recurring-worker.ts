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
  occurrence_id: string; club_id: string | null; current_club_id: string | null; name: string; contract_data: unknown;
  club_override_present: boolean;
  years_remaining: number | null; monthly_salary_cents: string | null; assignment_kind: string | null;
  initial_salary: string | null; override_state: string | null; contract_override_club_id: string | null;
}
interface ClubRow { [key: string]: unknown; id: string; name: string; financial_data: Record<string, unknown> }
interface ProgressRow { [key: string]: unknown; competence: string; cursor_club_id: string | null; completed: boolean }
interface SalaryTermRow {
  [key: string]: unknown;
  term_id: string; kind: "player" | "staff"; subject_id: string; subject_name: string;
  club_id: string; starts_on: string; ends_on: string; monthly_salary_cents: string; cut_dates: string[];
}
interface PlayerSalaryTermStateRow extends SalaryTermRow {
  catalog_occurrence_id: string | null; base_occurrence_id: string | null; snapshot_occurrence_id: string | null;
  original_club_id: string | null; current_club_id: string | null;
  override_state: "active" | "released" | null; override_club_id: string | null;
  snapshot_contract_club_id: string | null; cut_dates: string[];
}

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
  const completed = clubs.rows.length < 16;
  // A completed cursor carries no resume information. Keeping it null also means a
  // recovery copy need not invent an external reference for an exhausted batch.
  const cursor = completed ? null : clubs.rows.at(-1)?.id ?? prior?.cursor_club_id ?? null;
  const key = `finance-recurring:${stage}:${competence}:${services.payloadHasher.hash({ cursor: cursor ?? "end" }).slice(0, 16)}`;
  // A cursor-only batch is operational progress, not a change to the career's
  // financial aggregate. Persist it atomically without advancing the save
  // revision so empty catalog ranges do not create false conflicts in other
  // career screens.
  if (inputs.length === 0) {
    await persistRecurringProgress(tx, context, stage, competence, cursor, completed);
    return { claimed: true, obligations: 0 };
  }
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
    const openingClubIds = [...new Set(inputs.map(input => input.clubId))];
    for (const clubId of openingClubIds) {
      await transaction.finance.ensureOpening(context, career, clubId);
    }
    if (inputs.length) await insertBatch(transaction, context, career, commandId, revision, inputs, services);
    await persistRecurringProgress(transaction, context, stage, competence, cursor, completed);
    return { revision: revision.toString(), count: inputs.length } as JsonValue;
  }, services.ids, services.payloadHasher);
  return { claimed: true, obligations: inputs.length };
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
      `SELECT c.occurrence_id,c.club_id,c.club_id AS current_club_id,p.name,p.contract_data,c.years_remaining,
              false AS club_override_present,c.monthly_salary_cents::text,c.assignment_kind,NULL::text AS initial_salary,NULL::text AS override_state,
              NULL::text AS contract_override_club_id
         FROM save_world_player_contracts c JOIN catalog_players p
           ON p.source_sha256=$3 AND p.id=c.occurrence_id
        WHERE c.account_id=$1 AND c.save_id=$2 AND c.club_id=ANY($4::text[])
        ORDER BY c.occurrence_id`, [context.accountId, context.saveId, career.catalogVersion, clubIds])
    : await tx.query<PlayerRow>(
      `SELECT b.occurrence_id,b.original_club_id AS club_id,
              CASE WHEN COALESCE(po.club_override_present,false) THEN po.club_id ELSE b.original_club_id END AS current_club_id,
              p.name,p.contract_data,NULL::smallint AS years_remaining,
              COALESCE(po.club_override_present,false) AS club_override_present,NULL::text AS monthly_salary_cents,
              NULL::text AS assignment_kind,p.financial_data->>'salario_mensal' AS initial_salary,
              co.state AS override_state,co.club_id AS contract_override_club_id
         FROM catalog_world_player_base b JOIN catalog_players p
           ON p.source_sha256=b.source_sha256 AND p.id=b.occurrence_id
         LEFT JOIN save_world_player_overrides po
           ON po.account_id=$1 AND po.save_id=$2 AND po.occurrence_id=b.occurrence_id
         LEFT JOIN save_world_player_contract_overrides co
           ON co.account_id=$1 AND co.save_id=$2 AND co.occurrence_id=b.occurrence_id
        WHERE b.source_sha256=$3 AND b.projection_version=$4
          AND (b.original_club_id=ANY($5::text[]) OR
            CASE WHEN COALESCE(po.club_override_present,false) THEN po.club_id ELSE b.original_club_id END=ANY($5::text[]))
        ORDER BY b.occurrence_id`, [context.accountId, context.saveId, career.catalogVersion, career.worldBaseVersion, clubIds]);
  const seedResult = await tx.query<{ seed: string }>(
    `SELECT encode(random_seed,'hex') AS seed FROM save_worlds WHERE account_id=$1 AND save_id=$2`,
    [context.accountId, context.saveId]);
  const seed = seedResult.rows[0]?.seed;
  if (!seed) throw new Error("FINANCE_RECURRING_WORLD_SEED_MISSING");
  const selectedClubRoster = career.worldModel === 1 ? players.rows.filter(player => player.club_id === career.selectedClubId).map(player => player.occurrence_id)
    : (await tx.query<{ occurrence_id: string }>(
      `SELECT occurrence_id FROM catalog_world_player_base
        WHERE source_sha256=$1 AND projection_version=$2 AND original_club_id=$3 ORDER BY occurrence_id`,
      [career.catalogVersion, career.worldBaseVersion, career.selectedClubId])).rows.map(player => player.occurrence_id);
  const chosen = new Map(assignChosenClubContracts(seed, career.selectedClubId, selectedClubRoster)
    .map(assignment => [assignment.occurrenceId, assignment]));
  const termRows = await tx.query<SalaryTermRow>(
    `SELECT t.term_id,t.kind,t.subject_id,t.subject_name,t.club_id,t.starts_on::text,t.ends_on::text,t.monthly_salary_cents::text,
            COALESCE((SELECT array_agg(cut.effective_on::text ORDER BY cut.effective_on)
                        FROM save_finance_salary_cuts cut
                       WHERE cut.account_id=t.account_id AND cut.save_id=t.save_id AND cut.kind=t.kind
                         AND cut.subject_id=t.subject_id),ARRAY[]::text[]) AS cut_dates
       FROM save_finance_salary_terms t WHERE t.account_id=$1 AND t.save_id=$2
         AND t.club_id=ANY($3::text[]) AND t.starts_on<$4::date AND t.ends_on>$5::date`,
    [context.accountId, context.saveId, clubIds, monthBounds(competence).end, monthBounds(competence).start]);
  const effectiveTermRows = termRows.rows.map(truncateSalaryTermAtFirstCut);
  const playerTermSubjectIds = [...new Set(termRows.rows.filter(row => row.kind === "player").map(row => row.subject_id))];
  if (playerTermSubjectIds.length) {
    const termStates = career.worldModel === 1
      ? await tx.query<PlayerSalaryTermStateRow>(
        `SELECT t.term_id,t.kind,t.subject_id,t.subject_name,t.club_id,t.starts_on::text,t.ends_on::text,
                t.monthly_salary_cents::text,p.id AS catalog_occurrence_id,NULL::text AS base_occurrence_id,
                sp.occurrence_id AS snapshot_occurrence_id,p.club_id AS original_club_id,
                COALESCE(c.club_id,sp.club_id) AS current_club_id,NULL::text AS override_state,NULL::text AS override_club_id,
                c.club_id AS snapshot_contract_club_id,
                COALESCE((SELECT array_agg(cut.effective_on::text ORDER BY cut.effective_on)
                            FROM save_finance_salary_cuts cut
                           WHERE cut.account_id=t.account_id AND cut.save_id=t.save_id AND cut.kind='player'
                             AND cut.subject_id=t.subject_id),ARRAY[]::text[]) AS cut_dates
           FROM save_finance_salary_terms t
           LEFT JOIN catalog_players p ON p.source_sha256=$3 AND p.id=t.subject_id
           LEFT JOIN save_world_players sp ON sp.account_id=t.account_id AND sp.save_id=t.save_id AND sp.occurrence_id=t.subject_id
           LEFT JOIN save_world_player_contracts c ON c.account_id=t.account_id AND c.save_id=t.save_id AND c.occurrence_id=t.subject_id
          WHERE t.account_id=$1 AND t.save_id=$2 AND t.kind='player' AND t.subject_id=ANY($4::text[])
          ORDER BY t.subject_id,t.starts_on,t.term_id`,
        [context.accountId, context.saveId, career.catalogVersion, playerTermSubjectIds])
      : await tx.query<PlayerSalaryTermStateRow>(
        `SELECT t.term_id,t.kind,t.subject_id,t.subject_name,t.club_id,t.starts_on::text,t.ends_on::text,
                t.monthly_salary_cents::text,p.id AS catalog_occurrence_id,b.occurrence_id AS base_occurrence_id,
                NULL::text AS snapshot_occurrence_id,b.original_club_id,
                CASE WHEN COALESCE(po.club_override_present,false) THEN po.club_id ELSE b.original_club_id END AS current_club_id,
                co.state AS override_state,co.club_id AS override_club_id,NULL::text AS snapshot_contract_club_id,
                COALESCE((SELECT array_agg(cut.effective_on::text ORDER BY cut.effective_on)
                            FROM save_finance_salary_cuts cut
                           WHERE cut.account_id=t.account_id AND cut.save_id=t.save_id AND cut.kind='player'
                             AND cut.subject_id=t.subject_id),ARRAY[]::text[]) AS cut_dates
           FROM save_finance_salary_terms t
           LEFT JOIN catalog_players p ON p.source_sha256=$3 AND p.id=t.subject_id
           LEFT JOIN catalog_world_player_base b ON b.source_sha256=$3 AND b.projection_version=$4 AND b.occurrence_id=t.subject_id
           LEFT JOIN save_world_player_overrides po ON po.account_id=t.account_id AND po.save_id=t.save_id AND po.occurrence_id=t.subject_id
           LEFT JOIN save_world_player_contract_overrides co ON co.account_id=t.account_id AND co.save_id=t.save_id AND co.occurrence_id=t.subject_id
          WHERE t.account_id=$1 AND t.save_id=$2 AND t.kind='player' AND t.subject_id=ANY($5::text[])
          ORDER BY t.subject_id,t.starts_on,t.term_id`,
        [context.accountId, context.saveId, career.catalogVersion, career.worldBaseVersion, playerTermSubjectIds]);
    validatePlayerSalaryTermTrajectory(career.worldModel, termStates.rows.map(truncateSalaryTermAtFirstCut));
  }
  const affectedIds = players.rows.map(player => player.occurrence_id);
  const cuts = await tx.query<{ subject_id: string; effective_on: string; has_term: boolean; has_cut: boolean; term_club_ids: string[] }>(
    `SELECT subject_id,min(effective_on)::text AS effective_on,
       bool_or(source_kind='term') AS has_term,bool_or(source_kind='cut') AS has_cut,
       COALESCE(array_agg(DISTINCT club_id) FILTER (WHERE source_kind='term'),ARRAY[]::text[]) AS term_club_ids FROM (
       SELECT subject_id,starts_on AS effective_on,club_id,'term'::text AS source_kind FROM save_finance_salary_terms
        WHERE account_id=$1 AND save_id=$2 AND kind='player' AND subject_id=ANY($3::text[])
       UNION ALL SELECT subject_id,effective_on,NULL::text AS club_id,'cut'::text AS source_kind FROM save_finance_salary_cuts
        WHERE account_id=$1 AND save_id=$2 AND kind='player' AND subject_id=ANY($3::text[])
      ) x GROUP BY subject_id`, [context.accountId, context.saveId, affectedIds]);
  const firstCut = new Map(cuts.rows.map(row => [row.subject_id, row]));
  for (const player of players.rows) {
    const transition = firstCut.get(player.occurrence_id);
    const clubChanged = player.current_club_id !== player.club_id;
    if (clubChanged && (!player.club_override_present || player.override_state === null)) {
      throw new Error("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
    }
    if ((player.override_state === "active" &&
          (!transition?.has_term || !transition.term_club_ids.includes(player.current_club_id ?? "") ||
            player.contract_override_club_id !== player.current_club_id || player.current_club_id === null)) ||
        (player.override_state === "released" &&
          (!transition?.has_cut || player.current_club_id !== null || player.contract_override_club_id !== null))) {
      throw new Error("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
    }
    // A prepared-base contract override is a save-specific effective term. Its salary
    // is emitted only by save_finance_salary_terms; never reuse its salary as a base term.
    if (player.club_id === null || !clubIds.includes(player.club_id)) continue;
    // catalog_base_v2 has no mutable initial-term duration: derive it from the
    // original roster and immutable seed, even when a later contract override exists.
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
  for (const row of effectiveTermRows) {
    addSalary(inputs, { termId: row.term_id, kind: row.kind, subjectId: row.subject_id,
      subjectName: row.subject_name, clubId: row.club_id, startsOn: row.starts_on,
      endsOn: row.ends_on, monthlySalaryCents: row.monthly_salary_cents }, competence, hasher);
  }
  return inputs.map(normalizeFinanceObligationInput);
}

function truncateSalaryTermAtFirstCut<T extends SalaryTermRow>(term: T): T {
  const cut = term.cut_dates.find(effectiveOn => effectiveOn > term.starts_on && effectiveOn < term.ends_on);
  if (cut) term.ends_on = cut;
  return term;
}

function validatePlayerSalaryTermTrajectory(worldModel: 1 | 2, rows: PlayerSalaryTermStateRow[]): void {
  const bySubject = new Map<string, PlayerSalaryTermStateRow[]>();
  for (const row of rows) bySubject.set(row.subject_id, [...(bySubject.get(row.subject_id) ?? []), row]);
  for (const [subjectId, terms] of bySubject) {
    const state = terms[0]!;
    if (!state.catalog_occurrence_id ||
        (worldModel === 1 ? !state.snapshot_occurrence_id : !state.base_occurrence_id)) {
      throw new Error("FINANCE_RECURRING_PLAYER_TERM_OCCURRENCE_INVALID");
    }
    if (terms.some(term => term.original_club_id !== state.original_club_id || term.current_club_id !== state.current_club_id ||
      term.override_state !== state.override_state || term.override_club_id !== state.override_club_id ||
      term.snapshot_contract_club_id !== state.snapshot_contract_club_id)) {
      throw new Error("FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID");
    }
    const originalClubId = state.original_club_id;
    const currentClubId = state.current_club_id;
    const hasCurrentContract = worldModel === 1
      ? currentClubId !== null && state.snapshot_contract_club_id === currentClubId
      : state.override_state === "active"
        ? currentClubId !== null && state.override_club_id === currentClubId
        : state.override_state === "released"
          ? currentClubId === null
          : originalClubId !== null && currentClubId === originalClubId;
    if ((worldModel === 2 && state.override_state === "active" && !hasCurrentContract) ||
        (worldModel === 2 && state.override_state === "released" && currentClubId !== null) ||
        (worldModel === 2 && state.override_state === null && currentClubId !== originalClubId)) {
      throw new Error("FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID");
    }
    const ordered = [...terms].sort((left, right) => left.starts_on.localeCompare(right.starts_on) || left.term_id.localeCompare(right.term_id));
    const finalCutDate = currentClubId === null ? state.cut_dates.at(-1) ?? null : null;
    const earliestCurrentTerm = currentClubId === null ? null : ordered
      .filter(term => term.club_id === currentClubId)
      .map(term => term.starts_on)
      .sort()[0] ?? null;
    for (const term of ordered) {
      if (term.club_id === currentClubId && hasCurrentContract) continue;
      if (originalClubId !== null && term.club_id === originalClubId) {
        if (currentClubId === originalClubId && hasCurrentContract) continue;
        if (currentClubId !== null && earliestCurrentTerm !== null && term.ends_on <= earliestCurrentTerm) continue;
      }
      if (currentClubId !== null && hasCurrentContract && hasDatedPathToCurrentClub(term, ordered, currentClubId)) continue;
      if (currentClubId === null && finalCutDate !== null &&
          (worldModel === 1 || state.override_state === "released") &&
          hasDatedPathToRelease(term, ordered, finalCutDate)) continue;
      throw new Error(`FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID:${subjectId}`);
    }
  }
}

function hasDatedPathToCurrentClub(start: SalaryTermRow, terms: SalaryTermRow[], currentClubId: string): boolean {
  let current = start;
  const visited = new Set<string>([start.term_id]);
  while (true) {
    const next = terms
      .filter(term => !visited.has(term.term_id) && term.starts_on >= current.ends_on)
      .sort((left, right) => left.starts_on.localeCompare(right.starts_on) || left.term_id.localeCompare(right.term_id))[0];
    if (!next) return false;
    if (next.club_id === currentClubId) return true;
    visited.add(next.term_id);
    current = next;
  }
}

function hasDatedPathToRelease(start: SalaryTermRow, terms: SalaryTermRow[], finalCutDate: string): boolean {
  if (start.ends_on > finalCutDate) return false;
  const reachesCut = (term: SalaryTermRow, visited: Set<string>): boolean => {
    if (term.ends_on === finalCutDate) return true;
    if (term.ends_on > finalCutDate) return false;
    const successors = terms
      .filter(next => !visited.has(next.term_id) && next.starts_on >= term.ends_on && next.ends_on <= finalCutDate)
      .sort((left, right) => left.starts_on.localeCompare(right.starts_on) || left.term_id.localeCompare(right.term_id));
    for (const next of successors) {
      const nextVisited = new Set(visited);
      nextVisited.add(next.term_id);
      if (reachesCut(next, nextVisited)) return true;
    }
    return false;
  };
  return reachesCut(start, new Set([start.term_id]));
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

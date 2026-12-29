import type { SaveContext } from "../../../save-context/domain/model.js";
import type { FinanceCareer } from "../../application/ports.js";
import type { RecurringContracts } from "../../application/recurring-inputs.js";
import { assignChosenClubContracts, drawOtherClubContractYears } from "../../../world-initialization/domain/initial-contracts.js";
import { resolveContractDates, type resolveCareerOrigin } from "../../../tactics/domain/contract-dates.js";
import { catalogMoneyCents, FinancePlayerContractStateError, monthBounds, type EffectiveSalaryTerm } from "../../domain/recurring-contracts.js";
import { minimumInitialAiSalaryEnd } from './postgres-catalog-daily-payroll.js';
interface QueryRows {
  query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
interface PlayerRow {
  [key: string]: unknown;
  occurrence_id: string; club_id: string | null; current_club_id: string | null; name: string; contract_data: unknown;
  club_override_present: boolean;
  years_remaining: number | null; monthly_salary_cents: string | null; assignment_kind: string | null;
  initial_salary: string | null; override_state: string | null; contract_override_club_id: string | null;
  starts_on?: string | null; ends_on?: string | null;
}
export interface ClubRow { id: string; name: string; financial_data: Record<string, unknown> }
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

export async function loadRecurringContracts(tx: QueryRows, context: SaveContext, career: FinanceCareer,
  origin: NonNullable<ReturnType<typeof resolveCareerOrigin>>, clubs: ClubRow[], firstCompetence: string,
  lastCompetence: string, includeSalaryTerms = true,
  reportStage?: (name: string, elapsedMs: number) => void,
  dailyProjection?: { exceptionClubsOnly: boolean }): Promise<RecurringContracts> {
  if (!includeSalaryTerms) return { origin: origin.date, clubs, terms: [] };
  let stageStarted = performance.now();
  const mark = (name: string) => {
    reportStage?.(name, performance.now() - stageStarted);
    stageStarted = performance.now();
  };
  const terms: EffectiveSalaryTerm[] = [];
  const clubIds = clubs.map(club => club.id);
  const clubIdSet = new Set(clubIds);
  const initialClubId = career.initialClubId ?? career.selectedClubId;
  const narrowPlayerDates = dailyProjection && career.worldModel === 2;
  const playerDates = narrowPlayerDates
    ? `p.contract_data->>'startsOn' AS starts_on,p.contract_data->>'endsOn' AS ends_on`
    : 'p.contract_data';
  const windowEnd = monthBounds(lastCompetence).end;
  const minimumAiEnd = narrowPlayerDates ? minimumInitialAiSalaryEnd(origin) : null;
  const playerScope = dailyProjection?.exceptionClubsOnly ? `WITH selected AS (
      SELECT occurrence_id FROM catalog_world_player_base
        WHERE source_sha256=$3 AND projection_version=$4 AND original_club_id=ANY($5::text[])
      UNION SELECT occurrence_id FROM save_world_player_overrides
        WHERE account_id=$1 AND save_id=$2 AND club_override_present AND club_id=ANY($5::text[])
    )` : '';
  const scopedSelection = dailyProjection?.exceptionClubsOnly ? 'JOIN selected USING (occurrence_id)' : '';
  const wholeWorldFilter = dailyProjection?.exceptionClubsOnly ? '' :
    'AND (b.original_club_id=ANY($5::text[]) OR (po.club_override_present AND po.club_id=ANY($5::text[])))';
  const players = career.worldModel === 1
    ? await tx.query<PlayerRow>(
      `SELECT sp.occurrence_id,p.club_id,sp.club_id AS current_club_id,p.name,
              CASE WHEN sp.base_state ? 'contractData' THEN sp.base_state->'contractData' ELSE p.contract_data END AS contract_data,
              c.years_remaining,false AS club_override_present,c.monthly_salary_cents::text,c.assignment_kind,
              CASE WHEN sp.base_state ? 'financialData' THEN sp.base_state->'financialData'->>'salario_mensal'
                ELSE p.financial_data->>'salario_mensal' END AS initial_salary,
              NULL::text AS override_state,c.club_id AS contract_override_club_id
         FROM save_world_players sp JOIN catalog_players p
           ON p.source_sha256=$3 AND p.id=sp.occurrence_id
         LEFT JOIN save_world_player_contracts c ON c.account_id=sp.account_id AND c.save_id=sp.save_id
           AND c.occurrence_id=sp.occurrence_id
        WHERE sp.account_id=$1 AND sp.save_id=$2
          AND (p.club_id=ANY($4::text[]) OR sp.club_id=ANY($4::text[]))
        ORDER BY sp.occurrence_id`, [context.accountId, context.saveId, career.catalogVersion, clubIds])
    : await tx.query<PlayerRow>(
      `${playerScope} SELECT b.occurrence_id,b.original_club_id AS club_id,
              CASE WHEN COALESCE(po.club_override_present,false) THEN po.club_id ELSE b.original_club_id END AS current_club_id,
              p.name,${playerDates},NULL::smallint AS years_remaining,
              COALESCE(po.club_override_present,false) AS club_override_present,NULL::text AS monthly_salary_cents,
              NULL::text AS assignment_kind,p.financial_data->>'salario_mensal' AS initial_salary,
              co.state AS override_state,co.club_id AS contract_override_club_id
         FROM catalog_world_player_base b ${scopedSelection} JOIN catalog_players p
           ON p.source_sha256=b.source_sha256 AND p.id=b.occurrence_id
         LEFT JOIN save_world_player_overrides po
           ON po.account_id=$1 AND po.save_id=$2 AND po.occurrence_id=b.occurrence_id
         LEFT JOIN save_world_player_contract_overrides co
           ON co.account_id=$1 AND co.save_id=$2 AND co.occurrence_id=b.occurrence_id
        WHERE b.source_sha256=$3 AND b.projection_version=$4
          ${wholeWorldFilter}
        ORDER BY b.occurrence_id`, [context.accountId, context.saveId, career.catalogVersion, career.worldBaseVersion, clubIds]);
  mark('players');
  const seedResult = await tx.query<{ seed: string }>(
    `SELECT encode(random_seed,'hex') AS seed FROM save_worlds WHERE account_id=$1 AND save_id=$2`,
    [context.accountId, context.saveId]);
  const seed = seedResult.rows[0]?.seed;
  if (!seed) throw new Error("FINANCE_RECURRING_WORLD_SEED_MISSING");
  // The initial seeded split uses the complete original roster, even after transfers/releases.
  const selectedClubRoster = career.worldModel === 1
    ? (await tx.query<{ occurrence_id: string }>(
      `SELECT sp.occurrence_id FROM save_world_players sp JOIN catalog_players p ON p.source_sha256=$3 AND p.id=sp.occurrence_id
        WHERE sp.account_id=$1 AND sp.save_id=$2 AND p.club_id=$4 ORDER BY sp.occurrence_id`,
      [context.accountId,context.saveId,career.catalogVersion,initialClubId])).rows.map(player=>player.occurrence_id)
    : (await tx.query<{ occurrence_id: string }>(
      `SELECT occurrence_id FROM catalog_world_player_base
        WHERE source_sha256=$1 AND projection_version=$2 AND original_club_id=$3 ORDER BY occurrence_id`,
      [career.catalogVersion, career.worldBaseVersion, initialClubId])).rows.map(player => player.occurrence_id);
  const chosen = new Map(assignChosenClubContracts(seed, initialClubId, selectedClubRoster)
    .map(assignment => [assignment.occurrenceId, assignment]));
  mark('seedAndSelectedRoster');
  const termRows = await tx.query<SalaryTermRow>(
    `SELECT t.term_id,t.kind,t.subject_id,t.subject_name,t.club_id,t.starts_on::text,t.ends_on::text,t.monthly_salary_cents::text,
            COALESCE((SELECT array_agg(cut.effective_on::text ORDER BY cut.effective_on)
                        FROM save_finance_salary_cuts cut
                       WHERE cut.account_id=t.account_id AND cut.save_id=t.save_id AND cut.kind=t.kind
                         AND cut.subject_id=t.subject_id),ARRAY[]::text[]) AS cut_dates
       FROM save_finance_salary_terms t WHERE t.account_id=$1 AND t.save_id=$2
         AND t.club_id=ANY($3::text[]) AND t.starts_on<$4::date AND t.ends_on>$5::date`,
    [context.accountId, context.saveId, clubIds, windowEnd, monthBounds(firstCompetence).start]);
  mark('salaryTermRows');
  const effectiveTermRows = termRows.rows.map(truncateSalaryTermAtFirstCut);
  const playerTermSubjectIds = [...new Set(termRows.rows.filter(row => row.kind === "player").map(row => row.subject_id))];
  if (playerTermSubjectIds.length) {
    const termStates = career.worldModel === 1
      ? await tx.query<PlayerSalaryTermStateRow>(
        `SELECT t.term_id,t.kind,t.subject_id,t.subject_name,t.club_id,t.starts_on::text,t.ends_on::text,
                t.monthly_salary_cents::text,p.id AS catalog_occurrence_id,NULL::text AS base_occurrence_id,
                sp.occurrence_id AS snapshot_occurrence_id,p.club_id AS original_club_id,
                sp.club_id AS current_club_id,NULL::text AS override_state,NULL::text AS override_club_id,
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
    validatePlayerSalaryTermTrajectory(career.worldModel, career.worldDate, termStates.rows.map(truncateSalaryTermAtFirstCut));
  }
  mark('salaryTermStatesAndValidation');
  // The daily reader already visits all catalog clubs. Read the save-local changes
  // once, avoiding a round trip of the entire player-ID list just to find its cuts.
  const affectedIds = dailyProjection ? null : players.rows.map(player => player.occurrence_id);
  const dateParameter = dailyProjection ? '$3' : '$4';
  const termSubjectFilter = dailyProjection ? '' : 'AND t.subject_id=ANY($3::text[])';
  const cutSubjectFilter = dailyProjection ? '' : 'AND subject_id=ANY($3::text[])';
  const cuts = await tx.query<{ subject_id: string; effective_on: string; has_effective_cut: boolean; started_term_club_ids: string[] }>(
    // A future boundary can limit a projection. It cannot justify an override already effective today.
    `SELECT subject_id,min(effective_on)::text AS effective_on,
       bool_or(is_cut AND effective_on <= ${dateParameter}::date) AS has_effective_cut,
       COALESCE(array_agg(DISTINCT club_id) FILTER (WHERE started_term),ARRAY[]::text[]) AS started_term_club_ids
       FROM (
         SELECT t.subject_id,t.starts_on AS effective_on,t.club_id,false AS is_cut,
           (t.starts_on <= ${dateParameter}::date AND NOT EXISTS (
             SELECT 1 FROM save_finance_salary_cuts c
             WHERE c.account_id=t.account_id AND c.save_id=t.save_id AND c.kind=t.kind
               AND c.subject_id=t.subject_id AND c.effective_on > t.starts_on AND c.effective_on < t.ends_on
               AND c.effective_on <= ${dateParameter}::date
           )) AS started_term
         FROM save_finance_salary_terms t
         WHERE t.account_id=$1 AND t.save_id=$2 AND t.kind='player' ${termSubjectFilter}
         UNION ALL
         SELECT subject_id,effective_on,NULL::text,true,false FROM save_finance_salary_cuts
         WHERE account_id=$1 AND save_id=$2 AND kind='player' ${cutSubjectFilter}
       ) x GROUP BY subject_id`, dailyProjection ? [context.accountId, context.saveId, career.worldDate]
      : [context.accountId, context.saveId, affectedIds, career.worldDate]);
  mark('contractCuts');
  const firstCut = new Map(cuts.rows.map(row => [row.subject_id, row]));
  const initialYearEndCache = new Map<number,string>();
  for (const player of players.rows) {
    const transition = firstCut.get(player.occurrence_id);
    const clubChanged = player.current_club_id !== player.club_id;
    if (career.worldModel === 2 && clubChanged && (!player.club_override_present || player.override_state === null)) {
      throw new FinancePlayerContractStateError("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
    }
    if ((player.override_state === "active" &&
          (!transition?.started_term_club_ids.includes(player.current_club_id ?? "") ||
            player.contract_override_club_id !== player.current_club_id || player.current_club_id === null)) ||
        (player.override_state === "released" &&
          (!transition?.has_effective_cut || player.current_club_id !== null || player.contract_override_club_id !== null))) {
      throw new FinancePlayerContractStateError("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
    }
    if (career.worldModel === 1 && ((player.current_club_id !== null && player.contract_override_club_id !== player.current_club_id) ||
      (clubChanged && (player.current_club_id === null ? !transition?.has_effective_cut :
        !transition?.started_term_club_ids.includes(player.current_club_id))))) {
      throw new FinancePlayerContractStateError("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
    }
    // A prepared-base contract override is a save-specific effective term. Its salary
    // is emitted only by save_finance_salary_terms; never reuse its salary as a base term.
    if (player.club_id === null || !clubIdSet.has(player.club_id)) continue;
    // catalog_base_v2 has no mutable initial-term duration: derive it from the
    // original roster and immutable seed, even when a later contract override exists.
    // A future signed term/cut does not replace today's initial snapshot contract.
    // Keep its persisted zero salary and duration until that dated transition takes effect.
    const storedInitial = career.worldModel === 1 && !clubChanged &&
      (!transition || transition.effective_on > career.worldDate);
    let startsOn: string;
    let endsOn: string;
    if (minimumAiEnd && windowEnd <= minimumAiEnd && player.club_id !== initialClubId &&
        player.starts_on === null && player.ends_on === null) {
      // All initial durations for another club cover this entire queried window.
      // The daily caller only uses this interval to calculate the months in the window.
      startsOn = origin.date;
      endsOn = minimumAiEnd;
    } else {
      const years = (storedInitial ? player.years_remaining : null) ?? (player.club_id === initialClubId
        ? chosen.get(player.occurrence_id)?.yearsRemaining
        : drawOtherClubContractYears(seed, player.club_id, player.occurrence_id));
      if (!years) throw new FinancePlayerContractStateError("FINANCE_RECURRING_INITIAL_CONTRACT_MISSING");
      const rawDates = narrowPlayerDates ? { startsOn: player.starts_on, endsOn: player.ends_on } : player.contract_data;
      const dates = resolveContractDates(rawDates, { yearsRemaining: years,
        assignmentKind: storedInitial ? player.assignment_kind ?? "other-club-draw" : "other-club-draw" }, origin,
        initialYearEndCache);
      if (dates.dateSource === "unknown" || !dates.startsOn || !dates.endsOn)
        throw new FinancePlayerContractStateError("FINANCE_RECURRING_CONTRACT_DATES_MISSING");
      startsOn = dates.startsOn;
      endsOn = dates.endsOn;
    }
    const cut = transition?.effective_on;
    const end = cut && cut < endsOn ? cut : endsOn;
    const start = startsOn < origin.date ? origin.date : startsOn;
    if (end <= start) continue;
    const salary = storedInitial && player.monthly_salary_cents !== null ? player.monthly_salary_cents : catalogMoneyCents(player.initial_salary);
    terms.push({ termId: `initial:${player.occurrence_id}`, kind: "player", subjectId: player.occurrence_id,
      subjectName: player.name, clubId: player.club_id, startsOn: start, endsOn: end,
      monthlySalaryCents: salary });
  }
  for (const row of effectiveTermRows) {
    terms.push({ termId: row.term_id, kind: row.kind, subjectId: row.subject_id,
      subjectName: row.subject_name, clubId: row.club_id, startsOn: row.starts_on,
      endsOn: row.ends_on, monthlySalaryCents: row.monthly_salary_cents });
  }
  mark('projection');
  return { origin: origin.date, clubs, terms };
}

function truncateSalaryTermAtFirstCut<T extends SalaryTermRow>(term: T): T {
  const cut = term.cut_dates.find(effectiveOn => effectiveOn > term.starts_on && effectiveOn < term.ends_on);
  if (cut) term.ends_on = cut;
  return term;
}

function validatePlayerSalaryTermTrajectory(worldModel: 1 | 2, worldDate: string, rows: PlayerSalaryTermStateRow[]): void {
  const bySubject = new Map<string, PlayerSalaryTermStateRow[]>();
  for (const row of rows) bySubject.set(row.subject_id, [...(bySubject.get(row.subject_id) ?? []), row]);
  for (const [subjectId, terms] of bySubject) {
    const state = terms[0]!;
    if (!state.catalog_occurrence_id ||
        (worldModel === 1 ? !state.snapshot_occurrence_id : !state.base_occurrence_id)) {
      throw new FinancePlayerContractStateError("FINANCE_RECURRING_PLAYER_TERM_OCCURRENCE_INVALID");
    }
    if (terms.some(term => term.original_club_id !== state.original_club_id || term.current_club_id !== state.current_club_id ||
      term.override_state !== state.override_state || term.override_club_id !== state.override_club_id ||
      term.snapshot_contract_club_id !== state.snapshot_contract_club_id)) {
      throw new FinancePlayerContractStateError("FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID");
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
      throw new FinancePlayerContractStateError("FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID");
    }
    // Future signed terms are projected by their dates, not by today's club pointer.
    // Only historical/current responsibility must reconcile to the effective state today.
    const ordered = terms.filter(term=>term.starts_on<=worldDate).sort((left, right) => left.starts_on.localeCompare(right.starts_on) || left.term_id.localeCompare(right.term_id));
    const finalCutDate = currentClubId === null ? state.cut_dates.filter(date=>date<=worldDate).at(-1) ?? null : null;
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
      throw new FinancePlayerContractStateError("FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID", subjectId);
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

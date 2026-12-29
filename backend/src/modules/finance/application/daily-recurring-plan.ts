import type { PayloadHasher } from '../../save-context/application/ports.js';
import { addCalendarMonths, catalogRevenueDueDate, createInitialRevenueEvaluator, monthBounds } from '../domain/recurring-contracts.js';
import { generateDailyRevenueInputs, generateDailySalaryInputs, generateRecurringInputs,
  makeAiPayrollInput, recurringIdentity, unmaterializedRecurringInputsIndexed,
  type DailyAiPayrollGroup, type DailyAiRevenueGroup, type IndividualRevenueOrigins, type IndividualSalaryOrigins,
  type MaterializedRecurringInput, type RecurringContracts } from './recurring-inputs.js';
import type { CreateFinanceObligationInput } from '../domain/obligations.js';
import type { EffectiveSalaryTerm } from '../domain/recurring-contracts.js';
import { compareFinanceUtf8 } from '../domain/daily-due-plan.js';

export interface RecurringProgress { competence: string; cursorClubId: string | null; completed: boolean }
export interface DailyRecurringBatch {
  stage: 'schedule' | 'due';
  competence: string;
  cursorClubId: string | null;
  completed: boolean;
  key: string;
  inputs: CreateFinanceObligationInput[];
  payrollGroups?: DailyAiPayrollGroup[];
  revenueGroups?: DailyAiRevenueGroup[];
}
export interface PreparedAiPayrollGroup {
  obligationId: string;
  memberCount: number;
  input: CreateFinanceObligationInput;
}
export const DAILY_RECURRING_CLUB_BATCH = 16;
export interface CatalogDailyPayroll {
  competence: string;
  groupedClubs: ReadonlySet<string>;
  summaries: ReadonlyMap<string, { amountCents: string; memberCount: number; occurrenceOrder: number }>;
}

export function controlledClubAtDue(history: readonly { clubId: string; effectiveGameDate: string }[] | undefined,
  dueDate: string, initialClubId: string): string {
  for (let index = (history?.length ?? 0) - 1; index >= 0; index--) {
    const entry = history![index]!;
    if (entry.effectiveGameDate <= dueDate) return entry.clubId;
  }
  return initialClubId;
}

/** Salary contracts are needed only once the due-stage cursor reaches a payable date. */
export function recurringDueStageEligible(origin: string, gameDate: string,
  dueProgress: RecurringProgress | null): boolean {
  const nextCompetence = dueProgress?.completed
    ? addCalendarMonths(dueProgress.competence, 1)
    : dueProgress?.competence ?? `${origin.slice(0, 7)}-01`;
  return monthBounds(nextCompetence.slice(0, 7)).dueDate <= gameDate;
}

/** Applies saved origins to an already generated candidate without regenerating 88k terms. */
export function applyMaterializedRecurringInputs(
  candidate: ReturnType<typeof planDailyRecurringBatches>,
  existing: MaterializedRecurringInput[], catalogVersion: string
): ReturnType<typeof planDailyRecurringBatches> {
  const persisted = new Map(existing.map(row=>[recurringIdentity(row.input),row]));
  const batches = candidate.batches.map(batch => {
    const inputs = unmaterializedRecurringInputsIndexed(batch.inputs,persisted,catalogVersion);
    for (const input of inputs) {
      const identity = recurringIdentity(input);
      if (persisted.has(identity)) throw new Error('FINANCE_RECURRING_DUPLICATE_IDENTITY');
      persisted.set(identity,{input,sourceSha256:catalogVersion});
    }
    return { ...batch, inputs };
  });
  return { batches, finalProgress: candidate.finalProgress };
}

/** Replays the 16-club cursor sequence without database I/O or save revisions. */
export function planDailyRecurringBatches(contracts: RecurringContracts, gameDate: string,
  progress: { schedule: RecurringProgress | null; due: RecurringProgress | null },
  existing: MaterializedRecurringInput[], catalogVersion: string,
  hasher: PayloadHasher, reportStage?: (name: string, elapsedMs: number) => void,
  preparedGroups?: ReadonlyMap<string, readonly PreparedAiPayrollGroup[]>,
  daily?: { individualOrigins?: IndividualSalaryOrigins; controlledClub(dueDate: string): string;
    catalogPayroll?: CatalogDailyPayroll; revenueOrigins?: IndividualRevenueOrigins }):
  { batches: DailyRecurringBatch[]; finalProgress: typeof progress } {
  const indexedAt = reportStage ? performance.now() : 0;
  const clubs = [...contracts.clubs].sort((a,b)=>compareFinanceUtf8(a.id,b.id));
  const termsByClub = new Map<string, Array<{ order: number; term: EffectiveSalaryTerm }>>();
  contracts.terms.forEach((term, order) => {
    const rows = termsByClub.get(term.clubId) ?? [];
    rows.push({ order, term });
    termsByClub.set(term.clubId, rows);
  });
  if (reportStage) reportStage('index', performance.now() - indexedAt);
  let generationMs = 0, originFilterMs = 0, cursorMs = 0, buildMs = 0, normalizeMs = 0, preaggregationMs = 0;
  const persisted = new Map(existing.map(row=>[recurringIdentity(row.input),row]));
  const finalProgress = { schedule: progress.schedule ? {...progress.schedule} : null,
    due: progress.due ? {...progress.due} : null };
  const initialCompetence = `${contracts.origin.slice(0,7)}-01`;
  const next = (prior: RecurringProgress | null) => prior?.completed ?
    addCalendarMonths(prior.competence,1) : prior?.competence ?? initialCompetence;
  const batches: DailyRecurringBatch[] = [];
  let month: { competence: string; bounds: ReturnType<typeof monthBounds> } | undefined;
  let revenue: { competence: string; dueDate: string; evaluate: ReturnType<typeof createInitialRevenueEvaluator> } | undefined;
  while (true) {
    const cursorAt = reportStage ? performance.now() : 0;
    const nextSchedule = next(finalProgress.schedule), nextDue = next(finalProgress.due);
    const stage: 'schedule' | 'due' = nextSchedule <= nextDue ? 'schedule' : 'due';
    const competence = stage === 'schedule' ? nextSchedule : nextDue;
    if (month?.competence !== competence) month = { competence, bounds: monthBounds(competence.slice(0,7)) };
    const { bounds } = month;
    if (stage === 'schedule' && revenue?.competence !== competence) {
      revenue = { competence, dueDate: catalogRevenueDueDate(contracts.origin, competence.slice(0,7)),
        evaluate: createInitialRevenueEvaluator(contracts.origin, competence.slice(0,7)) };
    }
    if ((stage === 'schedule' ? revenue!.dueDate : bounds.dueDate) > gameDate) break;
    const prior = finalProgress[stage];
    let firstClub = 0;
    if (prior?.cursorClubId && !prior.completed) {
      let low = 0, high = clubs.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (compareFinanceUtf8(clubs[middle]!.id, prior.cursorClubId) <= 0) low = middle + 1;
        else high = middle;
      }
      firstClub = low;
    }
    const selectedClubs = clubs.slice(firstClub, firstClub + DAILY_RECURRING_CLUB_BATCH);
    const scopedContracts: RecurringContracts = {
      origin: contracts.origin, clubs: selectedClubs,
      terms: stage === 'due' ? selectedClubs.flatMap(club=>termsByClub.get(club.id) ?? [])
        .sort((a,b)=>a.order-b.order).map(row=>row.term) : []
    };
    if (reportStage) cursorMs += performance.now() - cursorAt;
    const generationAt = reportStage ? performance.now() : 0;
    let compact: ReturnType<typeof generateDailySalaryInputs> = null;
    const revenueGroups = stage === 'schedule' && daily?.revenueOrigins && existing.length === 0
      ? generateDailyRevenueInputs(scopedContracts, competence, daily.controlledClub, daily.revenueOrigins, hasher, revenue!.evaluate)
      : null;
    if (stage === 'due' && daily?.individualOrigins && !preparedGroups && existing.length === 0) {
      const catalog = daily.catalogPayroll;
      if (catalog?.competence === competence && selectedClubs.every(club => catalog.groupedClubs.has(club.id))) {
        if (scopedContracts.terms.length > 0) throw new Error('FINANCE_CATALOG_PAYROLL_OVERLAPPING_TERMS');
        const groups = selectedClubs.flatMap(club => {
          const summary = catalog.summaries.get(club.id);
          if (!summary) return [];
          return [{ memberCount: summary.memberCount, occurrenceOrder: summary.occurrenceOrder,
            input: makeAiPayrollInput(club.id, 'salario_jogadores', competence, bounds.dueDate, summary.amountCents, hasher) }];
        }).sort((left, right) => left.occurrenceOrder - right.occurrenceOrder);
        compact = { groups, inputs: groups.map(group => group.input) };
      } else {
        if (catalog?.competence === competence && selectedClubs.some(club => catalog.groupedClubs.has(club.id)))
          throw new Error('FINANCE_CATALOG_PAYROLL_SPLIT_BATCH');
        compact = generateDailySalaryInputs(scopedContracts.terms, competence.slice(0,7),
          daily.controlledClub(bounds.dueDate), daily.individualOrigins, hasher);
      }
    }
    if ((compact || revenueGroups) && reportStage) preaggregationMs += performance.now() - generationAt;
    const generated = stage === 'schedule'
      ? revenueGroups?.inputs ?? generateRecurringInputs(scopedContracts,competence.slice(0,7),'schedule',hasher,undefined,revenue!.evaluate)
      : compact?.inputs ?? generateRecurringInputs(scopedContracts,competence.slice(0,7),'due',hasher,
      reportStage ? (name, elapsedMs) => {
        if (name === 'build') buildMs += elapsedMs;
        else if (name === 'normalize') normalizeMs += elapsedMs;
      } : undefined);
    if (stage === 'due' && preparedGroups) for (const club of selectedClubs)
      generated.push(...(preparedGroups.get(club.id) ?? [])
        .filter(group => group.input.dueDate.slice(0,7) === competence.slice(0,7))
        .map(group => group.input));
    if (reportStage) generationMs += performance.now() - generationAt;
    const filterAt = reportStage ? performance.now() : 0;
    const inputs = unmaterializedRecurringInputsIndexed(generated,persisted,catalogVersion);
    const completed = selectedClubs.length < DAILY_RECURRING_CLUB_BATCH;
    const cursorClubId = completed ? null : selectedClubs.at(-1)?.id ?? prior?.cursorClubId ?? null;
    const key = `finance-recurring:${stage}:${competence}:${hasher.hash({cursor:cursorClubId ?? 'end'}).slice(0,16)}`;
    batches.push({stage,competence,cursorClubId,completed,key,inputs,
      ...(compact ? { payrollGroups: compact.groups } : {}),
      ...(revenueGroups ? { revenueGroups: revenueGroups.groups } : {})});
    finalProgress[stage]={competence,cursorClubId,completed};
    // Identity collisions across newly generated inputs are still a hard error.
    for (const input of inputs) {
      const identity = recurringIdentity(input);
      if (persisted.has(identity)) throw new Error('FINANCE_RECURRING_DUPLICATE_IDENTITY');
      persisted.set(identity,{input,sourceSha256:catalogVersion});
    }
    if (reportStage) originFilterMs += performance.now() - filterAt;
  }
  reportStage?.('cursor',cursorMs);
  reportStage?.('generation',generationMs);
  reportStage?.('build',buildMs);
  reportStage?.('normalize',normalizeMs);
  reportStage?.('preaggregation',preaggregationMs);
  reportStage?.('originFilter',originFilterMs);
  return {batches,finalProgress};
}

import type { PayloadHasher } from '../../save-context/application/ports.js';
import { addCalendarMonths, monthBounds } from '../domain/recurring-contracts.js';
import { generateRecurringInputs, recurringIdentity, unmaterializedRecurringInputsIndexed,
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
  hasher: PayloadHasher): { batches: DailyRecurringBatch[]; finalProgress: typeof progress } {
  const clubs = [...contracts.clubs].sort((a,b)=>compareFinanceUtf8(a.id,b.id));
  const termsByClub = new Map<string, Array<{ order: number; term: EffectiveSalaryTerm }>>();
  contracts.terms.forEach((term, order) => {
    const rows = termsByClub.get(term.clubId) ?? [];
    rows.push({ order, term });
    termsByClub.set(term.clubId, rows);
  });
  const persisted = new Map(existing.map(row=>[recurringIdentity(row.input),row]));
  const finalProgress = { schedule: progress.schedule ? {...progress.schedule} : null,
    due: progress.due ? {...progress.due} : null };
  const initialCompetence = `${contracts.origin.slice(0,7)}-01`;
  const next = (prior: RecurringProgress | null) => prior?.completed ?
    addCalendarMonths(prior.competence,1) : prior?.competence ?? initialCompetence;
  const batches: DailyRecurringBatch[] = [];
  while (true) {
    const nextSchedule = next(finalProgress.schedule), nextDue = next(finalProgress.due);
    const stage: 'schedule' | 'due' = nextSchedule <= nextDue ? 'schedule' : 'due';
    const competence = stage === 'schedule' ? nextSchedule : nextDue;
    const bounds = monthBounds(competence.slice(0,7));
    if ((stage === 'schedule' ? bounds.start : bounds.dueDate) > gameDate) break;
    const prior = finalProgress[stage];
    const candidateClubs = prior?.completed || !prior?.cursorClubId ? clubs :
      clubs.filter(club => compareFinanceUtf8(club.id, prior.cursorClubId!) > 0);
    const selectedClubs = candidateClubs.slice(0,16);
    const scopedContracts: RecurringContracts = {
      origin: contracts.origin, clubs: selectedClubs,
      terms: stage === 'due' ? selectedClubs.flatMap(club=>termsByClub.get(club.id) ?? [])
        .sort((a,b)=>a.order-b.order).map(row=>row.term) : []
    };
    const generated = generateRecurringInputs(scopedContracts,competence.slice(0,7),stage,hasher);
    const inputs = unmaterializedRecurringInputsIndexed(generated,persisted,catalogVersion);
    const completed = selectedClubs.length < 16;
    const cursorClubId = completed ? null : selectedClubs.at(-1)?.id ?? prior?.cursorClubId ?? null;
    const key = `finance-recurring:${stage}:${competence}:${hasher.hash({cursor:cursorClubId ?? 'end'}).slice(0,16)}`;
    batches.push({stage,competence,cursorClubId,completed,key,inputs});
    finalProgress[stage]={competence,cursorClubId,completed};
    // Identity collisions across newly generated inputs are still a hard error.
    for (const input of inputs) {
      const identity = recurringIdentity(input);
      if (persisted.has(identity)) throw new Error('FINANCE_RECURRING_DUPLICATE_IDENTITY');
      persisted.set(identity,{input,sourceSha256:catalogVersion});
    }
  }
  return {batches,finalProgress};
}

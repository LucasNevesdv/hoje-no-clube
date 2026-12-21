import { expect, it } from 'vitest';
import { applyMaterializedRecurringInputs, planDailyRecurringBatches,
  recurringDueStageEligible } from '../../src/modules/finance/application/daily-recurring-plan.js';
import { generateRecurringInputs } from '../../src/modules/finance/application/recurring-inputs.js';
import { nodePayloadHasher } from '../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';

it('skips salary term loading only while no due-stage batch is payable', () => {
  expect(recurringDueStageEligible('2027-01-01', '2027-01-01', null)).toBe(false);
  expect(recurringDueStageEligible('2027-01-01', '2027-01-30', null)).toBe(false);
  expect(recurringDueStageEligible('2027-01-01', '2027-01-31', null)).toBe(true);
  expect(recurringDueStageEligible('2027-01-01', '2027-02-01',
    { competence: '2027-01-01', cursorClubId: 'club-15', completed: false })).toBe(true);
  expect(recurringDueStageEligible('2027-01-01', '2027-02-01',
    { competence: '2027-01-01', cursorClubId: null, completed: true })).toBe(false);
  expect(recurringDueStageEligible('2027-01-01', '2027-02-28',
    { competence: '2027-01-01', cursorClubId: null, completed: true })).toBe(true);
});

it('produces identical schedule batches with salary terms deferred until due', () => {
  const clubs = [{ id:'club-a', name:'Club A', financial_data:{
    televisao:{ pagamento:'mensal', valor_anual:120, valor_mensal:10 } } }];
  const terms = [{ termId:'player-a', kind:'player' as const, subjectId:'player-a',
    subjectName:'Player A', clubId:'club-a', startsOn:'2027-01-01', endsOn:'2028-01-01',
    monthlySalaryCents:'100' }];
  const full = planDailyRecurringBatches({origin:'2027-01-01',clubs,terms},'2027-01-01',
    {schedule:null,due:null},[],'catalog',nodePayloadHasher);
  const scheduleOnly = planDailyRecurringBatches({origin:'2027-01-01',clubs,terms:[]},'2027-01-01',
    {schedule:null,due:null},[],'catalog',nodePayloadHasher);
  expect(scheduleOnly).toEqual(full);
  expect(full.batches.some(batch => batch.stage === 'due')).toBe(false);
});

it('reproduces 16-club cursors, including the final partial batch and both stages', () => {
  const clubs = Array.from({length:17},(_,i)=>({id:`club-${String(i).padStart(2,'0')}`,
    name:`Club ${i}`,financial_data:{}})).reverse();
  const result=planDailyRecurringBatches({origin:'2027-01-01',clubs,terms:[]},'2027-01-31',
    {schedule:null,due:null},[],'catalog',nodePayloadHasher);
  expect(result.batches.map(batch=>[batch.stage,batch.competence,batch.cursorClubId,batch.completed])).toEqual([
    ['schedule','2027-01-01','club-15',false],
    ['schedule','2027-01-01',null,true],
    ['due','2027-01-01','club-15',false],
    ['due','2027-01-01',null,true]
  ]);
  expect(result.batches.every(batch=>batch.inputs.length===0)).toBe(true);
  expect(result.finalProgress.schedule?.completed).toBe(true);
  expect(result.finalProgress.due?.completed).toBe(true);
});

it('has no repeated progress once both stages are completed for a fixed date', () => {
  const contracts = { origin: '2027-01-01', clubs: [{ id: 'club', name: 'Club', financial_data: {} }], terms: [] };
  const initial = planDailyRecurringBatches(contracts, '2027-01-31',
    { schedule: null, due: null }, [], 'catalog', nodePayloadHasher);
  expect(initial.batches.length).toBeGreaterThan(0);
  const repeated = planDailyRecurringBatches(contracts, '2027-01-31',
    initial.finalProgress, [], 'catalog', nodePayloadHasher);
  expect(repeated.batches).toEqual([]);
});

it('preserves the original contract order inside every indexed 16-club batch', () => {
  const clubs = Array.from({ length: 49 }, (_, i) => ({ id: `club-${String(i).padStart(2, '0')}`,
    name: `Club ${i}`, financial_data: {} })).reverse();
  const terms = Array.from({ length: 196 }, (_, i) => ({
    termId: `term-${i}`, kind: (i % 2 ? 'staff' : 'player') as 'staff' | 'player',
    subjectId: `subject-${i}`, subjectName: `Subject ${i}`,
    clubId: `club-${String((i * 17) % 49).padStart(2, '0')}`,
    startsOn: '2027-01-01', endsOn: '2027-02-01', monthlySalaryCents: String(i + 1)
  })).reverse();
  const contracts = { origin: '2027-01-01', clubs, terms };
  const result = planDailyRecurringBatches(contracts, '2027-01-31',
    { schedule: null, due: null }, [], 'catalog', nodePayloadHasher);
  const sortedClubs = [...clubs].sort((a, b) => a.id.localeCompare(b.id));
  let previousCursor = '';
  for (const batch of result.batches.filter(row => row.stage === 'due')) {
    const selected = sortedClubs.filter(club => club.id > previousCursor &&
      (batch.cursorClubId === null || club.id <= batch.cursorClubId));
    const selectedIds = new Set(selected.map(club => club.id));
    const expected = generateRecurringInputs({ origin: contracts.origin, clubs: selected,
      terms: terms.filter(term => selectedIds.has(term.clubId)) }, '2027-01', 'due', nodePayloadHasher);
    expect(batch.inputs).toEqual(expected);
    previousCursor = batch.cursorClubId ?? selected.at(-1)?.id ?? previousCursor;
  }
  const existing = result.batches.flatMap(batch => batch.inputs).filter((_, i) => i % 7 === 0)
    .map(input => ({ input, sourceSha256: 'catalog' }));
  expect(applyMaterializedRecurringInputs(result, existing, 'catalog')).toEqual(
    planDailyRecurringBatches(contracts, '2027-01-31',
      { schedule: null, due: null }, existing, 'catalog', nodePayloadHasher));
});

import { expect, it } from 'vitest';
import { planDailyRecurringBatches } from '../../src/modules/finance/application/daily-recurring-plan.js';
import { nodePayloadHasher } from '../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';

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

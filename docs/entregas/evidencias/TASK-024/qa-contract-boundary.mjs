import console from 'node:console';
import {writeFile} from 'node:fs/promises';
import process from 'node:process';
import { contractRemaining, shiftCalendarMonths, precontractTemporalEligibility } from '../../../../backend/src/modules/tactics/domain/contract-dates.ts';

const cases = ['2027-08-31','2028-08-31','2028-07-31','2027-07-31'].map(endsOn => {
  const threshold = shiftCalendarMonths(endsOn,-6);
  const remaining = contractRemaining(threshold,'2027-01-01',endsOn);
  return { endsOn, threshold, withinSixMonths:remaining.withinSixMonths,
    precontract24:precontractTemporalEligibility(24,remaining),
    text:remaining.text, state:remaining.state };
});
const passed=cases.every(value=>value.withinSixMonths&&value.precontract24&&value.text==='6 meses restantes'&&value.state==='active');
await writeFile('docs/entregas/evidencias/TASK-024/qa-contract-boundary-retest.json',JSON.stringify({at:new Date().toISOString(),cases,passed},null,2)+'\n');
console.log(JSON.stringify({cases,passed}));
if(!passed)process.exitCode=1;

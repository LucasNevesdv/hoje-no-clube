import {writeFile} from 'node:fs/promises';
import process from 'node:process';
import {contractRemaining,precontractTemporalEligibility} from '../../../../backend/src/modules/tactics/domain/contract-dates.ts';

const worldDate='2027-03-01', startsOn='2027-07-01', endsOn='2027-08-01';
const remaining=contractRemaining(worldDate,startsOn,endsOn);
const report={at:new Date().toISOString(),worldDate,startsOn,endsOn,ageYears:24,
  remaining,eligible:precontractTemporalEligibility(24,remaining),
  preStart:worldDate<startsOn,
  invariantPassed:worldDate>=startsOn || (remaining.state!=='active' && !precontractTemporalEligibility(24,remaining))};
await writeFile('docs/entregas/evidencias/TASK-024/qa-future-contract.json',JSON.stringify(report,null,2)+'\n');
process.stdout.write(JSON.stringify({state:remaining.state,withinSixMonths:remaining.withinSixMonths,eligible:report.eligible,invariantPassed:report.invariantPassed})+'\n');
if(!report.invariantPassed)process.exitCode=1;

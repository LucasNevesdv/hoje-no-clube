import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { planDailyRecurringBatches } from '../../../../../backend/src/modules/finance/application/daily-recurring-plan.ts';
import { nodePayloadHasher } from '../../../../../backend/src/modules/save-context/infrastructure/postgres/node-runtime-services.ts';

const clubs=Array.from({length:3326},(_,i)=>({id:`c_${String(i).padStart(6,'0')}`,
  name:`Club ${i}`,financial_data:{}}));
const terms=Array.from({length:78348},(_,i)=>({termId:`initial:player-${i}`,
  kind:'player',subjectId:`player-${i}`,subjectName:`Player ${i}`,
  clubId:clubs[i%clubs.length].id,startsOn:'2027-01-01',endsOn:'2029-01-01',
  monthlySalaryCents:String(100000+i%70000)}));
const report={at:new Date().toISOString(),rounds:[]};
for(let round=0;round<3;round++) {
  const stages={};
  const started=performance.now();
  const plan=planDailyRecurringBatches({origin:'2027-01-01',clubs,terms},'2027-01-31',
    {schedule:{competence:'2027-01-01',cursorClubId:null,completed:true},due:null},
    [],'catalog',nodePayloadHasher,(name,elapsedMs)=>{stages[name]=elapsedMs;});
  report.rounds.push({wallMs:performance.now()-started,stages,
    batches:plan.batches.length,inputs:plan.batches.reduce((sum,batch)=>sum+batch.inputs.length,0)});
}
await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/e4b-candidate-pure-profile.json',
  JSON.stringify(report,null,2));

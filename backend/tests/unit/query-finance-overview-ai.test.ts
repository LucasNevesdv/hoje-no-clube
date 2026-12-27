import { expect, it } from 'vitest';
import { createFinanceOverviewQuery } from '../../src/modules/finance/application/query-finance-overview.js';
import type { FinanceTransaction } from '../../src/modules/finance/application/transaction.js';
import type { UnitOfWork } from '../../src/modules/save-context/application/ports.js';
import { generateRecurringInputs, groupAiPayrollInputs, aiPayrollGroupKey } from
  '../../src/modules/finance/application/recurring-inputs.js';
import type { RecurringContracts } from '../../src/modules/finance/application/recurring-inputs.js';
import { nodePayloadHasher } from '../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';

const context = { accountId:'account-a', saveId:'save-a' };
const data = { openingCents:'100',cashCents:'100',netCents:'0',revenueCents:'0',
  expenseCents:'0',total:0,composition:{categories:[],operationalResultCents:'0',
    nonOperationalCents:'0',financingCents:'0',netCents:'0'},
  identities:[],legacyAggregatePayrollKeys:[],legacyAggregateRevenueKeys:[],entries:[],commitments:[],history:{months:0,start:'2027-01-01',
    end:'2027-01-31',incomeCents:'0',expenseCents:'0'} };
const career = { accountId:context.accountId,saveId:context.saveId,
  selectedClubId:'controlled',state:'ready',worldDate:'2027-01-31',revision:4n };

const queryWith = (options: { processing?:boolean; exists?:boolean; career?:typeof career|null }) => {
  const calls: string[] = [];
  const finance = {
    isWorldAdvanceProcessing: async () => options.processing ?? false,
    getCareer: async () => options.career === undefined ? career : options.career,
    isClubInSave: async (_context:unknown,_career:unknown,clubId:string) => {
      calls.push(`club:${clubId}`);
      return options.exists ?? true;
    },
    readOverviewData: async (_context:unknown,clubId:string) => {
      calls.push(`read:${clubId}`);
      return data;
    },
    readProjectionContracts: async () => ({ origin:'2027-01-01', clubs:[], terms:[] })
  };
  const unitOfWork = { execute: async <T>(action:(tx:FinanceTransaction)=>Promise<T>) =>
    action({finance} as unknown as FinanceTransaction) } as UnitOfWork<FinanceTransaction>;
  return { query:createFinanceOverviewQuery(unitOfWork,{hash:()=>''}), calls };
};

it('allows read-only overview for a verified AI club in the same save', async () => {
  const {query,calls}=queryWith({});
  const result=await query(context,'ai-club','month','summary');
  expect(result?.clubId).toBe('ai-club');
  expect(result?.summary.cashCents).toBe('100');
  expect(calls).toEqual(['club:ai-club','read:ai-club']);
});

it('does not reveal an unknown club or another account save', async () => {
  const unknown=queryWith({exists:false});
  expect(await unknown.query(context,'foreign-club','month','summary')).toBeNull();
  expect(unknown.calls).toEqual(['club:foreign-club']);
  const foreignSave=queryWith({career:null});
  expect(await foreignSave.query(context,'ai-club','month','summary')).toBeNull();
  expect(foreignSave.calls).toEqual([]);
});

it('preserves processing conflict before any AI club data is read', async () => {
  const {query,calls}=queryWith({processing:true});
  await expect(query(context,'ai-club','month','summary')).rejects.toThrow();
  expect(calls).toEqual([]);
});

it('reconciles settled and overdue legacy aggregates after club takeover in summary and full views', async () => {
  const clubId = 'club-taken-over';
  const competence = '2027-01-01';
  const term = { termId:'salary-1', kind:'player' as const, subjectId:'player-1',
    subjectName:'Player One', clubId, startsOn:'2027-01-01', endsOn:'2028-01-01',
    monthlySalaryCents:'12345' };
  const contracts: RecurringContracts = { origin:competence, clubs:[], terms:[term] };
  const [group] = groupAiPayrollInputs(generateRecurringInputs(contracts,'2027-01','due',
    nodePayloadHasher),'',competence,nodePayloadHasher).inputs;
  expect(group).toBeDefined();
  const persisted = { sourceType:group!.sourceType, sourceId:group!.sourceId,
    installmentNumber:group!.installmentNumber, cents:group!.amountCents,
    date:group!.dueDate, direction:group!.direction, state:'settled' };
  const commitment = { id:'group-obligation', date:group!.dueDate, cents:group!.amountCents,
    direction:group!.direction, state:'overdue', category:group!.category,
    beneficiary:group!.beneficiaryName };
  const finance = {
    isWorldAdvanceProcessing: async () => false,
    getCareer: async () => ({ ...career, selectedClubId:clubId, worldDate:'2027-01-31' }),
    isClubInSave: async () => true,
    readProjectionContracts: async () => contracts,
    readOverviewData: async () => ({ ...data, identities:[persisted],
      legacyAggregatePayrollKeys:[aiPayrollGroupKey(clubId,group!.category,competence)],
      commitments:[...(persisted.state === 'settled' ? [] : [commitment])] })
  };
  const uow = { execute: async <T>(action:(tx:FinanceTransaction)=>Promise<T>) =>
    action({finance} as unknown as FinanceTransaction) } as UnitOfWork<FinanceTransaction>;
  const query = createFinanceOverviewQuery(uow,nodePayloadHasher);
  for (const state of ['settled','overdue']) {
    persisted.state = state;
    const summary = await query(context,clubId,'month','summary');
    const full = await query(context,clubId,'month','full');
    expect(summary?.summary.next).toMatchObject(state === 'overdue'
      ? commitment : { date:'2027-02-28', state:'projected' });
    expect(full?.agenda?.filter(row => row.date === '2027-01-31'))
      .toEqual(state === 'overdue' ? [commitment] : []);
  }
  // A later contract correction cannot rewrite an aggregate-only historical
  // group. The independent staff category still projects as an individual.
  term.monthlySalaryCents = '9999';
  contracts.terms.push({ termId:'staff-1', kind:'staff', subjectId:'coach-1',
    subjectName:'Coach One', clubId, startsOn:'2027-01-01', endsOn:'2028-01-01',
    monthlySalaryCents:'2000' });
  persisted.state = 'settled';
  const corrected = await query(context,clubId,'month','full');
  expect(corrected?.agenda?.filter(row => row.date === '2027-01-31'))
    .toEqual([expect.objectContaining({ category:'salario_funcionarios', cents:'2000', state:'projected' })]);
});

it('rejects an already materialized salary origin with a different historical due date', async () => {
  const clubId='controlled';
  const contracts:RecurringContracts={origin:'2027-01-01',clubs:[],terms:[{
    termId:'contract-1',kind:'player',subjectId:'player-1',subjectName:'Player One',clubId,
    startsOn:'2027-01-01',endsOn:'2028-01-01',monthlySalaryCents:'12345'
  }]};
  const generated=generateRecurringInputs(contracts,'2027-02','due',nodePayloadHasher)
    .find(row=>row.sourceType==='salary.player');
  expect(generated).toBeDefined();
  const finance={
    isWorldAdvanceProcessing:async()=>false,
    getCareer:async()=>({...career,worldDate:'2027-02-01'}),
    isClubInSave:async()=>true,
    readProjectionContracts:async()=>contracts,
    readOverviewData:async()=>({...data,identities:[{sourceType:generated!.sourceType,
      sourceId:generated!.sourceId,installmentNumber:generated!.installmentNumber,
      cents:generated!.amountCents,date:'2027-01-31',direction:generated!.direction,state:'settled'}]})
  };
  const uow={execute:async<T>(action:(tx:FinanceTransaction)=>Promise<T>)=>
    action({finance} as unknown as FinanceTransaction)} as UnitOfWork<FinanceTransaction>;
  await expect(createFinanceOverviewQuery(uow,nodePayloadHasher)(context,clubId,'month','summary'))
    .rejects.toThrow('origem contratual divergente');
});

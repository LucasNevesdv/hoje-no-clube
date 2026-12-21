import { expect, it } from 'vitest';
import { createFinanceOverviewQuery } from '../../src/modules/finance/application/query-finance-overview.js';
import type { FinanceTransaction } from '../../src/modules/finance/application/transaction.js';
import type { UnitOfWork } from '../../src/modules/save-context/application/ports.js';

const context = { accountId:'account-a', saveId:'save-a' };
const data = { openingCents:'100',cashCents:'100',netCents:'0',revenueCents:'0',
  expenseCents:'0',total:0,composition:{categories:[],operationalResultCents:'0',
    nonOperationalCents:'0',financingCents:'0',netCents:'0'},
  identities:[],entries:[],commitments:[],history:{months:0,start:'2027-01-01',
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
    }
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

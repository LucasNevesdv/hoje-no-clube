import {expect,it} from 'vitest';
import {decimalCents,impactAt} from '../../src/features/finance/impact.js';
it('simula contratacao obra e financiamento em centavos sem persistencia',()=>{
 expect(decimalCents('1000,01')).toBe('100001');expect(()=>decimalCents('1.009')).toThrow();
 const common={installments:[{date:'2027-02-01',cents:'-10000'}],monthlySalaryCents:'0',salaryStartsOn:'2027-01-01',salaryEndsOn:'2027-12-31'};
 expect(impactAt({...common,immediateCents:'-5000'},'2027-01-01','2027-01-31')).toBe(-5000n);
 expect(impactAt({...common,immediateCents:'20000'},'2027-01-01','2027-12-31')).toBe(10000n);
 expect(impactAt({...common,immediateCents:'-5000',monthlySalaryCents:'101'},'2027-01-01','2027-12-31')).toBe(-16212n);
 expect(impactAt({...common,immediateCents:'0',monthlySalaryCents:'101',salaryEndsOn:'2027-01-31'},'2027-01-01','2027-12-31')).toBe(-10101n);
});

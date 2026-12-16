import {expect,it} from 'vitest';
import {decimalCents} from '../../src/features/finance/impact.js';
it('valida entrada monetária exata para a simulação autoritativa no servidor',()=>{
 expect(decimalCents('1000,01')).toBe('100001');expect(()=>decimalCents('1.009')).toThrow();
 expect(decimalCents('0')).toBe('0');expect(()=>decimalCents('-1')).toThrow();
});

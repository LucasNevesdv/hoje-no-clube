import { expect,it } from "vitest";
import { calendarBounds,projectFinance } from "../../src/modules/finance/domain/overview.js";

it('usa limites civis sem sobrepor ano, incluindo fevereiro bissexto',()=>{
 expect(calendarBounds('2028-02-29','month')).toEqual({kind:'month',start:'2028-02-01',end:'2028-02-29'});
 expect(calendarBounds('2027-12-31','year')).toEqual({kind:'year',start:'2027-01-01',end:'2027-12-31'});
 expect(calendarBounds('2028-01-01','year').start).toBe('2028-01-01');
});
it('mantem centavos e sinais e nao fabrica variedade sem historico',()=>{
 const value=projectFinance('125000','2027-01-01','2027-01-31',[
  {id:'a',date:'2027-01-20',cents:'20000',direction:'receivable',state:'scheduled',category:'Venda',beneficiary:'A'},
  {id:'b',date:'2027-01-25',cents:'8000',direction:'payable',state:'scheduled',category:'Obra',beneficiary:'B'}
 ],{months:0,start:'2027-01-01',end:'2027-01-01',incomeCents:'0',expenseCents:'0'});
 expect(value.contractedCents).toBe('137000');expect(value.insufficientHistory).toBe(true);
 expect(value.scenarios.map(s=>s.balanceCents)).toEqual(['137000','137000','137000']);
});
it('estima apenas a parcela historica, preserva contratado e inclui vencidos uma vez',()=>{
 const value=projectFinance('2000000000','2027-12-01','2027-12-31',[
  {id:'a',date:'2027-11-30',cents:'1500000000',direction:'payable',state:'overdue',category:'Folha',beneficiary:'A'}
 ],{months:3,start:'2027-09-01',end:'2027-11-30',incomeCents:'9300',expenseCents:'0'});
 expect(value.contractedCents).toBe('500000000');
 expect(value.scenarios.map(s=>s.estimatedCents)).toEqual(['2400','3000','3600']);
 expect(projectFinance('1','2027-12-31','2027-12-31',[],value.history).scenarios[0]?.estimatedCents).toBe('0');
});

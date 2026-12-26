import { expect, it } from 'vitest';
import { monthBounds, salaryForCompetence, type EffectiveSalaryTerm } from '../../src/modules/finance/domain/recurring-contracts.js';
import { assertCalendarDate } from '../../src/modules/finance/domain/obligations.js';
import { generateRecurringInputs } from '../../src/modules/finance/application/recurring-inputs.js';
import { nodePayloadHasher } from '../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js';

const oldSalary = (term: EffectiveSalaryTerm, competence: string) => {
  assertCalendarDate(term.startsOn);
  assertCalendarDate(term.endsOn);
  if (term.endsOn <= term.startsOn) throw new Error('Invalid old term');
  const bounds = monthBounds(competence);
  const first = term.startsOn > bounds.start ? term.startsOn : bounds.start;
  const last = term.endsOn < bounds.end ? term.endsOn : bounds.end;
  if (first >= last) return null;
  const monthly = BigInt(term.monthlySalaryCents);
  if (monthly < 0n || monthly > 9223372036854775807n) throw new Error('Invalid old amount');
  const days = (Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`))/86_400_000;
  const amount = (monthly*BigInt(days)+BigInt(bounds.days)/2n)/BigInt(bounds.days);
  if (amount === 0n) return null;
  return {competence,dueDate:bounds.dueDate,amountCents:amount.toString(),installmentNumber:1};
};

it('preserves 78k complete, partial, zero and leap-month salary installments', () => {
  const competences = ['2027-01','2027-02','2028-02','2027-04','2027-12'];
  const validatedDates = new Set<string>();
  const termsByCompetence = new Map<string, EffectiveSalaryTerm[]>();
  const expectedByCompetence = new Map<string, Array<{sourceId:string;amountCents:string;dueDate:string}>>();
  for (let index=0;index<78328;index++) {
    const competence=competences[index%competences.length]!;
    const bounds=monthBounds(competence);
    const term: EffectiveSalaryTerm={termId:`term-${index}`,kind:'player',
      subjectId:`player-${index}`,subjectName:`Player ${index}`,clubId:`club-${index%3325}`,
      startsOn:index%7===0?`${competence}-10`:'2026-01-01',
      endsOn:index%11===0?`${competence}-20`:'2030-01-01',
      monthlySalaryCents:index%13===0?'0':String(1+(index*37)%10000000)};
    expect(salaryForCompetence(term,competence,bounds,validatedDates)).toEqual(oldSalary(term,competence));
    const terms = termsByCompetence.get(competence) ?? [];
    terms.push(term);
    termsByCompetence.set(competence,terms);
    const expected = oldSalary(term,competence);
    if (expected) {
      const rows = expectedByCompetence.get(competence) ?? [];
      rows.push({sourceId:nodePayloadHasher.hash([term.termId,term.clubId,competence]),
        amountCents:expected.amountCents,dueDate:expected.dueDate});
      expectedByCompetence.set(competence,rows);
    }
  }
  for (const competence of competences) {
    const generated = generateRecurringInputs({origin:'2027-01-01',clubs:[],
      terms:termsByCompetence.get(competence) ?? []},competence,'due',nodePayloadHasher);
    expect(generated.map(row=>({sourceId:row.sourceId,amountCents:row.amountCents,dueDate:row.dueDate})))
      .toEqual(expectedByCompetence.get(competence) ?? []);
  }
}, 20_000);

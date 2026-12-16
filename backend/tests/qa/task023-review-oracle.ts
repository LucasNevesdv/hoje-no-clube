/** Independent QA oracle: enumerate actual UTC calendar days, then round half up. */
export function salaryOracle(monthlyCents: string, startsOn: string, endsOn: string, competence: string): string {
  let days = 0;
  let active = 0;
  for (let day = 1; day <= 31; day += 1) {
    const iso = `${competence}-${String(day).padStart(2, '0')}`;
    const date = new Date(`${iso}T00:00:00Z`);
    if (date.toISOString().slice(0, 10) !== iso) continue;
    days += 1;
    if (iso >= startsOn && iso < endsOn) active += 1;
  }
  if (days === 0) throw new Error('Invalid competence in independent QA oracle');
  // Doubling the rational avoids floating point and an assumption about even month lengths.
  return ((2n * BigInt(monthlyCents) * BigInt(active) + BigInt(days)) / (2n * BigInt(days))).toString();
}

export const salaryCases = [
  { id: 'first-day', monthlyCents: '310000', startsOn: '2027-01-01', endsOn: '2028-01-01', competence: '2027-01', expected: '310000' },
  { id: 'middle-day', monthlyCents: '310000', startsOn: '2027-01-16', endsOn: '2028-01-01', competence: '2027-01', expected: '160000' },
  { id: 'last-day', monthlyCents: '310000', startsOn: '2027-01-31', endsOn: '2028-01-01', competence: '2027-01', expected: '10000' },
  { id: 'ends-exclusive-middle', monthlyCents: '310000', startsOn: '2027-01-01', endsOn: '2027-01-16', competence: '2027-01', expected: '150000' },
  { id: 'february28', monthlyCents: '280000', startsOn: '2027-02-15', endsOn: '2027-03-01', competence: '2027-02', expected: '140000' },
  { id: 'february29', monthlyCents: '290000', startsOn: '2028-02-15', endsOn: '2028-03-01', competence: '2028-02', expected: '150000' },
  { id: 'half-cent-up', monthlyCents: '1', startsOn: '2027-02-15', endsOn: '2027-03-01', competence: '2027-02', expected: '1' },
  { id: 'under-half-cent', monthlyCents: '1', startsOn: '2027-02-16', endsOn: '2027-03-01', competence: '2027-02', expected: '0' },
  { id: 'no-responsibility', monthlyCents: '310000', startsOn: '2027-02-01', endsOn: '2028-01-01', competence: '2027-01', expected: '0' },
] as const;

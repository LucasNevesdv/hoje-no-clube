import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';

const [base, sha] = process.argv.slice(2);
if (!base || !/^[a-f0-9]{40}$/.test(sha ?? '')) throw new Error('Informe a pasta extraída e o SHA completo.');
const rows = [];
for (const group of ['task024', 'restart']) {
  const dir = resolve(base, group);
  for (const folder of await readdir(dir, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    const load = async file => JSON.parse(await readFile(resolve(dir, folder.name, file), 'utf8'));
    const [clock, journal, cleanup] = await Promise.all([
      load('per-day-click-to-ui.json'), load('ai-journal-audit.json'), load('cleanup-proof.json')
    ]);
    if (clock.candidateSha !== sha || !cleanup.verified || journal.physicalEntryRows !== 0 ||
        journal.invalid !== 0 || journal.balance !== '0') throw new Error(`Prova incompleta em ${folder.name}`);
    for (const day of clock.timings) {
      const ms = Math.max(day.clickToUsableUiMs, day.clickToFirstDurableCompletedMs);
      if (!Number.isFinite(ms) || ms !== day.elapsedMs || day.durableRevision !== day.revision ||
          day.durableCashCents !== day.cashCents) throw new Error(`Estado divergente em ${folder.name} ${day.to}`);
      rows.push({group, calendar:clock.calendar, run:clock.runId, from:day.from, to:day.to, phase:day.phase,
        class:day.limitMs === 5000 ? 'monthly' : 'ordinary', limit:day.limitMs, ms});
    }
  }
}
function stats(sample) {
  const sorted = [...sample].sort((a,b) => a.ms-b.ms);
  const n = sorted.length;
  if (!n) throw new Error('Amostra vazia');
  const worst = sorted[n-1];
  return { n, medianMs:(sorted[Math.floor((n-1)/2)].ms + sorted[Math.floor(n/2)].ms)/2,
    p95Ms:sorted[Math.ceil(n*.95)-1].ms, maxMs:worst.ms, from:worst.from, to:worst.to,
    run:worst.run, violations:sorted.filter(row => row.ms>row.limit).length };
}
const series = [];
for (const group of ['task024','restart']) for (const calendar of ['annual','crossed']) {
  const run = rows.filter(row => row.group === group && row.calendar === calendar);
  const count = group === 'restart' ? 1 : 3;
  const days = calendar === 'annual' ? 60 : 63;
  if (new Set(run.map(row => row.run)).size !== count || run.length !== count*days)
    throw new Error(`Séries incompletas em ${group} ${calendar}`);
  const month = calendar === 'annual' ? '01' : '07';
  series.push({group,calendar,
    ordinary:stats(run.filter(row => row.class === 'ordinary')), monthly:stats(run.filter(row => row.class === 'monthly')),
    first:stats(run.filter(row => row.from === `2027-${month}-01`)),
    midMonth:stats(run.filter(row => row.from === `2027-${month}-15`)),
    firstClosing:stats(run.filter(row => row.phase === 'month_end_1')),
    firstRollover:stats(run.filter(row => row.phase === 'rollover_1')),
    secondClosing:stats(run.filter(row => row.phase === 'month_end_2')),
    secondRollover:stats(run.filter(row => row.phase === 'rollover_2')),
    touch:stats(run.filter(row => row.phase === 'mobile_touch'))});
}
process.stdout.write(JSON.stringify({sha,clicks:rows.length,violations:rows.filter(row=>row.ms>row.limit).length,series},null,2)+'\n');

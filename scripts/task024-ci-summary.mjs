import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';

const root = resolve(process.argv[2] ?? 'runner-results/task024');
const runsPerCalendar = process.argv[3] === 'restart' ? 1 : 3;
const series = [];
for (const entry of await readdir(root, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const folder = resolve(root, entry.name);
  const read = async name => JSON.parse(await readFile(resolve(folder, name), 'utf8'));
  const [clock, journal, cleanup] = await Promise.all([
    read('per-day-click-to-ui.json'), read('ai-journal-audit.json'), read('cleanup-proof.json')
  ]);
  if (clock.candidateSha !== process.env.GITHUB_SHA) throw new Error(`Candidate SHA mismatch: ${entry.name}`);
  if (!cleanup.verified || cleanup.accountsAfterDelete !== 0 || cleanup.savesAfterDelete !== 0 ||
      cleanup.jobsAfterDelete !== 0) throw new Error(`Disposable data remains: ${entry.name}`);
  if (journal.expected < 1 || journal.groups !== journal.expected ||
      journal.entries !== 2 * journal.expected || journal.invalid !== 0 || journal.balance !== '0' ||
      journal.monthlyClubFacts !== 2 * 3325 || journal.physicalEntryRows !== 0 || journal.legacyFacts !== 0)
    throw new Error(`Aggregate journal mismatch: ${entry.name}`);
  const expectedDays = clock.calendar === 'annual' ? 60 : clock.calendar === 'crossed' ? 63 : 0;
  if (clock.timings.length !== expectedDays) throw new Error(`Day count mismatch: ${entry.name}`);
  let cursor = clock.calendar === 'annual' ? '2027-01-01' : '2027-07-01';
  for (const day of clock.timings) {
    const next = new Date(cursor + 'T00:00:00Z');
    next.setUTCDate(next.getUTCDate() + 1);
    const target = next.toISOString().slice(0, 10);
    const after = new Date(next);
    after.setUTCDate(next.getUTCDate() + 1);
    const boundary = next.getUTCDate() === 1 || after.getUTCDate() === 1;
    const expectedLimit = boundary && day.closingEffects > 0 ? 5000 : 1500;
    if (day.from !== cursor || day.to !== target || day.limitMs !== expectedLimit ||
        day.durableRevision !== day.revision || day.durableCashCents !== day.cashCents ||
        day.elapsedMs !== Math.max(day.clickToUsableUiMs, day.clickToFirstDurableCompletedMs))
      throw new Error(`Day evidence mismatch: ${entry.name} ${cursor}`);
    cursor = target;
  }
  const violations = clock.timings.filter(day => !Number.isFinite(day.elapsedMs) || day.elapsedMs > day.limitMs);
  series.push({ runId: clock.runId, candidateSha: clock.candidateSha, calendar: clock.calendar,
    days: clock.timings.length, violations: violations.length,
    worstDailyMs: Math.max(...clock.timings.filter(day => day.limitMs === 1500)
      .map(day => day.elapsedMs)),
    worstBoundaryMs: Math.max(...clock.timings.filter(day => day.limitMs === 5000)
      .map(day => day.elapsedMs)),
    journalGroups: journal.groups, journalEntries: journal.entries });
  if (violations.length) throw new Error(`Timing limits exceeded: ${entry.name}`);
}
if (series.length !== 2 * runsPerCalendar ||
    ['annual', 'crossed'].some(calendar => series.filter(item => item.calendar === calendar).length !== runsPerCalendar))
  throw new Error(`Expected ${runsPerCalendar} series per calendar; got ${series.length}`);
const summary = { candidateSha: process.env.GITHUB_SHA, runner: process.env.RUNNER_NAME,
  measuredAt: new Date().toISOString(), series };
await writeFile(resolve(root, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary));

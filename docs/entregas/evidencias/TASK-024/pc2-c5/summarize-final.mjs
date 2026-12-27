import { readFile } from 'node:fs/promises';

const root = new URL('.', import.meta.url);
const ids = process.argv.slice(2);
if (ids.length !== 6 || new Set(ids).size !== 6)
  throw new Error('Pass exactly six distinct run directory names');

const read = async (id, name) => JSON.parse(await readFile(new URL(`${id}/${name}`, root), 'utf8'));
const observations = [];
const runs = [];
for (const id of ids) {
  if (!/^2026-12-27T[\w-]+$/.test(id)) throw new Error(`Invalid run id ${id}`);
  const [timing, cleanup, audit] = await Promise.all([
    read(id, 'per-day-click-to-ui.json'), read(id, 'cleanup-proof.json'), read(id, 'ai-summary-audit.json')
  ]);
  const expectedCount = timing.calendar === 'annual' ? 60 : timing.calendar === 'crossed' ? 63 : 0;
  if (timing.runId !== id || timing.timings.length !== expectedCount ||
      timing.catalogSha !== 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987' ||
      timing.limits.dailyMs !== 1500 || timing.limits.boundaryMs !== 10000)
    throw new Error(`Run ${id} has incomplete or unexpected timing metadata`);
  if (!cleanup.verified || cleanup.accountsAfterDelete !== 0 ||
      cleanup.savesAfterDelete !== 0 || cleanup.jobsAfterDelete !== 0)
    throw new Error(`Run ${id} did not clean its disposable account`);
  if (audit.length !== 2 || audit.some(row => row.clubs !== 3325 || row.details !== 0 ||
      BigInt(row.tv) + BigInt(row.sponsor) - BigInt(row.paidSalary) !== BigInt(row.cashDelta)))
    throw new Error(`Run ${id} did not reconcile AI finance`);
  for (const row of timing.timings) {
    const expectedLimit = row.closingEffects > 0 &&
      (row.phase.startsWith('month_end_') || row.phase.startsWith('rollover_')) ? 10000 : 1500;
    if (row.limitMs !== expectedLimit || row.status !== 'completed_and_ui_refreshed' ||
        !Number.isFinite(row.clickToUsableUiMs) || !Number.isFinite(row.clickToFirstDurableCompletedMs))
      throw new Error(`Run ${id} has an invalid timing on ${row.from}`);
    observations.push({ runId: id, calendar: timing.calendar, ...row,
      violation: row.clickToUsableUiMs > expectedLimit });
  }
  runs.push({ runId: id, calendar: timing.calendar, actions: timing.timings.length,
    initialClickMs: timing.timings[0].clickToUsableUiMs, financeAudit: true, cleanup: true });
}
if (runs.filter(run => run.calendar === 'annual').length !== 3 ||
    runs.filter(run => run.calendar === 'crossed').length !== 3)
  throw new Error('Expected three annual and three crossed series');

const grouped = Map.groupBy(observations, row => `${row.calendar}:${row.phase}`);
const byClass = [...grouped].map(([key, group]) => {
  const sorted = [...group].sort((a, b) => a.clickToUsableUiMs - b.clickToUsableUiMs);
  const n = sorted.length;
  const medianMs = n % 2
    ? sorted[(n - 1) / 2].clickToUsableUiMs
    : (sorted[n / 2 - 1].clickToUsableUiMs + sorted[n / 2].clickToUsableUiMs) / 2;
  const worst = sorted[n - 1];
  return { key, n, medianMs, p95Ms: sorted[Math.ceil(n * .95) - 1].clickToUsableUiMs,
    maxMs: worst.clickToUsableUiMs, maxFrom: worst.from, maxTo: worst.to,
    violations: group.filter(row => row.violation).length };
}).sort((a, b) => a.key.localeCompare(b.key));
const summary = { catalogSha: 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987',
  runs, totalActions: observations.length, totalViolations: observations.filter(row => row.violation).length,
  byClass };
console.log(JSON.stringify(summary, null, 2));
if (summary.totalViolations) process.exitCode = 1;

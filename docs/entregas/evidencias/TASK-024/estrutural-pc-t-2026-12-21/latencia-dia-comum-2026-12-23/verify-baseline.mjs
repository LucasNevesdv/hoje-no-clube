import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const evidenceRoot = path.resolve(scriptDir, '..');
const normalRoot = path.join(evidenceRoot, 'e2-normal-flow');
const outputDir = scriptDir;
const sources = [
  ['annual-1', 'normal', 'e2e-five-series-2026-12-22/annual-1'],
  ['annual-2', 'normal', 'e2e-five-series-2026-12-22/annual-2'],
  ['annual-3', 'normal', 'e2e-final-four-series-2026-12-22/annual-3'],
  ['crossed-1', 'normal', 'e2e-final-crossed-revision-fix-2026-12-23/crossed-1'],
  ['crossed-2', 'normal', 'e2e-final-crossed-revision-fix-2026-12-23/crossed-2'],
  ['crossed-3', 'normal', 'e2e-final-crossed-revision-fix-2026-12-23/crossed-3'],
  ['crossed-trace-1', 'instrumented', 'e2e-final-crossed-revision-fix-traces-2026-12-23/crossed-1'],
];
const limitMs = 1500;
const closeLimitMs = 10000;
const rows = [];
const readJson = async filePath => JSON.parse((await readFile(filePath, 'utf8')).replace(/^\uFEFF/, ''));

for (const [series, instrumentation, relativePath] of sources) {
  const resultPath = path.join(normalRoot, relativePath, 'e2e-result.json');
  const result = await readJson(resultPath);
  const timingsPath = path.resolve(path.dirname(resultPath), result.timingPath);
  const timingDocument = await readJson(timingsPath);
  for (const [index, timing] of timingDocument.timings.entries()) {
    const category = timing.phase === 'daily' ? 'common_day' : timing.phase;
    const applicableLimit = category === 'common_day' ? limitMs : closeLimitMs;
    rows.push({
      series,
      instrumentation,
      sourceFile: path.relative(evidenceRoot, timingsPath).replaceAll('\\', '/'),
      index: index + 1,
      from: timing.from,
      to: timing.to,
      phase: timing.phase,
      category,
      status: timing.status,
      clickToCommitMs: null,
      clickToFirstDurableCompletedMs: timing.clickToFirstDurableCompletedMs,
      clickToUsableUiMs: timing.clickToUsableUiMs,
      initialCompetence: 'not_recorded_in_source_json',
      overdueObligations: 'not_recorded_in_source_json',
      actualClosureWork: 'not_recorded_in_source_json',
      actualRolloverWork: 'not_recorded_in_source_json',
      coldOrWarm: 'not_recorded_in_source_json',
      traceEnabled: instrumentation === 'instrumented',
      limitMs: applicableLimit,
      passedTimingLimit: timing.clickToUsableUiMs <= applicableLimit,
    });
  }
}

const common = rows.filter(row => row.category === 'common_day');
const special = rows.filter(row => row.category !== 'common_day');
const summarize = entries => ({
  count: entries.length,
  overLimit: entries.filter(row => !row.passedTimingLimit).length,
  maxMs: Math.max(...entries.map(row => row.clickToUsableUiMs)),
  slowest: [...entries].sort((a, b) => b.clickToUsableUiMs - a.clickToUsableUiMs).slice(0, 10),
});
const summary = {
  generatedAt: new Date().toISOString(),
  baselineHead: 'c3425abc95925fc83f40758b1887804a5f2243c1',
  sourceCount: sources.length,
  recordCount: rows.length,
  normalRecordCount: rows.filter(row => row.instrumentation === 'normal').length,
  instrumentedRecordCount: rows.filter(row => row.instrumentation === 'instrumented').length,
  commonDays: summarize(common),
  specialPhases: summarize(special),
  bySeries: Object.fromEntries(sources.map(([series]) => {
    const selected = rows.filter(row => row.series === series);
    return [series, { count: selected.length, commonDays: summarize(selected.filter(row => row.category === 'common_day')) }];
  })),
  comparability: {
    traceOverhead: 'not_estimable: no paired same-seed/same-state traced and untraced series',
    coldWarm: 'not_recorded_in_source_json',
    clickToCommit: 'not_recorded_as_click-correlated_commit_in_source_json',
    obligationCompetenceAndWork: 'not_recorded_in_source_json; null/unknown by design',
  },
};

if (rows.length !== 432) throw new Error(`Expected 432 records, got ${rows.length}`);
await mkdir(outputDir, { recursive: true });
await writeFile(path.join(outputDir, 'baseline-432-records.json'), `${JSON.stringify({ summary, rows }, null, 2)}\n`);
await writeFile(path.join(outputDir, 'baseline-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
const csvColumns = Object.keys(rows[0]);
const csvValue = value => `"${String(value).replaceAll('"', '""')}"`;
await writeFile(path.join(outputDir, 'baseline-432-records.csv'), [csvColumns.join(','), ...rows.map(row => csvColumns.map(key => csvValue(row[key])).join(','))].join('\n') + '\n');
console.log(JSON.stringify({ recordCount: rows.length, normalRecordCount: summary.normalRecordCount,
  instrumentedRecordCount: summary.instrumentedRecordCount,
  commonDays: { count: summary.commonDays.count, overLimit: summary.commonDays.overLimit,
    maxMs: summary.commonDays.maxMs, slowest: summary.commonDays.slowest.slice(0, 3).map(row =>
      ({ series: row.series, from: row.from, to: row.to, ms: row.clickToUsableUiMs })) },
  specialPhases: { count: summary.specialPhases.count, overLimit: summary.specialPhases.overLimit,
    maxMs: summary.specialPhases.maxMs },
  bySeries: Object.fromEntries(Object.entries(summary.bySeries).map(([series, value]) =>
    [series, { count: value.count, commonDays: value.commonDays.count,
      overLimit: value.commonDays.overLimit, maxMs: value.commonDays.maxMs }])) }, null, 2));
